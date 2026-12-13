param([Parameter(Mandatory)][string]$OutputDirectory,[string]$EtabsPath='C:\Program Files\Computers and Structures\ETABS 23\ETABS.exe')
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
if(Get-Process ETABS -ErrorAction SilentlyContinue){throw 'Cierra ETABS antes de iniciar este ensayo de sesión única.'}
$out=[IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Path $out | Out-Null
Add-Type -Path (Join-Path (Split-Path -Parent $EtabsPath) 'ETABSv1.dll')
$bridge=Join-Path $PSScriptRoot '../connectors/etabs'
. (Join-Path $bridge 'startup.ps1')
. (Join-Path $bridge 'static-state.ps1')
function Check([int]$Code,[string]$Operation){if($Code){throw "$Operation devolvió $Code"}}
function Same($Field,$Actual,$Expected){if($Actual -cne $Expected){throw "No coincide $Field"}}
function Near($Field,[double]$Actual,[double]$Expected,[double]$Tolerance=1e-7){if(![double]::IsFinite($Actual) -or [Math]::Abs($Actual-$Expected) -gt $Tolerance){throw "No coincide $Field : $Actual / $Expected"}}

$process=Start-Process -FilePath $EtabsPath -WorkingDirectory (Split-Path -Parent $EtabsPath) -WindowStyle Normal -PassThru
$helper=[ETABSv1.cHelper][ETABSv1.Helper]::new()
$api=(Wait-NexoEtabs $process $helper $EtabsPath 90 {param($phase,$id) Write-Host "$phase $id"}).api
try{
 $sap=$api.SapModel
 $filename=$sap.GetModelFilename($true)
 if($filename -and $filename -ne '(Untitled)'){throw 'La sesión nueva abrió otro EDB.'}
 foreach($objects in @($sap.PointObj,$sap.FrameObj,$sap.AreaObj,$sap.LinkObj)){$n=0;[string[]]$names=@();Check ($objects.GetNameList([ref]$n,[ref]$names)) 'Preflight';if($n){throw 'La sesión nueva contiene un modelo.'}}
 Check ($sap.InitializeNewModel([ETABSv1.eUnits]::kN_m_C)) 'Initialize'
 Check ($sap.File.NewBlank()) 'NewBlank'
 Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) 'SetUnits'
 [string[]]$stories=@('PISO');[double[]]$height=@(3);[bool[]]$master=@($true);[string[]]$similar=@('');[bool[]]$splice=@($false);[double[]]$spliceHt=@(0);[int[]]$color=@(-1)
 Check ($sap.Story.SetStories_2(0,1,[ref]$stories,[ref]$height,[ref]$master,[ref]$similar,[ref]$splice,[ref]$spliceHt,[ref]$color)) 'SetStories'
 Check ($sap.PropMaterial.SetMaterial('AceroPortal',[ETABSv1.eMatType]::Steel,-1,'Ensayo externo','')) 'SetMaterial'
 Check ($sap.PropMaterial.SetMPIsotropic('AceroPortal',200e6,.3,.000012,0.0)) 'SetElastic'
 Check ($sap.PropMaterial.SetWeightAndMass('AceroPortal',1,0,0.0)) 'SetWeight'
 Check ($sap.PropFrame.SetRectangle('R300','AceroPortal',.3,.2,-1,'Ensayo externo','')) 'SetRectangle'
 $points=@(@{id='A';x=0;z=0},@{id='B';x=4;z=0},@{id='C';x=0;z=3},@{id='D';x=4;z=3})
 $pointNames=@{};$frameNames=@{}
 foreach($point in $points){
  $name='';Check ($sap.PointObj.AddCartesian($point.x,0,$point.z,[ref]$name,$point.id,'Global',$false,0)) 'AddPoint';$pointNames[$point.id]=$name
  [bool[]]$r=switch($point.id){'A'{@($true,$true,$true,$true,$true,$true)}'B'{@($false,$true,$true,$true,$true,$true)}default{@($false,$false,$false,$false,$false,$false)}}
  Check ($sap.PointObj.SetRestraint($name,[ref]$r,[ETABSv1.eItemType]::Objects)) 'SetRestraint'
 }
 [double[]]$k=@(2000,0,0,0,0,0)
 Check ($sap.PointObj.SetSpring($pointNames.B,[ref]$k,[ETABSv1.eItemType]::Objects,$false,$true)) 'SetSpring'
 $frames=@(@{id='COL_I';start='A';end='C'},@{id='COL_D';start='B';end='D'},@{id='VIGA';start='C';end='D'})
 foreach($frame in $frames){
  $name='';Check ($sap.FrameObj.AddByPoint($pointNames[$frame.start],$pointNames[$frame.end],[ref]$name,'R300',$frame.id)) 'AddFrame';$frameNames[$frame.id]=$name
  Check ($sap.FrameObj.SetEndLengthOffset($name,$false,0,0,0,[ETABSv1.eItemType]::Objects)) 'SetOffsets'
  Check ($sap.FrameObj.SetOutputStations($name,2,0,5,$false,$false,[ETABSv1.eItemType]::Objects)) 'SetStations'
 }
 Check ($sap.LoadPatterns.SetSelfWTMultiplier('DEAD',0)) 'DisableDefaultWeight'
 Check ($sap.LoadCases.Delete('DEAD')) 'RemoveDefaultCase'
 Check ($sap.LoadPatterns.Add('Empuje',[ETABSv1.eLoadPatternType]::Other,0,$false)) 'AddPattern'
 [double[]]$force=@(12,0,0,0,0,0)
 Check ($sap.PointObj.SetLoadForce($pointNames.D,'Empuje',[ref]$force,$false,'Global',[ETABSv1.eItemType]::Objects)) 'AssignForce'
 # Prefijos del lector de resultados; la geometría y acciones se construyen aquí con CSI.
 Check ($sap.LoadCases.StaticLinear.SetCase('NX_C_L')) 'SetCase'
 Check ($sap.LoadCases.StaticLinear.SetInitialCase('NX_C_L','')) 'SetInitialCase'
 [string[]]$type=@('Load');[string[]]$load=@('Empuje');[double[]]$factor=@(1)
 Check ($sap.LoadCases.StaticLinear.SetLoads('NX_C_L',1,[ref]$type,[ref]$load,[ref]$factor)) 'SetLoads'
 Check ($sap.RespCombo.Add('NX_B_S',0)) 'AddCombo'
 $caseType=[ETABSv1.eCNameType]::LoadCase
 Check ($sap.RespCombo.SetCaseList('NX_B_S',[ref]$caseType,'NX_C_L',1.5)) 'SetCombo'
 $modelFile=Join-Path $out 'portico-externo.edb'
 Check ($sap.File.Save($modelFile)) 'Save'
 Check ($sap.Analyze.SetRunCaseFlag('',$false,$true)) 'DisableCases'
 Check ($sap.Analyze.SetRunCaseFlag('NX_C_L',$true,$false)) 'SelectCase'
 Check ($sap.Analyze.RunAnalysis()) 'Run'
 $n=0;[string[]]$caseNames=@();[int[]]$caseStatuses=@();Check ($sap.Analyze.GetCaseStatus([ref]$n,[ref]$caseNames,[ref]$caseStatuses)) 'CaseStatus'
 $plan=@{nodes=$points;elements=$frames};$report=@{};$hasSolidSlabs=$false;$nlReadback=@()
 $static=[pscustomobject]@{outputRequests=@([pscustomobject]@{id='L';kind='case';expectedForce=@(12,0,0);expectedMoment=@(0,36,0)},[pscustomobject]@{id='S';kind='combination';expectedForce=@(18,0,0);expectedMoment=@(0,54,0)});combinations=@([pscustomobject]@{id='S';terms=@([pscustomobject]@{case='L';factor=1.5})})}
 . (Join-Path $bridge 'static-results.ps1')
 $report.pointNames=$pointNames;$report.frameNames=$frameNames
 $report.modelSha256=(Get-FileHash -LiteralPath $modelFile).Hash.ToLowerInvariant()
 $report | ConvertTo-Json -Depth 9 | Set-Content -LiteralPath (Join-Path $out 'baseline.json') -Encoding utf8
 & pwsh -NoProfile -File (Join-Path $bridge 'bridge.ps1') -Action Import -ProcessId $process.Id -EtabsPath $EtabsPath -OutputDirectory (Join-Path $out 'capture')
 if($LASTEXITCODE){throw 'La captura del modelo externo falló.'}
}finally{Check ($api.ApplicationExit($false)) 'CloseExternalSession'}
