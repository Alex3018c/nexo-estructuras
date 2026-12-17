param(
 [Parameter(Mandatory)][string]$IdeaDir,
 [Parameter(Mandatory)][string]$Plantilla,
 [Parameter(Mandatory)][string]$Carpeta,
 [switch]$Lote
)
$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Reflection;
using System.Runtime.Loader;
public sealed class NexoIdeaMetadata : AssemblyLoadContext {
 private readonly string directory;
 public NexoIdeaMetadata(string path) : base(true) { directory=path; }
 protected override Assembly Load(AssemblyName name) {
  string candidate=Path.Combine(directory,name.Name+".dll");
  return File.Exists(candidate) ? LoadFromAssemblyPath(candidate) : null;
 }
 protected override IntPtr LoadUnmanagedDll(string name) {
  string file=name.EndsWith(".dll",StringComparison.OrdinalIgnoreCase)?name:name+".dll";
  foreach(string root in new [] { directory, Path.Combine(directory,"runtimes","win-x64","native") }) {
   string candidate=Path.Combine(root,file);
   if(File.Exists(candidate)) return LoadUnmanagedDllFromPath(candidate);
  }
  return IntPtr.Zero;
 }
}
'@

$folder=(Resolve-Path -LiteralPath $IdeaDir).Path
$ctx=[NexoIdeaMetadata]::new($folder)
function Read-Assembly([string]$file) {
 $ctx.LoadFromAssemblyPath((Join-Path $folder $file))
}
function Confirm-Value($actual,$expected,[double]$tolerance,[string]$label) {
 if(![double]::IsFinite([double]$actual) -or [Math]::Abs([double]$actual-[double]$expected) -gt $tolerance) {
  throw "La relectura de IDEA difiere en $label."
 }
}

$templateHash=(Get-FileHash -LiteralPath $Plantilla).Hash
if($templateHash -ne '9AE08B5EC92D29B9038778FB01BEECBFB6C6DFF08EA169098FE3D9BDF5C72267') {
 throw 'La plantilla local BP1 no coincide con la copia verificada.'
}
$ideaVersion=(Get-Item -LiteralPath (Join-Path $folder 'IdeaRS.ConnectionLink.dll')).VersionInfo.ProductVersion
if($ideaVersion -ne '26.1.0.5973') { throw "La versión IDEA $ideaVersion no está validada para la escritura local de BP1." }

# Compatibilidad del proceso con el serializador de IDEA 26.1 y su reserva normal de plaza.
[AppContext]::SetSwitch('System.Runtime.Serialization.EnableUnsafeBinaryFormatterSerialization',$true)
$null=Read-Assembly 'System.Runtime.Serialization.Formatters.dll'
$linkType=(Read-Assembly 'IdeaRS.ConnectionLink.dll').GetType('IdeaRS.ConnectionLink.ConnectionLink')
$archive=(Read-Assembly 'IdeaRS.IdeaProject.dll').GetType('IdeaRs.IdeaProject.IdeaProjectTools')
$reader=(Read-Assembly 'IdeaStatiCa.ConnectionChecks.dll').GetType('ConModeler.DataProviderService.ConProjectTools')
function Write-BaseProject([string]$directory) {
 $request=Get-Content -LiteralPath (Join-Path $directory 'entrada.json') -Raw | ConvertFrom-Json
 if($request.preliminary.family -and $request.preliminary.family -ne 'BP1'){throw 'Esta familia no corresponde a la plantilla BP1.'}
 $work=Join-Path $directory 'modelo'
 $verify=Join-Path $directory 'verificacion'
 $file=Join-Path $directory 'placa-base-U1.ideaCon'

 $null=New-Item -ItemType Directory -Path $work,$verify
 $archive::ExtractProjectToDir($Plantilla,$work)
 $sourceData=Join-Path $work 'ModelerData/Data.wsCon'
 $operationPath="//*[local-name()='OpCommands']"
 $before=[xml](Get-Content -LiteralPath $sourceData -Raw)
 $beforePlate=$before.SelectSingleNode($operationPath)
 $project=$reader::ReadConnectionData($sourceData)
 $joint=@($project.Connections.Values)[0]
 $profile=@($project.CrossSection.Values)[0]
 $beam=@($joint.Beams.Values)[0]
 $operation=@($joint.OpCommands.Values)[0]
 $load=@($joint.Loads.Values)[0]
 $force=@($joint.Forces.Values)[0]
 if($project.Connections.Count -ne 1 -or $joint.Beams.Count -ne 1 -or $project.CrossSection.Count -ne 1 -or
    $joint.OpCommands.Count -ne 1 -or $operation.Name -ne 'BP1' -or !$operation.IsActive -or
    $joint.Loads.Count -ne 1 -or $joint.Forces.Count -ne 1 -or $load.Name -ne 'U1' -or
    $force.BeamId -ne $beam.Id -or $force.LoadId -ne $load.Id) {
  throw 'La plantilla BP1 no contiene una columna y un efecto U1 compatibles.'
 }

 $material=@($profile.GetMaterials())[0]
 # La plantilla verificada usa el perfil I armado de acero Iwn.
 if($profile.CssType.ToString() -ne 'Steel' -or $profile.LibraryId -ne '0c8e13ba-de2e-40a2-8733-0db431462a6f' -or
    $material.Name -ne 'A572 Gr.50') { throw 'Perfil I de acero inesperado en la plantilla BP1.' }
 $s=$request.section
 $dimensions=@{7=$s.depth; 4=$s.width; 10=$s.width}
 $thicknesses=@{3=$s.flangeThickness; 9=$s.flangeThickness; 6=$s.webThickness}
 $plateType=$profile.GetType().Assembly.GetType('IdeaRS.WsLibCssService.PlateMprlData',$true)
 $newProfile=$profile.Clone()
 $sectionData=$newProfile.LibData.Clone()
 foreach($id in $dimensions.Keys) { $sectionData.WriteDouble($id,$dimensions[$id]) }
 foreach($id in $thicknesses.Keys) {
  $plate=$sectionData.ReadObject($id,$plateType)
  $plate.Thickness=$thicknesses[$id]
  $plate.Name=($plate.Thickness*1000).ToString('G',[Globalization.CultureInfo]::InvariantCulture)
  $sectionData.WriteObject($id,$plate)
 }
 $sectionData.ShortName=$s.id
 $newProfile.WriteData($sectionData)
 $newProfile.Name=$s.id
 $newProfile.WriteDataName($s.id)
 $project.CrossSection[$profile.Id]=$newProfile

 $detail=$request.preliminary
 if($detail) {
  $data=$operation.Data
  $plate=$data.ReadObject(151,$plateType)
  $plate.Thickness=$detail.thickness_mm/1000
  $plate.Name=$detail.thickness_mm.ToString([Globalization.CultureInfo]::InvariantCulture)
  $data.WriteObject(151,$plate)
  foreach($id in 3,4,9,10) { $data.WriteDouble($id,$detail.projection_mm/1000) }
  $weldType=@($ctx.Assemblies | ForEach-Object { $_.GetType('ConModeler.ConnectionPlugIn.WeldDataCmdProp') } | Where-Object {$_})[0]
  foreach($id in 25,32,33,105) {
   $weld=$data.ReadObject($id,$weldType)
   $weld.Size=$detail.weld_mm/1000
   $data.WriteObject($id,$weld)
  }
  $data.WriteDouble(103,$detail.weld_mm/1000)
 }

 $joint.Header.ConnectionID=[guid]::NewGuid()
 $joint.Header.Name=$request.node.id
 $joint.Header.Position.X=$request.node.x
 $joint.Header.Position.Y=$request.node.y
 $joint.Header.Position.Z=$request.node.z
 $beam.Name=$request.member
 $description=$request.sourceCombination+' · '+$request.project
 if($detail.sharedSupport){$description+=' · Solo columna, revisar el nudo compartido'}
 $load.Description=$description
 foreach($key in 'N','Vy','Vz','Mx','My','Mz') { $force.$key=$request.forces.$key }

 $writer=$reader::WriteProjToFileAsync($project,$work,$file,$false,'Nexo',$null)
 $writer.GetAwaiter().GetResult() | Out-Null
 $archive::ExtractProjectToDir($file,$verify)
 $outputData=Join-Path $verify 'ModelerData/Data.wsCon'
 $saved=$reader::ReadConnectionData($outputData)
 $conn=@($saved.Connections.Values)[0]
 $savedBeam=@($conn.Beams.Values)[0]
 $savedLoad=@($conn.Loads.Values)[0]
 $savedForce=@($conn.Forces.Values)[0]
 if($saved.Connections.Count -ne 1 -or $conn.Beams.Count -ne 1 -or $savedBeam.Name -cne $request.member -or
    $conn.Header.Name -cne $request.node.id -or $conn.Header.ConnectionID -ne $joint.Header.ConnectionID -or
    $conn.Loads.Count -ne 1 -or $savedLoad.Name -cne 'U1' -or $conn.Forces.Count -ne 1 -or
    $savedForce.BeamId -ne $savedBeam.Id -or $savedForce.LoadId -ne $savedLoad.Id) {
  throw 'La relectura no confirmó el nodo, la columna y U1.'
 }

 if($savedLoad.Description -cne $description){throw 'Cambió la referencia de la combinación de origen.'}
 $after=[xml](Get-Content -LiteralPath $outputData -Raw)
 $afterPlate=$after.SelectSingleNode($operationPath)
 if($detail) {
  $savedOperation=@($conn.OpCommands.Values)[0]
  if($conn.OpCommands.Count -ne 1 -or $savedOperation.Name -cne 'BP1' -or !$savedOperation.IsActive) { throw 'La relectura no confirmó BP1.' }
  $data=$savedOperation.Data
  Confirm-Value ($data.ReadObject(151,$plateType).Thickness) ($detail.thickness_mm/1000) 1e-8 'espesor de BP1'
  foreach($id in 3,4,9,10) { Confirm-Value ($data.ReadDouble($id)) ($detail.projection_mm/1000) 1e-8 "vuelo de BP1 $id" }
  foreach($id in 25,32,33,105) { Confirm-Value ($data.ReadObject($id,$weldType).Size) ($detail.weld_mm/1000) 1e-8 "soldadura de BP1 $id" }
  Confirm-Value ($data.ReadDouble(103)) ($detail.weld_mm/1000) 1e-8 'soldadura de BP1'
  foreach($tree in $beforePlate,$afterPlate) {
   foreach($id in 3,4,9,10,25,32,33,103,105,151) {
    $entry=$tree.SelectSingleNode(".//*[local-name()='KeyValueOfintDataRec5AD2XczX'][*[local-name()='Key']='$id']")
    if(!$entry){throw "La plantilla o BP1 guardada no contiene el parámetro $id."}
    $null=$entry.ParentNode.RemoveChild($entry)
   }
  }
 }
 if(!$beforePlate -or !$afterPlate -or $beforePlate.InnerXml -cne $afterPlate.InnerXml) {
  throw 'El archivo guardado cambió el detalle de placa BP1.'
 }
 foreach($axis in 'X','Y','Z') { Confirm-Value $conn.Header.Position.$axis $request.node.$axis 1e-8 "coordenada $axis" }
 $savedProfile=$saved.CrossSection[$profile.Id]
 if(!$savedProfile -or $savedProfile.Name -cne $s.id -or $savedProfile.CssType -ne $profile.CssType -or
    $savedProfile.LibraryId -ne $profile.LibraryId -or @($savedProfile.GetMaterials())[0].Name -ne $material.Name) {
  throw 'La relectura no confirmó el perfil I armado de acero de la columna.'
 }
 $actual=$savedProfile.LibData
 foreach($id in $dimensions.Keys) { Confirm-Value ($actual.ReadDouble($id)) $dimensions[$id] 1e-8 "dimensión de sección $id" }
 foreach($id in $thicknesses.Keys) { Confirm-Value ($actual.ReadObject($id,$plateType).Thickness) $thicknesses[$id] 1e-8 "espesor de sección $id" }
 foreach($key in 'N','Vy','Vz','Mx','My','Mz') { Confirm-Value $savedForce.$key $request.forces.$key .005 $key }

 [ordered]@{
  idea=$ideaVersion; efecto=$savedLoad.Name; placa='BP1'; columna=$savedBeam.Name; nodo=$conn.Header.Name
  fuerzasN_Nm=$request.forces; seccion=$s; tipoSeccion=$savedProfile.CssType.ToString(); bibliotecaSeccion=$savedProfile.LibraryId
  predimensionamiento=$detail
  toleranciaFuerzas=.005; toleranciaGeometria=1e-8
  etabs=$request.etabsVersion; modeloSha256=$request.sourceHash; informeSha256=$request.reportHash
  plantillaSha256=$templateHash; archivoSha256=(Get-FileHash -LiteralPath $file).Hash
 }
}

$link=$null
try {
 $task=$linkType::CreateInstanceAsync()
 if(!$task.Wait(30000)) { throw 'NEXO_IDEA_SEAT_UNAVAILABLE: IDEA no terminó la reserva de plaza en 30 segundos.' }
 $link=$task.GetAwaiter().GetResult()
 if(!$link -or !$linkType.GetField('reservedSeat',[Reflection.BindingFlags]'NonPublic,Instance').GetValue($link)) {
  throw 'NEXO_IDEA_SEAT_UNAVAILABLE: IDEA no confirmó una plaza para la exportación.'
 }
 if($Lote){
  $manifest=Get-Content -LiteralPath (Join-Path $Carpeta 'lote.json') -Raw | ConvertFrom-Json
  @($manifest | ForEach-Object {
   if($_ -notmatch '^[0-9a-f-]{36}$'){ throw 'Identificador inválido en el lote BP1.' }
   Write-BaseProject (Join-Path (Split-Path $Carpeta -Parent) $_)
  }) | ConvertTo-Json -AsArray -Depth 8 -Compress
 }else{
  Write-BaseProject $Carpeta | ConvertTo-Json -Depth 8 -Compress
 }
} finally {
 if($link) { $null=$link.DisposeAsync().AsTask().Wait(5000) }
}
