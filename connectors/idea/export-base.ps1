param(
 [Parameter(Mandatory)][string]$IdeaDir,
 [Parameter(Mandatory)][string]$Plantilla,
 [Parameter(Mandatory)][string]$Carpeta,
 [switch]$Lote
)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'archive-loader.ps1')
function Confirm-Value($actual,$expected,[double]$tolerance,[string]$label) {
 if(![double]::IsFinite([double]$actual) -or [Math]::Abs([double]$actual-[double]$expected) -gt $tolerance) {
  throw "La relectura de IDEA difiere en $label."
 }
}

$templateBytes=[IO.File]::ReadAllBytes($Plantilla)
$templateHash=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($templateBytes))
$nexo = $templateHash -eq '1B55974F58538ABEF90248E6644104FDCDC0D59F2E437AAA109958196D9AA48B'
if(!$nexo -and $templateHash -ne '9AE08B5EC92D29B9038778FB01BEECBFB6C6DFF08EA169098FE3D9BDF5C72267') {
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
. (Join-Path $PSScriptRoot 'reinforced-project.ps1')
# BP1 asignada. El catálogo mide el paso entre ejes y el pedestal en ancho, fondo y altura.
function Set-BaseSupport($data,$assembly,$detail){
 $width=($detail.pedestal_m[0]-$detail.width_mm/1000)/2
 $depth=($detail.pedestal_m[1]-$detail.depth_mm/1000)/2
 $offset=([string][math]::Round($width,9))+' '+([string][math]::Round($depth,9))
 if($width -le 0 -or $depth -le 0 -or $cmdTools::IsOffsetValid($offset)){throw 'Márgenes de pedestal BP1 incompatibles.'}
 $data.WriteString(13,$offset)
 $data.WriteDouble(18,$detail.pedestal_m[2])
 foreach($id in 407,412){$data.WriteEnum($id,'Axis')}
 foreach($id in 404,409,425,426){
  $xml=Read-Record $data.Data[$id].Data
  $xml.DocumentElement.FirstChild.FirstChild.Value=[string]($detail.anchorPitch_mm/2000)
  $data.Data[$id].Data=ConvertTo-Record $xml
 }
 $data.WriteDouble(419,$detail.anchorEmbedment_mm/1000)
 $assembly.WriteDouble(15,$detail.hole_mm/1000)
 $head=$detail.review.anchorage.head
 if($head){
  $data.WriteEnum(438,'CastInPlace')
  $data.WriteEnum(439,'WasherPlate')
  $data.WriteEnum(440,'WasherPlateCircular')
  $data.WriteDouble(421,$head.diameter_mm/1000)
  $assembly.WriteDouble(19,$head.thickness_mm/1000)
 }
}
function Read-BaseSupport($data,$assembly){
 if($data.ReadEnum(403) -ne 'Cartesian' -or $data.ReadEnum(406) -ne 'Symmetrical' -or $data.ReadEnum(411) -ne 'Symmetrical' -or
    $data.ReadEnum(407) -ne 'Axis' -or $data.ReadEnum(412) -ne 'Axis'){throw 'Cuadrícula BP1 incompatible.'}
 $offsets=$data.ReadString(13).Split(' ')
 if($offsets.Count -ne 2){throw 'Márgenes BP1 incompletos.'}
 $steps=foreach($id in 404,409,425,426){
  $xml=Read-Record $data.Data[$id].Data
  $group=$xml.DocumentElement.FirstChild
  if($xml.DocumentElement.ChildNodes.Count -ne 1 -or $group.ChildNodes.Count -ne 1 -or $group.FirstChild.Count -ne 1){throw 'Distribución BP1 incompatible.'}
  [double]$group.FirstChild.Value*1000
 }
 $head=$null
 if($data.ReadEnum(438) -eq 'CastInPlace'){
  if($data.ReadEnum(439) -ne 'WasherPlate' -or $data.ReadEnum(440) -ne 'WasherPlateCircular'){throw 'Cabeza BP1 incompatible.'}
  $head=@($data.ReadDouble(421)*1000; $assembly.ReadDouble(19)*1000)
 }
 return @{
  pedestal_m=@(($s.width+$data.ReadDouble(9)+$data.ReadDouble(10)+2*[double]$offsets[0]);($s.depth+$data.ReadDouble(3)+$data.ReadDouble(4)+2*[double]$offsets[1]);$data.ReadDouble(18))
  semipasos_mm=$steps; cabeza_mm=$head; diametro_mm=$assembly.ReadDouble(14)*1000
  agujero_mm=$assembly.ReadDouble(15)*1000; empotramiento_mm=$data.ReadDouble(419)*1000
 }
}
function Write-BaseProject([string]$directory) {
 $request=Get-Content -LiteralPath (Join-Path $directory 'entrada.json') -Raw | ConvertFrom-Json
 $full=$request.reinforcement
 $starter=$request.scope -eq 'column-loads'
 if(!$starter -and $request.preliminary.family -and $request.preliminary.family -ne 'BP1'){throw 'Esta familia no corresponde a la plantilla BP1.'}
 $work=Join-Path $directory 'modelo'
 $verify=Join-Path $directory 'verificacion'
 $file=Join-Path $directory $(if($full){'reforzada.ideaCon'}elseif($starter){'columna-SIN-PLACA.ideaCon'}else{'placa-base-U1.ideaCon'})

 $null=New-Item -ItemType Directory -Path $work,$verify
 if($nexo){
  $sourceData=Join-Path $directory 'Nexo-BP1.xml'
  [IO.File]::WriteAllBytes($sourceData,$templateBytes)
  $type=$reader.GetMethods() | Where-Object Name -eq ReadConnectionData | Select-Object -First 1 -ExpandProperty ReturnType
  $serializer=[Runtime.Serialization.DataContractSerializer]::new($type)
  $stream=[IO.MemoryStream]::new($templateBytes,$false)
  try{$project=$serializer.ReadObject($stream)}finally{$stream.Dispose()}
 }else{
  $archive::ExtractProjectToDir($Plantilla,$work)
  $sourceData=Join-Path $work 'ModelerData/Data.wsCon'
  $project=$reader::ReadConnectionData($sourceData)
 }
 $operationPath="//*[local-name()='OpCommands']"
 $before=[xml](Get-Content -LiteralPath $sourceData -Raw)
 $beforePlate=$before.SelectSingleNode($operationPath)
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

 $detail=if(!$starter){$request.preliminary}
 if($starter){
  $joint.OpCommands.Clear()
  $joint.Loads.Clear()
  $joint.Forces.Clear()
  $index=0
  foreach($row in $request.effects){
   $index++
   $l=[Activator]::CreateInstance($load.GetType())
   $f=[Activator]::CreateInstance($force.GetType())
   $l.Id=$index;$l.Name=$row.name;$l.IsActive=$true;$l.Purpose=$load.Purpose
   $l.Description=if($full){"$($row.id) · $($request.family) · ensayo"}else{"Solo columna · $($row.id) · $($request.family) pendiente de modelar"}
   $l.InternalForces=[Collections.Generic.List[int]]::new()
   $l.InternalForces.Add($index)
   $f.Id=$index;$f.LoadId=$index;$f.BeamId=$beam.Id
   $f.IsBegin=$force.IsBegin;$f.AbsPosition=$force.AbsPosition;$f.ForceIn=$force.ForceIn
   foreach($key in 'N','Vy','Vz','Mx','My','Mz'){$f.$key=$row.forces.$key}
   $joint.Loads.Add($index,$l);$joint.Forces.Add($index,$f)
  }
 }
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
  Set-BaseSupport $data $project.BoltAssembly[1].LibData $detail
 }

 if($full){Add-Reinforcement $full}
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
 $savedLoad=if($starter){$conn.Loads[1]}else{@($conn.Loads.Values)[0]}
 $savedForce=if($starter){$conn.Forces[1]}else{@($conn.Forces.Values)[0]}
 if($saved.Connections.Count -ne 1 -or $conn.Beams.Count -ne 1 -or $savedBeam.Name -cne $request.member -or
    $conn.Header.Name -cne $request.node.id -or $conn.Header.ConnectionID -ne $joint.Header.ConnectionID -or
    (!$starter -and ($conn.Loads.Count -ne 1 -or $conn.Forces.Count -ne 1)) -or $savedLoad.Name -cne 'U1' -or
    $savedForce.BeamId -ne $savedBeam.Id -or $savedForce.LoadId -ne $savedLoad.Id) {
  throw 'La relectura no confirmó el nodo, la columna y U1.'
 }

 $readback=@()
 if($starter){
  if($conn.OpCommands.Count -ne $(if($full){1+3*$full.ribs.Count}else{0}) -or $conn.Loads.Count -ne $index -or $conn.Forces.Count -ne $index){throw 'Inventario incorrecto de la columna sin placa.'}
  foreach($k in 1..$index){
   $row=$request.effects[$k-1];$l=$conn.Loads[$k];$f=$conn.Forces[$k]
   if(!$f -or !$l -or $l.Name -cne $row.name -or !$l.IsActive -or $l.InternalForces.Count -ne 1 -or
      $l.InternalForces[0] -ne $k -or $f.BeamId -ne $savedBeam.Id -or $f.LoadId -ne $k -or
      $f.IsBegin -ne $force.IsBegin -or $f.ForceIn -ne $force.ForceIn -or $f.AbsPosition -ne $force.AbsPosition){
    throw "Vínculo de carga incorrecto $k"
   }
   $values=[ordered]@{}
   foreach($key in 'N','Vy','Vz','Mx','My','Mz'){
    Confirm-Value $f.$key $row.forces.$key .005 "$($l.Name) $key"
    $values[$key]=$f.$key
   }
   $readback+=@{id=$row.id;name=$l.Name;forces=$values}
  }
 }elseif($savedLoad.Description -cne $description){throw 'Cambió la referencia de la combinación de origen.'}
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
   foreach($id in 3,4,9,10,13,18,25,32,33,103,105,151,404,407,409,412,419,421,425,426,438,439,440) {
    $entry=$tree.SelectSingleNode(".//*[local-name()='KeyValueOfintDataRec5AD2XczX'][*[local-name()='Key']='$id']")
    if(!$entry){throw "La plantilla o BP1 guardada no contiene el parámetro $id."}
    $null=$entry.ParentNode.RemoveChild($entry)
   }
  }
 }
 if(!$starter -and (!$beforePlate -or !$afterPlate -or $beforePlate.InnerXml -cne $afterPlate.InnerXml)) {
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
  apoyoBP1=$(if($detail){Read-BaseSupport $conn.OpCommands[1].Data $saved.BoltAssembly[1].LibData})
  operaciones=$(if($full){Test-Reinforcement $full})
  idea=$ideaVersion; efecto=$savedLoad.Name; placa=$(if($full){$full.family}elseif($starter){'SIN_PLACA'}else{'BP1'}); efectos=$readback; columna=$savedBeam.Name; nodo=$conn.Header.Name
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
  }) | ConvertTo-Json -AsArray -Depth 24 -EscapeHandling EscapeNonAscii -Compress
 }else{
  Write-BaseProject $Carpeta | ConvertTo-Json -Depth 24 -EscapeHandling EscapeNonAscii -Compress
 }
} finally {
 if($link) { $null=$link.DisposeAsync().AsTask().Wait(5000) }
}
