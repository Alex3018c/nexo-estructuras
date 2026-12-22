param([Parameter(Mandatory)][guid]$JobId,[string]$EtabsPath='C:\Program Files\Computers and Structures\ETABS 23\ETABS.exe',[guid]$ServiceRun,[switch]$Direct)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
function Check([int]$code,[string]$name){if($code){throw "$($name): código $code."}}
$root=(Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$connector=$PSScriptRoot
. (Join-Path $connector 'nec-stability.ps1')
. (Join-Path $connector 'steel-member-checks.ps1')
. (Join-Path $connector 'model-artifact.ps1')
$version=(Get-Content (Join-Path $root 'package.json') -Raw|ConvertFrom-Json).version
$job=Join-Path $root "results-local/etabs/archives/$version/ui-$JobId"
function ReadJson([string]$file){Get-Content -LiteralPath $file -Raw|ConvertFrom-Json}
$report=ReadJson (Join-Path $job 'report.json')
$inputPath=$job+'.input.json'
$model=ReadJson $inputPath
$fixtureName=if($ServiceRun){'Galpón metálico de dos pórticos con secundarios'}else{'Pórtico de galpón metálico ficticio de 12 m'}
if($Direct){$fixtureName='Galpón de dos pórticos · hastiales y viento completo'}
if($model.project.name -cne $fixtureName -or $model.project.purpose -ne 'demonstration' -or $report.status -ne 'passed' -or $report.etabsFileVersion -ne '23.3.2.4670'){throw 'Se requiere el cálculo aprobado del galpón ficticio.'}
if((Get-FileHash -LiteralPath $inputPath).Hash -ine $report.sourceHash){throw 'La entrada del cálculo cambió.'}
$working=Join-Path $job 'nexo-trabajo.edb'
$source=Join-Path $job 'nexo-geometria.edb'
if((Get-ModelArtifact $source).sha256 -cne $report.modelArtifact.sha256){throw 'El EDB aprobado cambió.'}
$out=if($ServiceRun){Join-Path $job ('steel-review-'+$ServiceRun)}else{$job}
if($ServiceRun){New-Item -ItemType Directory -Path $out -ErrorAction Stop|Out-Null}
$output=Join-Path $out 'galpon-diseno.edb'
$json=Join-Path $out 'galpon-diseno.json'
if((Test-Path $output) -or (Test-Path $json)){throw 'Ya existe una copia de diseño para ese cálculo.'}
$lock=$null
$openedDesign=$false
if(!$ServiceRun){$lock=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,4172);$lock.ExclusiveAddressUse=$true}
try{
 if($lock){$lock.Start()}
 $running=@(Get-Process ETABS -ErrorAction SilentlyContinue)
 if($running.Count -ne 1 -or $running[0].Path -ine $EtabsPath -or (Get-Item -LiteralPath $EtabsPath).VersionInfo.FileVersion -ne $report.etabsFileVersion){throw 'Se requiere la única instancia del ensayo y la compilación aprobada.'}
 Add-Type -Path (Join-Path (Split-Path -Parent $EtabsPath) 'ETABSv1.dll')
 $helper=[ETABSv1.cHelper][ETABSv1.Helper]::new()
 $sap=$helper.GetObjectProcess('CSI.ETABS.API.ETABSObject',$running[0].Id).SapModel
 $active=[IO.Path]::ChangeExtension($sap.GetModelFilename($true),'.edb')
 $activeFolder=Split-Path -Parent $active
 $previousTrial=$Direct -and (Split-Path -Leaf $active) -ieq 'galpon-diseno.edb' -and (Split-Path -Leaf $activeFolder) -match '^steel-review-[a-f0-9-]{36}$' -and (Split-Path -Parent $activeFolder) -ieq $job
 if($active -ine $working -and !$previousTrial){throw 'ETABS debe tener activa la copia de trabajo de este cálculo. Si cambiaste de modelo, repite el análisis estático desde Nexo.'}
 # Abrir una copia byte a byte del EDB sellado liga el diseño a las entradas comprobadas.
 Copy-Item -LiteralPath $source -Destination $output
 Check ($sap.File.OpenFile($output)) OpenGalponDesign
 $openedDesign=$true
 if($sap.GetModelIsLocked()){Check ($sap.SetModelIsLocked($false)) UnlockGalponDesign}
 Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) SetGalponUnits
 $properties=$sap.PropMaterial
 $fy=1000*$model.materials[0].fy;$fu=450000.0;if($model.materials[0].PSObject.Properties["fu"]){$fu=1000*$model.materials[0].fu}
 Check ($properties.SetOSteel_1('AC',$fy,$fu,$fy,$fu,0,0,.02,.1,.2,-.1,0.0)) SetGalponSteel
 $actualFy=$actualFu=$efy=$efu=$e1=$e2=$e3=$slope=0.0;$curve=$hysteresis=0
 Check ($properties.GetOSteel_1('AC',[ref]$actualFy,[ref]$actualFu,[ref]$efy,[ref]$efu,[ref]$curve,[ref]$hysteresis,[ref]$e1,[ref]$e2,[ref]$e3,[ref]$slope,0.0)) ReadGalponSteel
 if($actualFy -ne $fy -or $actualFu -ne $fu){throw 'ETABS no conservó Fy y Fu del piloto.'}
 $members=@{}
 foreach($e in $model.elements){
  $name='NX_'+$e.id;$label=$story=$assigned=$list=''
  Check ($sap.FrameObj.GetLabelFromName($name,[ref]$label,[ref]$story)) ReadGalponFrame
  Check ($sap.FrameObj.GetSection($name,[ref]$assigned,[ref]$list)) ReadGalponSection
  if($assigned -cne $e.section -or $list){throw "Sección inesperada en $name."}
  Check ($sap.FrameObj.SetDesignProcedure($name,1,[ETABSv1.eItemType]::Objects)) SetGalponDesignProcedure
  $members[$name]=@{id=$e.id;label=$label;story=$story;section=$assigned}
 }
 $steel=$sap.DesignSteel
 Check ($steel.SetCode('AISC 360-10')) SetGalponCode
 $code='';Check ($steel.GetCode([ref]$code)) ReadGalponCode
 if($code -ne 'AISC 360-10'){throw 'Código de resistencia distinto del solicitado.'}
 $prefs=Read-NecStabilityTable $sap 'Steel Frame Design Preferences - AISC 360-10'
 if($prefs.DesProv -ne 'LRFD'){throw 'ETABS no confirmó LRFD.'}
 $setup=@{bars=$members;code=$code;analysisPreference=$prefs.AnalMethod;service='NX_B_S_GRAV'}
 if($Direct){
  if($prefs.AnalMethod -cne 'Direct Analysis'){throw 'ETABS no confirmó el método de análisis directo.'}
  foreach($script in 'nec-design-run','steel-direct-stability','steel-galpon-direct','steel-galpon-connections'){. (Join-Path $connector "$script.ps1")}
  $plan=ReadJson ($job+'.plan.json')
  $setup.service='NX_B_V_S_GRAV'
  $setup.nominalService=Read-GalponNominalService $report $plan
  $weights=New-GalponNotionalLoads $sap $plan $report
  $directSetup=@{tauB=1;minimumSegments=4;stiffness=(Set-NexoDirectStiffness $sap $setup)}
  Set-NexoDirectMesh $sap $setup
  $combos=@(Add-GalponDirectCases $sap $plan $report)
  $strengthCases=@($combos.case)
 }else{
  $combos=@(foreach($c in ($model.loadSetup.combinations|Where-Object purpose -eq 'strength')){
  @{name=('NX_B_'+$c.id);formula=$c.name;terms=@($c.terms|ForEach-Object {@{name=('NX_C_'+$_.case);factor=$_.factor;combo=$false}})}
  })
  $strengthCases=@($combos.terms.name | Sort-Object -Unique)
 }
 Select-NexoSteelStrength $sap $combos
 Invoke-NexoSteelAnalysis $sap $output $strengthCases
 if($Direct){Check ($sap.Results.Setup.SetOptionNLStatic(3)) GalponFinalStep}
 $result=Read-NexoSteelCheck $sap $setup $combos -CaptureAnalysisMesh:$Direct
 if($Direct){
  $memberChecks=Read-NexoDirectMemberStability $sap $directSetup $result $setup
  $result.stability=@{method='AISC 360-10 C2';scope='gravity_roof_live_wind';tauB=1;notional=.003;stiffness=$directSetup.stiffness;
   minimumSegments=$memberChecks.minimumSegments;nativeComparison=$memberChecks.nativeComparison;
   tributaryWeight=$weights;reactionChecks=@(Read-GalponDirectEquilibrium $sap $combos)}
  $result.connectionDemands=Read-GalponConnectionDemands $sap $plan $combos
 }
 $result.service.formula='D + Lr'
 $result.sourceHash=$report.sourceHash
 $result.staticJob=$JobId.ToString()
 $result.etabsVersion=$report.etabsFileVersion
 $result.designReady=$false
 $result.analysis=if($Direct){'direct_second_order_wind'}else{'first_order'}
 $result.material=@{id='AC';fyMPa=$actualFy/1000;fuMPa=$actualFu/1000}
 $count=0;[string[]]$different=@()
 Check ($steel.VerifySections([ref]$count,[ref]$different)) VerifyGalponSections
 if($count){throw 'Las secciones comprobadas y analizadas difieren.'}
 Check ($sap.File.Save($output)) SaveGalponDesign
 $result.artifact=Get-ModelArtifact $output
 $result|ConvertTo-Json -Depth 14|Set-Content -LiteralPath $json -Encoding utf8
 Write-Output $json
}finally{
 try{if($ServiceRun -and $openedDesign){Check ($sap.File.OpenFile($working)) RestoreSteelWorkingCopy}}
 finally{if($lock){$lock.Stop()}}
}

