param(
 [Parameter(Mandatory)][int]$ProcessId,
 [Parameter(Mandatory)][string]$EtabsPath,
 [Parameter(Mandatory)][string]$TrialRoot,
 [Parameter(Mandatory)][string]$ModelPath,
 [Parameter(Mandatory)][int]$Modes,
 [Parameter(Mandatory)][string]$OutputPath,
 [string]$SpectrumPlan,
 [string]$NecDesignPlan,
 [switch]$CaptureShapes,
 [switch]$StabilityOnly
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
function Check([int]$code,[string]$name){if($code -ne 0){throw "${name}: código $code."}}
$prefix=[IO.Path]::GetFullPath($TrialRoot)+[IO.Path]::DirectorySeparatorChar
$ModelPath=[IO.Path]::GetFullPath($ModelPath)
$OutputPath=[IO.Path]::GetFullPath($OutputPath)
if(!$ModelPath.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase) -or !$OutputPath.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase) -or (Test-Path -LiteralPath $OutputPath)){throw 'Ruta inválida para el ensayo dinámico.'}
$running=@(Get-Process ETABS -ErrorAction SilentlyContinue)
if($running.Count -ne 1 -or $running[0].Id -ne $ProcessId -or $running[0].Path -ine $EtabsPath){throw 'El ensayo requiere una única instancia de ETABS.'}
Add-Type -Path (Join-Path (Split-Path -Parent $EtabsPath) 'ETABSv1.dll')
$helper=[ETABSv1.cHelper][ETABSv1.Helper]::new()
$sap=$helper.GetObjectProcess('CSI.ETABS.API.ETABSObject',$ProcessId).SapModel
$active=$sap.GetModelFilename($true)
if(!$active -or !$active.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)){throw 'La sesión abierta se conserva. Abre una copia de ensayo en ETABS.'}
Check ($sap.File.OpenFile($ModelPath)) OpenDynamicCopy
Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) Units
Check ($sap.Analyze.DeleteResults('', $true)) DeleteCopyResults
Check ($sap.SetModelIsLocked($false)) UnlockCopy
$name='NEXO_MODAL_EIGEN'
$n=0;[string[]]$caseNames=@()
Check ($sap.LoadCases.GetNameList([ref]$n,[ref]$caseNames,([Enum]::ToObject([ETABSv1.eLoadCaseType],0)))) ReadCases
if($name -in $caseNames){throw 'El nombre reservado NEXO_MODAL_EIGEN ya existe en el modelo.'}
$modal=$sap.LoadCases.ModalEigen
 . (Join-Path $PSScriptRoot 'spectral-run.ps1')
 . (Join-Path $PSScriptRoot 'nec-design-run.ps1')
 . (Join-Path $PSScriptRoot 'nec-story-read.ps1')
$design=$null;$weight=$null;$initial='';$weightCase=''
$axNodes=@()
$cracking=@()
$stability=@()
if($NecDesignPlan){
 $design=Get-Content -LiteralPath $NecDesignPlan -Raw | ConvertFrom-Json
 if($design.PSObject.Properties['cracking']){
  . (Join-Path $PSScriptRoot 'nec-cracking.ps1')
  $cracking=@(Set-NecCracking $sap $design.cracking)
 }
 if($SpectrumPlan -and ($design.applyAx -or $StabilityOnly)){
  . (Join-Path $PSScriptRoot 'nec-ax.ps1')
  $axNodes=@(Get-NecModelPointNames $sap)
 }
 $initial=Add-NecInitialCase $sap $design 'CENTRO' 0 0
 $weightCase=Set-NecWeightCase $sap $design
}
Check ($modal.SetCase($name)) CreateEigenCase
Check ($modal.SetInitialCase($name,$initial)) SetModalStiffness
Check ($modal.SetNumberModes($name,$Modes,1)) SetModeCount
$max=$min=0
Check ($modal.GetNumberModes($name,[ref]$max,[ref]$min)) ReadModeCount
if($max -ne $Modes -or $min -ne 1){throw 'ETABS no conservó el número de modos solicitado.'}
Check ($sap.Analyze.SetRunCaseFlag('', $false,$true)) DisableOtherCases
Check ($sap.Analyze.SetRunCaseFlag($name,$true,$false)) SelectModalCase
if($weightCase){Check ($sap.Analyze.SetRunCaseFlag($weightCase,$true,$false)) SelectWeightCase}
Check ($sap.File.Save($ModelPath)) SaveDynamicCopy
Check ($sap.Analyze.RunAnalysis()) RunEigenCase
$n=0;[string[]]$caseNames=@();[int[]]$caseStatus=@()
Check ($sap.Analyze.GetCaseStatus([ref]$n,[ref]$caseNames,[ref]$caseStatus)) ReadCaseStatus
$index=[Array]::IndexOf($caseNames,$name)
if($index -lt 0 -or $caseStatus[$index] -ne 4){throw 'El caso modal no terminó en ETABS.'}
if($weightCase){
 $reactions=@(Read-NexoReactions $sap $weightCase)
 if($reactions.Count -ne 1 -or $reactions[0].values[2] -le 0){throw 'Peso sísmico sin reacción vertical positiva única.'}
 $weight=$reactions[0].values[2]
}
Check ($sap.Results.Setup.DeselectAllCasesAndCombosForOutput()) ClearResultsSelection
Check ($sap.Results.Setup.SetCaseSelectedForOutput($name,$true)) SelectModalOutput
$count=0;[string[]]$cases=@();[string[]]$step=@()
$mode=$period=$ux=$uy=$uz=$sumX=$sumY=$sumZ=$rx=$ry=$rz=$sumRX=$sumRY=$sumRZ=[double[]]@()
Check ($sap.Results.ModalParticipatingMassRatios([ref]$count,[ref]$cases,[ref]$step,[ref]$mode,[ref]$period,[ref]$ux,[ref]$uy,[ref]$uz,[ref]$sumX,[ref]$sumY,[ref]$sumZ,[ref]$rx,[ref]$ry,[ref]$rz,[ref]$sumRX,[ref]$sumRY,[ref]$sumRZ)) ReadModalMassRatios
if($count -lt 1 -or $count -gt $Modes){throw 'ETABS devolvió un número de modos inesperado.'}
$rows=@(for($i=0;$i -lt $count;$i++){
 if($cases[$i] -cne $name -or $mode[$i] -ne ($i+1) -or $period[$i] -le 0){throw 'Salida modal ajena al caso o período inválido.'}
 [ordered]@{mode=$mode[$i];period=$period[$i];ratios=@($ux[$i],$uy[$i],$uz[$i],$rx[$i],$ry[$i],$rz[$i]);cumulative=@($sumX[$i],$sumY[$i],$sumZ[$i],$sumRX[$i],$sumRY[$i],$sumRZ[$i])}
})
$spectrum=@()
$storyReview=$null
$gravity=@()
$ax=$null
$shapes=$null
if($CaptureShapes){
 . (Join-Path $PSScriptRoot 'mode-shapes.ps1')
 $shapes=Read-NexoModeShapes $sap $name $count
}
if($SpectrumPlan -and !$StabilityOnly){
 $spectrum=@(Invoke-NexoSpectrum $sap $ModelPath $name $rows $SpectrumPlan $design $weight $Modes)
 if($design){
  $storyReview=Read-NecStoryReview $sap $spectrum
 }
}
if($design -and $design.gravity){
 $initials=@($initial)
 if($SpectrumPlan -and !$StabilityOnly){$initials+=@('XPOS','XNEG','YPOS','YNEG' | ForEach-Object {"NEXO_INICIAL_$_"})}
 $gravity=@(Read-NecGravity $sap $initials)
}
$log=[IO.Path]::ChangeExtension($ModelPath,'LOG')
$warningPattern='W\s*A\s*R\s*N\s*I\s*N\s*G|E\s*R\s*R\s*O\s*R\s*\*|IS UNSTABLE|ILL.CONDITIONED'
$warnings=@(Select-String -LiteralPath $log -Pattern $warningPattern | ForEach-Object {$_.Line.Trim()} | Select-Object -Unique)
if($StabilityOnly){
 . (Join-Path $PSScriptRoot 'nec-stability.ps1')
 $qiSpectrum=Get-Content -LiteralPath $SpectrumPlan -Raw | ConvertFrom-Json
 $stability=@(Invoke-NecStability $sap $ModelPath $design $qiSpectrum $weight $axNodes)
 $warnings=@(($warnings+@(Select-String -LiteralPath $log -Pattern $warningPattern | ForEach-Object {$_.Line.Trim()})) | Select-Object -Unique)
}elseif($SpectrumPlan -and $design -and $design.applyAx){
 $ax=Invoke-NecAxSpectrum $sap $ModelPath $SpectrumPlan $design $weight $Modes $spectrum $axNodes
 $warnings=@(($warnings+@(Select-String -LiteralPath $log -Pattern $warningPattern | ForEach-Object {$_.Line.Trim()})) | Select-Object -Unique)
}
[ordered]@{modes=$rows;spectrum=$spectrum;warnings=$warnings;shapes=$shapes;weight=$weight;gravity=$gravity;storyReview=$storyReview;ax=$ax;cracking=$cracking;stability=$stability} | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $OutputPath -Encoding utf8
