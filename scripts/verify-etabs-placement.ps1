<# Ensayo nativo aislado de inserción. Solo inicia una sesión nueva si ETABS está cerrado. #>
param(
 [Parameter(Mandatory)][string]$OutputDirectory,
 [string]$EtabsPath='C:\Program Files\Computers and Structures\ETABS 23\ETABS.exe',
 [int]$EmptyProcessId=0
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
function Check([int]$Code,[string]$Operation){if($Code -ne 0){throw "$Operation devolvió $Code"}}
$out=[IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Path $out | Out-Null
$report=[ordered]@{status='started';engine=(Get-Item -LiteralPath $EtabsPath).VersionInfo.FileVersion;phase='preflight';checks=@();rows=@()}
$checks=[Collections.Generic.List[object]]::new()
$rows=[Collections.Generic.List[object]]::new()
function Near($Name,[double]$Actual,[double]$Expected,[double]$Tolerance){
 $pass=[double]::IsFinite($Actual) -and [Math]::Abs($Actual-$Expected) -le $Tolerance
 $checks.Add(@{name=$Name;actual=$Actual;expected=$Expected;tolerance=$Tolerance;pass=$pass})
}
function Read-Insertion($Frame,$Cardinal,$Offset){
 $cp=0;$mirror=$false;$transform=$false;$system=''
 [double[]]$first=@();[double[]]$last=@()
 Check ($sap.FrameObj.GetInsertionPoint($Frame,[ref]$cp,[ref]$mirror,[ref]$transform,[ref]$first,[ref]$last,[ref]$system)) 'GetInsertionPoint'
 Near "$Frame cardinal" $cp $Cardinal 0
 Near "$Frame transformación" ([int]$transform) 1 0
 Near "$Frame espejo" ([int]$mirror) 0 0
 if($first.Count -ne 3 -or $last.Count -ne 3 -or $system -ne 'Global'){throw "Lectura de offsets inesperada: $system"}
 for($i=0;$i -lt 3;$i++){Near "$Frame I $i" $first[$i] $Offset[$i] 1e-8;Near "$Frame J $i" $last[$i] $Offset[$i] 1e-8}
}
function Read-Response($Row){
 $count=0;[string[]]$obj=@();[string[]]$elm=@();[string[]]$cases=@();[string[]]$step=@();[double[]]$num=@()
 [double[]]$ux=@();[double[]]$uy=@();[double[]]$uz=@();[double[]]$rx=@();[double[]]$ry=@();[double[]]$rz=@()
 Check ($sap.Results.JointDispl($Row.tip,[ETABSv1.eItemTypeElm]::ObjectElm,[ref]$count,[ref]$obj,[ref]$elm,[ref]$cases,[ref]$step,[ref]$num,[ref]$ux,[ref]$uy,[ref]$uz,[ref]$rx,[ref]$ry,[ref]$rz)) 'JointDispl'
 if($count -ne 1 -or $cases[0] -ne 'NEXO_AXIAL'){throw 'Respuesta nodal no unívoca.'}
 # F está aplicada en el nodo nominal. Momento respecto al centroide = -F*z.
 $expectedRy=-10*$Row.centroidZ*4/(200000000*0.2*[Math]::Pow(0.3,3)/12)
 Near "$($Row.name) giro Y (rad)" $ry[0] $expectedRy 1e-8
 Near "$($Row.name) giro X (rad)" $rx[0] 0 1e-8
 Near "$($Row.name) giro Z (rad)" $rz[0] 0 1e-8
 $rowRy=$ry[0]
 Check ($sap.Results.JointReact($Row.base,[ETABSv1.eItemTypeElm]::ObjectElm,[ref]$count,[ref]$obj,[ref]$elm,[ref]$cases,[ref]$step,[ref]$num,[ref]$ux,[ref]$uy,[ref]$uz,[ref]$rx,[ref]$ry,[ref]$rz)) 'JointReact'
 if($count -ne 1 -or $cases[0] -ne 'NEXO_AXIAL'){throw 'Reacción nodal no unívoca.'}
 $reaction=@($ux[0],$uy[0],$uz[0],$rx[0],$ry[0],$rz[0]);$expected=@(-10,0,0,0,0,0)
 for($i=0;$i -lt 6;$i++){Near "$($Row.name) reacción $i" $reaction[$i] $expected[$i] 1e-6}
 $rows.Add(@{name=$Row.name;centroidZ=$Row.centroidZ;rotationY=$rowRy;expectedRotationY=$expectedRy;reaction=$reaction})
}
try{
 $instances=@(Get-Process ETABS -ErrorAction SilentlyContinue)
 if(($EmptyProcessId -eq 0 -and $instances.Count) -or ($EmptyProcessId -ne 0 -and ($instances.Count -ne 1 -or $instances[0].Id -ne $EmptyProcessId -or $instances[0].Path -ne $EtabsPath))){
  throw 'Se requiere una sola sesión nueva o una sesión vacía seleccionada explícitamente.'
 }
 Add-Type -Path (Join-Path (Split-Path -Parent $EtabsPath) 'ETABSv1.dll')
 $helper=[ETABSv1.cHelper][ETABSv1.Helper]::new()
 . (Join-Path $PSScriptRoot '../connectors/etabs/startup.ps1')
 $report.phase='starting_etabs'
 $process=if($EmptyProcessId){$instances[0]}else{Start-Process -FilePath $EtabsPath -WorkingDirectory (Split-Path -Parent $EtabsPath) -WindowStyle Normal -PassThru}
 $report.processId=$process.Id
 $ready=Wait-NexoEtabs $process $helper $EtabsPath 120 {param($phase,$id) [IO.File]::WriteAllText((Join-Path $out 'progress.txt'),"$phase $id")}
 $sap=$ready.api.SapModel
 $filename=$sap.GetModelFilename($true)
 if($filename -and $filename -ne '(Untitled)'){throw 'ETABS abrió un archivo existente.'}
 foreach($objects in @($sap.PointObj,$sap.FrameObj,$sap.AreaObj,$sap.LinkObj)){
  $count=0;[string[]]$names=@()
  Check ($objects.GetNameList([ref]$count,[ref]$names)) 'Preflight.GetNameList'
  if($count){throw 'ETABS abrió un modelo con objetos.'}
 }
 $report.phase='initializing'
 Check ($sap.InitializeNewModel([ETABSv1.eUnits]::kN_m_C)) 'InitializeNewModel'
 Check ($sap.File.NewBlank()) 'NewBlank'
 Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) 'SetPresentUnits'
 [string[]]$story=@('NEXO_NIVEL');[double[]]$height=@(3);[bool[]]$master=@($true);[string[]]$similar=@('');[bool[]]$splice=@($false);[double[]]$spliceHt=@(0);[int[]]$color=@(-1)
 Check ($sap.Story.SetStories_2(0.0,1,[ref]$story,[ref]$height,[ref]$master,[ref]$similar,[ref]$splice,[ref]$spliceHt,[ref]$color)) 'SetStories_2'
 Check ($sap.PropMaterial.SetMaterial('NEXO_STEEL',[ETABSv1.eMatType]::Steel,-1,'','')) 'SetMaterial'
 Check ($sap.PropMaterial.SetMPIsotropic('NEXO_STEEL',200000000,.3,0,0)) 'SetMPIsotropic'
 Check ($sap.PropFrame.SetRectangle('NEXO_RECT','NEXO_STEEL',.3,.2,-1,'','')) 'SetRectangle'
 Check ($sap.LoadPatterns.Add('NEXO_FORCE',[ETABSv1.eLoadPatternType]::Other,0,$false)) 'LoadPatterns.Add'
 $caseApi=$sap.LoadCases.StaticLinear
 Check ($caseApi.SetCase('NEXO_AXIAL')) 'SetCase'
 Check ($caseApi.SetInitialCase('NEXO_AXIAL','')) 'SetInitialCase'
 [string[]]$types=@('Load');[string[]]$patterns=@('NEXO_FORCE');[double[]]$factors=@(1)
 Check ($caseApi.SetLoads('NEXO_AXIAL',1,[ref]$types,[ref]$patterns,[ref]$factors)) 'SetLoads'
 $spec=@(
  @{name='Centro';cardinal=10;offsetZ=0;centroidZ=0},
  @{name='Superior';cardinal=8;offsetZ=0;centroidZ=-.15},
  @{name='Inferior';cardinal=2;offsetZ=0;centroidZ=.15},
  @{name='Desplazado';cardinal=10;offsetZ=.1;centroidZ=.1}
 )
 for($i=0;$i -lt $spec.Count;$i++){
  $row=$spec[$i];$y=3*$i;$base='';$tip='';$frame=''
  Check ($sap.PointObj.AddCartesian(0,$y,3,[ref]$base,"NX_I_$i",'Global',$false,0)) 'AddCartesian I'
  Check ($sap.PointObj.AddCartesian(4,$y,3,[ref]$tip,"NX_J_$i",'Global',$false,0)) 'AddCartesian J'
  [bool[]]$fixed=@($true,$true,$true,$true,$true,$true)
  Check ($sap.PointObj.SetRestraint($base,[ref]$fixed,[ETABSv1.eItemType]::Objects)) 'SetRestraint'
  [bool[]]$free=@($false,$false,$false,$false,$false,$false)
  Check ($sap.PointObj.SetRestraint($tip,[ref]$free,[ETABSv1.eItemType]::Objects)) 'SetRestraint J'
  [bool[]]$readFree=@()
  Check ($sap.PointObj.GetRestraint($tip,[ref]$readFree)) 'GetRestraint J'
  if($readFree.Count -ne 6 -or $readFree -contains $true){throw 'El extremo cargado no quedó libre.'}
  Check ($sap.FrameObj.AddByPoint($base,$tip,[ref]$frame,'NEXO_RECT',("NX_"+$row.name))) 'AddByPoint'
  [double[]]$first=@(0,0,$row.offsetZ);[double[]]$last=@(0,0,$row.offsetZ)
  Check ($sap.FrameObj.SetInsertionPoint($frame,$row.cardinal,$false,$true,[ref]$first,[ref]$last,'Global',[ETABSv1.eItemType]::Objects)) 'SetInsertionPoint'
  Check ($sap.FrameObj.SetEndLengthOffset($frame,$false,0.0,0.0,0.0,[ETABSv1.eItemType]::Objects)) 'SetEndLengthOffset'
  Read-Insertion $frame $row.cardinal @(0,0,$row.offsetZ)
  [double[]]$force=@(10,0,0,0,0,0)
  Check ($sap.PointObj.SetLoadForce($tip,'NEXO_FORCE',[ref]$force,$false,'Global',[ETABSv1.eItemType]::Objects)) 'SetLoadForce'
  $row.base=$base;$row.tip=$tip;$row.frame=$frame
 }
 $report.phase='analysis'
 $file=Join-Path $out 'insercion.edb'
 Check ($sap.File.Save($file)) 'Save'
 Check ($sap.Analyze.SetRunCaseFlag('',$false,$true)) 'DisableAllCases'
 Check ($sap.Analyze.SetRunCaseFlag('NEXO_AXIAL',$true,$false)) 'SelectCase'
 Check ($sap.Analyze.RunAnalysis()) 'RunAnalysis'
 $count=0;[string[]]$cases=@();[int[]]$status=@()
 Check ($sap.Analyze.GetCaseStatus([ref]$count,[ref]$cases,[ref]$status)) 'GetCaseStatus'
 $index=[Array]::IndexOf($cases,'NEXO_AXIAL')
 if($index -lt 0 -or $status[$index] -ne 4){throw 'El caso axial no terminó.'}
 Check ($sap.Results.Setup.DeselectAllCasesAndCombosForOutput()) 'DeselectOutput'
 Check ($sap.Results.Setup.SetCaseSelectedForOutput('NEXO_AXIAL',$true)) 'SelectOutput'
 foreach($row in $spec){Read-Response $row}
 $report.phase='reopening'
 Check ($sap.File.Save($file)) 'SaveAfterAnalysis'
 Check ($sap.File.OpenFile($file)) 'Reopen'
 Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) 'UnitsAfterReopen'
 foreach($row in $spec){Read-Insertion $row.frame $row.cardinal @(0,0,$row.offsetZ)}
 $report.artifactSha256=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
 $report.phase='finished'
 $report.status=if(@($checks.ToArray() | Where-Object {!$_.pass}).Count){'mismatch'}else{'passed'}
}catch{
 $report.status='failed'
 $report.error=$_.Exception.Message
}finally{
 $report.checks=$checks.ToArray();$report.rows=$rows.ToArray()
 $report | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $out 'report.json') -Encoding utf8
}
[pscustomobject]$report | Select-Object status,phase,error,rows | ConvertTo-Json -Depth 6
if($report.status -ne 'passed'){exit 1}
