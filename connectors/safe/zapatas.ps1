function Set-FoundationProperties {
 Assert-SafeCode ($sap.PropArea.SetSlab('NX_ZAPATA',[SAFEv1.eSlabType]::Footing,[SAFEv1.eShellType]::ShellThick,'4000Psi',$soil.thickness,-1,'Predimensionamiento','')) 'Definir zapata'
 Assert-SafeCode ($sap.PropAreaSpring.SetAreaSpringProp('NX_KZ',0,0,$soil.modulus,0,1,'',0,0,-1,'Balasto vertical','')) 'Definir balasto'
}
function Read-Foundation($name){
 $kind=[SAFEv1.eSlabType]::Slab;$shell=[SAFEv1.eShellType]::ShellThin
 $mat='';$h=0.0;$color=0;$notes='';$guid=''
 Assert-SafeCode ($sap.PropArea.GetSlab('NX_ZAPATA',[ref]$kind,[ref]$shell,[ref]$mat,[ref]$h,[ref]$color,[ref]$notes,[ref]$guid)) 'Leer zapata'
 $spring=''
 Assert-SafeCode ($sap.AreaObj.GetSpringAssignment($name,[ref]$spring)) "Balasto de $name"
 $kx=0.0;$ky=0.0;$kz=0.0;$nl=0;$op=0;$profile='';$ratio=0.0;$period=0.0
 Assert-SafeCode ($sap.PropAreaSpring.GetAreaSpringProp($spring,[ref]$kx,[ref]$ky,[ref]$kz,[ref]$nl,[ref]$op,[ref]$profile,[ref]$ratio,[ref]$period,[ref]$color,[ref]$notes,[ref]$guid)) 'Leer balasto'
 if($kind.ToString() -ne 'Footing' -or $shell.ToString() -ne 'ShellThick' -or $mat -ne '4000Psi' -or
    [Math]::Abs($h-$soil.thickness) -gt $tolerance -or $spring -ne 'NX_KZ' -or $kx -ne 0 -or $ky -ne 0 -or
    [Math]::Abs($kz-$soil.modulus) -gt $tolerance -or $nl -ne 0 -or $op -ne 1){
  throw "Zapata o balasto distinto en $name ($kind $shell $mat $h $spring $kx $ky $kz $nl $op)."
 }
 [ordered]@{thickness=$h;material=$mat;type=$kind.ToString();spring=$spring;modulus=$kz}
}
function Read-FoundationWeights {
 $expected=@($transfer.combinations | Where-Object weightFactor -gt 0)
 foreach($f in $footings){
  $n=0;[string[]]$names=@();[string[]]$patterns=@();[string[]]$axes=@();[int[]]$directions=@();[double[]]$values=@()
  Assert-SafeCode ($sap.AreaObj.GetLoadUniform($f.area,[ref]$n,[ref]$names,[ref]$patterns,[ref]$axes,[ref]$directions,[ref]$values,[SAFEv1.eItemType]::Objects)) 'Leer peso de zapata'
  if($n -ne $expected.Count){throw "Cantidad de cargas distinta en $($f.area)."}
  foreach($c in $expected){
   $i=[array]::IndexOf($patterns,[string]$c.pattern)
   # SAFE puede normalizar -Z global (6) como gravedad positiva (10).
   if($i -lt 0){throw "Falta el peso de $($f.area)."}
   $globalZ=if($directions[$i] -eq 10){-$values[$i]}elseif($directions[$i] -eq 6){$values[$i]}else{throw 'Dirección de peso inesperada.'}
   if( $names[$i] -cne $f.area -or $axes[$i] -ne 'Global' -or [Math]::Abs($globalZ+$soil.uniform*$c.weightFactor) -gt $tolerance){
    throw "Peso distinto en $($f.area) $($c.pattern) $axes $directions $values."
   }
   [ordered]@{area=$f.area;combination=$c.id;globalZ=$globalZ;direction=$directions[$i];value=$values[$i]}
  }
 }
}
