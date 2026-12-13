param([Parameter(Mandatory)][string]$OutputDirectory,[string]$EtabsPath='C:\Program Files\Computers and Structures\ETABS 23\ETABS.exe',[switch]$FineCuts)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$base=Join-Path $PSScriptRoot '../results-local/etabs/archives/0.20.1/ui-c04f747d-6cd3-4f79-b2e6-bf34847835ca'
$plan=Get-Content -LiteralPath "$base.plan.json" -Raw | ConvertFrom-Json
$source=Get-Content -LiteralPath (Join-Path $base 'report.json') -Raw | ConvertFrom-Json
$model=Join-Path $base $source.modelArtifact.file
if($source.status -ne 'passed' -or (Get-FileHash -LiteralPath $model).Hash -ne $source.modelArtifact.sha256){throw 'El EDB del piloto cambió.'}
if(Get-Process ETABS -ErrorAction SilentlyContinue){throw 'El estudio requiere ETABS cerrado para iniciar su única ventana.'}
$out=[IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Path $out | Out-Null
Add-Type -Path (Join-Path (Split-Path -Parent $EtabsPath) 'ETABSv1.dll')
. (Join-Path $PSScriptRoot '../connectors/etabs/startup.ps1')
. (Join-Path $PSScriptRoot '../connectors/etabs/solid-slabs.ps1')
function Check([int]$Code,[string]$Operation){if($Code -ne 0){throw "$Operation devolvió código $Code."}}
function Near($Field,[double]$Actual,[double]$Expected,[double]$Tolerance=1e-7){if([Math]::Abs($Actual-$Expected) -gt $Tolerance){throw "No coincide $Field"}}
function AssertFinite($Values){foreach($value in $Values){if(![double]::IsFinite($value)){throw 'Resultado no finito.'}}}
function Read-BaseOutput {
 $n=0;[string[]]$cases=@();[string[]]$steps=@();[double[]]$numbers=@();[double[]]$fx=@();[double[]]$fy=@();[double[]]$fz=@();[double[]]$mx=@();[double[]]$my=@();[double[]]$mz=@();$x=0.0;$y=0.0;$z=0.0
 Check ($sap.Results.BaseReact([ref]$n,[ref]$cases,[ref]$steps,[ref]$numbers,[ref]$fx,[ref]$fy,[ref]$fz,[ref]$mx,[ref]$my,[ref]$mz,[ref]$x,[ref]$y,[ref]$z)) 'BaseReact'
 if($n -ne 1 -or $cases[0] -ne 'NX_C_L'){throw 'Reacción no unívoca.'}
 Near 'RZ' $fz[0] 160 1e-6
 [pscustomobject]@{fz=$fz[0];step=$steps[0];number=$numbers[0]}
}

. (Join-Path $PSScriptRoot '../connectors/etabs/floor-mesh.ps1')
function Read-CellValue($Panel,$Samples,$Cell,[double]$X,[double]$Y,$Xs,$Ys){
 $ax=($X-$Xs[0])/($Xs[-1]-$Xs[0]);$ay=($Y-$Ys[0])/($Ys[-1]-$Ys[0]);$w=0.0;$m1=0.0;$m2=0.0
 foreach($v in $Panel.cells[$Cell]){
  $p=$Panel.points[$v]
  $wx=if($p[0] -eq $Xs[0]){1-$ax}else{$ax};$wy=if($p[1] -eq $Ys[0]){1-$ay}else{$ay};$factor=$wx*$wy
  $w+=$factor*$Samples["$($Panel.panel)||$v"][0]
  $m1+=$factor*$Samples["$($Panel.panel)|$Cell|$v"][0];$m2+=$factor*$Samples["$($Panel.panel)|$Cell|$v"][1]
 }
 [pscustomobject]@{uz=$w;m11=$m1;m22=$m2}
}

function Measure-Corner($Panel,$Samples){
 $points=@(@{label='centro';x=2;y=2},@{label='esquina_N1_2';x=4;y=4},@{label='esquina_N1_1';x=4;y=0},@{label='diagonal_0.25';x=3.75;y=3.75},@{label='diagonal_0.50';x=3.5;y=3.5})
 $sampled=@{};foreach($p in $points){$sampled[$p.label]=[Collections.Generic.List[object]]::new()}
 $cuts=@(@{y=3.7;integral=0.0;width=0.0},@{y=3.4;integral=0.0;width=0.0})
 foreach($cell in $Panel.cells.Keys){
  $vertices=$Panel.cells[$cell]
  $xs=@($vertices | ForEach-Object {$Panel.points[$_][0]} | Sort-Object);$ys=@($vertices | ForEach-Object {$Panel.points[$_][1]} | Sort-Object)
  foreach($p in $points){
   if($p.x -ge $xs[0]-1e-7 -and $p.x -le $xs[-1]+1e-7 -and $p.y -ge $ys[0]-1e-7 -and $p.y -le $ys[-1]+1e-7){
    $sampled[$p.label].Add((Read-CellValue $Panel $Samples $cell $p.x $p.y $xs $ys))
   }
  }
  # Integrales en líneas físicas fijas sobre x = 3,00–4,00 m.
  $a=[Math]::Max(3,$xs[0]);$b=[Math]::Min(4,$xs[-1])
  foreach($cut in $cuts){
   if($cut.y -gt $ys[0] -and $cut.y -lt $ys[-1] -and $b -gt $a){
    $cut.integral+=(Read-CellValue $Panel $Samples $cell (($a+$b)/2) $cut.y $xs $ys).m22*($b-$a)
    $cut.width+=$b-$a
   }
  }
 }
 foreach($cut in $cuts){Near 'Cobertura de la sección fija' $cut.width 1}
 $probes=@(foreach($p in $points){
  $rows=$sampled[$p.label];if(!$rows.Count){throw "Falta muestra $($p.label)."}
  [pscustomobject]@{label=$p.label;x=$p.x;y=$p.y;contributors=$rows.Count;uz=($rows|Measure-Object uz -Average).Average;m11=($rows|Measure-Object m11 -Average).Average;m22=($rows|Measure-Object m22 -Average).Average}
 })
 [pscustomobject]@{probes=$probes;cutM22KnM=$cuts[0].integral;cuts=$cuts}
}

function Release-CornerColumnBending {
 foreach($entry in @(@{frame='C1_2';end='J'},@{frame='C2_2';end='I'})){
  [bool[]]$i=@($false,$false,$false,$false,$false,$false);[bool[]]$j=$i.Clone()
  if($entry.end -eq 'I'){$i[4]=$true;$i[5]=$true}else{$j[4]=$true;$j[5]=$true}
  [double[]]$k=@(0,0,0,0,0,0)
  $name=$frameNames[$entry.frame]
  Check ($sap.FrameObj.SetReleases($name,[ref]$i,[ref]$j,[ref]$k,[ref]$k,[ETABSv1.eItemType]::Objects)) 'ReleaseCornerColumnBending'
  [bool[]]$ri=@();[bool[]]$rj=@();[double[]]$si=@();[double[]]$sj=@()
  Check ($sap.FrameObj.GetReleases($name,[ref]$ri,[ref]$rj,[ref]$si,[ref]$sj)) 'VerifyColumnReleases'
  if(($i -join ',') -ne ($ri -join ',') -or ($j -join ',') -ne ($rj -join ',')){throw 'Liberación de contraste no verificada.'}
 }
}

$api=$null
try{
 $process=Start-Process -FilePath $EtabsPath -WorkingDirectory (Split-Path -Parent $EtabsPath) -WindowStyle Normal -PassThru
 $helper=[ETABSv1.cHelper][ETABSv1.Helper]::new()
 $api=(Wait-NexoEtabs $process $helper $EtabsPath 90 {param($phase,$id) Write-Host "$phase $id"}).api
 $sap=$api.SapModel
 $areaNames=@{};foreach($panel in $plan.floorSystem.panels){$areaNames[$panel.id]='NX_'+$panel.id}
 $frameNames=@{};foreach($element in $plan.elements){$frameNames[$element.id]='NX_'+$element.id}
 $sizes=if($FineCuts){@(.25,.125,.0625)}else{@(1.25,.5,.25,.125)}
 $variants=@(foreach($size in $sizes){@{size=$size;name='original'}})
 if(!$FineCuts){$variants+=@(@{size=.25;name='columnas_articuladas'},@{size=.125;name='columnas_articuladas'})}
 $results=@(foreach($variant in $variants){
  $size=$variant.size
  $target=Join-Path $out ('malla-'+$variant.name+'-'+$size.ToString([Globalization.CultureInfo]::InvariantCulture)+'.edb')
  Copy-Item -LiteralPath $model -Destination $target
  Check ($sap.File.OpenFile($target)) 'OpenCopy'
  if($sap.GetModelIsLocked()){Check ($sap.SetModelIsLocked($false)) 'UnlockCopy'}
  Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) 'SetUnits'
  Set-FloorMeshSize $size
  if($variant.name -eq 'columnas_articuladas'){Release-CornerColumnBending}
  Check ($sap.File.Save($target)) 'SaveCopy'
  Check ($sap.Analyze.SetRunCaseFlag('',$false,$true)) 'DisableCases'
  Check ($sap.Analyze.SetRunCaseFlag('NX_C_L',$true,$false)) 'EnableLive'
  Check ($sap.Analyze.RunAnalysis()) 'RunAnalysis'
  Check ($sap.Results.Setup.DeselectAllCasesAndCombosForOutput()) 'DeselectOutput'
  Check ($sap.Results.Setup.SetCaseSelectedForOutput('NX_C_L',$true)) 'SelectLive'
  $baseOutput=Read-BaseOutput
  $mesh=@(Confirm-ShellMesh $(if($FineCuts){4500}else{1500}));$samples=@{}
  $read=@(Read-ShellResults $mesh 'NX_C_L' $baseOutput.step $baseOutput.number $samples)
  $panel=$mesh[0];$measured=Measure-Corner $panel $samples
  [pscustomobject]@{variant=$variant.name;targetSizeM=$size;elements=$panel.elements;maxSideM=$panel.maxSide;reactionZKn=$baseOutput.fz;probes=$measured.probes;cutM22KnM=$measured.cutM22KnM;cuts=$measured.cuts;extrema=$read[0].extrema}
 })
 $results | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $out 'mesh-study.json') -Encoding utf8
 $results | Select-Object variant,targetSizeM,elements,maxSideM,reactionZKn,cutM22KnM | Format-Table
}finally{if($api){Check ($api.ApplicationExit($false)) 'CloseStudySession'}}
