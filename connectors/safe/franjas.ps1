# Modelo B. Configurar las dimensiones de punzonamiento antes de añadir puntos de franjas.
function Save-SafeTableChanges {
 $fatal=0;$err=0;$warn=0;$info=0;$msg=''
 Assert-SafeCode ($db.ApplyEditedTables($true,[ref]$fatal,[ref]$err,[ref]$warn,[ref]$info,[ref]$msg)) 'Aplicar modelo B'
 if($fatal -or $err -or $warn){throw "Importación de SAFE rechazada $msg"}
}
function Set-DesignTable($key,$cols,$values){
 $ver=0;$n=0;[string[]]$fields=@();[string[]]$data=@()
 Assert-SafeCode ($db.GetTableForEditingArray($key,'All',[ref]$ver,[ref]$fields,[ref]$n,[ref]$data)) $key
 if($cols){
  [string[]]$fields=$cols.Split(' ');[string[]]$data=$values
  $n=$values.Count/$fields.Count
 }elseif($key -eq 'Joint Loads Assignments - Force'){
  if(!$n){throw 'SAFE no devolvió cargas para el modelo B.'}
  $ix=@{}
  foreach($k in 'UniqueName','LoadPattern','FX','FY','FZ','MX','MY','MZ','XDim','YDim'){
   $ix[$k]=[array]::IndexOf($fields,$k)
   if($ix[$k] -lt 0){throw "Campos de carga incompatibles $fields"}
  }
  for($i=0;$i -lt $n;$i++){
   $offset=$fields.Length*$i
   $node=$data[$offset+$ix.UniqueName];$pattern=$data[$offset+$ix.LoadPattern]
   $support=@($transfer.supports | Where-Object base -CEQ $node)
   $comb=@($transfer.combinations | Where-Object pattern -CEQ $pattern)
   $row=@($comb.supports | Where-Object node -CEQ $node)
   if($support.Count -ne 1 -or $row.Count -ne 1){throw "Apoyo ambiguo $node / $pattern"}
   $p=$support[0].footing.pedestal
   # Evitar que el formato de pantalla redondee los vectores de ETABS.
   $v=@($row[0].action)+@($p.depth,$p.width)
   $j=0
   foreach($k in 'FX','FY','FZ','MX','MY','MZ','XDim','YDim'){
    $data[$offset+$ix[$k]]=([double]$v[$j++]).ToString('R',[Globalization.CultureInfo]::InvariantCulture)
   }
  }
 }else{
  if($n -ne 1){throw 'Preferencias de diseño ambiguas.'}
  foreach($k in 'CoverTop','CoverBot','BarSize','InnerLayer'){
   $j=[array]::IndexOf($fields,$k);if($j -lt 0){throw "Preferencia ausente $k"}
   $data[$j]=switch($k){'BarSize'{'16'} 'InnerLayer'{'Layer B'} default{'0.08'}}
  }
 }
 Assert-SafeCode ($db.SetTableForEditingArray($key,[ref]$ver,[ref]$fields,$n,[ref]$data)) "Escribir $key"
}
function Set-FootingDesign {
 [string[]]$patterns=$transfer.combinations.pattern
 Assert-SafeCode ($db.SetLoadPatternsSelectedForDisplay([ref]$patterns)) 'Patrones de cimentación'
 Set-DesignTable 'Joint Loads Assignments - Force'
 Save-SafeTableChanges
 $strips=@();$combos=@();$i=0
 foreach($s in $transfer.supports){
  $i++;$w=$s.footing.side/2
  foreach($axis in 'A','B'){
   $pt=@()
   foreach($sign in -1,1){
    $x=$s.x;$y=$s.y
    if($axis -eq 'A'){$x+=$sign*$w}else{$y+=$sign*$w}
    $id=''
    Assert-SafeCode ($sap.PointObj.AddCartesian($x,$y,0,[ref]$id,('NX_P'+$i+$axis+$pt.Count),'Global',$false,0)) 'Extremo de franja'
    $pt+=$id
   }
   $strips+=@(("S"+$i+$axis),$pt[0],$pt[1],$w,$w,$w,$w,'No',$axis)
  }
 }
 foreach($c in $transfer.combinations){if($c.purpose -eq 'strength'){$combos+=@('Strength',$c.id)}}
 Set-DesignTable 'Strip Object Connectivity' 'Name StartPoint EndPoint WStartLeft WStartRight WEndLeft WEndRight AutoWiden Layer' $strips
 Set-DesignTable 'Concrete Slab Design Load Combination Data' 'ComboType ComboName' $combos
 Save-SafeTableChanges
 Set-DesignTable 'Concrete Design Preferences - ACI 318-19'
 Save-SafeTableChanges
}
function Read-FootingDesign {
 $data.loads=Read-AnalysisTable 'Joint Loads Assignments - Force'
 $data.preferences=Read-AnalysisTable 'Concrete Design Preferences - ACI 318-19'
 $data.strips=Read-AnalysisTable 'Strip Object Connectivity'
 $data.forces=Read-AnalysisTable 'Strip Forces'
 Assert-SafeCode ($sap.DesignConcreteSlab.StartSlabDesign()) 'Diseño de franjas y punzonamiento'
 $data.combos=Read-AnalysisTable 'Concrete Slab Design Load Combination Data'
 $data.punch=Read-AnalysisTable 'Concrete Slab Design - Punching Shear Data'
 $data.flexure=Read-AnalysisTable 'Concrete Slab Design - Flexure and Shear Data'
}
