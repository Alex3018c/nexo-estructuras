<#
Puente local experimental. Probe/Import leen una instancia. Transfer usa una sola sesión.
UseEmptyInstance solo se usa con autorización y comprueba que la ventana esté vacía antes de inicializar.
Solo ejecuta análisis con un plan estático explícito. No inicializa archivos guardados en el modo de instancia vacía.
Las firmas proceden de ETABSv1.dll de ETABS 23.3.2.4670 (.NET Standard 2.0).
#>
param(
  [ValidateSet('Installation','Probe','Transfer','Import')][string]$Action='Probe',
  [string]$EtabsPath='C:\Program Files\Computers and Structures\ETABS 23\ETABS.exe',
  [int]$ProcessId=0,
  [switch]$UseEmptyInstance,
  [switch]$UseExistingInstance,
  [string]$NodePath,
  [string]$PlanPath,
  [string]$OutputDirectory,
  [string]$ExpectedInstallationIdentity,
  [ValidateRange(10,600)][int]$StartupTimeoutSeconds=300,
  [switch]$CloseCreatedInstance
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$apiPath=Join-Path (Split-Path -Parent $EtabsPath) 'ETABSv1.dll'
if(!(Test-Path -LiteralPath $EtabsPath -PathType Leaf) -or !(Test-Path -LiteralPath $apiPath -PathType Leaf)){throw 'No se encontró ETABS o su biblioteca de programación.'}
$installationIdentity=(Get-FileHash -LiteralPath $EtabsPath -Algorithm SHA256).Hash+':'+(Get-FileHash -LiteralPath $apiPath -Algorithm SHA256).Hash
if($Action -eq 'Installation'){
  [pscustomobject]@{fileVersion=(Get-Item -LiteralPath $EtabsPath).VersionInfo.FileVersion;identity=$installationIdentity} | ConvertTo-Json
  exit 0
}
if($ExpectedInstallationIdentity -and $ExpectedInstallationIdentity -cne $installationIdentity){throw 'La instalación de ETABS cambió antes de arrancar; revisa de nuevo.'}
Add-Type -Path $apiPath
$helper=[ETABSv1.cHelper][ETABSv1.Helper]::new()
function Check([int]$Code,[string]$Operation){if($Code -ne 0){throw "$Operation devolvió código $Code."}}
if($Action -eq 'Import'){. (Join-Path $PSScriptRoot 'import-read.ps1');exit 0}
if($Action -eq 'Probe'){
  if($ProcessId -le 0){throw 'Indica el ProcessId exacto para una consulta de solo lectura.'}
  $api=$helper.GetObjectProcess('CSI.ETABS.API.ETABSObject',$ProcessId)
  if($null -eq $api){throw 'No fue posible conectar con esa instancia.'}
  $sap=$api.SapModel;$v='';$vn=0.0;Check ($sap.GetVersion([ref]$v,[ref]$vn)) 'GetVersion'
  $counts=@{}
  foreach($objects in @($sap.PointObj,$sap.FrameObj,$sap.AreaObj,$sap.LinkObj)){$n=0;[string[]]$list=@();Check ($objects.GetNameList([ref]$n,[ref]$list)) 'Probe.GetNameList';$counts[[string]$counts.Count]=$n}
  $filename=$sap.GetModelFilename($true)
  [pscustomobject]@{version=$v;fileVersion=(Get-Item -LiteralPath $EtabsPath).VersionInfo.FileVersion;processId=$ProcessId;units=$sap.GetPresentUnits().ToString();model=$filename;canTransferEmpty=(!$filename -or $filename -eq '(Untitled)') -and (($counts.Values | Measure-Object -Sum).Sum -eq 0)} | ConvertTo-Json
  exit 0
}
if(!$PlanPath -or !$OutputDirectory){throw 'Transfer requiere PlanPath y OutputDirectory.'}
$plan=Get-Content -LiteralPath $PlanPath -Raw | ConvertFrom-Json
if(($plan.format -notin @('nexo-etabs-geometry-plan','nexo-etabs-static-plan')) -or ($plan.version -ne '0.1' -and !($plan.format -eq 'nexo-etabs-static-plan' -and $plan.version -in @('0.2','0.3','0.4','0.5','0.6','0.7','0.8','0.9','0.10','0.11'))) -or $plan.units -ne 'kN_m_C' -or $plan.designReady -ne $false){throw 'Plan no compatible con la prueba geométrica.'}
if(($plan.format -eq 'nexo-etabs-static-plan') -ne ($plan.PSObject.Properties.Name -contains 'static')){throw 'El formato del plan no corresponde a su operación.'}
if(@($plan.nodes).Count -gt 500 -or @($plan.nodes).Count -lt 2 -or @($plan.elements).Count -lt 1){throw 'Tamaño de plan no admitido.'}
$hasCustomSupports=@($plan.nodes | Where-Object {$_.PSObject.Properties.Name -contains 'springs'}).Count -gt 0
if(($plan.version -eq '0.10') -ne $hasCustomSupports){throw 'La versión del plan no corresponde a sus apoyos personalizados.'}
$hasInsertion = @($plan.elements | Where-Object {$_.PSObject.Properties.Name -contains 'insertion'}).Count -gt 0
if(($plan.version -eq '0.8') -ne $hasInsertion){throw 'La versión del plan no corresponde a sus asignaciones de enrase.'}
$hasSolidSlabs = $plan.PSObject.Properties.Name -contains 'floorSystem' -and @($plan.floorSystem.sections | Where-Object {$_.type -eq 'solid_two_way'}).Count -gt 0
if(($plan.version -in @('0.9','0.11')) -ne $hasSolidSlabs){throw 'La versión del plan no corresponde a sus losas macizas.'}
$hasMeshSize=$hasSolidSlabs -and $plan.floorSystem.PSObject.Properties.Name -contains 'meshSize'
if(($plan.version -eq '0.11') -ne $hasMeshSize -or ($hasMeshSize -and ($plan.floorSystem.meshSize -le 0 -or ![double]::IsFinite($plan.floorSystem.meshSize)))){throw 'Tamaño objetivo de malla incompatible con el plan.'}
$out=[IO.Path]::GetFullPath($OutputDirectory)
if(Test-Path -LiteralPath $out){throw 'La carpeta de salida debe ser nueva; no se sobrescriben modelos existentes.'}
New-Item -ItemType Directory -Path $out | Out-Null
$before=@(Get-Process ETABS -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)
$report=[ordered]@{project=$plan.project;status='started';createdAt=[DateTime]::UtcNow.ToString('o');sourceHash=$plan.sourceHash;sourceRevision=$plan.sourceRevision;designReady=$false;warnings=$plan.warnings;etabsFileVersion=(Get-Item -LiteralPath $EtabsPath).VersionInfo.FileVersion;comparisons=@();modelFile=(Join-Path $out 'nexo-geometria.edb')}
$report.originalProcessIds=$before
$api=$null;$ownsInstance=$false
function Set-Progress([string]$Phase,[int]$EtabsProcessId=0){
  $report.phase=$Phase
  $temporary=Join-Path $out 'progress.tmp'
  [ordered]@{phase=$Phase;processId=$EtabsProcessId;updatedAt=[DateTime]::UtcNow.ToString('o')} | ConvertTo-Json | Set-Content -LiteralPath $temporary -Encoding utf8
  Move-Item -LiteralPath $temporary -Destination (Join-Path $out 'progress.json') -Force
}
$compare=[Collections.Generic.List[object]]::new()
function Near([string]$Field,[double]$Actual,[double]$Expected,[double]$Tolerance=1e-7){$pass=[Math]::Abs($Actual-$Expected) -le $Tolerance; $compare.Add([ordered]@{field=$Field;actual=$Actual;expected=$Expected;tolerance=$Tolerance;pass=$pass});if(!$pass){throw "No coincide $Field : $Actual / $Expected"}}
function Same([string]$Field,$Actual,$Expected){$pass=[string]$Actual -ceq [string]$Expected;$compare.Add([ordered]@{field=$Field;actual=$Actual;expected=$Expected;pass=$pass});if(!$pass){throw "No coincide $Field : $Actual / $Expected"}}
try{
  if($before.Count -gt 1){throw 'Hay varias instancias de ETABS. Deja una sola; no se modifica ningún modelo.'}
  if($UseEmptyInstance -or $UseExistingInstance){
    if($ProcessId -le 0 -or $before.Count -ne 1 -or $before[0] -ne $ProcessId){throw 'La sesión de ETABS cambió antes de la transferencia.'}
    $api=$helper.GetObjectProcess('CSI.ETABS.API.ETABSObject',$ProcessId)
    if($null -eq $api){throw 'No se pudo conectar con la instancia autorizada.'}
    $candidate=$api.SapModel
    $filename=$candidate.GetModelFilename($true)
    if(!$UseExistingInstance -and $filename -and $filename -ne '(Untitled)'){throw 'La instancia contiene un archivo con nombre; se detiene antes de modificarlo.'}
    $occupied=!!$filename -and $filename -ne '(Untitled)'
    foreach($objects in @($candidate.PointObj,$candidate.FrameObj,$candidate.AreaObj,$candidate.LinkObj)){
      $n=0;[string[]]$list=@();Check ($objects.GetNameList([ref]$n,[ref]$list)) 'Preflight.GetNameList'
      if($n -ne 0){$occupied=$true;if(!$UseExistingInstance){throw 'La instancia no está vacía; se detiene antes de modificarla.'}}
    }
    if($UseExistingInstance){
      if($occupied){
        if($plan.PSObject.Properties.Name -contains 'execution' -and !$plan.execution.backupRequired){throw 'ETABS ahora contiene un modelo. Revisa de nuevo para transferir.'}
        if($report.etabsFileVersion -ne '23.3.2.4670'){throw 'Versión de ETABS no compatible con el reinicio del conector.'}
        Set-Progress 'backing_up_etabs' $ProcessId
        $backup=Join-Path $out 'modelo-anterior.edb'
        Check ($candidate.File.Save($backup)) 'SavePreviousModelBackup'
        if(!(Test-Path -LiteralPath $backup -PathType Leaf) -or (Get-Item -LiteralPath $backup).Length -lt 1){throw 'No se obtuvo un respaldo del modelo anterior; no se inicializa ETABS.'}
        $report.previousModelBackup=[ordered]@{file='modelo-anterior.edb';originalName=$filename;sha256=(Get-FileHash -LiteralPath $backup -Algorithm SHA256).Hash.ToLowerInvariant();size=(Get-Item -LiteralPath $backup).Length}
        $report | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath (Join-Path $out 'respaldo.json') -Encoding utf8
        # NewBlank puede fallar después de InitializeNewModel con un EDB ocupado.
        # Cerrar la sesión respaldada antes de iniciar otra evita ese estado.
        Check ($api.ApplicationExit($false)) 'CloseBackedUpInstance'
        if(Get-Process -Id $ProcessId -ErrorAction SilentlyContinue){Wait-Process -Id $ProcessId -Timeout 20 -ErrorAction SilentlyContinue}
        $report.replacedProcessId=$ProcessId
        $api=$null
      }else{$report.reusedProcessId=$ProcessId}
    }else{$report.authorizedEmptyProcessId=$ProcessId}
  }
  if($null -eq $api){
    if(Get-Process ETABS -ErrorAction SilentlyContinue){throw 'ETABS sigue abierto. No se abrirá una segunda instancia.'}
    Set-Progress 'starting_etabs'
    # Arranque visible solicitado por el usuario: permite cerrar los avisos ordinarios.
    # No se llama ApplicationStart de forma bloqueante ni se selecciona una ventana preexistente.
    $created=Start-Process -FilePath $EtabsPath -WorkingDirectory (Split-Path -Parent $EtabsPath) -WindowStyle Normal -PassThru
    if($created.Id -in $before){throw 'El arranque no creó un proceso separado; se detiene antes de escribir.'}
    $report.createdProcessId=$created.Id
    $ownsInstance=$true
    . (Join-Path $PSScriptRoot 'startup.ps1')
    $ready=Wait-NexoEtabs $created $helper $EtabsPath $StartupTimeoutSeconds {param($phase,$id) Set-Progress $phase $id}
    $api=$ready.api;$report.startupSeconds=$ready.seconds
    # Incluso el proceso recién abierto debe seguir vacío y sin archivo antes de inicializar.
    $candidate=$api.SapModel;$filename=$candidate.GetModelFilename($true)
    if($filename -and $filename -ne '(Untitled)'){throw 'La nueva instancia abrió un archivo con nombre; no se modificará.'}
    foreach($objects in @($candidate.PointObj,$candidate.FrameObj,$candidate.AreaObj,$candidate.LinkObj)){
      $n=0;[string[]]$list=@();Check ($objects.GetNameList([ref]$n,[ref]$list)) 'NewInstance.GetNameList'
      if($n -ne 0){throw 'La nueva instancia contiene objetos; no se modificará.'}
    }
  }
  $activeProcessId=if($ownsInstance){$report.createdProcessId}else{$ProcessId}
  Set-Progress 'preparing_model' $activeProcessId
  $report.originalProcessIds=$before
  $sap=$api.SapModel;$version='';$vn=0.0;Check ($sap.GetVersion([ref]$version,[ref]$vn)) 'GetVersion';$report.apiVersion=$version
  if($version -ne '23.3.2'){throw 'Esta prueba solo fue preparada para ETABS 23.3.2.'}
  if($plan.PSObject.Properties['floorMechanics']){
    . (Join-Path $PSScriptRoot 'floor-coupons.ps1')
    $report.floorCoupons=@(Invoke-FloorCoupons $sap $plan.floorMechanics.coupons $out)
  }
  Check ($sap.InitializeNewModel([ETABSv1.eUnits]::kN_m_C)) 'InitializeNewModel'
  Check ($sap.File.NewBlank()) 'NewBlank'
  Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) 'SetPresentUnits'
  Same 'units' ($sap.GetPresentUnits().ToString()) 'kN_m_C'
  Set-Progress 'transferring' $activeProcessId
  [string[]]$sn=@($plan.stories.levels | ForEach-Object { $_.name });[double[]]$sh=@($plan.stories.levels | ForEach-Object { $_.height });[bool[]]$masters=@($sn | ForEach-Object { $true });[string[]]$similar=@($sn | ForEach-Object { '' });[bool[]]$splice=@($sn | ForEach-Object { $false });[double[]]$spliceHeight=@($sn | ForEach-Object { 0.0 });[int[]]$colors=@($sn | ForEach-Object { -1 })
  Check ($sap.Story.SetStories_2([double]$plan.stories.base,$sn.Count,[ref]$sn,[ref]$sh,[ref]$masters,[ref]$similar,[ref]$splice,[ref]$spliceHeight,[ref]$colors)) 'SetStories_2'
  foreach($m in $plan.materials){
    $kind=if($m.type -eq 'steel'){[ETABSv1.eMatType]::Steel}else{[ETABSv1.eMatType]::Concrete}
    Check ($sap.PropMaterial.SetMaterial($m.id,$kind,-1,'Nexo: prueba geometrica sin diseno','')) "SetMaterial $($m.id)"
    Check ($sap.PropMaterial.SetMPIsotropic($m.id,[double]$m.E,[double]$m.poisson,[double]$m.thermal,0.0)) "SetMPIsotropic $($m.id)"
    if($m.type -eq 'steel' -and $m.PSObject.Properties['fu']){
      # Solo análisis elástico. Los campos esperados no representan factores sísmicos.
      $fy=[double]$m.fy;$fu=[double]$m.fu
      Check ($sap.PropMaterial.SetOSteel_1($m.id,$fy,$fu,$fy,$fu,0,0,.02,.1,.2,-.1,0.0)) 'SetOSteel_1'
    }
    Check ($sap.PropMaterial.SetWeightAndMass($m.id,1,[double]$m.weight,0.0)) "SetWeightAndMass $($m.id)"
  }
  foreach($s in $plan.sections){
    switch($s.shape){
      'I' {Check ($sap.PropFrame.SetISection($s.id,$s.material,$s.depth,$s.width,$s.flangeThickness,$s.webThickness,$s.width,$s.flangeThickness,-1,'Nexo: geometria de prueba','')) "SetISection $($s.id)"}
      'RHS' {Check ($sap.PropFrame.SetTube_1($s.id,$s.material,$s.depth,$s.width,$s.thickness,$s.thickness,$s.cornerRadius,-1,'Nexo: radio ilustrativo 2t; sin diseno','')) "SetTube_1 $($s.id)"}
      'ROUND' {Check ($sap.PropFrame.SetCircle($s.id,$s.material,$s.depth,-1,'Nexo','')) "SetCircle $($s.id)"}
      'CHS' {Check ($sap.PropFrame.SetPipe($s.id,$s.material,$s.depth,$s.thickness,-1,'Nexo','')) "SetPipe $($s.id)"}
      'U' {Check ($sap.PropFrame.SetChannel($s.id,$s.material,$s.depth,$s.width,$s.flangeThickness,$s.webThickness,-1,'Nexo','')) "SetChannel $($s.id)"}
      'L' {Check ($sap.PropFrame.SetAngle($s.id,$s.material,$s.depth,$s.width,$s.flangeThickness,$s.webThickness,-1,'Nexo','')) "SetAngle $($s.id)"}
      'C' {Check ($sap.PropFrame.SetColdC($s.id,$s.material,$s.depth,$s.width,$s.thickness,$s.radius,$s.lip,-1,'Nexo','')) "SetColdC $($s.id)"}
      'Z' {Check ($sap.PropFrame.SetColdZ($s.id,$s.material,$s.depth,$s.width,$s.thickness,$s.radius,$s.lip,90.0,-1,'Nexo','')) "SetColdZ $($s.id)"}
      'BUILT_I' {Check ($sap.PropFrame.SetISection($s.id,$s.material,$s.depth,$s.width,$s.flangeThickness,$s.webThickness,$s.bottomWidth,$s.bottomThickness,-1,'Nexo','')) "SetISection $($s.id)"}
      'RECT' {Check ($sap.PropFrame.SetRectangle($s.id,$s.material,$s.depth,$s.width,-1,'Nexo: geometria de prueba','')) "SetRectangle $($s.id)"}
      default {throw "Sección no soportada: $($s.shape)"}
    }
  }
  if($plan.PSObject.Properties['rcBeams']){
    $rc=$plan.rcBeams
    Check ($sap.PropMaterial.SetMaterial($rc.steel,[ETABSv1.eMatType]::Rebar,-1,'Nexo','')) Rebar
    Check ($sap.PropMaterial.SetMPIsotropic($rc.steel,($rc.Es*1000),0.3,0.000012,0.0)) RebarE
    Check ($sap.PropMaterial.SetORebar($rc.steel,($rc.fy*1000),($rc.fu*1000),($rc.fy*1000),($rc.fu*1000),1,1,0.01,0.1,$false,0.0)) RebarFy
    foreach($v in $rc.sections){
      Check ($sap.PropMaterial.SetOConcrete($v.material,($v.fc*1000),$false,1.0,1,1,0.002,0.003,0.0,0.0,0.0)) ConcreteFc
      Check ($sap.PropFrame.SetRebarBeam($v.id,$rc.steel,$rc.steel,($v.ct/1000),($v.cb/1000),0,0,0,0)) BeamCover
    }
  }
  $pointNames=@{};$frameNames=@{}
  . (Join-Path $PSScriptRoot 'point-supports.ps1')
  foreach($n in $plan.nodes){$name='';Check ($sap.PointObj.AddCartesian($n.x,$n.y,$n.z,[ref]$name,('NX_'+$n.id),'Global',$false,0)) "AddCartesian $($n.id)";$pointNames[$n.id]=$name;[bool[]]$restraint=$n.restraint;Check ($sap.PointObj.SetRestraint($name,[ref]$restraint,[ETABSv1.eItemType]::Objects)) "SetRestraint $($n.id)"}
  if($hasCustomSupports){
    foreach($n in $plan.nodes){
      if($n.PSObject.Properties.Name -contains 'springs' -and @($n.springs | Where-Object {$_ -gt 0}).Count){
        [double[]]$spring=$n.springs
        Check ($sap.PointObj.SetSpring($pointNames[$n.id],[ref]$spring,[ETABSv1.eItemType]::Objects,$false,$true)) "SetSpring $($n.id)"
      }
    }
    $report.supportReadback=@(Confirm-CustomSupports)
  }
  foreach($e in $plan.elements){$name='';Check ($sap.FrameObj.AddByPoint($pointNames[$e.start],$pointNames[$e.end],[ref]$name,$e.section,('NX_'+$e.id))) "AddByPoint $($e.id)";$frameNames[$e.id]=$name}
  if($hasSolidSlabs){. (Join-Path $PSScriptRoot 'solid-slabs.ps1')}
  if($plan.PSObject.Properties.Name -contains 'floorSystem'){. (Join-Path $PSScriptRoot 'floors.ps1');Initialize-Floors;$report.floorReadback=Confirm-Floors $false}
  if($hasMeshSize){
    . (Join-Path $PSScriptRoot 'floor-mesh.ps1')
    Set-FloorMeshSize $plan.floorSystem.meshSize
    $report.floorMeshSize=Read-FloorMeshSize
  }
  if($plan.PSObject.Properties.Name -contains 'static'){. (Join-Path $PSScriptRoot 'frame-config.ps1')}
  if($plan.version -eq '0.8'){. (Join-Path $PSScriptRoot 'frame-insertion.ps1');$report.insertionReadback=@(Confirm-FrameInsertion $true)}
  # Leer otra vez la información creada. Todas las llamadas deben devolver cero.
  $count=0;[string[]]$names=@();Check ($sap.PointObj.GetNameList([ref]$count,[ref]$names)) 'PointObj.GetNameList';Near 'nodeCount' $count $plan.nodes.Count 0
  $count=0;[string[]]$names=@();Check ($sap.FrameObj.GetNameList([ref]$count,[ref]$names)) 'FrameObj.GetNameList';Near 'elementCount' $count $plan.elements.Count 0
  foreach($n in $plan.nodes){$x=0.0;$y=0.0;$z=0.0;$name=$pointNames[$n.id];Check ($sap.PointObj.GetCoordCartesian($name,[ref]$x,[ref]$y,[ref]$z,'Global')) 'GetCoordCartesian';Near ($n.id+'.x') $x $n.x;Near ($n.id+'.y') $y $n.y;Near ($n.id+'.z') $z $n.z;[bool[]]$r=@();Check ($sap.PointObj.GetRestraint($name,[ref]$r)) 'GetRestraint';Same ($n.id+'.restraint') ($r -join ',') ($n.restraint -join ',')}
  foreach($e in $plan.elements){$p1='';$p2='';$section='';$auto='';$name=$frameNames[$e.id];Check ($sap.FrameObj.GetPoints($name,[ref]$p1,[ref]$p2)) 'GetPoints';Check ($sap.FrameObj.GetSection($name,[ref]$section,[ref]$auto)) 'GetSection';Same ($e.id+'.start') $p1 $pointNames[$e.start];Same ($e.id+'.end') $p2 $pointNames[$e.end];Same ($e.id+'.section') $section $e.section}
  foreach($m in $plan.materials){$elastic=0.0;$nu=0.0;$alpha=0.0;$g=0.0;Check ($sap.PropMaterial.GetMPIsotropic($m.id,[ref]$elastic,[ref]$nu,[ref]$alpha,[ref]$g,0.0)) 'GetMPIsotropic';Near ($m.id+'.E') $elastic $m.E 0.01;Near ($m.id+'.poisson') $nu $m.poisson;Near ($m.id+'.thermal') $alpha $m.thermal 1e-10}
  foreach($s in $plan.sections){
    $material='';$file='';$t3=0.0;$t2=0.0;$tf=0.0;$tw=0.0;$t2b=0.0;$tfb=0.0;$radius=0.0;$color=0;$notes='';$guid=''
    switch($s.shape){
      'I' {Check ($sap.PropFrame.GetISection($s.id,[ref]$file,[ref]$material,[ref]$t3,[ref]$t2,[ref]$tf,[ref]$tw,[ref]$t2b,[ref]$tfb,[ref]$color,[ref]$notes,[ref]$guid)) 'GetISection';Near ($s.id+'.web') $tw $s.webThickness;Near ($s.id+'.flange') $tf $s.flangeThickness;Near ($s.id+'.bottomWidth') $t2b $s.width;Near ($s.id+'.bottomFlange') $tfb $s.flangeThickness}
      'RHS' {Check ($sap.PropFrame.GetTube_1($s.id,[ref]$file,[ref]$material,[ref]$t3,[ref]$t2,[ref]$tf,[ref]$tw,[ref]$radius,[ref]$color,[ref]$notes,[ref]$guid)) 'GetTube_1';Near ($s.id+'.wall1') $tf $s.thickness;Near ($s.id+'.wall2') $tw $s.thickness;Near ($s.id+'.radius') $radius $s.cornerRadius}
      'RECT' {Check ($sap.PropFrame.GetRectangle($s.id,[ref]$file,[ref]$material,[ref]$t3,[ref]$t2,[ref]$color,[ref]$notes,[ref]$guid)) 'GetRectangle'}
    }
    if($s.shape -in @('ROUND','CHS','L','U','C','Z','BUILT_I')){continue}
    Same ($s.id+'.material') $material $s.material;Near ($s.id+'.depth') $t3 $s.depth;Near ($s.id+'.width') $t2 $s.width
  }
  if($plan.PSObject.Properties.Name -contains 'static'){. (Join-Path $PSScriptRoot 'static-run.ps1')}
  Check ($sap.File.Save($report.modelFile)) 'File.Save'
  Check ($sap.File.OpenFile($report.modelFile)) 'File.OpenFile'
  if($plan.PSObject.Properties['rcBeams']){
    Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) BeamUnits
    $f1=$f2=$f3=$f4=$f5=$f6=0.0;$ii=$jj=0;$flag=$false
    Check ($sap.PropMaterial.GetORebar($rc.steel,[ref]$f1,[ref]$f2,[ref]$f3,[ref]$f4,[ref]$ii,[ref]$jj,[ref]$f5,[ref]$f6,[ref]$flag,0.0)) ReadRebar
    Near 'beam.fy' $f1 ($rc.fy*1000);Near 'beam.fu' $f2 ($rc.fu*1000)
    Check ($sap.PropMaterial.GetMPIsotropic($rc.steel,[ref]$f1,[ref]$f2,[ref]$f3,[ref]$f4,0.0)) ReadEs
    Near 'beam.Es' $f1 ($rc.Es*1000) 0.001
    foreach($v in $rc.sections){
      $n1=$n2=''
      Check ($sap.PropMaterial.GetOConcrete($v.material,[ref]$f1,[ref]$flag,[ref]$f2,[ref]$ii,[ref]$jj,[ref]$f3,[ref]$f4,[ref]$f5,[ref]$f6,0.0)) ReadFc
      Near ($v.id+'.fc') $f1 ($v.fc*1000)
      Check ($sap.PropFrame.GetRebarBeam($v.id,[ref]$n1,[ref]$n2,[ref]$f1,[ref]$f2,[ref]$f3,[ref]$f4,[ref]$f5,[ref]$f6)) ReadBeamCover
      Same ($v.id+'.longitudinal') $n1 $rc.steel;Same ($v.id+'.tie') $n2 $rc.steel
      Near ($v.id+'.ct') $f1 ($v.ct/1000);Near ($v.id+'.cb') $f2 ($v.cb/1000)
    }
    $report.rcBeams=$rc
  }
  if($plan.PSObject.Properties['static'] -and $readFloorSupports){
    Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) 'Reopen.Units'
    Check ($sap.Analyze.RunAnalysis()) 'Reopen.RunAnalysis'
    if($buildingSpectrum -and !$hasSolidSlabs){$report.reopenedSpectrum=Read-BuildingSpectrum $plan.buildingSpectrum $report.buildingSpectrum.adjustments}
    Confirm-ReopenedFloorSupports $srOutputs $srSupports
  }
  foreach($m in $plan.materials){
    if($m.type -ne 'steel' -or !$m.PSObject.Properties['fu']){continue}
    $yf=$uf=$ey=$eu=$a1=$a2=$a3=$slope=0.0;$curve=$hyst=0
    Check ($sap.PropMaterial.GetOSteel_1($m.id,[ref]$yf,[ref]$uf,[ref]$ey,[ref]$eu,[ref]$curve,[ref]$hyst,[ref]$a1,[ref]$a2,[ref]$a3,[ref]$slope,0.0)) 'Reopen.GetOSteel_1'
    Near ($m.id+'.Fy') $yf $m.fy 0.001
    Near ($m.id+'.Fu') $uf $m.fu 0.001
  }
  # Verificar contra el EDB reabierto, no solo contra la definición en memoria.
  foreach($s in $plan.sections){
    $vdepth=$vwidth=$vwebThickness=$vflangeThickness=$vbottomWidth=$vbottomThickness=$vthickness=$vradius=$vlip=$vangle=0.0
    $material='';$file='';$color=0;$notes='';$guid=''
    switch($s.shape){
      'ROUND' {
        Check ($sap.PropFrame.GetCircle($s.id,[ref]$file,[ref]$material,[ref]$vdepth,[ref]$color,[ref]$notes,[ref]$guid)) 'GetCircle'
        Near ($s.id+'.depth') $vdepth $s.depth
      }
      'CHS' {
        Check ($sap.PropFrame.GetPipe($s.id,[ref]$file,[ref]$material,[ref]$vdepth,[ref]$vthickness,[ref]$color,[ref]$notes,[ref]$guid)) 'GetPipe'
        Near ($s.id+'.depth') $vdepth $s.depth
        Near ($s.id+'.thickness') $vthickness $s.thickness
      }
      'U' {
        Check ($sap.PropFrame.GetChannel($s.id,[ref]$file,[ref]$material,[ref]$vdepth,[ref]$vwidth,[ref]$vflangeThickness,[ref]$vwebThickness,[ref]$color,[ref]$notes,[ref]$guid)) 'GetChannel'
        Near ($s.id+'.depth') $vdepth $s.depth
        Near ($s.id+'.width') $vwidth $s.width
        Near ($s.id+'.flangeThickness') $vflangeThickness $s.flangeThickness
        Near ($s.id+'.webThickness') $vwebThickness $s.webThickness
      }
      'L' {
        Check ($sap.PropFrame.GetAngle($s.id,[ref]$file,[ref]$material,[ref]$vdepth,[ref]$vwidth,[ref]$vflangeThickness,[ref]$vwebThickness,[ref]$color,[ref]$notes,[ref]$guid)) 'GetAngle'
        Near ($s.id+'.depth') $vdepth $s.depth
        Near ($s.id+'.width') $vwidth $s.width
        Near ($s.id+'.flangeThickness') $vflangeThickness $s.flangeThickness
        Near ($s.id+'.webThickness') $vwebThickness $s.webThickness
      }
      'C' {
        Check ($sap.PropFrame.GetColdC($s.id,[ref]$file,[ref]$material,[ref]$vdepth,[ref]$vwidth,[ref]$vthickness,[ref]$vradius,[ref]$vlip,[ref]$color,[ref]$notes,[ref]$guid)) 'GetColdC'
        Near ($s.id+'.depth') $vdepth $s.depth
        Near ($s.id+'.width') $vwidth $s.width
        Near ($s.id+'.thickness') $vthickness $s.thickness
        Near ($s.id+'.radius') $vradius $s.radius
        Near ($s.id+'.lip') $vlip $s.lip
      }
      'Z' {
        Check ($sap.PropFrame.GetColdZ($s.id,[ref]$file,[ref]$material,[ref]$vdepth,[ref]$vwidth,[ref]$vthickness,[ref]$vradius,[ref]$vlip,[ref]$vangle,[ref]$color,[ref]$notes,[ref]$guid)) 'GetColdZ'
        Near ($s.id+'.depth') $vdepth $s.depth
        Near ($s.id+'.width') $vwidth $s.width
        Near ($s.id+'.thickness') $vthickness $s.thickness
        Near ($s.id+'.radius') $vradius $s.radius
        Near ($s.id+'.lip') $vlip $s.lip
        Near ($s.id+'.angle') $vangle 90.0
      }
      'BUILT_I' {
        Check ($sap.PropFrame.GetISection($s.id,[ref]$file,[ref]$material,[ref]$vdepth,[ref]$vwidth,[ref]$vflangeThickness,[ref]$vwebThickness,[ref]$vbottomWidth,[ref]$vbottomThickness,[ref]$color,[ref]$notes,[ref]$guid)) 'GetISection'
        Near ($s.id+'.depth') $vdepth $s.depth
        Near ($s.id+'.width') $vwidth $s.width
        Near ($s.id+'.flangeThickness') $vflangeThickness $s.flangeThickness
        Near ($s.id+'.webThickness') $vwebThickness $s.webThickness
        Near ($s.id+'.bottomWidth') $vbottomWidth $s.bottomWidth
        Near ($s.id+'.bottomThickness') $vbottomThickness $s.bottomThickness
      }
      default {continue}
    }
    if($s.shape -notin @('ROUND','CHS','L','U','C','Z','BUILT_I')){continue}
    Same ($s.id+'.material') $material $s.material
    $area=$as2=$as3=$torsion=$i22=$i33=$s22=$s33=$z22=$z33=$r22=$r33=0.0
    Check ($sap.PropFrame.GetSectProps($s.id,[ref]$area,[ref]$as2,[ref]$as3,[ref]$torsion,[ref]$i22,[ref]$i33,[ref]$s22,[ref]$s33,[ref]$z22,[ref]$z33,[ref]$r22,[ref]$r33)) 'Reopen.GetSectProps'
    if(!$report.Contains('profileAreas')){$report.profileAreas=@{}}
    $report.profileAreas[$s.id]=$area
    Near ($s.id+'.reopenedArea') $area $s.expectedArea ([Math]::Max(1e-10,1e-6*$s.expectedArea))
  }
  $pointCount=0;[string[]]$pointList=@();Check ($sap.PointObj.GetNameList([ref]$pointCount,[ref]$pointList)) 'Reopen.PointObj.GetNameList'
  $frameCount=0;[string[]]$frameList=@();Check ($sap.FrameObj.GetNameList([ref]$frameCount,[ref]$frameList)) 'Reopen.FrameObj.GetNameList'
  if($plan.PSObject.Properties.Name -contains 'floorSystem'){. (Join-Path $PSScriptRoot 'floor-points.ps1');$report.auxiliaryPoints=Confirm-FloorAuxiliaryPoints $pointList;$expectedPointCount=$plan.nodes.Count+$report.auxiliaryPoints.Count}else{$expectedPointCount=$plan.nodes.Count}
  if($pointCount -ne $expectedPointCount -or $frameCount -ne $plan.elements.Count){throw 'Los conteos del modelo reabierto no coinciden.'}
  if($plan.PSObject.Properties.Name -contains 'static'){$report.reopenedModifiers=Confirm-StiffnessModifiers $false}
  if($plan.PSObject.Properties.Name -contains 'floorSystem'){$report.reopenedFloors=Confirm-Floors $true}
  if($hasMeshSize){
    $report.reopenedFloorMeshSize=Read-FloorMeshSize
    Near 'Floor.reopenedTargetMeshSize' $report.reopenedFloorMeshSize $plan.floorSystem.meshSize
  }
  if($hasSolidSlabs){. (Join-Path $PSScriptRoot 'solid-slabs-reopen.ps1')}
  if($plan.version -eq '0.8'){$report.reopenedInsertion=@(Confirm-FrameInsertion $false)}
  if($hasCustomSupports){$report.reopenedSupports=@(Confirm-CustomSupports)}
  if($report.Contains('windPanelObjects')){
    Confirm-NexoWindPanelObjects $sap $report.windPanelObjects
    $report.reopenedWindPanelObjects=$true
  }
  $report.reopenCheck=[ordered]@{status='passed';nodes=$plan.nodes.Count;objectNodes=$pointCount;elements=$frameCount;units=$sap.GetPresentUnits().ToString()}
  # Dejar el programa en otra copia evita que un guardado posterior reescriba el EDB comprobado.
  $workingModelFile=Join-Path $out 'nexo-trabajo.edb'
  if(Test-Path -LiteralPath $workingModelFile){throw 'La copia de trabajo ya existe; no se sobrescribe.'}
  Check ($sap.File.Save($workingModelFile)) 'SaveWorkingCopy'
  $activeModelFile=$sap.GetModelFilename($true)
  # IncludePath puede devolver el auxiliar .$et; el nombre de EDB se consulta sin ruta.
  Same 'workingCopy.activeName' ($sap.GetModelFilename($false).Equals('nexo-trabajo.edb',[StringComparison]::OrdinalIgnoreCase)) $true
  Same 'workingCopy.activeDirectory' ([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($activeModelFile)).Equals([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($workingModelFile)),[StringComparison]::OrdinalIgnoreCase)) $true
  $report.workingCopy=[ordered]@{file='nexo-trabajo.edb';active=$true;scope='separate_from_verified_artifact'}
  . (Join-Path $PSScriptRoot 'model-artifact.ps1')
  $report.modelArtifact=Get-ModelArtifact $report.modelFile
  $report.workingCopy.artifact=Get-ModelArtifact $workingModelFile
  $report.status='passed';$report.nodeMap=$pointNames;$report.elementMap=$frameNames
}catch{$report.status='failed';$report.error=$_.Exception.Message;throw}
finally{
  $report.comparisons=@($compare.ToArray());$report.finishedAt=[DateTime]::UtcNow.ToString('o');$report | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath (Join-Path $out 'report.json') -Encoding utf8
  if($CloseCreatedInstance -and $ownsInstance -and $null -ne $api){$null=$api.ApplicationExit($false)}
}
[pscustomobject]@{status=$report.status;model=$report.modelFile;checks=$compare.Count;report=(Join-Path $out 'report.json')} | ConvertTo-Json
