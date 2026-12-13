param([Parameter(Mandatory)][guid]$JobId,[string]$EtabsPath='C:\Program Files\Computers and Structures\ETABS 23\ETABS.exe')
& (Join-Path $PSScriptRoot '../connectors/etabs/steel-static-review.ps1') -JobId $JobId -EtabsPath $EtabsPath
