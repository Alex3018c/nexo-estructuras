function Set-NecCracking($sap,$assignments){
 foreach($row in $assignments){
  $name='';$section='';$auto=''
  $isFrame=$row.kind -in 'beam','column'
  if($isFrame){
   $object=$sap.FrameObj
   $property=$sap.PropFrame
   Check ($object.GetNameFromLabel($row.label,$row.story,[ref]$name)) ResolveCrackedFrame
   Check ($object.GetSection($name,[ref]$section,[ref]$auto)) ReadCrackedFrameSection
   $indices=@(4,5)
  }else{
   $object=$sap.AreaObj
   $property=$sap.PropArea
   Check ($object.GetNameFromLabel($row.label,$row.story,[ref]$name)) ResolveCrackedWall
   Check ($object.GetProperty($name,[ref]$section)) ReadCrackedWallSection
   if($section.Trim() -cne $row.section){throw "Sección de muro distinta en $($row.story)/$($row.label)."}
   [double[]]$axes=@()
   Check ($object.GetTransformationMatrix($name,[ref]$axes,$true)) ReadCrackedWallAxes
   if($axes.Length -ne 9 -or [Math]::Abs([Math]::Abs($axes[7])-1) -gt 1e-6){throw "El eje local 2 del muro no es vertical: $($row.story)/$($row.label)."}
   $indices=@(1)
  }
  [double[]]$objectFactors=@();[double[]]$sectionFactors=@()
  Check ($object.GetModifiers($name,[ref]$objectFactors)) ReadOriginalCrackingModifiers
  Check ($property.GetModifiers($section,[ref]$sectionFactors)) ReadOriginalCrackingSection
  $length=if($isFrame){8}else{10}
  if($objectFactors.Length -ne $length -or $sectionFactors.Length -ne $length){throw 'ETABS devolvió factores de sección incompletos.'}
  $original=$objectFactors.Clone()
  foreach($i in $indices){
   if(![double]::IsFinite($sectionFactors[$i]) -or $sectionFactors[$i] -le 0){throw 'Factor de rigidez de sección inválido.'}
   $objectFactors[$i]=$row.factor/$sectionFactors[$i]
  }
  Check ($object.SetModifiers($name,[ref]$objectFactors,[ETABSv1.eItemType]::Objects)) ApplyNecCracking
  [double[]]$actual=@()
  Check ($object.GetModifiers($name,[ref]$actual)) VerifyNecCracking
  if($actual.Length -ne $length){throw 'ETABS devolvió factores de rigidez incompletos.'}
  for($i=0;$i -lt $length;$i++){
   $expected=if($i -in $indices){$objectFactors[$i]}else{$original[$i]}
   if(![double]::IsFinite($actual[$i]) -or [Math]::Abs($actual[$i]-$expected) -gt 1e-10){throw "Factor no conservado en $($row.story)/$($row.label)."}
  }
  [ordered]@{label=$row.label;story=$row.story;kind=$row.kind;axis=$row.axis;target=$row.factor;effective=@(foreach($i in $indices){$actual[$i]*$sectionFactors[$i]})}
 }
}
