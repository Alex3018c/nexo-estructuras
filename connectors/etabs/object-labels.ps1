function Read-NexoObjectLabels($Model) {
 $all=[ordered]@{}
 foreach($kind in @('nodes','frames','areas')){
  $objects=switch($kind){'nodes'{$Model.PointObj} 'frames'{$Model.FrameObj} 'areas'{$Model.AreaObj}}
  $n=0;[string[]]$names=@()
  if($objects.GetNameList([ref]$n,[ref]$names) -ne 0 -or $n -ne $names.Count){throw "Lista incompleta: $kind."}
  $all[$kind]=@(foreach($name in $names){
   $label='';$story=''
   if($objects.GetLabelFromName($name,[ref]$label,[ref]$story) -ne 0 -or !$label -or !$story){throw "Etiqueta incompleta: $kind $name."}
   $row=[ordered]@{id=$name;label=$label;story=$story}
   if($kind -eq 'nodes'){
    $x=$y=$z=0.0
    if($objects.GetCoordCartesian($name,[ref]$x,[ref]$y,[ref]$z,'Global') -ne 0){throw "Coordenadas incompletas: $name."}
    $row.coordinates=@($x,$y,$z)
   }
   $row
  })
 }
 return $all
}
