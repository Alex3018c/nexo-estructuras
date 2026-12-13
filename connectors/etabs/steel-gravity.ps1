param(
 [Parameter(Mandatory)][int]$ProcessId,
 [Parameter(Mandatory)][string]$EtabsPath,
 [Parameter(Mandatory)][string]$TrialRoot,
 [Parameter(Mandatory)][string]$ExchangePath,
 [switch]$DirectStability
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
function Check([int]$code,[string]$operation){if($code){throw "${operation}: código $code."}}
. (Join-Path $PSScriptRoot 'nec-stability.ps1')
. (Join-Path $PSScriptRoot 'rebuild-frames.ps1')
& (Join-Path $PSScriptRoot 'rebuild-run.ps1') -ProcessId $ProcessId -EtabsPath $EtabsPath -TrialRoot $TrialRoot -ExchangePath $ExchangePath -SaveOnly
Add-Type -Path (Join-Path (Split-Path -Parent $EtabsPath) 'ETABSv1.dll')
$sap=([ETABSv1.cHelper][ETABSv1.Helper]::new()).GetObjectProcess('CSI.ETABS.API.ETABSObject',$ProcessId).SapModel
$directory=Split-Path -Parent $ExchangePath
$edb=Join-Path $directory 'reconstruido.edb'
if([IO.Path]::ChangeExtension($sap.GetModelFilename($true),'.edb') -ine $edb){throw 'La reconstrucción no está abierta.'}
Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) SteelUnits
$assignments=Get-Content -LiteralPath (Join-Path $directory 'frames.json') -Raw|ConvertFrom-Json
$null=@(Restore-NexoFrameAssignments $sap $assignments)
. (Join-Path $PSScriptRoot 'steel-member-checks.ps1')
$setup=Initialize-NexoSteelCheck $sap $assignments
$cases=$setup.gravityCases
if($DirectStability){
 foreach($script in 'spectral-run','nec-design-run','nec-ax','semirigid-import-mass','semirigid-stability','steel-direct-stability'){
  . (Join-Path $PSScriptRoot "$script.ps1")
 }
 $weight=Get-NexoDirectTributaryWeight $sap $setup $edb
 $stiffness=Set-NexoDirectStiffness $sap $setup
 Set-NexoDirectMesh $sap $setup
 $direct=Add-NexoDirectGravityCases $sap $weight
 $direct.stiffness=$stiffness
 $combos=@($direct.combinations)
 $cases+=@($combos.case)
}else{$combos=@(Add-NexoSteelCombinations $sap $setup)}
Select-NexoSteelStrength $sap $combos
Invoke-NexoSteelAnalysis $sap $edb $cases
if($DirectStability){Check ($sap.Results.Setup.SetOptionNLStatic(3)) SteelFinalStep}
$result=Read-NexoSteelCheck $sap $setup $combos -CaptureAnalysisMesh:$DirectStability
if($DirectStability){$result.stability=Read-NexoDirectStability $sap $direct $result $setup}
Check ($sap.File.Save($edb)) SaveSteelCheck
$result.analysis=if($DirectStability){'direct_second_order_gravity'}else{'first_order'}
$result | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $directory 'steel-results.json') -Encoding utf8
