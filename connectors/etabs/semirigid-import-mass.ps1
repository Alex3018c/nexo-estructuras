# Diaphragm footprints must be disjoint horizontal rectangles for this comparison.
function Get-ImportedSemiGroups($sap){
 $count=0;[string[]]$names=@()
 Check ($sap.AreaObj.GetNameList([ref]$count,[ref]$names)) ReadImportedAreas
 $groups=@{}
 foreach($name in $names){
  $dia=$kind=$label=$story=''
  Check ($sap.AreaObj.GetDiaphragm($name,[ref]$dia)) ReadImportedAreaDiaphragm
  if(!$dia -or $dia -in 'None','Disconnected','From Shell Object'){continue}
  Check ($sap.Diaphragm.GetDiaphragm($dia,[ref]$kind)) ReadImportedDiaphragmType
  if($kind -ne 'Semi-Rigid'){throw "El diafragma asignado $dia no es semirrígido."}
  Check ($sap.AreaObj.GetLabelFromName($name,[ref]$label,[ref]$story)) ReadImportedAreaStory
  $key="$story|$dia"
  Check ($sap.AreaObj.GetPoints($name,[ref]$count,[ref]$names)) ReadImportedAreaVertices
  if($count -ne 4 -or $groups.ContainsKey($key)){throw "Se requiere un paño rectangular por diafragma: $key."}
  $corners=@(foreach($node in $names){
   $x=$y=$z=0.0
   Check ($sap.PointObj.GetCoordCartesian($node,[ref]$x,[ref]$y,[ref]$z,'Global')) ReadImportedVertex
   @{point=$node;x=$x;y=$y;z=$z}
  })
  $xs=@($corners.x|Sort-Object -Unique);$ys=@($corners.y|Sort-Object -Unique);$zs=@($corners.z|Sort-Object -Unique)
  if($xs.Count -ne 2 -or $ys.Count -ne 2 -or $zs.Count -ne 1 -or @($corners|ForEach-Object {"$($_.x)|$($_.y)"}|Sort-Object -Unique).Count -ne 4){throw "El paño $key debe ser horizontal y rectangular."}
  $groups[$key]=@{story=$story;dia=$dia;left=$xs[0];right=$xs[1];front=$ys[0];back=$ys[1];z=$zs[0];edges=[Collections.Generic.List[object]]::new()}
  $groups[$key].edges.AddRange([object[]]$corners)
 }
 $floors=@($groups.Values|Group-Object {$_.story})
 if($floors.Count -lt 2 -or @($floors|Where-Object Count -LT 2).Count){throw 'Se requieren varios diafragmas semirrígidos por piso, en dos o más pisos.'}
 foreach($floor in $floors){
  $members=$floor.Group
  for($i=0;$i -lt $members.Count;$i++){for($j=$i+1;$j -lt $members.Count;$j++){
   $a=$members[$i];$b=$members[$j]
   if($a.left -le $b.right -and $b.left -le $a.right -and $a.front -le $b.back -and $b.front -le $a.back){throw "Los diafragmas de $($floor.Name) se tocan o se superponen."}
  }}
 }
 return $groups
}

function Read-ImportedSemiMass($sap,[string]$suffix,$groups,[switch]$CapturePoints){
 $source="NEXO_MASA_$suffix"
 $n=0;[string[]]$points=@();[string[]]$sources=@()
 $mx=$my=$mz=$rx=$ry=$rz=[double[]]@()
 Check ($sap.Results.AssembledJointMass_1($source,'ALL',[ETABSv1.eItemTypeElm]::GroupElm,[ref]$n,[ref]$points,[ref]$sources,[ref]$mx,[ref]$my,[ref]$mz,[ref]$rx,[ref]$ry,[ref]$rz)) ReadImportedAssembledMass
 $objects=[Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
 foreach($name in (Get-NecModelPointNames $sap)){$null=$objects.Add($name)}
 $rows=@{}
 $assembled=[Collections.Generic.List[object]]::new()
 foreach($key in $groups.Keys){$rows[$key]=@{mass=0.0;x=0.0;y=0.0;meshMass=0.0;meshCount=0;nodes=[Collections.Generic.List[object]]::new()}}
 for($i=0;$i -lt $n;$i++){
  if(!$mx[$i] -and !$my[$i]){continue}
  if($sources[$i] -cne $source -or $mx[$i] -le 0 -or [Math]::Abs($mx[$i]-$my[$i]) -gt 1e-8){throw "Masa horizontal inválida en $($points[$i])."}
  $x=$y=$z=0.0
  Check ($sap.PointElm.GetCoordCartesian($points[$i],[ref]$x,[ref]$y,[ref]$z,'Global')) ReadImportedMeshCoordinate
  $matches=@(foreach($key in $groups.Keys){
   $g=$groups[$key]
   if([Math]::Abs($z-$g.z) -lt 1e-6 -and $x -ge $g.left-1e-6 -and $x -le $g.right+1e-6 -and $y -ge $g.front-1e-6 -and $y -le $g.back+1e-6){$key}
  })
  if($matches.Count -gt 1){throw "Masa de malla sin atribución única: $($points[$i])."}
  $mass=$mx[$i];$object='';$type=0
  $code=$sap.PointElm.GetObj($points[$i],[ref]$object,[ref]$type)
  $isObject=$code -eq 0 -and $type -eq 1 -and $object -and $objects.Contains($object)
  if($CapturePoints){
   $assembled.Add([pscustomobject]@{element=$points[$i];point=if($isObject){$object}else{$null};x=$x;y=$y;z=$z;mass=$mass;group=if($matches.Count){$matches[0]}else{$null}})
  }
  if(!$matches.Count){continue}
  $row=$rows[$matches[0]]
  $row.mass+=$mass;$row.x+=$mass*$x;$row.y+=$mass*$y
  if($isObject){
   $row.nodes.Add([pscustomobject]@{point=$object;x=$x;y=$y;mass=$mass})
  }else{
   $row.meshMass+=$mass;$row.meshCount++
  }
 }
 foreach($key in $rows.Keys){
  $row=$rows[$key]
  if($row.mass -le 0 -or $row.nodes.Count -lt 4 -or !$row.meshCount){throw "El diafragma $key requiere masa conectada y masa propia de la malla (nudos de objeto: $($row.nodes.Count), de malla: $($row.meshCount))."}
  $row.x/=$row.mass;$row.y/=$row.mass
 }
 if($CapturePoints){return @{groups=$rows;points=$assembled.ToArray()}}
 return $rows
}

function Get-ImportedSemiCorrections($center,$targets,[int]$axis){
 $deltas=@{}
 foreach($key in $center.Keys){
  $row=$center[$key]
  $movable=($row.nodes|Measure-Object mass -Sum).Sum
  $weights=Get-SemirigidMassWeights $row.nodes $axis ($targets[$key]*$row.mass/$movable)
  foreach($node in $row.nodes){
   if($deltas.ContainsKey($node.point)){throw "Nudo de masa compartido entre diafragmas: $($node.point)."}
   $deltas[$node.point]=$weights[$node.point]-$node.mass
  }
 }
 return $deltas
}

function Confirm-ImportedShift($before,$after,[int]$axis,[double]$target,[string]$label){
 $shift=if($axis -eq 0){$after.y-$before.y}else{$after.x-$before.x}
 $orthogonal=if($axis -eq 0){$after.x-$before.x}else{$after.y-$before.y}
 if([Math]::Abs($after.mass-$before.mass) -gt 1e-5 -or $after.meshCount -ne $before.meshCount -or
   [Math]::Abs($after.meshMass-$before.meshMass) -gt 1e-5 -or [Math]::Abs($shift-$target) -gt 1e-6 -or [Math]::Abs($orthogonal) -gt 1e-6){
  throw "Masa o traslado de $label fuera de tolerancia. Traslado esperado: $target m. Leído: $shift m. Masa inicial: $($before.mass) t. Masa leída: $($after.mass) t."
 }
 return $shift
}
