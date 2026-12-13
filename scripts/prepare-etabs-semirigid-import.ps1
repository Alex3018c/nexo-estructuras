param([Parameter(Mandatory)][int]$ProcessId,[Parameter(Mandatory)][string]$OutputDirectory,
 [string]$EtabsPath='C:\Program Files\Computers and Structures\ETABS 23\ETABS.exe',[switch]$ResumeTemplate,[switch]$FinishModifiers)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
function Check([int]$code,[string]$operation){if($code){throw "${operation}: código $code."}}
function Near([string]$name,[double]$actual,[double]$expected){if([Math]::Abs($actual-$expected) -gt 1e-8){throw "No se conservó $name."}}
$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../results-local/etabs/native-tests'))+[IO.Path]::DirectorySeparatorChar
$out=[IO.Path]::GetFullPath($OutputDirectory)
$file=Join-Path $out 'origen.edb'
if(!$out.StartsWith($root,[StringComparison]::OrdinalIgnoreCase) -or (!$FinishModifiers -and (Test-Path -LiteralPath $file))){throw 'Usa una carpeta nueva de ensayos.'}
$running=@(Get-Process ETABS -ErrorAction SilentlyContinue)
if($running.Count -ne 1 -or $running[0].Id -ne $ProcessId -or $running[0].Path -ine $EtabsPath){throw 'Se requiere una única instancia ETABS de ensayo.'}
Add-Type -Path (Join-Path (Split-Path -Parent $EtabsPath) 'ETABSv1.dll')
$sap=([ETABSv1.cHelper][ETABSv1.Helper]::new()).GetObjectProcess('CSI.ETABS.API.ETABSObject',$ProcessId).SapModel
$active=$sap.GetModelFilename($true)
if($FinishModifiers){
 if([IO.Path]::ChangeExtension($active,'.edb') -ine $file -or $sap.GetModelIsLocked()){throw 'No se encontró el EDB de ensayo en edición.'}
}elseif($ResumeTemplate){
 $frames=0;[string[]]$templateFrames=@()
 Check ($sap.FrameObj.GetNameList([ref]$frames,[ref]$templateFrames)) VerifyTemplateFrames
 if($active -ne '(Untitled)' -or $frames -ne 110 -or $sap.GetModelIsLocked()){throw 'La plantilla de ensayo no está lista para continuar.'}
}elseif(!$active.StartsWith($root,[StringComparison]::OrdinalIgnoreCase)){throw 'El modelo activo no es una copia de ensayo.'}
$count=0;[string[]]$names=@()
if(!$FinishModifiers){
New-Item -ItemType Directory -Path $out -Force|Out-Null
if(!$ResumeTemplate){
 Check ($sap.InitializeNewModel([ETABSv1.eUnits]::kN_m_C)) InitializeImportedTrial
 Check ($sap.File.NewSteelDeck(2,4,4,6,3,5,5)) CreateImportedTrial
}
Check ($sap.File.Save($file)) SaveImportedTrial
Check ($sap.AreaObj.GetNameList([ref]$count,[ref]$names)) ReadTemplateDecks
if(!$count){throw 'La plantilla no creó losas.'}
$section=''
Check ($sap.AreaObj.GetProperty($names[0],[ref]$section)) ReadTemplateSection
foreach($name in $names){Check ($sap.AreaObj.Delete($name,[ETABSv1.eItemType]::Objects)) RemoveTemplateDeck}
foreach($block in 0,1){
 $diaphragm="SEMIRIGIDO_${block}"
 Check ($sap.Diaphragm.SetDiaphragm($diaphragm,'Semi-Rigid')) DefineImportedDiaphragm
 foreach($height in 4.0,8.0){
  $left=$block*15.0;$right=$left+10.0
  [double[]]$xs=@($left,$right,$right,$left);[double[]]$ys=@(0,0,10,10);[double[]]$zs=@($height,$height,$height,$height)
  $name=''
  Check ($sap.AreaObj.AddByCoord(4,[ref]$xs,[ref]$ys,[ref]$zs,[ref]$name,$section,'','Global')) CreateImportedDeck
  Check ($sap.AreaObj.SetDiaphragm($name,$diaphragm)) AssignImportedDiaphragm
 }
}
}
Check ($sap.FrameObj.GetNameList([ref]$count,[ref]$names)) ReadTemplateFrames
foreach($name in $names){
 $p=$q='';$x=$y=$z=$u=$v=$w=0.0
 Check ($sap.FrameObj.GetPoints($name,[ref]$p,[ref]$q)) ReadTemplateFramePoints
 Check ($sap.PointObj.GetCoordCartesian($p,[ref]$x,[ref]$y,[ref]$z,'Global')) ReadTemplateFramePoint
 Check ($sap.PointObj.GetCoordCartesian($q,[ref]$u,[ref]$v,[ref]$w,'Global')) ReadTemplateFramePoint
 if([Math]::Abs($z-$w) -lt 3){continue}
 $factor=if([Math]::Min($z,$w) -lt 1 -and $y -lt 8){.09}elseif([Math]::Min($z,$w) -gt 1 -and $x%15 -lt 8){.22}else{1}
 if($factor -lt 1){
  [double[]]$mods=@(1,1,1,1,$factor,$factor,1,1)
  Check ($sap.FrameObj.SetModifiers($name,[ref]$mods,[ETABSv1.eItemType]::Objects)) SetImportedTrialAsymmetry
 }
}
$concreteCount=0;[string[]]$concrete=@()
Check ($sap.PropMaterial.GetNameList([ref]$concreteCount,[ref]$concrete,[ETABSv1.eMatType]::Concrete)) ReadImportedConcrete
if(!$concreteCount){throw 'La plantilla no creó hormigón.'}
$meshSection='LOSA_MALLA'
Check ($sap.PropArea.SetSlab($meshSection,[ETABSv1.eSlabType]::Slab,[ETABSv1.eShellType]::ShellThin,$concrete[0],.12,-1,'','')) DefineImportedShell
Check ($sap.AreaObj.GetNameList([ref]$count,[ref]$names)) ReadImportedDecks
foreach($name in $names){Check ($sap.AreaObj.SetProperty($name,$meshSection,[ETABSv1.eItemType]::Objects)) AssignImportedShell}
. (Join-Path $PSScriptRoot '../connectors/etabs/floor-mesh.ps1')
Set-FloorMeshSize 2.5
Check ($sap.File.Save($file)) SaveImportedTrial
$file
