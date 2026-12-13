<# Ensayo de lectura: cambia solo unidades de presentación y siempre las restaura.
No crea/abre/guarda modelos, no modifica objetos ni ejecuta análisis.
#>
param([Parameter(Mandatory)][int]$ProcessId,[string]$EtabsPath='C:\Program Files\Computers and Structures\ETABS 23\ETABS.exe',[Parameter(Mandatory)][string]$OutputDirectory)
$ErrorActionPreference='Stop';Set-StrictMode -Version Latest
function Check([int]$Code,[string]$Operation){if($Code -ne 0){throw "$Operation : $Code"}}
$running=@(Get-Process ETABS -ErrorAction SilentlyContinue);if($running.Count -ne 1 -or $running[0].Id -ne $ProcessId -or $running[0].Path -ine $EtabsPath){throw 'Se requiere la única sesión configurada.'}
if(Test-Path -LiteralPath $OutputDirectory){throw 'La salida debe ser nueva.'};New-Item -ItemType Directory -Path $OutputDirectory | Out-Null
Add-Type -Path (Join-Path (Split-Path -Parent $EtabsPath) 'ETABSv1.dll');$helper=[ETABSv1.cHelper][ETABSv1.Helper]::new();$sap=$helper.GetObjectProcess('CSI.ETABS.API.ETABSObject',$ProcessId).SapModel
$units=$sap.GetPresentUnits();$filename=$sap.GetModelFilename($true);$locked=$sap.GetModelIsLocked()
$files=@($filename,[IO.Path]::ChangeExtension($filename,'.edb') | Select-Object -Unique | Where-Object {Test-Path -LiteralPath $_ -PathType Leaf});$hashes=@{}
foreach($file in $files){$hashes[$file]=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash}
try{
 Check ($sap.SetPresentUnits([ETABSv1.eUnits]::Ton_m_C)) 'SetTestUnits'
 & pwsh.exe -NoProfile -NonInteractive -File (Join-Path $PSScriptRoot '../connectors/etabs/bridge.ps1') -Action Import -ProcessId $ProcessId -EtabsPath $EtabsPath -OutputDirectory (Join-Path $OutputDirectory 'read') | Out-Null
 if($LASTEXITCODE -ne 0){throw 'Falló la lectura con unidades alternativas.'}
 $snapshot=Get-Content -LiteralPath (Join-Path $OutputDirectory 'read/snapshot.json') -Raw | ConvertFrom-Json
 if($snapshot.units -ne 'kN_m_C' -or $snapshot.source.originalUnits -ne 'Ton_m_C' -or !$snapshot.source.unitsRestored -or $sap.GetPresentUnits() -ne [ETABSv1.eUnits]::Ton_m_C){throw 'No se normalizaron/restauraron las unidades.'}
 if($sap.GetModelFilename($true) -cne $filename -or $sap.GetModelIsLocked() -ne $locked){throw 'La sesión cambió durante la lectura.'}
 foreach($file in $files){if((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -cne $hashes[$file]){throw 'Cambió un archivo del modelo durante la lectura.'}}
 $evidence=[ordered]@{status='passed';processId=$ProcessId;capturedAt=[DateTime]::UtcNow.ToString('o');normalizedUnits=$snapshot.units;testedDisplayUnits='Ton_m_C';restoredDuringRead=$true;modelFilenameUnchanged=$true;lockStateUnchanged=$true;modelFilesUnchanged=$files.Count;originalUnits=$units.ToString()}
}finally{Check ($sap.SetPresentUnits($units)) 'RestoreOriginalUnits'}
$evidence.originalUnitsRestored=($sap.GetPresentUnits() -eq $units)
if(!$evidence.originalUnitsRestored){throw 'No se restauró la presentación original.'}
$evidence | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $OutputDirectory 'evidence.json') -Encoding utf8
$evidence | ConvertTo-Json
