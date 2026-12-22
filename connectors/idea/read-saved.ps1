param([string]$IdeaDir,[string]$Carpeta)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
. (Join-Path $PSScriptRoot 'archive-loader.ps1')
$archive=(Read-Assembly 'IdeaRS.IdeaProject.dll').GetType('IdeaRs.IdeaProject.IdeaProjectTools')
function Read-Document($file){
 $xml=[xml]::new()
 $xml.XmlResolver=$null
 $settings=[Xml.XmlReaderSettings]::new()
 $settings.MaxCharactersInDocument=32000000
 $reader=[Xml.XmlReader]::Create($file,$settings)
 try{$xml.Load($reader)}finally{$reader.Dispose()}
 return $xml
}
function Read-Joint($id){
 $dir=Join-Path $Carpeta $id
 $null=New-Item -ItemType Directory -Path $dir
 $archive::ExtractProjectToDir("$dir.ideaCon",$dir)|Out-Null
 $model=Read-Document (Join-Path $dir 'ModelerData/Data.wsCon')
 $ids=$model.SelectNodes("//*[local-name()='ConnectionID']")
 if($ids.Count -ne 1){throw 'Se requiere una sola conexión.'}
 return $ids[0].ParentNode.ParentNode
}
function Read-Property($v){
 $reader=[Xml.XmlDictionaryReader]::CreateBinaryReader([Convert]::FromBase64String($v.Data),[Xml.XmlDictionaryReaderQuotas]::new())
 $x=[xml]::new()
 try{$x.Load($reader)}finally{$reader.Dispose()}
 return $x
}
function Read-Base($joint){
 $ops=@($joint.OpCommands.ChildNodes|Where-Object {$_.Value.Name -ceq 'BP1'})
 if($ops.Count -ne 1){return}
 $p=@{}
 foreach($v in $ops[0].Value.SelectNodes(".//*[local-name()='Value']")){
  if($v.Id -eq '151' -and $v.Type -eq 'PlateMprlData'){
   $p.thickness=[double](Read-Property $v).DocumentElement.Thickness*1000
  }elseif($v.Id -in '3','4','9','10','103' -and $v.Type -eq 'Double'){
   $p[$v.Id]=[double](Read-Property $v).DocumentElement.InnerText*1000
  }
 }
 return $p
}
function Read-Welds($joint){
 foreach($op in $joint.OpCommands.ChildNodes){
  foreach($type in $op.Value.SelectNodes(".//*[local-name()='Type' and .='WeldDataCmdProp']")){
   $v=$type.ParentNode
   $x=Read-Property $v
   $size=$x.SelectSingleNode("//*[local-name()='Size']")
   if(!$size){throw 'Soldadura sin tamaño.'}
   @{operation=$op.Value.Name;property=$v.Id;mm=[math]::Round([double]$size.InnerText*1000,6);type=$x.DocumentElement.WeldType}
  }
 }
}
# El guardado de Connection puede añadir valores predeterminados. Comprobar cada dato de partida.
function Test-OriginalData($original,$current){
 foreach($key in 'Material','BoltAssembly'){
  $old=$original.OwnerDocument.DocumentElement.$key
  if(!$old -or $old.OuterXml -cne $current.OwnerDocument.DocumentElement.$key.OuterXml){return $false}
 }
 if($original.OpCommands.ChildNodes.Count -ne $current.OpCommands.ChildNodes.Count){return $false}
 foreach($item in $original.OpCommands.ChildNodes){
  $match=@($current.OpCommands.ChildNodes|Where-Object Key -eq $item.Key)
  if($match.Count -ne 1){return $false}
  $op=$match[0].Value
  foreach($key in 'CommandId','Id','Name','IsActive'){
   if($op.$key -cne $item.Value.$key){return $false}
  }
  $fields=@{}
  foreach($entry in $op.Data.Data.ChildNodes){$fields.Add($entry.Key,$entry.Value.Data)}
  foreach($entry in $item.Value.Data.Data.ChildNodes){
   if(!$fields.ContainsKey($entry.Key) -or $fields[$entry.Key] -cne $entry.Value.Data){return $false}
  }
 }
 return $true
}
$before=Read-Joint 'origen'
$j=Read-Joint 'guardado'
$guid=([guid]$j.Header.ConnectionID).ToString()
$version=(Read-Document (Join-Path $Carpeta 'guardado/Verification.xml')).VerifyData.AssemblyVersion
if($version -ne '26.1.0.5973' -or $guid -eq [guid]::Empty -or $before.Header.ConnectionID -ne $guid -or $before.Header.Name -cne $j.Header.Name){throw 'Versión o identidad de conexión incompatible.'}
if($before.OwnerDocument.DocumentElement.CrossSection.OuterXml -cne $j.OwnerDocument.DocumentElement.CrossSection.OuterXml){throw 'Cambio de sección respecto al original.'}
foreach($key in 'Beams','Loads','Forces','ForcesPercentage'){
 if($before.$key.OuterXml -cne $j.$key.OuterXml){throw "Cambió $key respecto al original."}
}
if($j.Beams.ChildNodes.Count -ne 1 -or $j.Header.PercentageLoad -ne 'false'){throw 'Configuración de carga incompatible.'}
$beam=$j.Beams.FirstChild.Value
$effects=@(foreach($load in $j.Loads.ChildNodes){
 $l=$load.Value
 $force=@($j.Forces.ChildNodes|Where-Object {$_.Value.LoadId -eq $l.Id})
 if($force.Count -ne 1 -or $force[0].Value.BeamId -ne $beam.Id -or $l.IsActive -ne 'true'){throw 'Efecto ambiguo o inactivo.'}
 $f=$force[0].Value
 $values=@{}
 foreach($k in 'N','Vy','Vz','Mx','My','Mz'){if(!$f.$k){throw 'Vector incompleto.'};$values[$k]=[double]$f.$k}
 @{name=$l.Name;id=$l.Id;forces=$values}
})
$result=@{version=$version;guid=$guid;node=$j.Header.Name;member=$beam.Name;effects=$effects;mode=$j.Header.InitialAutodesignType
 originalDataMatch=(Test-OriginalData $before $j)
 operations=@(foreach($op in $j.OpCommands.ChildNodes){$op.Value.Name})
 base=(Read-Base $j);originalWelds=@(Read-Welds $before);welds=@(Read-Welds $j);checks=@();details=@()}
$files=@(Get-ChildItem (Join-Path $Carpeta 'guardado/Summary') -File -Filter '*.xml' -ErrorAction SilentlyContinue)
if($files.Count){
 if($files.Count -ne 1 -or $files[0].BaseName -ne $guid){throw 'Resumen de otra conexión.'}
 $summary=(Read-Document $files[0].FullName).ConnectionCheckRes
 if(!$summary -or $summary.Name -cne $j.Header.Name){throw 'Nudo del resumen incompatible.'}
 $result.checks=@(foreach($r in $summary.CheckResSummary.ChildNodes){
  @{name=$r.Name;message=$r.UnityCheckMessage;status=$r.CheckStatus;skipped=$r.Skipped;load=$r.LoadCaseId;value=$r.CheckValue}
 })
 $result.details=@(foreach($group in $summary.ChildNodes){
  if($group.LocalName -notmatch '^CheckRes(Plate|Weld|Bolt|Anchor|ConcreteBlock)$'){continue}
  foreach($r in $group.ChildNodes){
   @{group=$group.LocalName;name=$r.Name;id=$r.Id;load=$r.LoadCaseId;status=$r.CheckStatus;unity=$r.UnityCheck;strain=$r.MaxStrain;stress=$r.MaxStress}
  }
 })
}
$result|ConvertTo-Json -Depth 8 -Compress