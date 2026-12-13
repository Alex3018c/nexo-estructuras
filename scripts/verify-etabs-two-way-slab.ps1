<# Ensayo independiente de placa maciza. Crea una sola sesión y archivos nuevos. #>
param([Parameter(Mandatory)][string]$OutputDirectory,[string]$EtabsPath='C:\Program Files\Computers and Structures\ETABS 23\ETABS.exe')
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
function Check([int]$Code,[string]$Operation){if($Code -ne 0){throw "$Operation devolvió $Code"}}
$out=[IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Path $out | Out-Null
$report=[ordered]@{status='started';phase='startup';engine=(Get-Item $EtabsPath).VersionInfo.FileVersion}
try{
 if(Get-Process ETABS -ErrorAction SilentlyContinue){throw 'El ensayo requiere ETABS cerrado.'}
 Add-Type -Path (Join-Path (Split-Path -Parent $EtabsPath) 'ETABSv1.dll')
 . (Join-Path $PSScriptRoot '../connectors/etabs/startup.ps1')
 $helper=[ETABSv1.cHelper][ETABSv1.Helper]::new()
 $process=Start-Process -FilePath $EtabsPath -WorkingDirectory (Split-Path -Parent $EtabsPath) -WindowStyle Normal -PassThru
 $report.processId=$process.Id
 $ready=Wait-NexoEtabs $process $helper $EtabsPath 120 {param($phase,$id) [IO.File]::WriteAllText((Join-Path $out 'progress.txt'),"$phase $id")}
 $sap=$ready.api.SapModel
 $name=$sap.GetModelFilename($true)
 if($name -and $name -ne '(Untitled)'){throw 'La nueva sesión abrió un archivo.'}
 foreach($objects in @($sap.PointObj,$sap.FrameObj,$sap.AreaObj,$sap.LinkObj)){
  $count=0;[string[]]$names=@();Check ($objects.GetNameList([ref]$count,[ref]$names)) 'Preflight'
  if($count){throw 'La nueva sesión contiene objetos.'}
 }
 $report.phase='geometry'
 Check ($sap.InitializeNewModel([ETABSv1.eUnits]::kN_m_C)) 'Initialize'
 Check ($sap.File.NewBlank()) 'NewBlank'
 Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) 'Units'
 [string[]]$story=@('REF');[double[]]$height=@(3);[bool[]]$master=@($true);[string[]]$similar=@('');[bool[]]$splice=@($false);[double[]]$spliceHt=@(0);[int[]]$color=@(-1)
 Check ($sap.Story.SetStories_2(0.0,1,[ref]$story,[ref]$height,[ref]$master,[ref]$similar,[ref]$splice,[ref]$spliceHt,[ref]$color)) 'SetStories'
 $E=25000000.0;$nu=.2;$t=.12;$L=4.0;$q=5.0
 Check ($sap.PropMaterial.SetMaterial('NX_C',[ETABSv1.eMatType]::Concrete,-1,'','')) 'SetMaterial'
 Check ($sap.PropMaterial.SetMPIsotropic('NX_C',$E,$nu,0,0)) 'SetMPIsotropic'
 Check ($sap.PropArea.SetSlab('NX_PLATE',[ETABSv1.eSlabType]::Slab,[ETABSv1.eShellType]::ShellThin,'NX_C',$t,-1,'','')) 'SetSlab'
 Check ($sap.LoadPatterns.Add('NX_PRESS',[ETABSv1.eLoadPatternType]::Other,0,$false)) 'AddLoadPattern'
 $case='NX_PLATE_CASE'
 Check ($sap.LoadCases.StaticLinear.SetCase($case)) 'SetCase'
 Check ($sap.LoadCases.StaticLinear.SetInitialCase($case,'')) 'SetInitialCase'
 [string[]]$types=@('Load');[string[]]$patterns=@('NX_PRESS');[double[]]$factors=@(1)
 Check ($sap.LoadCases.StaticLinear.SetLoads($case,1,[ref]$types,[ref]$patterns,[ref]$factors)) 'SetLoads'
 $centers=@{}
 foreach($n in @(8,16)){
  $points=@{}
  for($i=0;$i -le $n;$i++){for($j=0;$j -le $n;$j++){
   $name='';Check ($sap.PointObj.AddCartesian($n+$i*$L/$n,$j*$L/$n,3,[ref]$name,"P_${n}_${i}_${j}",'Global',$false,0)) 'AddPoint'
   $points["$i,$j"]=$name
   $edge=$i -in @(0,$n) -or $j -in @(0,$n)
   [bool[]]$restraints=@($edge,$edge,$edge,$false,$false,$false)
   Check ($sap.PointObj.SetRestraint($name,[ref]$restraints,[ETABSv1.eItemType]::Objects)) 'SetRestraint'
   if($i -eq $n/2 -and $j -eq $n/2){$centers[$n]=$name}
  }}
  for($i=0;$i -lt $n;$i++){for($j=0;$j -lt $n;$j++){
   $east=$i+1;$north=$j+1
   [string[]]$corners=@($points["$i,$j"],$points["$east,$j"],$points["$east,$north"],$points["$i,$north"])
   $area='';Check ($sap.AreaObj.AddByPoint(4,[ref]$corners,[ref]$area,'NX_PLATE',"A_${n}_${i}_${j}")) 'AddArea'
   Check ($sap.AreaObj.SetLoadUniform($area,'NX_PRESS',-$q,6,$true,'Global',[ETABSv1.eItemType]::Objects)) 'SetUniform'
  }}
 }
 $report.phase='analysis'
 $file=Join-Path $out 'maciza-bidireccional.edb'
 Check ($sap.File.Save($file)) 'Save'
 Check ($sap.Analyze.SetRunCaseFlag('',$false,$true)) 'DisableCases'
 Check ($sap.Analyze.SetRunCaseFlag($case,$true,$false)) 'EnableCase'
 Check ($sap.Analyze.RunAnalysis()) 'RunAnalysis'
 $count=0;[string[]]$cases=@();[int[]]$statuses=@()
 Check ($sap.Analyze.GetCaseStatus([ref]$count,[ref]$cases,[ref]$statuses)) 'GetCaseStatus'
 $idx=[Array]::IndexOf($cases,$case)
 if($idx -lt 0 -or $statuses[$idx] -ne 4){throw 'No terminó el caso de placa.'}
 Check ($sap.Results.Setup.DeselectAllCasesAndCombosForOutput()) 'DeselectOutput'
 Check ($sap.Results.Setup.SetCaseSelectedForOutput($case,$true)) 'SelectOutput'
 [string[]]$step=@();[double[]]$num=@();[double[]]$fx=@();[double[]]$fy=@();[double[]]$fz=@();[double[]]$mx=@();[double[]]$my=@();[double[]]$mz=@();$gx=0.0;$gy=0.0;$gz=0.0
 Check ($sap.Results.BaseReact([ref]$count,[ref]$cases,[ref]$step,[ref]$num,[ref]$fx,[ref]$fy,[ref]$fz,[ref]$mx,[ref]$my,[ref]$mz,[ref]$gx,[ref]$gy,[ref]$gz)) 'BaseReact'
 if($count -ne 1 -or $cases[0] -ne $case){throw 'Reacción no unívoca.'}
 $report.verticalReaction=$fz[0];$report.expectedVerticalReaction=2*$q*$L*$L
 $D=$E*[Math]::Pow($t,3)/(12*(1-$nu*$nu))
 $sum=0.0
 for($m=1;$m -le 51;$m+=2){for($k=1;$k -le 51;$k+=2){
  $sum+=[Math]::Sin($m*[Math]::PI/2)*[Math]::Sin($k*[Math]::PI/2)/($m*$k*[Math]::Pow($m*$m+$k*$k,2))
 }}
 $reference=16*$q*[Math]::Pow($L,4)*$sum/([Math]::Pow([Math]::PI,6)*$D)
 $report.referenceCenterDeflectionM=$reference
 $results=@(foreach($n in @(8,16)){
  [string[]]$obj=@();[string[]]$elm=@();[double[]]$ux=@();[double[]]$uy=@();[double[]]$uz=@();[double[]]$rx=@();[double[]]$ry=@();[double[]]$rz=@()
  Check ($sap.Results.JointDispl($centers[$n],[ETABSv1.eItemTypeElm]::ObjectElm,[ref]$count,[ref]$obj,[ref]$elm,[ref]$cases,[ref]$step,[ref]$num,[ref]$ux,[ref]$uy,[ref]$uz,[ref]$rx,[ref]$ry,[ref]$rz)) 'JointDispl'
  if($count -ne 1 -or $cases[0] -ne $case -or ![double]::IsFinite($uz[0])){throw 'Flecha no unívoca.'}
  @{mesh=$n;centerDeflectionM=-$uz[0];relativeError=[Math]::Abs(-$uz[0]-$reference)/$reference}
 })
 $report.meshResults=$results
 Check ($sap.File.Save($file)) 'SaveAfterAnalysis'
 Check ($sap.File.OpenFile($file)) 'Reopen'
 Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) 'UnitsAfterReopen'
 $slabType=[ETABSv1.eSlabType]::Slab;$shellType=[ETABSv1.eShellType]::ShellThin;$material='';$thickness=0.0;$plateColor=0;$notes='';$guid=''
 Check ($sap.PropArea.GetSlab('NX_PLATE',[ref]$slabType,[ref]$shellType,[ref]$material,[ref]$thickness,[ref]$plateColor,[ref]$notes,[ref]$guid)) 'GetSlab'
 $report.readback=@{type=$slabType.ToString();shell=$shellType.ToString();material=$material;thickness=$thickness}
 if($slabType -ne [ETABSv1.eSlabType]::Slab -or $shellType -ne [ETABSv1.eShellType]::ShellThin -or $material -ne 'NX_C' -or [Math]::Abs($thickness-$t) -gt 1e-8){throw 'Cambió la sección tras reabrir.'}
 $report.artifactSha256=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
 $report.phase='finished'
 $balanced=[Math]::Abs($report.verticalReaction-$report.expectedVerticalReaction) -lt 1e-5
 $report.status=if($balanced -and $results[1].relativeError -lt .02 -and $results[1].relativeError -le $results[0].relativeError){'passed'}else{'mismatch'}
}catch{$report.status='failed';$report.error=$_.Exception.Message}
$report | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $out 'report.json') -Encoding utf8
$report | ConvertTo-Json -Depth 8
if($report.status -ne 'passed'){exit 1}
