<# Factores de sección unitarios; reducciones únicamente por barra. Sin cambiar masa/peso. #>
function Confirm-StiffnessModifiers([bool]$Assign){
 $fmSections=[Collections.Generic.List[object]]::new();$fmElements=[Collections.Generic.List[object]]::new()
 foreach($fmSection in $plan.sections){
  [double[]]$fmOnes=@(1,1,1,1,1,1,1,1)
  if($Assign){Check ($sap.PropFrame.SetModifiers($fmSection.id,[ref]$fmOnes)) 'PropFrame.SetModifiers'}
  [double[]]$fmRead=@();Check ($sap.PropFrame.GetModifiers($fmSection.id,[ref]$fmRead)) 'PropFrame.GetModifiers';Near 'sectionModifiers.count' $fmRead.Count 8 0
  for($fmIndex=0;$fmIndex -lt 8;$fmIndex++){Near ($fmSection.id+'.sectionModifier.'+$fmIndex) $fmRead[$fmIndex] 1 0}
  $fmSections.Add([pscustomobject]@{section=$fmSection.id;factors=$fmRead})
 }
 foreach($fmElement in $plan.elements){
  [double[]]$fmExpected=@(1,1,1,1,1,1,1,1);$fmSource='Sin reducción declarada: factores uno'
  if($fmElement.PSObject.Properties.Name -contains 'modifiers'){
   $fmKeys=@('area','shear2','shear3','torsion','i2','i3')
   for($fmIndex=0;$fmIndex -lt 6;$fmIndex++){$fmExpected[$fmIndex]=[double]$fmElement.modifiers.($fmKeys[$fmIndex])}
   $fmSource=$fmElement.modifiers.source
  }
  if($Assign){Check ($sap.FrameObj.SetModifiers($frameNames[$fmElement.id],[ref]$fmExpected,[ETABSv1.eItemType]::Objects)) 'FrameObj.SetModifiers'}
  [double[]]$fmRead=@();Check ($sap.FrameObj.GetModifiers($frameNames[$fmElement.id],[ref]$fmRead)) 'FrameObj.GetModifiers';Near 'frameModifiers.count' $fmRead.Count 8 0
  for($fmIndex=0;$fmIndex -lt 8;$fmIndex++){Near ($fmElement.id+'.frameModifier.'+$fmIndex) $fmRead[$fmIndex] $fmExpected[$fmIndex] ([Math]::Abs($fmExpected[$fmIndex])*1e-10)}
  $fmElements.Add([pscustomobject]@{frame=$fmElement.id;factors=$fmRead;source=$fmSource})
 }
 return [pscustomobject]@{sections=$fmSections.ToArray();elements=$fmElements.ToArray();massAndWeightFixed=$true}
}
