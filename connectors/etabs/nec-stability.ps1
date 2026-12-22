function Read-NecStabilityTable($sap,[string]$key){
 $v=$n=0;[string[]]$request=@();[string[]]$fields=@();[string[]]$data=@()
 Check ($sap.DatabaseTables.GetTableForDisplayArray($key,[ref]$request,'',[ref]$v,[ref]$fields,[ref]$n,[ref]$data)) "Read $key"
 if(!$n -or $fields.Length*$n -ne $data.Length){throw "Tabla incompleta: $key."}
 for($i=0;$i -lt $n;$i++){
  $row=@{}
  for($j=0;$j -lt $fields.Length;$j++){$row[$fields[$j]]=$data[$i*$fields.Length+$j]}
  $row
 }
}

function Set-NecStabilityLinear($sap,[string]$name,$terms){
 $linear=$sap.LoadCases.StaticLinear
 Check ($linear.SetCase($name)) CreateStabilityCase
 [string[]]$types=@($terms | ForEach-Object {'Load'})
 [string[]]$patterns=@($terms | ForEach-Object {$_.pattern})
 [double[]]$scales=@($terms | ForEach-Object {$_.factor})
 Check ($linear.SetLoads($name,$terms.Count,[ref]$types,[ref]$patterns,[ref]$scales)) SetStabilityLoads
 $initial=''
 Check ($linear.GetInitialCase($name,[ref]$initial)) ReadStabilityStiffness
 if($initial -and $initial -ne 'None'){throw "El caso de estabilidad $name debe ser de primer orden."}
}

function Get-NecStabilityArms($point,$candidates,[int]$axis){
 if(!$point.diaphragm){return @(@{point=$point.point;factor=1.0})}
 $coordinate=if($axis -eq 0){'y'}else{'x'}
 $options=@($candidates["$($point.story)|$($point.diaphragm)"] | Sort-Object $coordinate,x,y)
 if($options.Count -lt 2){throw "Faltan nudos a ambos lados del centro de masa de $($point.story)."}
 $a=$options[0];$b=$options[-1]
 $span=$b.$coordinate-$a.$coordinate
 if($span -le 0){throw "No hay separación transversal en $($point.story)."}
 $part=($point.$coordinate-$a.$coordinate)/$span
 if($part -lt -1e-6 -or $part -gt 1+1e-6){throw "Centro fuera del ancho transversal de $($point.story)."}
 @(@{point=$a.point;factor=1-$part},@{point=$b.point;factor=$part})
}

function Read-NecQiDisplacements($sap,[string]$name,[int]$axis){
 Check ($sap.Results.Setup.DeselectAllCasesAndCombosForOutput()) ClearStabilityJointOutput
 Check ($sap.Results.Setup.SetCaseSelectedForOutput($name,$true)) SelectStabilityJointOutput
 $n=0;[string[]]$obj=@();[string[]]$elm=@();[string[]]$selected=@();[string[]]$step=@()
 $number=$ux=$uy=$uz=$rx=$ry=$rz=[double[]]@()
 Check ($sap.Results.JointDispl('ALL',[ETABSv1.eItemTypeElm]::GroupElm,[ref]$n,[ref]$obj,[ref]$elm,[ref]$selected,[ref]$step,[ref]$number,[ref]$ux,[ref]$uy,[ref]$uz,[ref]$rx,[ref]$ry,[ref]$rz)) ReadStabilityJointOutput
 $values=@{}
 for($i=0;$i -lt $n;$i++){
  $id=$obj[$i]
  if(!$id){continue}
  if($selected[$i] -cne $name){throw 'Salida de desplazamiento ajena al caso Qi.'}
  $d=if($axis -eq 0){$ux[$i]}else{$uy[$i]}
  if($values.ContainsKey($id) -and [Math]::Abs($values[$id]-$d) -gt 1e-8){throw 'Desplazamientos incompatibles para el mismo nudo.'}
  $values[$id]=$d
 }
 return $values
}

function Read-NecQiStoryForces($sap,$cases){
 [string[]]$selected=$cases;[string[]]$empty=@()
 Check ($sap.DatabaseTables.SetLoadCasesSelectedForDisplay([ref]$selected)) SelectStabilityForces
 Check ($sap.DatabaseTables.SetLoadCombinationsSelectedForDisplay([ref]$empty)) ClearStabilityCombinations
 $forces=@{}
 foreach($row in (Read-NecStabilityTable $sap 'Story Forces')){
  if($row.Location -ne 'Bottom' -or $row.OutputCase -notin $cases){continue}
  $key="$($row.Story)|$($row.OutputCase)"
  if($forces.ContainsKey($key)){throw "Cortante de piso ambiguo: $key."}
  $forces[$key]=$row
 }
 return $forces
}

function Invoke-NecStability($sap,[string]$path,$design,$spectrum,[double]$weight,$modelPoints,[switch]$PrepareOnly,[switch]$ReadOnly,[switch]$Update){
 $masses=@(Read-NecMassPoints $sap 'NEXO_MASA_CENTRO')
 $masters=@($masses|Where-Object diaphragm)
 $generated=[Collections.Generic.HashSet[string]]::new()
 foreach($master in $masters){$null=$generated.Add($master.point)}
 $candidates=Get-NecAxCandidates $sap $masters $generated $modelPoints
 $definitions=@(Read-NecStabilityTable $sap 'Story Definitions')
 if(@($definitions.Tower|Select-Object -Unique).Count -ne 1){throw 'Qi requiere una sola secuencia de pisos en este flujo.'}
 $levels=@(foreach($g in ($masses|Group-Object story)){
  $elevations=@($g.Group.z|ForEach-Object {[Math]::Round($_,6)}|Select-Object -Unique)
  if($elevations.Count -ne 1){throw "La masa de $($g.Name) tiene varias cotas."}
  [pscustomobject]@{story=$g.Name;z=$elevations[0];points=$g.Group;mass=($g.Group|Measure-Object mass -Sum).Sum}
 })
 $levels=@($levels | Sort-Object z)
 if($levels.Count -ne $definitions.Count+1){throw 'ETABS no devolvió masa en cada piso y en la base para Qi.'}
 $ground=$levels[0]
 if(!$ReadOnly){Check ($sap.SetModelIsLocked($false)) UnlockForStability}
 $cases=@('NEXO_QI_GRAVEDAD','NEXO_QI_X','NEXO_QI_Y')
 if(!$ReadOnly -and !$Update){Set-NecStabilityLinear $sap $cases[0] $design.gravity}
 $arms=@{}
 foreach($axis in 0,1){
  $ta=$design.ta[$axis]
  $k=[Math]::Clamp(.75+.5*$ta,1.0,2.0)
  $plateau=$spectrum.eta*$spectrum.z*$spectrum.fa
  $sa=if($ta -gt $spectrum.tc){$plateau*[Math]::Pow($spectrum.tc/$ta,$spectrum.r)}else{$plateau}
  $base=$weight*$sa*$design.dynamicFactor
  $denom=($levels | ForEach-Object {$_.mass*[Math]::Pow($_.z-$ground.z,$k)}|Measure-Object -Sum).Sum
  $case=$cases[$axis+1]
  if(!$ReadOnly -and !$Update){Check ($sap.LoadPatterns.Add($case,[ETABSv1.eLoadPatternType]::Other,0.0,$false)) CreateStabilityPattern}
  $loads=@{}
  foreach($level in $levels){
   $h=$level.z-$ground.z
   foreach($point in $level.points){
    $arm=@(Get-NecStabilityArms $point $candidates $axis)
    $arms["$axis|$($point.point)"]=$arm
    foreach($term in $arm){$loads[$term.point]+=$base*$point.mass*[Math]::Pow($h,$k)*$term.factor/$denom}
   }
  }
  if($ReadOnly){continue}
  foreach($id in $loads.Keys){
   if(!$loads[$id]){continue}
   [double[]]$vector=@(0,0,0,0,0,0);$vector[$axis]=$loads[$id]
   Check ($sap.PointObj.SetLoadForce($id,$case,[ref]$vector,$true,'Global',[ETABSv1.eItemType]::Objects)) SetStabilityJointLoad
  }
  if(!$Update){Set-NecStabilityLinear $sap $case @(@{pattern=$case;factor=1})}
 }
 if($PrepareOnly){
  foreach($case in $cases){Check ($sap.Analyze.SetRunCaseFlag($case,$true,$false)) EnableStabilityCase}
  return
 }
 if(!$ReadOnly){
 Check ($sap.Analyze.SetRunCaseFlag('', $false,$true)) DisableForStability
 foreach($case in $cases){Check ($sap.Analyze.SetRunCaseFlag($case,$true,$false)) EnableStabilityCase}
 Check ($sap.File.Save($path)) SaveStability
 Check ($sap.Analyze.RunAnalysis()) RunStability
 }
 $forces=Read-NecQiStoryForces $sap $cases
 foreach($axis in 0,1){
  $case=$cases[$axis+1];$disps=Read-NecQiDisplacements $sap $case $axis
  $lower=$null
  foreach($level in $levels){
   $sum=0.0
   foreach($point in $level.points){
    foreach($term in $arms["$axis|$($point.point)"]){
     if(!$disps.ContainsKey($term.point)){throw "Falta el desplazamiento de Qi en $($level.story)."}
     $sum+=$point.mass*$term.factor*$disps[$term.point]
    }
   }
   $u=$sum/$level.mass
   if($lower){
    $v=$forces["$($level.story)|$case"][$(@('VX','VY')[$axis])]
    $p=$forces["$($level.story)|$($cases[0])"].P
    $h=$level.z-$lower.z
    [ordered]@{mass=$level.mass;u=$u;story=$level.story;axis=('X','Y')[$axis];height=$h;gravity=[Math]::Abs([double]$p);shear=[Math]::Abs([double]$v);drift=[Math]::Abs($u-$lower.u)}
   }
   $lower=@{u=$u;z=$level.z}
  }
 }
}
