param([Parameter(Mandatory)][int]$ProcessId,[Parameter(Mandatory)][string]$EtabsPath,
 [Parameter(Mandatory)][string]$TrialRoot,[Parameter(Mandatory)][string]$TrialDir)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
function Check([int]$code,[string]$name){if($code){throw "${name}: código $code."}}
foreach($script in 'spectral-run','nec-design-run','nec-ax','nec-story-read','semirigid-mass'){. (Join-Path $PSScriptRoot "$script.ps1")}
$root=[IO.Path]::GetFullPath($TrialRoot)+[IO.Path]::DirectorySeparatorChar
$dir=[IO.Path]::GetFullPath($TrialDir)
if(!$dir.StartsWith($root,[StringComparison]::OrdinalIgnoreCase) -or [IO.Path]::GetFileName($dir) -notmatch '^semi-[a-f0-9-]{36}$'){throw 'La ruta del piloto no es válida.'}
$file=Join-Path $dir 'piloto-semiflexible.edb'
if(Test-Path -LiteralPath $file){throw 'Ya existe el EDB del piloto.'}
$running=@(Get-Process ETABS -ErrorAction SilentlyContinue)
if($running.Count -ne 1 -or $running[0].Id -ne $ProcessId -or $running[0].Path -ine $EtabsPath){throw 'Abre una única instancia ETABS con una copia de ensayo.'}
Add-Type -Path (Join-Path (Split-Path -Parent $EtabsPath) 'ETABSv1.dll')
$sap=([ETABSv1.cHelper][ETABSv1.Helper]::new()).GetObjectProcess('CSI.ETABS.API.ETABSObject',$ProcessId).SapModel
$active=$sap.GetModelFilename($true)
if(!$active -or !$active.StartsWith($root,[StringComparison]::OrdinalIgnoreCase)){throw 'Se conserva el modelo abierto. Usa una copia de ensayo en ETABS.'}
Check ($sap.InitializeNewModel([ETABSv1.eUnits]::kN_m_C)) InitializeSemiTrial
Check ($sap.File.NewSteelDeck(2,4,4,3,3,5,5)) CreateSemiTrial
Check ($sap.File.Save($file)) SaveSemiTrial
$dia='NEXO_SEMI'
Check ($sap.Diaphragm.SetDiaphragm($dia,'Semi-Rigid')) DefineSemiTrial
$kind='';Check ($sap.Diaphragm.GetDiaphragm($dia,[ref]$kind)) VerifySemiDefinition
if($kind -ne 'Semi-Rigid'){throw 'La cubierta del piloto debe ser semirrígida.'}
$n=0;[string[]]$names=@()
Check ($sap.AreaObj.GetNameList([ref]$n,[ref]$names)) ReadSemiTrialShells
if(!$n){throw 'No hay losas en el piloto.'}
foreach($name in $names){Check ($sap.AreaObj.SetDiaphragm($name,$dia)) AssignSemiTrial}
$groups=@{};$grid=@{}
foreach($name in (Get-NecModelPointNames $sap)){
 $label=$story='';$x=$y=$z=0.0
 Check ($sap.PointObj.GetLabelFromName($name,[ref]$label,[ref]$story)) ReadSemiTrialStory
 Check ($sap.PointObj.GetCoordCartesian($name,[ref]$x,[ref]$y,[ref]$z,'Global')) ReadSemiTrialLocation
 if($z -lt 3.9){continue}
 $key="$story|$dia"
 if(!$groups.ContainsKey($key)){$groups[$key]=[Collections.Generic.List[object]]::new();$grid[$story]=[Collections.Generic.List[object]]::new()}
 $point=[pscustomobject]@{point=$name;story=$story;x=$x;y=$y;z=$z;mass=if($z -gt 6){4.0}else{5.0}}
 $groups[$key].Add($point)
 if([Math]::Abs($x/5-[Math]::Round($x/5)) -lt 1e-8 -and [Math]::Abs($y/5-[Math]::Round($y/5)) -lt 1e-8){$grid[$story].Add($point)}
}
if($grid.Count -ne 2 -or @($grid.Values | Where-Object Count -NE 9).Count){throw 'El piloto requiere una malla de nueve nudos por piso.'}
Check ($sap.FrameObj.GetNameList([ref]$n,[ref]$names)) ReadSemiTrialFrames
foreach($name in $names){
 $p=$q='';$x=$y=$z=$u=$v=$w=0.0
 Check ($sap.FrameObj.GetPoints($name,[ref]$p,[ref]$q)) ReadSemiTrialFramePoints
 Check ($sap.PointObj.GetCoordCartesian($p,[ref]$x,[ref]$y,[ref]$z,'Global')) ReadSemiTrialFramePoint
 Check ($sap.PointObj.GetCoordCartesian($q,[ref]$u,[ref]$v,[ref]$w,'Global')) ReadSemiTrialFramePoint
 if([Math]::Abs($z-$w) -lt 3){continue}
 $factor=if([Math]::Min($z,$w) -lt 1 -and $y -lt 8){.025}elseif([Math]::Min($z,$w) -gt 1 -and $x -lt 8){.04}else{1}
 if($factor -lt 1){
  [double[]]$mods=@(1,1,1,1,$factor,$factor,1,1)
  Check ($sap.FrameObj.SetModifiers($name,[ref]$mods,[ETABSv1.eItemType]::Objects)) SetSemiTrialAsymmetry
 }
}

$plan=Get-Content -LiteralPath (Join-Path $dir 'spectrum.json') -Raw|ConvertFrom-Json
$function='NEXO_SEMI_SA'
$invariant=[Globalization.CultureInfo]::InvariantCulture
$ordinates=@(for($i=0;$i -lt $plan.points.Count;$i++){
 $p=$plan.points[$i]
 @{Name=$function;Period=$p[0].ToString('R',$invariant);Value=$p[1].ToString('R',$invariant);DampRatio=if(!$i){'0.05'}else{''}}
})
Add-SpectrumTableRows $sap 'Functions - Response Spectrum - User Defined' $ordinates

function Add-SemiVariant($sap,[string]$suffix,[int]$axis,$weights){
 $pat="NEXO_SEMI_$suffix"
 Check ($sap.LoadPatterns.Add($pat,[ETABSv1.eLoadPatternType]::Other,0.0,$false)) DefineSemiMassPattern
 foreach($point in $weights.Keys){
  [double[]]$load=@(0,0,(-9.80665*$weights[$point]),0,0,0)
  Check ($sap.PointObj.SetLoadForce($point,$pat,[ref]$load,$true,'Global',[ETABSv1.eItemType]::Objects)) AssignSemiNodalMass
 }
 $initial=Add-NecInitialCase $sap @{weight=@();gravity=$null} $suffix 0 0 $pat
 $modal="NEXO_MODAL_$suffix"
 New-NecModalCase $sap $modal $initial 30
 @{name="NEXO_SPECTRAL_$suffix";axis=$axis;modal=$modal;dx=0;dy=0}
}

function Read-SemiCentres($sap,[string]$suffix,$grid){
 $source="NEXO_MASA_$suffix"
 $n=0;[string[]]$points=@();[string[]]$sources=@()
 $mx=$my=$mz=$rx=$ry=$rz=[double[]]@()
 Check ($sap.Results.AssembledJointMass_1($source,'ALL',[ETABSv1.eItemTypeElm]::GroupElm,[ref]$n,[ref]$points,[ref]$sources,[ref]$mx,[ref]$my,[ref]$mz,[ref]$rx,[ref]$ry,[ref]$rz)) ReadSemiTrialMass
 $floors=@{}
 foreach($story in $grid.Keys){$floors[$story]=@{mass=0.0;x=0.0;y=0.0;joints=0}}
 for($i=0;$i -lt $n;$i++){
  if(!$mx[$i] -and !$my[$i]){continue}
  if($sources[$i] -cne $source -or [Math]::Abs($mx[$i]-$my[$i]) -gt 1e-8 -or $mx[$i] -le 0){throw 'La masa semirrígida devuelta no es válida.'}
  $object='';$type=0
  Check ($sap.PointElm.GetObj($points[$i],[ref]$object,[ref]$type)) ReadSemiTrialMassObject
  $story=$label='';$x=$y=$z=0.0
  Check ($sap.PointObj.GetLabelFromName($object,[ref]$label,[ref]$story)) ReadSemiTrialMassStory
  Check ($sap.PointElm.GetCoordCartesian($points[$i],[ref]$x,[ref]$y,[ref]$z,'Global')) ReadSemiTrialMassLocation
  $floor=$floors[$story]
  if(!$floor){throw 'Apareció masa fuera de los pisos del piloto.'}
  $floor.mass+=$mx[$i];$floor.x+=$mx[$i]*$x;$floor.y+=$mx[$i]*$y;$floor.joints++
 }
 foreach($floor in $floors.Values){
  if($floor.joints -ne 9 -or $floor.mass -le 0){throw 'ETABS debe conservar nueve nudos con masa positiva en cada piso.'}
  $floor.x/=$floor.mass;$floor.y/=$floor.mass
 }
 return $floors
}

function Run-SemiCases($sap,$cases,[string]$file,[string[]]$stages=@()){
 Check ($sap.Analyze.SetRunCaseFlag('', $false,$true)) DisableOtherSemiCases
 Set-NexoSpectralCases $sap $cases $plan $function 9.80665
 foreach($stage in $stages){Add-NecDirectionalCombinations $sap $stage}
 Check ($sap.File.Save($file)) SaveSemiCases
 Check ($sap.Analyze.RunAnalysis()) RunSemiCases
 @(Read-NexoSpectralOutputs $sap $cases)
}

$targets=[Collections.Generic.List[object]]::new()
$central=@{}
foreach($floor in $grid.Values){foreach($node in $floor){$central[$node.point]=$node.mass}}
$basic=@(Add-SemiVariant $sap 'CENTRO' 0 $central)
foreach($axis in 0,1){foreach($sign in 1,-1){
 $suffix="$('XY'[$axis])$(if($sign -gt 0){'POS'}else{'NEG'})"
 $weights=@{}
 $coord=if($axis -eq 0){'y'}else{'x'}
 foreach($story in $grid.Keys){
  $span=$groups["$story|$dia"]|Measure-Object $coord -Minimum -Maximum
  $shift=$sign*.05*($span.Maximum-$span.Minimum)
  $w=Get-SemirigidMassWeights $grid[$story] $axis $shift
  foreach($id in $w.Keys){$weights[$id]=$w[$id]}
  $targets.Add([ordered]@{story=$story;suffix=$suffix;axis=$axis;basic=$shift})
 }
 $basic+=Add-SemiVariant $sap "B5_$suffix" $axis $weights
}}
$null=Run-SemiCases $sap $basic $file
$center=Read-SemiCentres $sap 'CENTRO' $grid
foreach($case in $basic|Where-Object name -Like '*_B5_*'){
 $suffix=$case.name.Split('_')[-1]
 $coord=if($case.axis -eq 0){'y'}else{'x'}
 $edges=Read-NecAxEdges $sap $case $groups $true
 $masses=Read-SemiCentres $sap "B5_$suffix" $grid
 foreach($target in $targets|Where-Object suffix -EQ $suffix){
  $story=$target.story
  $edge=$edges[$story]
  if(!$edge -or $edge.average -le 0){throw "Faltan desplazamientos en $story."}
  $target.actualBasic=$masses[$story].$coord-$center[$story].$coord
  if([Math]::Abs($target.actualBasic-$target.basic) -gt 1e-6){throw "Traslado básico incorrecto en $story."}
  $target.ax=[Math]::Clamp([Math]::Pow($edge.maximum/(1.2*$edge.average),2),1.0,3.0)
  $target.expected=$target.basic*$target.ax
 }
}
$targets.ToArray()|ConvertTo-Json -Depth 4|Set-Content -LiteralPath (Join-Path $dir 'targets.json') -Encoding utf8
if(!@($targets|Group-Object suffix|Where-Object {[Math]::Abs($_.Group[0].ax-$_.Group[1].ax) -gt .01}).Count){throw 'El piloto debe producir factores Ax distintos por piso.'}

Check ($sap.SetModelIsLocked($false)) UnlockSemiAmplified
$cases=@(foreach($suffix in 'XPOS','XNEG','YPOS','YNEG'){
 $viaNexo=@{};$reference=@{}
 $rows=@($targets|Where-Object suffix -EQ $suffix)
 $axis=$rows[0].axis
 $coord=if($axis -eq 0){'y'}else{'x'}
 foreach($row in $rows){
  $nodes=$grid[$row.story]
  $w=Get-SemirigidMassWeights $nodes $axis $row.expected
  foreach($node in $nodes){
   $viaNexo[$node.point]=$w[$node.point]
   # Solución analítica de referencia: tres franjas equidistantes con masas iguales.
   $reference[$node.point]=$node.mass*(1+3*$row.expected*($node.$coord-5)/50)
  }
 }
 Add-SemiVariant $sap "AX_$suffix" $axis $viaNexo
 Add-SemiVariant $sap "REF_$suffix" $axis $reference
})
$null=Run-SemiCases $sap $cases $file @('AX_','REF_')
$worstMass=0.0;$worstShift=0.0
foreach($suffix in 'XPOS','XNEG','YPOS','YNEG'){
 $nexo=Read-SemiCentres $sap "AX_$suffix" $grid
 $reference=Read-SemiCentres $sap "REF_$suffix" $grid
 foreach($row in $targets|Where-Object suffix -EQ $suffix){
  $story=$row.story
  $coord=if($row.axis -eq 0){'y'}else{'x'}
  $row.mass=$nexo[$story].mass
  $row.actual=$nexo[$story].$coord-$center[$story].$coord
  $row.reference=$reference[$story].$coord-$center[$story].$coord
  $worstMass=[Math]::Max($worstMass,[Math]::Max([Math]::Abs($nexo[$story].mass-$center[$story].mass),[Math]::Abs($reference[$story].mass-$center[$story].mass)))
  $worstShift=[Math]::Max($worstShift,[Math]::Max([Math]::Abs($row.actual-$row.expected),[Math]::Abs($row.reference-$row.expected)))
 }
}
$drifts=@(Read-NecDirectionalDrifts $sap 'AX_')
$referenceDrifts=@(Read-NecDirectionalDrifts $sap 'REF_')
$index=@{}
foreach($row in $referenceDrifts){$index["$($row.story)|$($row.case.Replace('_REF_','_AX_'))|$($row.axis)"]=$row.values[0]}
if($drifts.Count -ne 16 -or $index.Count -ne 16){throw 'Se requieren 16 derivas combinadas en cada conjunto.'}
$worstDrift=0.0;$seen=[Collections.Generic.HashSet[string]]::new()
foreach($row in $drifts){
 $key="$($row.story)|$($row.case)|$($row.axis)"
 if(!$index.ContainsKey($key) -or !$seen.Add($key)){throw "Falta una deriva de referencia única para $key."}
 $row.reference=$index[$key]
 $worstDrift=[Math]::Max($worstDrift,[Math]::Abs($row.values[0]-$row.reference))
}
if($worstMass -gt .00001 -or $worstShift -gt .000001 -or $worstDrift -gt .000001){throw "El piloto no coincide. Diferencias máximas: masa $worstMass, traslado $worstShift, deriva $worstDrift."}
[ordered]@{stories=2;semirigid=$true;center=$center;targets=@($targets.ToArray());directional=$drifts;maximumMassError=$worstMass;maximumShiftError=$worstShift;maximumDriftError=$worstDrift} |
 ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $dir 'verification.json') -Encoding utf8
