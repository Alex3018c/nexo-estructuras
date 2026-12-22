# Operaciones del piloto de IDEA 26.1. Se reutilizan únicamente comandos locales
# verificados. Cada pieza es independiente y se conserva el eje de su soldadura.
$opIds=$reader.Assembly.GetType('ConModeler.ConnectionPlugIn.LibCommandItemExtension',$true)
$cmdTools=$reader.Assembly.GetType('ConModeler.ConnectionPlugIn.LibCmdTools',$true)
function Read-Record([byte[]]$bytes){
 $r=[Xml.XmlDictionaryReader]::CreateBinaryReader($bytes,[Xml.XmlDictionaryReaderQuotas]::new())
 try{$x=[xml]::new();$x.Load($r);return $x}finally{$r.Dispose()}
}
function ConvertTo-Record($xml){
 $stream=[IO.MemoryStream]::new()
 $writer=[Xml.XmlDictionaryWriter]::CreateBinaryWriter($stream)
 try{$xml.DocumentElement.WriteTo($writer);$writer.Flush();return ,$stream.ToArray()}finally{$writer.Dispose();$stream.Dispose()}
}
function Set-Record($data,[int]$id,$property,$value){
 $rec=$data.Data[$id]
 $x=Read-Record $rec.Data
 $field=$x.DocumentElement.SelectSingleNode("./*[local-name()='$property']")
 if(!$field){throw "Falta el dato $property en $id."}
 $field.InnerText=[string]$value
 $rec.Data=ConvertTo-Record $x
}
function Get-ReferenceOps($relative,$hash,$name){
 $src=Join-Path $folder $relative
 if((Get-FileHash -LiteralPath $src).Hash -ne $hash){throw "Referencia local distinta para $name."}
 $dir=(New-Item -ItemType Directory (Join-Path $directory $name)).FullName
 $archive::ExtractProjectToDir($src,$dir)|Out-Null
 $p=$reader::ReadConnectionData((Join-Path $dir 'ModelerData/Data.wsCon'))
 foreach($con in $p.Connections.Values){$con.OpCommands.Values}
}
function New-Command($sample,[int]$id,$name){
 $cmd=[Activator]::CreateInstance($sample.GetType())
 $cmd.CommandId=$sample.CommandId;$cmd.Id=$id;$cmd.Name=$name
 $cmd.Data=$sample.Data.Clone();$cmd.IsActive=$true
 $opIds::SetOperationID($cmd.Data,$id)
 return $cmd
}
function Set-Fillet($data,$seed,$mm){
 $w=$seed.ReadObject(105,$weldType)
 $w.Size=$mm/1000
 $data.WriteObject(105,$w)
 $data.WriteDouble(103,$mm/1000)
 $data.WriteEnum(101,'DoubleFillet')
 foreach($k in 107,108,109,110){if($data.Data.ContainsKey($k)){$data.WriteDouble($k,0)}}
}
function Set-Rod($project,$c){
 $as=$project.Material[7].GetType().Assembly
 $svc=$as.GetType('IdeaRS.WsLibCssService.MprlSimpleService')
 if(!$svc::MprlStorage){$svc::InitializeDataStorage('EntityFramework',$null)}
 $bolt=$svc::GetMprlElement([guid]'e2442ad8-4e6d-45be-b291-11506208c842',[guid]'48c029b0-913f-481c-a290-96e8b13d32fd')
 $g=$svc::GetMprlElement($bolt.BoltGradeTableID,$bolt.BoltGradeID)
 if($g.Name -cne 'F1554 Gr.105' -or $bolt.Diameter -ne .03175 -or $g.Fub -ne 861800000){throw 'F1554 Gr.105 incompatible.'}
 $grade=$project.Material[7].IdMprl
 $xml=Read-Record $grade.MprlElement
 foreach($key in 'Fub','Fyb','Elongation'){
  $prop=$xml.DocumentElement.data.ChildNodes|Where-Object name -eq "IMprlMaterialBoltGrade.$key"
  $prop.objectValue.InnerText=[Xml.XmlConvert]::ToString([double]$g.$key)
 }
 $grade.Name=$g.Name;$grade.TableId=$bolt.BoltGradeTableID
 $grade.MprlElement=ConvertTo-Record $xml
 $a=$project.BoltAssembly[1]
 $a.MprlId.TableId=$bolt.DatabaseTableUniqueId
 $a.MprlId.Name=$bolt.Name+' Nexo';$a.MprlId.UserEdit=$true
 $data=$a.LibData
 $data.WriteString(-1,$a.MprlId.Name)
 $data.WriteObject(4,$grade)
 $params=@{14=$bolt.Diameter;15=($c.plate.hole/1000);17=($c.head.diameter_mm/1000);18=($c.head.diameter_mm/1000);19=($c.head.thickness_mm/1000);20=$bolt.GrossCssArea;21=$bolt.TensileStressArea;25=$bolt.NutThickness;29=$bolt.WasherThickness}
 foreach($k in $params.Keys){$data.WriteDouble($k,$params[$k])}
}
# BP8R necesita dos puntos por esquina. Connection 26.1 regulariza la distribución polar de BP1.
function Set-AnchorEditor($data,$c){
 $editorType=$ctx.Assemblies | ForEach-Object {$_.GetType('IdeaRS.Connections.Data.PlateEditor.AnchoringEditorData2')} | Where-Object {$_} | Select-Object -First 1
 $gridType=$editorType.Assembly.GetType('IdeaRS.Connections.Data.PlateEditor.BoltGridEditorData',$true)
 $boltType=$editorType.Assembly.GetType('IdeaRS.Connections.Data.PlateEditor.BoltData',$true)
 $pointType=$boltType.GetProperty('Node').PropertyType
 $editor=$editorType::Default
 $group=$gridType::Default
 $group.MyFlags='Explode'
 foreach($anchor in $c.anchors){
  $bolt=$boltType::new()
  $bolt.Node=$pointType::new($anchor.x/1000,$anchor.y/1000)
  $group.UserBolts.Add($bolt)
 }
 $editor.BoltGrids.Add($group)
 $data.WriteObject(402,$editor)
}
function Read-AnchorEditor($data){
 $editorType=$ctx.Assemblies | ForEach-Object {$_.GetType('IdeaRS.Connections.Data.PlateEditor.AnchoringEditorData2')} | Where-Object {$_} | Select-Object -First 1
 $groups=$data.ReadObject(402,$editorType).BoltGrids
 if($groups.Count -ne 1 -or $groups[0].MyFlags -ne 'Explode' -or $groups[0].UserBolts.Count -ne 8){throw 'Faltan las ocho posiciones explícitas de BP8R.'}
 foreach($bolt in $groups[0].UserBolts){
  if($bolt.BoltGridIndex -ne 0){throw 'Grupo de anclaje BP8R incorrecto.'}
  @{x=$bolt.Node.X*1000;y=$bolt.Node.Y*1000}
 }
}
function Add-Reinforcement($c){
 $script:weldType=@($ctx.Assemblies|ForEach-Object {$_.GetType('ConModeler.ConnectionPlugIn.WeldDataCmdProp')}|Where-Object {$_})[0]
 $sp=@(Get-ReferenceOps 'Wizard/Connections/01_Class_Column/03_Topo_Corner_CHS/Design/Corner_CHS.ideaCon' '445E2E24F5E992C8761732858EC8A5E4F33715C1443F776CC75E784D973767E5' 'sp'|Where-Object CommandId -eq 'a7418c52-367a-4a88-91f6-d163335400aa')[0]
 $welds=@(Get-ReferenceOps 'ProjectFiles/Base_I_US.ideaCon' '98EB925588004A02B259CB60491A82E6DFE09597F7FDDFD7F7712619DFCA9EC9' 'weld'|Where-Object CommandId -eq '48eaad94-b6f8-4102-a466-3c32db68b329')
 $foot=$welds|Where-Object Name -eq 'Weld1 to BP'
 $side=$welds|Where-Object Name -eq 'Weld5 to COL'
 if(!$sp -or !$side -or !$foot -or $beam.Id -ne 7 -or $operation.Id -ne 1){throw 'Faltan operaciones nativas.'}
 Set-Rod $project $c

 $data=$operation.Data
 $plate=$data.ReadObject(151,$plateType)
 $plate.Thickness=$c.plate.thickness/1000;$plate.Name=[string]$c.plate.thickness
 $data.WriteObject(151,$plate)
 $data.WriteBool(11,$false);$data.WriteEnum(14,'ToProfile')
 foreach($k in 3,4){$data.WriteDouble($k,($c.plate.depth/1000-$s.depth)/2)}
 foreach($k in 9,10){$data.WriteDouble($k,($c.plate.width/1000-$s.width)/2)}
 Set-BaseSupport $data $project.BoltAssembly[1].LibData @{
  pedestal_m=$c.pedestal; width_mm=$c.plate.width; depth_mm=$c.plate.depth
  anchorPitch_mm=2*[Math]::Abs([double]$c.anchors[0].x)
  anchorEmbedment_mm=$c.anchors[0].embedment; hole_mm=$c.plate.hole
  review=@{anchorage=@{head=$c.head}}
 }
 if($c.family -eq 'BP8R'){Set-AnchorEditor $data $c}
 foreach($id in 25,32,33,105){
  $w=$data.ReadObject($id,$weldType)
  $w.Size=$c.plate.weld/1000
  $data.WriteObject($id,$w)
 }
 $data.WriteDouble(103,$c.plate.weld/1000)
 $joint.OpCommands.Add(1,$operation)
 $n=0
 foreach($rib in $c.ribs){
  $n++
   # Reservar 1 para BP1 y 7 para la columna.
  $id=10+$n
  $cmd=New-Command $sp $id "SP$n"
  $d=$cmd.Data
  $plate=$d.ReadObject(151,$plateType)
  $plate.Thickness=$rib.thickness/1000;$plate.Name=[string]$rib.thickness
  $d.WriteObject(151,$plate)
  Set-Record $d 150 MatId 5
  $d.WriteEnum(1,'Polygon');$d.WriteEnum(8,'Joint')
  $d.WriteDouble(9,$rib.x0/1000);$d.WriteDouble(10,$rib.y0/1000);$d.WriteDouble(11,0)
  $d.WriteDouble(12,[math]::PI/2);$d.WriteDouble(14,0)
  $d.WriteDouble(13,[Math]::Atan2($rib.y1-$rib.y0,$rib.x1-$rib.x0))
  Set-Record $d 26 Shape ("M 0 0 L "+[string]($rib.length/1000)+" 0 L "+[string]($rib.length/1000)+" "+[string]($rib.height/1000)+" L 0 "+[string]($rib.height/1000)+" Z")
  $d.WriteBool(25,$false)
  $joint.OpCommands.Add($id,$cmd)
 }
 $wid=20
 foreach($i in 1..$n){
  foreach($edge in 1,4){
   $wid++
   $sample=if($edge -eq 1){$foot}else{$side}
   $cmd=New-Command $sample $wid "W$i-$edge"
   $d=$cmd.Data
   Set-Record $d 4 ActualId (65536+10+$i)
   Set-Record $d 15 ActualId (65536+10+$i)
   Set-Record $d 5 int $edge
   if($edge -eq 4){
    $flange=if($c.ribs[$i-1].x0 -gt 0){0}else{1}
    Set-Record $d 7 ActualId $beam.Id
    Set-Record $d 8 ActualId $flange
    Set-Record $d 16 ActualId ($cmdTools::CreateCompositeID_BeamAndPlateOfBeam($beam.Id,$flange))
   }
   Set-Fillet $d $data $c.plate.weld
   $joint.OpCommands.Add($wid,$cmd)
  }
 }
}
function Test-Reinforcement($c){
 foreach($pair in $conn.OpCommands.GetEnumerator()){
  if(!$pair.Value.IsActive -or $pair.Key -ne $pair.Value.Id -or $opIds::GetOperationID($pair.Value.Data) -ne $pair.Key){throw "Identificador incompatible en $($pair.Value.Name)."}
 }
 $data=$conn.OpCommands[1].Data
 if(!$data.ReadBool(424)){throw 'BP1 perdió el modo OpenModel.'}
 foreach($id in 25,32,33,105){
  Confirm-Value ($data.ReadObject($id,$weldType).Size) ($c.plate.weld/1000) 1e-8 "soldadura BP1 $id"
 }
 $links=0
 Confirm-Value ($data.ReadObject(151,$plateType).Thickness) ($c.plate.thickness/1000) 1e-8 'placa'
 foreach($k in 3,4){Confirm-Value ($data.ReadDouble($k)*2+$s.depth) ($c.plate.depth/1000) 1e-8 'fondo'}
 foreach($k in 9,10){Confirm-Value ($data.ReadDouble($k)*2+$s.width) ($c.plate.width/1000) 1e-8 'ancho'}
 $a=$saved.BoltAssembly[1].LibData
 $mat=$a.ReadObject(4,$saved.Material[7].IdMprl.GetType())
 if($mat.Name -cne 'F1554 Gr.105'){throw 'Anclajes incompatibles.'}
 $gradeXml=Read-Record $mat.MprlElement
 Confirm-Value ($gradeXml.DocumentElement.data.ChildNodes|Where-Object name -eq 'IMprlMaterialBoltGrade.Fub').objectValue.InnerText 861800000 .1 'Fub'
 Confirm-Value ($a.ReadDouble(14)) .03175 1e-8 'diámetro'
 Confirm-Value ($a.ReadDouble(15)) ($c.plate.hole/1000) 1e-8 'agujero'
 Confirm-Value ($a.ReadDouble(19)) ($c.head.thickness_mm/1000) 1e-8 'cabeza'
 Confirm-Value ($data.ReadDouble(421)) ($c.head.diameter_mm/1000) 1e-8 'arandela'
 Confirm-Value ($data.ReadDouble(419)) ($c.anchors[0].embedment/1000) 1e-8 'empotramiento'
 $grid=Read-BaseSupport $data $a
 if(!$grid.cabeza_mm){throw 'Falta la cabeza de anclaje.'}
 foreach($k in 0,1,2){Confirm-Value $grid.pedestal_m[$k] $c.pedestal[$k] 1e-8 'pedestal'}
 if($c.family -eq 'BP4R'){
  $steps=$grid.semipasos_mm
  foreach($v in $steps){Confirm-Value $v ([Math]::Abs([double]$c.anchors[0].x)) 1e-5 'semipaso BP4R'}
 }else{
  $steps=@(Read-AnchorEditor $data)
  $grid.Remove('semipasos_mm')
  $grid.puntos_mm=$steps
 }
 $n=$c.ribs.Count;$wid=20
 foreach($i in 1..$n){
  $rib=$c.ribs[$i-1];$d=$conn.OpCommands[10+$i].Data
  $p=(Read-Record $d.Data[26].Data).DocumentElement.Shape.Split(' ')
  $theta=$d.ReadDouble(13)
  Confirm-Value ($d.ReadObject(151,$plateType).Thickness) ($rib.thickness/1000) 1e-8 'espesor de cartela'
  Confirm-Value $p[8] ($rib.height/1000) 1e-8 'altura de cartela'
  Confirm-Value ($d.ReadDouble(9)+[double]$p[4]*[math]::Cos($theta)) ($rib.x1/1000) 1e-8 'punta X'
  Confirm-Value ($d.ReadDouble(10)+[double]$p[4]*[math]::Sin($theta)) ($rib.y1/1000) 1e-8 'punta Y'
  foreach($edge in 1,4){
   $wid++;$wd=$conn.OpCommands[$wid].Data
   Confirm-Value ($wd.ReadDouble(103)) ($c.plate.weld/1000) 1e-8 'filete'
   $src=(Read-Record $wd.Data[15].Data).DocumentElement
   $dst=(Read-Record $wd.Data[16].Data).DocumentElement
   $spId=65536+$conn.OpCommands[10+$i].Id
   if($src.PartType -ne 'Plate' -or $src.ActualId -ne $spId -or (Read-Record $wd.Data[4].Data).DocumentElement.ActualId -ne $spId -or
      (Read-Record $wd.Data[5].Data).DocumentElement.InnerText -ne $edge){throw "Origen incorrecto en W$i-$edge."}
   if($edge -eq 1){
    if($dst.PartType -ne 'Plate' -or $dst.ActualId -ne 65537){throw "Falta BP1 en W$i-1."}
   }else{
    $memberId=0;$index=0
    $cmdTools::ExtractBeamAndPlateOfBeamID([int]$dst.ActualId,[ref]$memberId,[ref]$index)
    $expected=if($rib.x0 -gt 0){0}else{1}
    if($dst.PartType -ne 'Beam' -or $memberId -ne $savedBeam.Id -or $index -ne $expected){throw "Ala incorrecta en W$i-4."}
   }
   $links++
  }
 }
 return @{apoyoCartesiano=$grid;vinculos=$links;origenIOM=$true;cartelas=$n;anclajes=$steps.Count;soldaduras=2*$n;grado=$mat.Name;estado='operaciones_releidas_sin_calcular'}
}