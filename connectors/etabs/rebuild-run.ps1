param(
 [Parameter(Mandatory)][int]$ProcessId,
 [Parameter(Mandatory)][string]$EtabsPath,
 [Parameter(Mandatory)][string]$TrialRoot,
 [Parameter(Mandatory)][string]$ExchangePath,
 [switch]$SaveOnly
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
function Check([int]$Code,[string]$Operation){if($Code -ne 0){throw "${Operation}: código $Code."}}
$root=[IO.Path]::GetFullPath($TrialRoot)+[IO.Path]::DirectorySeparatorChar
$exchange=[IO.Path]::GetFullPath($ExchangePath)
if(!$exchange.StartsWith($root,[StringComparison]::OrdinalIgnoreCase) -or [IO.Path]::GetFileName($exchange) -ne 'modelo.e2k'){throw 'El archivo de reconstrucción no pertenece a un ensayo de Nexo.'}
$folder=Split-Path -Parent $exchange
$output=Join-Path $folder 'reconstruido.edb'
if(Test-Path -LiteralPath $output){throw 'Ya existe un EDB reconstruido.'}
$running=@(Get-Process ETABS -ErrorAction SilentlyContinue)
if($running.Count -ne 1 -or $running[0].Id -ne $ProcessId -or $running[0].Path -ine $EtabsPath){throw 'Se requiere una única sesión ETABS de ensayo.'}
Add-Type -Path (Join-Path (Split-Path -Parent $EtabsPath) 'ETABSv1.dll')
$helper=[ETABSv1.cHelper][ETABSv1.Helper]::new()
$api=$helper.GetObjectProcess('CSI.ETABS.API.ETABSObject',$ProcessId)
$sap=$api.SapModel
$current=$sap.GetModelFilename($true)
if(!$current -or !$current.StartsWith($root,[StringComparison]::OrdinalIgnoreCase)){throw 'Se conserva la sesión abierta. La reconstrucción necesita una copia de ensayo en ETABS.'}
$previous=[IO.Path]::ChangeExtension($current,'.edb')
if(!(Test-Path -LiteralPath $previous -PathType Leaf)){throw 'La copia de ensayo anterior no está guardada.'}
try{
 Check ($sap.InitializeNewModel([ETABSv1.eUnits]::kN_m_C)) InitializeRebuild
 Check ($sap.File.ImportFile($exchange,[ETABSv1.eFileTypeIO]::TextFile,0)) ImportRebuiltModel
 $frameCount=0;[string[]]$frameNames=@()
 Check ($sap.FrameObj.GetNameList([ref]$frameCount,[ref]$frameNames)) CountRebuiltFrames
 if($frameCount -eq 0){throw 'ETABS no incorporó barras del intercambio. Se detuvo antes del análisis.'}
 $assignmentFile=Join-Path $folder 'assignments.json'
 if(Test-Path -LiteralPath $assignmentFile){
  . (Join-Path $PSScriptRoot 'rebuild-assignments.ps1')
  $settings=Get-Content -LiteralPath $assignmentFile -Raw | ConvertFrom-Json
  Restore-RebuildAssignments $sap $settings | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $folder 'assignment-readback.json') -Encoding utf8
 }
 Check ($sap.File.Save($output)) SaveNewEdb
}catch{
 $failure=$_
 $active=$sap.GetModelFilename($true)
 if(!$active -or $active -eq '(Untitled)'){Check ($sap.File.OpenFile($previous)) RestoreSavedTestCopy}
 throw $failure
}
if($SaveOnly){return}
$hash=(Get-FileHash -LiteralPath $output).Hash
$completed=& (Join-Path $PSScriptRoot 'native-static.ps1') -ProcessId $ProcessId -ModelPath $output -EtabsPath $EtabsPath -InputHash $hash -OutputPath (Join-Path $folder 'results.json')
. (Join-Path $PSScriptRoot 'object-labels.ps1')
$units=$sap.GetPresentUnits()
try{
 Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) ReadLabelUnits
 Read-NexoObjectLabels $sap | ConvertTo-Json -Depth 8 -Compress | Set-Content -LiteralPath (Join-Path $folder 'labels.json') -Encoding utf8
}finally{Check ($sap.SetPresentUnits($units)) RestoreLabelUnits}
$completed
