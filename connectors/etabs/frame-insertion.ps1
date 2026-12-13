function Confirm-FrameInsertion([bool]$Assign) {
  foreach($element in $plan.elements){
    if($element.PSObject.Properties.Name -notcontains 'insertion'){continue}
    $expected = $element.insertion
    $frame = $frameNames[$element.id]
    if($Assign){
      [double[]]$start = $expected.offsetI
      [double[]]$end = $expected.offsetJ
      Check ($sap.FrameObj.SetInsertionPoint($frame,$expected.cardinal,$expected.mirror,$expected.stiffTransform,[ref]$start,[ref]$end,$expected.system,[ETABSv1.eItemType]::Objects)) "SetInsertionPoint $($element.id)"
    }
    [double[]]$start = @()
    [double[]]$end = @()
    $cardinal = 0
    $mirror = $false
    $transform = $false
    $system = ''
    Check ($sap.FrameObj.GetInsertionPoint($frame,[ref]$cardinal,[ref]$mirror,[ref]$transform,[ref]$start,[ref]$end,[ref]$system)) "GetInsertionPoint $($element.id)"
    $stage = if($Assign){'insertion'}else{'reopenedInsertion'}
    $field = "$stage.$($element.id)"
    Near "$field.cardinal" $cardinal $expected.cardinal 0
    Same "$field.system" $system $expected.system
    Same "$field.mirror" $mirror $expected.mirror
    Same "$field.stiffTransform" $transform $expected.stiffTransform
    Near "$field.offsetICount" $start.Count 3 0
    Near "$field.offsetJCount" $end.Count 3 0
    for($axis=0;$axis -lt 3;$axis++){
      Near "$field.offsetI.$axis" $start[$axis] $expected.offsetI[$axis] 1e-8
      Near "$field.offsetJ.$axis" $end[$axis] $expected.offsetJ[$axis] 1e-8
    }
    [ordered]@{element=$element.id;frame=$frame;cardinal=$cardinal;offsetI=$start;offsetJ=$end;system=$system;mirror=$mirror;stiffTransform=$transform}
  }
}
