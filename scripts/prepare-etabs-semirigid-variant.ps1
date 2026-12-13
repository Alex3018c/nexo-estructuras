param(
 [Parameter(Mandatory)][int]$ProcessId,
 [Parameter(Mandatory)][string]$Template,
 [Parameter(Mandatory)][string]$OutputDirectory,
 [Parameter(Mandatory)][string]$CompletedTrial,
 [string]$EtabsPath='C:\Program Files\Computers and Structures\ETABS 23\ETABS.exe'
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
function Check([int]$code,[string]$operation){if($code){throw "${operation}: código $code."}}
$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../results-local/etabs/native-tests'))+[IO.Path]::DirectorySeparatorChar
$out=[IO.Path]::GetFullPath($OutputDirectory)
$source=[IO.Path]::GetFullPath($Template)
if(!$out.StartsWith($root,[StringComparison]::OrdinalIgnoreCase) -or !$source.StartsWith($root,[StringComparison]::OrdinalIgnoreCase) -or
   [IO.Path]::GetFileName($out) -notmatch '^semi-import-[a-z0-9-]+$' -or (Test-Path -LiteralPath $out)){
 throw 'Usa una plantilla de ensayo y una carpeta nueva de ensayos semirrígidos.'
}
$running=@(Get-Process ETABS -ErrorAction SilentlyContinue)
if($running.Count -ne 1 -or $running[0].Id -ne $ProcessId -or $running[0].Path -ine $EtabsPath){throw 'Se requiere una sola instancia en ETABS.'}
Add-Type -Path (Join-Path (Split-Path -Parent $EtabsPath) 'ETABSv1.dll')
$sap=([ETABSv1.cHelper][ETABSv1.Helper]::new()).GetObjectProcess('CSI.ETABS.API.ETABSObject',$ProcessId).SapModel
$completed=[IO.Path]::GetFullPath($CompletedTrial)
$run=[IO.Path]::GetFileName($completed)
$active=$sap.GetModelFilename($true)
if(!$completed.StartsWith($root,[StringComparison]::OrdinalIgnoreCase) -or $run -notmatch '^ax-[a-f0-9-]{36}$' -or
   $active -ine (Join-Path $completed 'reconstruido.EDB') -or !$sap.GetModelIsLocked() -or !(Test-Path -LiteralPath $active -PathType Leaf)){
 throw 'ETABS debe tener abierto el EDB guardado y bloqueado del cotejo terminado.'
}
$report=Get-Content -LiteralPath (Join-Path $completed 'comparison.json') -Raw | ConvertFrom-Json
if($report.id -ne $run.Substring(3) -or $report.checks.drift -lt 1){throw 'Todavía falta el informe del cotejo activo.'}

# The test fixture extends the two-story pilot and gives the wings different spans.
$storyCount=0;$lineCount=0;$areaCount=0
$lines=foreach($raw in (Get-Content -LiteralPath $source)){
 if($raw -match '^\s*STORY "Story2"\s+HEIGHT 4000 MASTERSTORY "Yes"'){
  $storyCount++
  '  STORY "Story3" HEIGHT 3200 MASTERSTORY "Yes"'
  '  STORY "Story2" HEIGHT 3700 MASTERSTORY "Yes"'
 }elseif($raw -match '^\s*STORY "Story1"\s+HEIGHT 4000'){
  '  STORY "Story1" HEIGHT 4200 SIMILARTO "Story2"'
 }elseif($raw -match '^\s*(LINEASSIGN|AREAASSIGN)\s+"[^"]+"\s+"Story2"'){
  if($Matches[1] -eq 'LINEASSIGN'){$lineCount++}else{$areaCount++}
  $raw
  $raw.Replace('"Story2"','"Story3"')
 }elseif($raw -match '^(\s*POINT "[^"]+"\s+)(\d+)\s+(\d+)\s*$'){
  $p=$Matches[1];$x=[int]$Matches[2];$y=[int]$Matches[3]
  $newX=if($x -le 10000){[int]($x*.9)}else{$x-2000}
  "$p$newX $([int]($y*.96))"
 }elseif($raw -match '^(\s*GRID "[^"]+"\s+LABEL "[^"]+"\s+DIR ")([XY])("\s+COORD )(\d+)(.*)$'){
  $p=$Matches[1];$axis=$Matches[2];$sep=$Matches[3];$v=[int]$Matches[4];$end=$Matches[5]
  $newCoord=if($axis -eq 'Y'){[int]($v*.96)}elseif($v -le 10000){[int]($v*.9)}else{$v-2000}
  "$p$axis$sep$newCoord$end"
 }else{$raw}
}
if($storyCount -ne 1 -or $lineCount -ne 55 -or $areaCount -ne 2){throw 'La plantilla no coincide con el piloto de dos pisos.'}
New-Item -ItemType Directory -Path $out|Out-Null
$exchange=Join-Path $out 'modelo-base.e2k'
$lines|Set-Content -LiteralPath $exchange -Encoding utf8
Check ($sap.InitializeNewModel([ETABSv1.eUnits]::kN_m_C)) InitializeVariant
Check ($sap.File.ImportFile($exchange,[ETABSv1.eFileTypeIO]::TextFile,0)) ImportVariant
$file=Join-Path $out 'origen.edb'
Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) SetVariantUnits
. (Join-Path $PSScriptRoot '../connectors/etabs/object-labels.ps1')
$labels=Read-NexoObjectLabels $sap
if($labels.frames.Count -ne 165 -or $labels.areas.Count -ne 6){throw 'ETABS no conservó las 165 barras y los seis paños del ensayo.'}
Check ($sap.File.Save($file)) SaveVariant
$labels|ConvertTo-Json -Depth 8|Set-Content -LiteralPath (Join-Path $out 'labels.json') -Encoding utf8
$file
