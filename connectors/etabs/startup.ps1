# Solo consulta el proceso que Nexo acaba de crear. No envía teclas ni cierra avisos.
function Wait-NexoEtabs($Created,$Helper,[string]$Executable,[double]$TimeoutSeconds,[scriptblock]$Progress){
  $started=$Created.StartTime.ToUniversalTime();$clock=[Diagnostics.Stopwatch]::StartNew();$api=$null;$stable=0;$lastTitle=''
  do{
    $Created.Refresh()
    if($Created.HasExited){throw 'La nueva instancia de ETABS se cerró durante el arranque. Las ventanas anteriores no se han utilizado.'}
    $current=Get-Process -Id $Created.Id -ErrorAction Stop
    if($current.StartTime.ToUniversalTime() -ne $started -or !([IO.Path]::GetFullPath($current.Path).Equals([IO.Path]::GetFullPath($Executable),[StringComparison]::OrdinalIgnoreCase))){throw 'La identidad del proceso nuevo cambió; se detiene antes de escribir.'}
    $title=$current.MainWindowTitle
    if($title -match '^\s*License Message\s*$'){
      $stable=0;$lastTitle=''
      & $Progress 'waiting_notice' $Created.Id
    }else{
      & $Progress 'starting_etabs' $Created.Id
      # La API puede contestar GetVersion mientras License Message todavía bloquea
      # InitializeNewModel. Esperar también el título de la ventana principal.
      # Antes de InitializeNewModel la ventana principal también puede llamarse
      # simplemente ETABS. Exigir tres lecturas consecutivas evita tomar una
      # aparición transitoria de la ventana como final del aviso.
      if($title -match '^ETABS(?:\s*$|.*v23\.3\.2\s+-)'){
        if($title -ceq $lastTitle){$stable++}else{$stable=1;$lastTitle=$title}
      }else{$stable=0;$lastTitle=''}
      if($stable -ge 3){
        try{
          $candidate=$Helper.GetObjectProcess('CSI.ETABS.API.ETABSObject',$Created.Id)
          if($null -ne $candidate){$version='';$number=0.0;$code=$candidate.SapModel.GetVersion([ref]$version,[ref]$number);if($code -eq 0){$api=$candidate}}
        }catch{ $api=$null }
      }
    }
    if($null -eq $api){Start-Sleep -Milliseconds 1000}
  }while($null -eq $api -and $clock.Elapsed.TotalSeconds -lt $TimeoutSeconds)
  if($null -eq $api){throw "ETABS no quedó disponible en $TimeoutSeconds segundos. Cierra el aviso de inicio si sigue abierto y vuelve a transferir. No se ha creado el modelo."}
  [pscustomobject]@{api=$api;seconds=$clock.Elapsed.TotalSeconds}
}
