function Read-NexoModeShapes($sap,[string]$case,[int]$modeCount){
 Check ($sap.Results.Setup.SetOptionModeShape(1,$modeCount,$false)) SelectShapeModes
 $n=0;[string[]]$objects=@();[string[]]$elements=@();[string[]]$cases=@();[string[]]$steps=@()
 $mode=$u1=$u2=$u3=$r1=$r2=$r3=[double[]]@()
 Check ($sap.Results.ModeShape('ALL',[ETABSv1.eItemTypeElm]::GroupElm,[ref]$n,[ref]$objects,[ref]$elements,[ref]$cases,[ref]$steps,[ref]$mode,[ref]$u1,[ref]$u2,[ref]$u3,[ref]$r1,[ref]$r2,[ref]$r3)) ReadModeShapes
 if($n -lt 1 -or @($objects.Length,$elements.Length,$cases.Length,$mode.Length,$u1.Length,$u2.Length,$u3.Length | Where-Object {$_ -ne $n}).Count){throw 'ETABS devolvió formas modales incompletas.'}
 $axes=@{}
 $labels=[ordered]@{}
 $vectors=[object[]]::new($modeCount)
 for($i=0;$i -lt $modeCount;$i++){$vectors[$i]=[Collections.Generic.List[object]]::new()}
 for($i=0;$i -lt $n;$i++){
  if($cases[$i] -cne $case -or $mode[$i] -ne [Math]::Truncate($mode[$i]) -or $mode[$i] -lt 1 -or $mode[$i] -gt $modeCount){throw 'ETABS devolvió una forma de otro modo o caso.'}
  $object=$objects[$i];$element=$elements[$i]
  if(!$object){continue}
  if(!$axes.ContainsKey($element)){
   [double[]]$matrix=@()
   Check ($sap.PointElm.GetTransformationMatrix($element,[ref]$matrix)) ReadJointAxes
   if($matrix.Length -ne 9){throw 'Matriz de ejes de nodo incompleta.'}
   $axes[$element]=$matrix
  }
  if(!$labels.Contains($object)){
   $label=$story=''
   Check ($sap.PointObj.GetLabelFromName($object,[ref]$label,[ref]$story)) ReadShapeJointLabel
   $labels[$object]=@($label,$story)
  }
  $matrix=$axes[$element]
  $xyz=@(for($j=0;$j -lt 9;$j+=3){$matrix[$j]*$u1[$i]+$matrix[$j+1]*$u2[$i]+$matrix[$j+2]*$u3[$i]})
  if(@($xyz | Where-Object {![double]::IsFinite($_)}).Count){throw 'Forma modal con desplazamiento no finito.'}
  $vectors[[int]$mode[$i]-1].Add(@($object)+$xyz)
 }
 for($i=0;$i -lt $modeCount;$i++){$vectors[$i]=$vectors[$i].ToArray()}
 return @{labels=$labels;modes=$vectors}
}
