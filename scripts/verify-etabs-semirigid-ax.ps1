param([int]$ProcessId,[string]$TrialRoot,[string]$SpectrumPlan,[string]$EtabsPath='C:\Program Files\Computers and Structures\ETABS 23\ETABS.exe')
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
function Check([int]$code,[string]$name){if($code){throw "${name}: código $code."}}
$bridge=Join-Path (Split-Path -Parent $PSScriptRoot) 'connectors/etabs'
foreach($script in 'spectral-run','nec-design-run','nec-ax','nec-story-read'){. (Join-Path $bridge "$script.ps1")}
$root=[IO.Path]::GetFullPath($TrialRoot)+[IO.Path]::DirectorySeparatorChar
$running=@(Get-Process ETABS -ErrorAction SilentlyContinue)
if($running.Count -ne 1 -or $running[0].Id -ne $ProcessId -or $running[0].Path -ine $EtabsPath){throw 'Se necesita una única sesión de ETABS para el ensayo.'}
Add-Type -Path (Join-Path (Split-Path -Parent $EtabsPath) 'ETABSv1.dll')
$sap=([ETABSv1.cHelper][ETABSv1.Helper]::new()).GetObjectProcess('CSI.ETABS.API.ETABSObject',$ProcessId).SapModel
if(!$sap.GetModelFilename($true).StartsWith($root,[StringComparison]::OrdinalIgnoreCase)){throw 'ETABS debe tener abierta una copia del ensayo.'}
$out=Join-Path $root ('semi-ax-'+[guid]::NewGuid())
New-Item -ItemType Directory -Path $out|Out-Null
$file=Join-Path $out 'semi-rigido.edb'
$out
Check ($sap.InitializeNewModel([ETABSv1.eUnits]::kN_m_C)) InitializeSemirigid
Check ($sap.File.NewSteelDeck(1,4,4,3,3,5,5)) CreateSemirigidPilot
Check ($sap.File.Save($file)) SaveNewSemirigidPilot
$diaphragm='NEXO_SEMI'
Check ($sap.Diaphragm.SetDiaphragm($diaphragm,'Semi-Rigid')) DefineSemirigid
$rigidity=''
Check ($sap.Diaphragm.GetDiaphragm($diaphragm,[ref]$rigidity)) ConfirmSemirigid
$semi=$rigidity -eq 'Semi-Rigid'
if(!$semi){throw 'ETABS no conservó la opción semirrígida.'}
$n=0;[string[]]$names=@()
Check ($sap.AreaObj.GetNameList([ref]$n,[ref]$names)) ReadPilotDecks
if(!$n){throw 'El piloto no tiene cubierta.'}
foreach($name in $names){Check ($sap.AreaObj.SetDiaphragm($name,$diaphragm)) AssignSemirigid}
Check ($sap.FrameObj.GetNameList([ref]$n,[ref]$names)) ReadPilotFrames
foreach($name in $names){
 $p=$q='';$x=$y=$z=$a=$b=$c=0.0
 Check ($sap.FrameObj.GetPoints($name,[ref]$p,[ref]$q)) ReadPilotFrameNodes
 Check ($sap.PointObj.GetCoordCartesian($p,[ref]$x,[ref]$y,[ref]$z,'Global')) ReadPilotCoordinate
 Check ($sap.PointObj.GetCoordCartesian($q,[ref]$a,[ref]$b,[ref]$c,'Global')) ReadPilotCoordinate
 if([Math]::Abs($z-$c) -gt 3 -and $y -lt 1){
  [double[]]$mod=@(1,1,1,1,.15,.15,1,1)
  Check ($sap.FrameObj.SetModifiers($name,[ref]$mod,[ETABSv1.eItemType]::Objects)) SetPilotAsymmetry
 }
}
$nodes=@(foreach($name in (Get-NecModelPointNames $sap)){
 $label=$story='';$x=$y=$z=0.0
 Check ($sap.PointObj.GetLabelFromName($name,[ref]$label,[ref]$story)) ReadPilotStory
 Check ($sap.PointObj.GetCoordCartesian($name,[ref]$x,[ref]$y,[ref]$z,'Global')) ReadPilotCoordinate
 if($z -gt 3.9){[pscustomobject]@{point=$name;story=$story;x=$x;y=$y}}
})
if(@($nodes.story|Select-Object -Unique).Count -ne 1){throw 'Este ensayo requiere un único piso y un solo diafragma.'}
$groups=@{'story|D1'=[Collections.Generic.List[object]]::new()}
$groups['story|D1'].AddRange([object[]]$nodes)
$n=0;[string[]]$patterns=@()
Check ($sap.LoadPatterns.GetNameList([ref]$n,[ref]$patterns)) ReadPilotPatterns
$dead=@(foreach($p in $patterns){$sw=0.0;Check ($sap.LoadPatterns.GetSelfWTMultiplier($p,[ref]$sw)) ReadPilotSelfWeight;if($sw -eq 1){$p}})
if($dead.Count -ne 1){throw 'El piloto requiere un solo patrón de peso propio.'}
$design=@{weight=@(@{pattern=$dead[0];factor=1.0});gravity=$null}
$plan=Get-Content -LiteralPath $SpectrumPlan -Raw|ConvertFrom-Json
$function='NEXO_SA_HORIZONTAL'
$invariant=[Globalization.CultureInfo]::InvariantCulture
$ordinates=@(for($i=0;$i -lt $plan.points.Count;$i++){
 $p=$plan.points[$i]
 @{Name=$function;Period=$p[0].ToString('R',$invariant);Value=$p[1].ToString('R',$invariant);DampRatio=if(!$i){'0.05'}else{''}}
})
Add-SpectrumTableRows $sap 'Functions - Response Spectrum - User Defined' $ordinates

function Add-PilotSpectrum($sap,$design,[string]$suffix,[int]$axis,[double]$ratio){
 $dx=if($axis -eq 1){$ratio}else{0}
 $dy=if($axis -eq 0){$ratio}else{0}
 $initial=Add-NecInitialCase $sap $design $suffix $dx $dy
 $modal="NEXO_MODAL_$suffix"
 New-NecModalCase $sap $modal $initial 30
 @{name="NEXO_SPECTRAL_$suffix";axis=$axis;modal=$modal;dx=$dx;dy=$dy}
}
function Read-PilotFloorMass($sap,[string]$suffix){
 $count=0;[string[]]$points=@();[string[]]$sources=@()
 $mx=$my=$mz=$rx=$ry=$rz=[double[]]@()
 Check ($sap.Results.AssembledJointMass_1("NEXO_MASA_$suffix",'ALL',[ETABSv1.eItemTypeElm]::GroupElm,[ref]$count,[ref]$points,[ref]$sources,[ref]$mx,[ref]$my,[ref]$mz,[ref]$rx,[ref]$ry,[ref]$rz)) ReadPilotMass
 $m=$sx=$sy=0.0;$populated=0
 for($i=0;$i -lt $count;$i++){
  if($mx[$i] -le 0){continue}
  $x=$y=$z=0.0
  Check ($sap.PointElm.GetCoordCartesian($points[$i],[ref]$x,[ref]$y,[ref]$z,'Global')) ReadPilotMassCoordinate
  if($z -lt 3.9){continue}
  $m+=$mx[$i];$sx+=$mx[$i]*$x;$sy+=$mx[$i]*$y;$populated++
 }
 if($m -le 0 -or $populated -lt 4){throw "La masa de $suffix no está distribuida en la cubierta."}
 @{mass=$m;center=@(($sx/$m),($sy/$m));joints=$populated}
}

$nominal=Add-PilotSpectrum $sap $design 'CENTRO' 0 0
$basic=@($nominal)
foreach($axis in 0,1){foreach($sign in 1,-1){
 $suffix="$('XY'[$axis])$(if($sign -eq 1){'POS'}else{'NEG'})"
 $basic+=Add-PilotSpectrum $sap $design $suffix $axis (.05*$sign)
}}
Check ($sap.Analyze.SetRunCaseFlag('', $false,$true)) DisableTemplateCases
Set-NexoSpectralCases $sap $basic $plan $function 9.80665
Check ($sap.File.Save($file)) SaveSemirigidPilot
Check ($sap.Analyze.RunAnalysis()) RunSemirigidBasic
$before=@(Read-NexoSpectralOutputs $sap $basic)
$center=Read-PilotFloorMass $sap 'CENTRO'
$targets=@(foreach($case in $before|Where-Object {$_.name -ne $nominal.name}){
 $edge=(Read-NecAxEdges $sap $case $groups $true)['story']
 if(!$edge -or $edge.average -le 0){throw 'El espectro no devolvió desplazamientos extremos.'}
 $suffix=$case.name.Split('_')[-1]
 $base=Read-PilotFloorMass $sap $suffix
 $transverse=1-$case.axis
 $ratio=$case.shift[$transverse]
 $basicOffset=$base.center[$transverse]-$center.center[$transverse]
 if([Math]::Abs($basicOffset-$ratio*$edge.span) -gt 1e-4){throw "ETABS no reprodujo el 5 % físico de $suffix. Traslado: $basicOffset."}
 $ax=[Math]::Clamp([Math]::Pow($edge.maximum/(1.2*$edge.average),2),1.0,3.0)
 [ordered]@{suffix=$suffix;axis=$case.axis;ax=$ax;span=$edge.span;ratio=$ratio;basicOffset=$basicOffset;targetOffset=($ratio*$edge.span*$ax);basicPeak=$case.peak[$case.axis]}
})
Check ($sap.SetModelIsLocked($false)) UnlockForSemirigidAx
Check ($sap.Analyze.SetRunCaseFlag('', $false,$true)) DisableSemirigidBasic
$amplified=@(foreach($target in $targets){Add-PilotSpectrum $sap $design "AX_$($target.suffix)" $target.axis ($target.ax*$target.ratio)})
Set-NexoSpectralCases $sap $amplified $plan $function 9.80665
Add-NecDirectionalCombinations $sap 'AX_'
Check ($sap.File.Save($file)) SaveSemirigidAx
Check ($sap.Analyze.RunAnalysis()) RunSemirigidAx
$after=@(Read-NexoSpectralOutputs $sap $amplified)
foreach($target in $targets){
 $mass=Read-PilotFloorMass $sap "AX_$($target.suffix)"
 $actual=$mass.center[1-$target.axis]-$center.center[1-$target.axis]
 if([Math]::Abs($mass.mass-$center.mass) -gt .0001*$center.mass -or [Math]::Abs($actual-$target.targetOffset) -gt 1e-4){
  throw "Masa semirrígida no conservada en $($target.suffix). Traslado $actual, objetivo $($target.targetOffset)."
 }
 $target.actualOffset=$actual;$target.mass=$mass.mass;$target.massJoints=$mass.joints
 $target.peak=($after|Where-Object name -EQ "NEXO_SPECTRAL_AX_$($target.suffix)").peak[$target.axis]
}
if(!@($targets|Where-Object ax -GT 1.0001).Count){throw 'La asimetría del piloto no produjo amplificación Ax.'}
$drifts=@(Read-NecDirectionalDrifts $sap 'AX_')
if($drifts.Count -ne 8){throw 'ETABS no devolvió las ocho derivas SRSS del piloto.'}
[ordered]@{semirigid=$semi;stories=1;diaphragms=1;center=$center;cases=$targets;directional=$drifts} |
 ConvertTo-Json -Depth 8|Set-Content -LiteralPath (Join-Path $out 'verification.json') -Encoding utf8
