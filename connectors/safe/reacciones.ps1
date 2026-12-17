# Los vectores ya están combinados. Cada combinación usa un caso con factor unitario.
function Write-SafeActions {
 foreach($comb in $transfer.combinations){
  $pattern=$comb.pattern
  Assert-SafeCode ($sap.LoadPatterns.Add($pattern,[SAFEv1.eLoadPatternType]::Other,0.0,$true)) "Patrón $pattern"
  Assert-SafeCode ($sap.RespCombo.Add($comb.id,0)) "Combinación $($comb.id)"
  $type=[SAFEv1.eCNameType]::LoadCase
  Assert-SafeCode ($sap.RespCombo.SetCaseList($comb.id,[ref]$type,$pattern,1.0)) "Caso $pattern"
  foreach($f in $footings){
   if($soil -and $comb.weightFactor -gt 0){
    Assert-SafeCode ($sap.AreaObj.SetLoadUniform($f.area,$pattern,(-$soil.uniform*$comb.weightFactor),6,$true,'Global',[SAFEv1.eItemType]::Objects)) "Peso de $($f.area)"
   }
   $row=@($comb.supports | Where-Object node -CEQ $f.base)
   if($row.Count -ne 1){throw "Falta un vector único para $($f.base)."}
   [double[]]$values=$row[0].action
   # SAFE rechaza una asignación nula. Se comprueba su ausencia tras reabrir.
   if(@($values | Where-Object {$_ -ne 0}).Count -eq 0){continue}
   Assert-SafeCode ($sap.PointObj.SetLoadForce($f.point,$pattern,[ref]$values,$true,'Global',[SAFEv1.eItemType]::Objects)) "Carga $pattern en $($f.point)"
  }
 }
}

function Read-SafeActions {
 foreach($comb in $transfer.combinations){
  $pattern=$comb.pattern
  $weight=0.0
  Assert-SafeCode ($sap.LoadPatterns.GetSelfWTMultiplier($pattern,[ref]$weight)) "Peso propio $pattern"
  $n=0;[string[]]$names=@();[double[]]$factors=@();[SAFEv1.eCNameType[]]$types=@()
  Assert-SafeCode ($sap.RespCombo.GetCaseList($comb.id,[ref]$n,[ref]$types,[ref]$names,[ref]$factors)) "Combinación $($comb.id)"
  if($weight -ne 0 -or $n -ne 1 -or $names[0] -cne $pattern -or $factors[0] -ne 1 -or $types[0].ToString() -ne 'LoadCase'){
   throw "Combinación distinta en $($comb.id)."
  }
  [string[]]$kinds=@()
  Assert-SafeCode ($sap.LoadCases.StaticLinear.GetLoads($pattern,[ref]$n,[ref]$kinds,[ref]$names,[ref]$factors)) "Caso $pattern"
  if($n -ne 1 -or $kinds[0] -ne 'Load' -or $names[0] -cne $pattern -or $factors[0] -ne 1){throw "Caso distinto en $pattern."}
 }
 foreach($f in $footings){
  $n=0;[string[]]$points=@();[string[]]$patterns=@();[int[]]$steps=@();[string[]]$axes=@()
  [double[]]$fx=@();[double[]]$fy=@();[double[]]$fz=@()
  [double[]]$mx=@();[double[]]$my=@();[double[]]$mz=@()
  Assert-SafeCode ($sap.PointObj.GetLoadForce($f.point,[ref]$n,[ref]$points,[ref]$patterns,[ref]$steps,[ref]$axes,
   [ref]$fx,[ref]$fy,[ref]$fz,[ref]$mx,[ref]$my,[ref]$mz,[SAFEv1.eItemType]::Objects)) "Leer cargas de $($f.point)"
  for($i=0;$i -lt $n;$i++){
   if($points[$i] -cne $f.point -or $axes[$i] -ne 'Global'){throw 'Punto o ejes de carga distintos.'}
   [ordered]@{node=$f.base;pattern=$patterns[$i];axes=$axes[$i];values=@($fx[$i],$fy[$i],$fz[$i],$mx[$i],$my[$i],$mz[$i])}
  }
 }
}
