function Read-GalponConnectionDemands($sap,$plan,$combos){
 $nodes=@{};foreach($node in $plan.nodes){$nodes[$node.id]=$node}
 $columns=@{};foreach($bar in $plan.elements){if($bar.type -eq 'column'){$columns[$bar.start]=$true;$columns[$bar.end]=$true}}
 $ends=@(foreach($bar in $plan.elements){
  if($bar.type -ne 'beam' -or $bar.section -cne 'IV'){continue}
  $a=$nodes[$bar.start];$b=$nodes[$bar.end]
  $length=[Math]::Sqrt(($a.x-$b.x)*($a.x-$b.x)+($a.y-$b.y)*($a.y-$b.y)+($a.z-$b.z)*($a.z-$b.z))
  if($columns.ContainsKey($bar.start)){@{node=$bar.start;member=$bar.id;end='i';station=0.0}}
  if($columns.ContainsKey($bar.end)){@{node=$bar.end;member=$bar.id;end='j';station=$length}}
 })
 $supports=@($plan.nodes|Where-Object {$_.restraint -notcontains $false})
 if(!$ends.Count -or !$supports.Count){throw 'Faltan encuentros principales o bases del galpón.'}
 $alero=@($ends.node|Sort-Object -Unique)
 $panelEnds=@(foreach($bar in $plan.elements){
  if($bar.type -ne 'column' -or $bar.end -cnotin $alero){continue}
  $a=$nodes[$bar.start];$b=$nodes[$bar.end]
  if($a.x -ne $b.x -or $a.y -ne $b.y -or $a.z -ge $b.z){throw 'La columna del panel debe ser vertical y ascendente.'}
  @{node=$bar.end;member=$bar.id;end='j';station=$b.z-$a.z}
 })
 if($panelEnds.Count -ne $alero.Count){throw 'Faltan columnas de los paneles de alero.'}
 $results=$sap.Results;$selection=$results.Setup
 Check ($selection.DeselectAllCasesAndCombosForOutput()) ClearConnectionOutput
 Check ($selection.SetOptionNLStatic(3)) ConnectionFinalStep
 foreach($combo in $combos){Check ($selection.SetCaseSelectedForOutput($combo.case,$true)) SelectConnectionOutput}
 $base=Read-GalponBaseDemand $results
 $joints=@(foreach($node in $supports){
  $name="NX_$($node.id)";$n=0;[string[]]$obj=@();[string[]]$elem=@();[string[]]$cases=@();[string[]]$steps=@()
  [double[]]$numbers=@();$fx=$fy=$fz=$mx=$my=$mz=[double[]]@()
  Check ($results.JointReact($name,[ETABSv1.eItemTypeElm]::ObjectElm,[ref]$n,[ref]$obj,[ref]$elem,[ref]$cases,[ref]$steps,[ref]$numbers,[ref]$fx,[ref]$fy,[ref]$fz,[ref]$mx,[ref]$my,[ref]$mz)) "Reacción de $name"
  if($n -ne $combos.Count){throw "Faltan reacciones finales en $name."}
  for($i=0;$i -lt $n;$i++){
   if($obj[$i] -cne $name){throw "Nudo de reacción incorrecto: $name."}
   @{node=$node.id;case=$cases[$i];step=$steps[$i];number=$numbers[$i];vector=@($fx[$i],$fy[$i],$fz[$i],$mx[$i],$my[$i],$mz[$i])}
  }
 })
 $torsionSamples=[Collections.Generic.List[object]]::new()
 $beamNames=@($ends.member|Sort-Object -Unique)
 $members=@(foreach($group in (($ends+$panelEnds)|Group-Object member)){
  $name="NX_$($group.Name)";$n=0;[string[]]$obj=@();[string[]]$elem=@();[string[]]$cases=@();[string[]]$steps=@()
  $station=$elemStation=$numbers=$axial=$v2=$v3=$torsion=$m2=$m3=[double[]]@()
  Check ($results.FrameForce($name,[ETABSv1.eItemTypeElm]::ObjectElm,[ref]$n,[ref]$obj,[ref]$station,[ref]$elem,[ref]$elemStation,[ref]$cases,[ref]$steps,[ref]$numbers,[ref]$axial,[ref]$v2,[ref]$v3,[ref]$torsion,[ref]$m2,[ref]$m3)) "Esfuerzos de $name"
  if($group.Name -cin $beamNames){
   for($i=0;$i -lt $n;$i++){
    $torsionSamples.Add(@{member=$group.Name;case=$cases[$i];step=$steps[$i];number=$numbers[$i];station=$station[$i];torque=$torsion[$i]})
   }
  }
  foreach($end in $group.Group){for($i=0;$i -lt $n;$i++){
   if([Math]::Abs($station[$i]-$end.station) -gt 1e-7){continue}
   if($obj[$i] -cne $name){throw "Barra de extremo incorrecta: $name."}
   @{node=$end.node;member=$end.member;end=$end.end;station=$station[$i];case=$cases[$i];step=$steps[$i];number=$numbers[$i];
    vector=@($axial[$i],$v2[$i],$v3[$i],$torsion[$i],$m2[$i],$m3[$i])}
  }}
 })
 return @{version=3;base=$base;joints=$joints;members=$members;torsionSamples=$torsionSamples.ToArray()}
}

function Read-GalponBaseDemand($results){
 $n=0;[string[]]$cases=@();[string[]]$steps=@();$numbers=$fx=$fy=$fz=$mx=$my=$mz=[double[]]@();$x=$y=$z=0.0
 Check ($results.BaseReact([ref]$n,[ref]$cases,[ref]$steps,[ref]$numbers,[ref]$fx,[ref]$fy,[ref]$fz,[ref]$mx,[ref]$my,[ref]$mz,[ref]$x,[ref]$y,[ref]$z)) ReadConnectionBase
 return @{reference=@($x,$y,$z);rows=@(for($i=0;$i -lt $n;$i++){
  @{case=$cases[$i];step=$steps[$i];number=$numbers[$i];vector=@($fx[$i],$fy[$i],$fz[$i],$mx[$i],$my[$i],$mz[$i])}
 })}
}
