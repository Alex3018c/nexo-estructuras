# Recalcula un EDB de ensayo abierto. Se usa una copia guardada por cada ejecución.
param(
 [Parameter(Mandatory)][int]$ProcessId,
 [Parameter(Mandatory)][string]$ModelPath,
 [Parameter(Mandatory)][string]$InputHash,
 [Parameter(Mandatory)][string]$OutputPath,
 [string]$EtabsPath='C:\Program Files\Computers and Structures\ETABS 23\ETABS.exe'
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
function Check([int]$Code,[string]$Operation){if($Code -ne 0){throw "${Operation}: código $Code."}}
function Names($Object,[switch]$Cases){
 $n=0;[string[]]$names=@()
 if($Cases){Check ($Object.GetNameList([ref]$n,[ref]$names,([Enum]::ToObject([ETABSv1.eLoadCaseType],0)))) CaseNames}
 else{Check ($Object.GetNameList([ref]$n,[ref]$names)) Names}
 return ,$names
}
function Read-Results([string]$Method,[string]$Case,[string[]]$Keys,[string[]]$Components,[object[]]$Arguments,[int[]]$NumberKeys){
 $count=0;$references=[Collections.Generic.List[object]]::new()
 foreach($value in $Arguments){$references.Add($value)}
 $references.Add([ref]$count)
 $keyValues=@(for($i=0;$i -lt $Keys.Length;$i++){
  if($NumberKeys -contains $i){[ref][double[]]@()}else{[ref][string[]]@()}
 })
 [string[]]$cases=@();[string[]]$steps=@();[double[]]$stepNumbers=@()
 foreach($ref in $keyValues){$references.Add($ref)}
 $references.Add([ref]$cases);$references.Add([ref]$steps);$references.Add([ref]$stepNumbers)
 $componentValues=@(for($i=0;$i -lt $Components.Length;$i++){[ref][double[]]@()})
 foreach($ref in $componentValues){$references.Add($ref)}
 $parameters=$references.ToArray()
 if($Method -eq 'BaseReact'){$gx=0.0;$gy=0.0;$gz=0.0;$parameters+=@([ref]$gx,[ref]$gy,[ref]$gz)}
 Check ($sap.Results.$Method.Invoke($parameters)) "$Method · $Case"
 if($count -lt 1 -or $cases.Count -ne $count -or $steps.Count -ne $count -or $stepNumbers.Count -ne $count){throw "${Method}: salida incompleta para $Case."}
 $rows=@(for($i=0;$i -lt $count;$i++){
  if($cases[$i] -cne $Case){throw "${Method}: salida de otro caso."}
  $key=@(foreach($column in $keyValues){$column.Value[$i]})+@($steps[$i],$stepNumbers[$i])
  $values=@(foreach($column in $componentValues){$column.Value[$i]})
  if($Method -eq 'BaseReact'){$values+=@($gx,$gy,$gz)}
  foreach($v in $values){if(![double]::IsFinite($v)){throw "${Method}: resultado no finito."}}
  [ordered]@{key=$key;values=$values}
 })
 return ,$rows
}
$ModelPath=[IO.Path]::GetFullPath($ModelPath)
if([IO.Path]::GetExtension($ModelPath) -ine '.edb' -or (Test-Path -LiteralPath $OutputPath)){throw 'Ruta de ensayo inválida o evidencia existente.'}
if((Get-FileHash -LiteralPath $ModelPath).Hash -ine $InputHash){throw 'El EDB de ensayo cambió.'}
$running=@(Get-Process ETABS -ErrorAction SilentlyContinue)
if($running.Count -ne 1 -or $running[0].Id -ne $ProcessId -or $running[0].Path -ine $EtabsPath){throw 'El ensayo requiere una sola instancia de la instalación configurada.'}
Add-Type -Path (Join-Path (Split-Path -Parent $EtabsPath) 'ETABSv1.dll')
$helper=[ETABSv1.cHelper][ETABSv1.Helper]::new()
$api=$helper.GetObjectProcess('CSI.ETABS.API.ETABSObject',$ProcessId)
$sap=$api.SapModel
$active=$sap.GetModelFilename($true)
if(!$active -or ![IO.Path]::IsPathRooted($active) -or [IO.Path]::ChangeExtension($active,'.edb') -ine $ModelPath){throw 'Deja abierta la copia de ensayo exacta en ETABS.'}
Check ($sap.File.OpenFile($ModelPath)) ReopenTestCopy
$units=$sap.GetPresentUnits()
try{
 Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) Units
 $caseNames=Names $sap.LoadCases -Cases
 $linear=@(foreach($name in $caseNames){
  $type=[ETABSv1.eLoadCaseType]::LinearStatic;$sub=0
  Check ($sap.LoadCases.GetTypeOAPI($name,[ref]$type,[ref]$sub)) GetCaseType
  if($type -eq [ETABSv1.eLoadCaseType]::LinearStatic){$name}
 })
 if(!$linear.Count){throw 'El EDB no contiene casos estáticos lineales.'}
 $combos=[Collections.Generic.List[string]]::new()
 foreach($name in (Names $sap.RespCombo)){
  $type=0;Check ($sap.RespCombo.GetTypeCombo($name,[ref]$type)) ComboType
  if($type -ne 0){continue}
  $n=0;[ETABSv1.eCNameType[]]$types=@();[string[]]$names=@();[double[]]$factors=@()
  Check ($sap.RespCombo.GetCaseList($name,[ref]$n,[ref]$types,[ref]$names,[ref]$factors)) ComboTerms
  if($n -gt 0 -and @($types | Where-Object {$_ -ne [ETABSv1.eCNameType]::LoadCase}).Count -eq 0 -and @($names | Where-Object {$_ -cnotin $linear}).Count -eq 0){$combos.Add($name)}
 }
 Check ($sap.Analyze.DeleteResults('', $true)) DeletePriorResults
 Check ($sap.Analyze.SetRunCaseFlag('', $false,$true)) DisableCases
 foreach($case in $linear){Check ($sap.Analyze.SetRunCaseFlag($case,$true,$false)) SelectStaticCase}
 Check ($sap.Analyze.RunAnalysis()) RunStatic
 $n=0;[string[]]$statusNames=@();[int[]]$status=@()
 Check ($sap.Analyze.GetCaseStatus([ref]$n,[ref]$statusNames,[ref]$status)) CaseStatus
 foreach($case in $linear){$index=[Array]::IndexOf($statusNames,$case);if($index -lt 0 -or $status[$index] -ne 4){throw "Caso sin terminar: $case."}}
 $shells=(Names $sap.AreaObj).Length
 $group=@('ALL',[ETABSv1.eItemTypeElm]::GroupElm)
 $outputs=[Collections.Generic.List[object]]::new()
 foreach($kind in @('case','combination')){
  $names=if($kind -eq 'case'){$linear}else{$combos.ToArray()}
  foreach($name in $names){
   Check ($sap.Results.Setup.DeselectAllCasesAndCombosForOutput()) DeselectOutput
   if($kind -eq 'case'){Check ($sap.Results.Setup.SetCaseSelectedForOutput($name,$true)) SelectCase}
   else{Check ($sap.Results.Setup.SetComboSelectedForOutput($name,$true)) SelectCombo}
   $row=[ordered]@{name=$name;kind=$kind;unavailable=[ordered]@{}}
   $tables=[ordered]@{
    base=@{method='BaseReact';keys=@();components=@('FX','FY','FZ','MX','MY','MZ');arguments=@();numberKeys=@()}
    joints=@{method='JointDispl';keys=@('Obj','Elm');components=@('U1','U2','U3','R1','R2','R3');arguments=$group;numberKeys=@()}
    frames=@{method='FrameForce';keys=@('Obj','ObjSta','Elm','ElmSta');components=@('P','V2','V3','T','M2','M3');arguments=$group;numberKeys=@(1,3)}
   }
   if($shells){$tables.shells=@{method='AreaForceShell';keys=@('Obj','Elm','PointElm');components=@('F11','F22','F12','FMax','FMin','FAngle','FVM','M11','M22','M12','MMax','MMin','MAngle','V13','V23','VMax','VAngle');arguments=$group;numberKeys=@()}}
   foreach($key in $tables.Keys){$table=$tables[$key];try{$row[$key]=Read-Results -Case $name @table}catch{$row.unavailable[$key]=$_.Exception.Message}}
   $outputs.Add($row)
  }
 }
 $log=[IO.Path]::ChangeExtension($ModelPath,'LOG')
 if(!(Test-Path -LiteralPath $log)){throw 'Falta el registro del solver de ETABS.'}
 $warnings=@(Select-String -LiteralPath $log -Pattern 'W\s*A\s*R\s*N\s*I\s*N\s*G|E\s*R\s*R\s*O\s*R\s*\*|IS UNSTABLE|ILL.CONDITIONED' | ForEach-Object {$_.Line.Trim()} | Select-Object -Unique)
 . (Join-Path $PSScriptRoot 'object-labels.ps1')
 $report=[ordered]@{format='nexo-native-static-run';version=1;sourceSha256=$InputHash.ToLowerInvariant();fileVersion=(Get-Item -LiteralPath $EtabsPath).VersionInfo.FileVersion;units='kN_m_C';skippedCases=@($caseNames | Where-Object {$_ -cnotin $linear});skippedCombinations=@((Names $sap.RespCombo) | Where-Object {$_ -cnotin $combos});warnings=$warnings;outputs=$outputs.ToArray();labels=(Read-NexoObjectLabels $sap)}
 $stream=[IO.File]::Open($OutputPath,[IO.FileMode]::CreateNew)
 try{$writer=[IO.StreamWriter]::new($stream);try{$writer.Write(($report | ConvertTo-Json -Depth 12 -Compress))}finally{$writer.Dispose()}}finally{$stream.Dispose()}
 [ordered]@{status='completed';outputs=$outputs.Count;warnings=$warnings.Count} | ConvertTo-Json -Compress
}finally{Check ($sap.SetPresentUnits($units)) RestoreUnits}
