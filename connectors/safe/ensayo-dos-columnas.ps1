# Ensayo de intercambio geométrico, sin dimensionamiento ni análisis.
param(
 [Parameter(Mandatory)][string]$Proyecto,
 [string]$SafeExe=$env:NEXO_SAFE_PATH,
 [string]$Transferencia
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$root=Split-Path (Split-Path $PSScriptRoot)
if(!$SafeExe){
 $install=Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*' | Where-Object {
  $_.PSObject.Properties['DisplayName'] -and $_.DisplayName -eq 'SAFE 23'
 } | Select-Object -First 1
 if(!$install){throw 'Configura NEXO_SAFE_PATH con la ruta de SAFE.exe.'}
 $SafeExe=Join-Path $install.InstallLocation 'SAFE.exe'
}
$exe=(Resolve-Path -LiteralPath $SafeExe).Path
$dll=Join-Path (Split-Path $exe) 'SAFEv1.dll'
$source=(Resolve-Path -LiteralPath $Proyecto).Path
$bytes=[IO.File]::ReadAllBytes($source)
$model=[Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json
if($model.project.purpose -ne 'demonstration' -or $model.project.units.length -ne 'm'){
 throw 'Se requiere un modelo de demostración en metros.'
}
if(!$Transferencia){
if($model.elements.Count -ne 2){throw 'El ensayo geométrico requiere dos columnas.'}
$footings=foreach($fixture in @(
 @{member='COL';base='BASE';width=1.6;depth=1.8;thickness=0.4},
 @{member='CONTROL';base='BASE2';width=2.0;depth=2.2;thickness=0.5}
)){
 $column=@($model.elements | Where-Object id -CEQ $fixture.member)
 $node=@($model.nodes | Where-Object id -CEQ $fixture.base)
 if($column.Count -ne 1 -or $node.Count -ne 1 -or $column[0].type -ne 'column' -or
    $column[0].start -cne $fixture.base -or $node[0].support -ne 'fixed' -or $node[0].z -ne 0){
  throw "Apoyo incompatible con el ensayo de $($fixture.member)."
 }
 $fixture.x=$node[0].x
 $fixture.y=$node[0].y
 $fixture.section=$column[0].section
 $fixture
}
if($footings[0].x -ne 0 -or $footings[1].x -ne 5 -or $footings[0].y -ne 0 -or $footings[1].y -ne 0){
 throw 'La geometría difiere del piloto BP1.'
}
}
if(Get-Process SAFE -ErrorAction SilentlyContinue){throw 'SAFE está abierto. El ensayo requiere una instancia independiente.'}
Add-Type -Path $dll
if($Transferencia){
 $transfer=Get-Content -LiteralPath $Transferencia -Raw | ConvertFrom-Json
 $folder=Split-Path (Resolve-Path -LiteralPath $Transferencia).Path
  . (Join-Path $PSScriptRoot 'geometria.ps1')
 $soil=$null
 $analyze=$false
 if($transfer.PSObject.Properties['soil']){
  $soil=$transfer.soil
  $analyze=$null -ne $soil.PSObject.Properties['settlementLimit']
  if($analyze){. (Join-Path $PSScriptRoot 'analisis.ps1')}
  . (Join-Path $PSScriptRoot 'zapatas.ps1')
 }
 $footings=@(Get-SafeSupports)
 if(Test-Path -LiteralPath (Join-Path $folder 'Cimentaciones.fdb')){throw 'Ya existe el FDB.'}
 . (Join-Path $PSScriptRoot 'reacciones.ps1')
} else {
 $folder=Join-Path $root ('results-local/safe/'+[guid]::NewGuid().ToString('N'))
 New-Item -ItemType Directory -Path $folder | Out-Null
}
$filename=if($Transferencia){'Cimentaciones.fdb'}else{'Dos-columnas.fdb'}
$file=Join-Path $folder $filename
$tolerance=1e-6
$report=[ordered]@{
 status='iniciado';scope='Geometría ficticia sin cargas, suelo ni análisis'
 sourceSha256=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes))
 safeVersion=(Get-Item -LiteralPath $exe).VersionInfo.FileVersion
 apiSha256=(Get-FileHash -LiteralPath $dll).Hash
 units='kN_m_C';tolerance_m=$tolerance;footings=$footings
}
Write-Output $folder
function Assert-SafeCode([int]$Code,[string]$Operation){
 if($Code -ne 0){throw "SAFE devolvió $Code en $Operation."}
}
function Get-SafeNames($Objects){
 $count=0
 [string[]]$names=@()
 Assert-SafeCode ($Objects.GetNameList([ref]$count,[ref]$names)) 'GetNameList'
 if($count -gt 0){$names}
}
function Read-SafePoint([string]$Name){
 $x=0.0;$y=0.0;$z=0.0
 Assert-SafeCode ($sap.PointObj.GetCoordCartesian($Name,[ref]$x,[ref]$y,[ref]$z,'Global')) "Coordenadas de $Name"
 [ordered]@{name=$Name;x=$x;y=$y;z=$z}
}
function Test-SafeGeometry {
 Assert-SafeCode ($sap.SetPresentUnits([SAFEv1.eUnits]::kN_m_C)) 'Unidades'
 if($sap.GetPresentUnits().ToString() -ne $report.units){throw 'Unidades incorrectas.'}
 $areas=@(Get-SafeNames $sap.AreaObj)
 $points=@(Get-SafeNames $sap.PointObj)
 if($Transferencia){Test-SafeSupports;return}
 if($areas.Count -ne 2 -or $points.Count -ne 10){throw "Inventario inesperado: $($areas.Count) áreas, $($points.Count) puntos."}
 foreach($f in $footings){
  $property=''
  Assert-SafeCode ($sap.AreaObj.GetProperty($f.area,[ref]$property)) 'Propiedad de zapata'
  $kind=[SAFEv1.eSlabType]::Slab
  $shell=[SAFEv1.eShellType]::ShellThin
  $material='';$thickness=0.0;$color=0;$notes='';$guid=''
  Assert-SafeCode ($sap.PropArea.GetSlab($property,[ref]$kind,[ref]$shell,[ref]$material,[ref]$thickness,[ref]$color,[ref]$notes,[ref]$guid)) 'Leer sección'
  if($property -cne $f.property -or $kind.ToString() -ne 'Footing' -or $shell.ToString() -ne 'ShellThick' -or
     $material -ne '4000Psi' -or [math]::Abs($thickness-$f.thickness) -gt $tolerance){throw "Sección distinta en $property."}
  $n=0;[string[]]$ids=@()
  Assert-SafeCode ($sap.AreaObj.GetPoints($f.area,[ref]$n,[ref]$ids)) 'Vértices'
  $vertices=@(foreach($id in $ids){Read-SafePoint $id})
  if($n -ne 4){throw 'La zapata debe tener cuatro vértices.'}
  foreach($i in 0..3){
   $matches=@($vertices | Where-Object {
    [math]::Abs($_.x-$f.xs[$i]) -le $tolerance -and [math]::Abs($_.y-$f.ys[$i]) -le $tolerance -and [math]::Abs($_.z) -le $tolerance
   })
   if($matches.Count -ne 1){throw "Vértice $i distinto en $property."}
  }
  $center=Read-SafePoint $f.point
  if([math]::Abs($center.x-$f.x) -gt $tolerance -or [math]::Abs($center.y-$f.y) -gt $tolerance -or
     [math]::Abs($center.z) -gt $tolerance){throw "Centro distinto en $property."}
  [ordered]@{member=$f.member;center=$center;vertices=$vertices;property=$property;thickness=$thickness;material=$material;type=$kind.ToString();shell=$shell.ToString()}
 }
}
$helper=[SAFEv1.cHelper][SAFEv1.Helper]::new()
try {
 if($Transferencia){
  if($transfer.sourceHash -ne $report.sourceSha256){throw 'La entrada de Nexo cambió.'}
  $report.scope='Acciones globales de ETABS en el mismo punto. Sin suelo ni análisis de SAFE.'
  if($soil){$report.scope='Zapatas preliminares. Acciones al plano de contacto. Peso de cimentación solo en servicio. Sin análisis.'}
  if($analyze){$report.scope='Análisis vertical de servicio con balasto lineal. Sin estabilidad lateral ni diseño.'}
  if($soil -and $soil.PSObject.Properties['design']){$report.scope='Servicio y resistencia vertical. Las capacidades y el armado preliminar se calculan en Nexo.'}
  $report.etabs=$transfer
  $report.loadTolerance=1e-6
 }
 foreach($phase in 'create','reopen'){
  $api=$helper.CreateObject($exe)
  if(!$api){throw 'No se pudo crear la instancia de SAFE.'}
  try {
   Assert-SafeCode ($api.ApplicationStart()) 'ApplicationStart'
   $sap=$api.SapModel
   $version='';$number=0.0
   Assert-SafeCode ($sap.GetVersion([ref]$version,[ref]$number)) 'GetVersion'
   $report.apiVersion=$version
   if($sap.GetModelFilename($true) -notin @('','(Untitled)',$null)){throw 'SAFE abrió un archivo inesperado.'}
   Assert-SafeCode ($sap.InitializeNewModel([SAFEv1.eUnits]::kN_m_C)) 'InitializeNewModel'
   if($phase -eq 'create'){
    Assert-SafeCode ($sap.File.NewBlank()) 'NewBlank'
    if($Transferencia){Add-SafeSupports}else{
    foreach($f in $footings){
     $f.property='Z-'+$f.member
     Assert-SafeCode ($sap.PropArea.SetSlab($f.property,[SAFEv1.eSlabType]::Footing,[SAFEv1.eShellType]::ShellThick,'4000Psi',$f.thickness,-1,'Ensayo ficticio','')) 'Definir zapata'
     $left=$f.x-$f.width/2;$right=$f.x+$f.width/2
     $bottom=$f.y-$f.depth/2;$top=$f.y+$f.depth/2
     [double[]]$xs=@($left,$right,$right,$left)
     [double[]]$ys=@($bottom,$bottom,$top,$top)
     [double[]]$zs=@(0,0,0,0)
     $f.xs=$xs.Clone();$f.ys=$ys.Clone()
     $area='';$point=''
     Assert-SafeCode ($sap.AreaObj.AddByCoord(4,[ref]$xs,[ref]$ys,[ref]$zs,[ref]$area,$f.property,$f.member,'Global')) 'Crear área'
     Assert-SafeCode ($sap.PointObj.AddCartesian($f.x,$f.y,0,[ref]$point,$f.base,'Global',$false,0)) 'Crear punto de columna'
     $f.area=$area;$f.point=$point
    }
    }
    $report.beforeSave=@(Test-SafeGeometry)
    if($Transferencia){Write-SafeActions;if($analyze){Set-ServiceAnalysis}}
    Assert-SafeCode ($sap.File.Save($file)) 'Guardar FDB'
    $report.fileSha256=(Get-FileHash -LiteralPath $file).Hash
   } else {
    # Releer solo el FDB para descartar dependencia del respaldo o de archivos auxiliares.
    $checkDir=Join-Path $folder 'relectura'
    New-Item -ItemType Directory -Path $checkDir | Out-Null
    $copy=Join-Path $checkDir $filename
    Copy-Item -LiteralPath $file -Destination $copy
    $report.reopenedSha256=(Get-FileHash -LiteralPath $copy).Hash
    if($report.reopenedSha256 -ne $report.fileSha256){throw 'La copia difiere del FDB guardado.'}
    Assert-SafeCode ($sap.File.OpenFile($copy)) 'Reabrir FDB'
    if($sap.GetModelFilename($true) -ine $copy){throw 'SAFE abrió otra ruta.'}
    $report.afterOpen=@(Test-SafeGeometry)
    if($Transferencia){$report.actions=@(Read-SafeActions);if($soil){$report.weights=@(Read-FoundationWeights)};if($analyze){Invoke-ServiceAnalysis}}
   }
  } finally {Assert-SafeCode ($api.ApplicationExit($false)) 'Cerrar instancia propia'}
 }
 if((Get-FileHash -LiteralPath $file).Hash -ne $report.fileSha256){throw 'Cambió el FDB al releerlo.'}
 $report.status=if($Transferencia){'releido'}else{'verificado'}
 Write-Output "$($report.status): $file"
} catch {
 $report.status='fallido'
 $report.error=$_.Exception.Message
 throw
} finally {
 $report | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath (Join-Path $folder 'cotejo.json') -Encoding utf8NoBOM
}
