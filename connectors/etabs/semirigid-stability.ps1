function Get-SemirigidQiLoadArms($node,$groups){
 if($node.point){return @{id=$node.point;factor=1.0}}
 if(!$node.group){throw "El nudo interno $($node.element) no pertenece a un diafragma."}
 $g=$groups[$node.group]
 $x=[Math]::Clamp(($node.x-$g.left)/($g.right-$g.left),0.0,1.0)
 $y=[Math]::Clamp(($node.y-$g.front)/($g.back-$g.front),0.0,1.0)
 foreach($corner in $g.edges){
  $fx=if($corner.x -eq $g.left){1-$x}else{$x}
  $fy=if($corner.y -eq $g.front){1-$y}else{$y}
  @{id=$corner.point;factor=$fx*$fy}
 }
}

function Get-SemiQiCoordinates([double]$x,[double]$y,[double]$z){
 return "$([Math]::Round($x,6))|$([Math]::Round($y,6))|$([Math]::Round($z,6))"
}

function Read-SemiQiMeshDisplacements($sap,[string]$case,[string]$direction){
 [string[]]$selected=@($case);[string[]]$empty=@()
 Check ($sap.DatabaseTables.SetLoadCasesSelectedForDisplay([ref]$selected)) SelectSemiQiMesh
 Check ($sap.DatabaseTables.SetLoadCombinationsSelectedForDisplay([ref]$empty)) ClearSemiQiMesh
 $result=@{}
 $format=[Globalization.CultureInfo]::InvariantCulture
 foreach($row in (Read-NecStabilityTable $sap 'Joint Displacements (Including Internal Mesh Joints)')){
  if($row.OutputCase -cne $case){throw 'Salida de desplazamiento ajena al caso Qi.'}
  $x=$y=$z=0.0
  Check ($sap.PointElm.GetCoordCartesian($row.UniqueName,[ref]$x,[ref]$y,[ref]$z,'Global')) ReadSemiQiPointCoordinates
  $key=Get-SemiQiCoordinates $x $y $z
  $u=[double]::Parse($row["U$($direction.ToLowerInvariant())"],$format)
  if(![double]::IsFinite($u) -or $result.ContainsKey($key) -and [Math]::Abs($result[$key]-$u) -gt 1e-8){throw "Desplazamiento ambiguo para Qi en $key."}
  $result[$key]=$u
 }
 return $result
}

function Invoke-SemirigidStability($sap,[string]$file,$design,$spectrum,[double]$weight,$points,$groups){
 $levels=@(foreach($g in ($points|Group-Object {[Math]::Round($_.z,6)})){
  $z=$g.Group[0].z
  $stories=@($groups.Values|Where-Object {[Math]::Abs($_.z-$z) -lt 1e-6}|ForEach-Object story|Sort-Object -Unique)
  if($stories.Count -gt 1){throw 'Se requiere una sola secuencia de pisos para Qi.'}
  [pscustomobject]@{story=if($stories.Count){$stories[0]}else{$null};z=$z;points=$g.Group;mass=($g.Group|Measure-Object mass -Sum).Sum}
 })
 $levels=@($levels|Sort-Object z)
 if($levels.Count -ne (@($groups.Values.story|Sort-Object -Unique)).Count+1 -or $levels[0].story -or @($levels|Select-Object -Skip 1|Where-Object {!$_.story}).Count){
  throw 'La masa de Qi debe cubrir la base y cada piso del ensayo.'
 }
 $ground=$levels[0]
 Check ($sap.SetModelIsLocked($false)) UnlockSemiQi
 $cases=@('NEXO_QI_GRAVEDAD','NEXO_QI_X','NEXO_QI_Y')
 Set-NecStabilityLinear $sap $cases[0] $design.gravity
 foreach($axis in 0,1){
  $k=[Math]::Clamp(.75+.5*$design.ta[$axis],1.0,2.0)
  $base=Get-NecStaticBase $spectrum $design $weight $axis
  $denominator=($levels|ForEach-Object {$_.mass*[Math]::Pow($_.z-$ground.z,$k)}|Measure-Object -Sum).Sum
  $case=$cases[$axis+1]
  Check ($sap.LoadPatterns.Add($case,[ETABSv1.eLoadPatternType]::Other,0.0,$false)) CreateSemiQiPattern
  $loads=@{}
  foreach($level in ($levels|Select-Object -Skip 1)){
   $factor=$base*[Math]::Pow($level.z-$ground.z,$k)/$denominator
   foreach($node in $level.points){
    foreach($arm in (Get-SemirigidQiLoadArms $node $groups)){$loads[$arm.id]+=$factor*$node.mass*$arm.factor}
   }
  }
  foreach($id in $loads.Keys){
   if(!$loads[$id]){continue}
   [double[]]$force=@(0,0,0,0,0,0);$force[$axis]=$loads[$id]
   Check ($sap.PointObj.SetLoadForce($id,$case,[ref]$force,$true,'Global',[ETABSv1.eItemType]::Objects)) SetSemiQiForce
  }
  Set-NecStabilityLinear $sap $case @(@{pattern=$case;factor=1})
 }
 Check ($sap.Analyze.SetRunCaseFlag('', $false,$true)) DisableForSemiQi
 foreach($case in $cases){Check ($sap.Analyze.SetRunCaseFlag($case,$true,$false)) EnableSemiQi
 }
 Invoke-ImportedAnalysis $sap $file $cases
 $forces=Read-NecQiStoryForces $sap $cases
 foreach($axis in 0,1){
  $case=$cases[$axis+1];$direction=('X','Y')[$axis]
  $displacements=Read-SemiQiMeshDisplacements $sap $case $direction
  $lowerZ=$ground.z;$lowerU=0.0
  foreach($level in ($levels|Select-Object -Skip 1)){
   $sum=0.0
   foreach($node in $level.points){
    $key=Get-SemiQiCoordinates $node.x $node.y $node.z
    if(!$displacements.ContainsKey($key)){throw "Falta el desplazamiento de malla en $key para Qi."}
    $sum+=$node.mass*$displacements[$key]
   }
   $u=$sum/$level.mass
   $lateral=$forces["$($level.story)|$case"];$gravity=$forces["$($level.story)|$($cases[0])"]
   if(!$lateral -or !$gravity){throw "Faltan fuerzas de entrepiso en $($level.story)."}
   [ordered]@{story=$level.story;axis=$direction;height=$level.z-$lowerZ;gravity=[Math]::Abs([double]$gravity.P);shear=[Math]::Abs([double]$lateral["V$direction"]);drift=[Math]::Abs($u-$lowerU)}
   $lowerZ=$level.z;$lowerU=$u
  }
 }
}
