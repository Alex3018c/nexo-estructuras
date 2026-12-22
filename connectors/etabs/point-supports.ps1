function Confirm-CustomSupports {
 foreach($node in $plan.nodes){
  if($node.PSObject.Properties.Name -notcontains 'springs'){continue}
  $name=$pointNames[$node.id]
  [bool[]]$restraint=@();[double[]]$springs=@()
  Check ($sap.PointObj.GetRestraint($name,[ref]$restraint)) 'Supports.GetRestraint'
  Same "$($node.id).restraints" ($restraint -join ',') ($node.restraint -join ',')
  $code=$sap.PointObj.GetSpring($name,[ref]$springs)
  if($code -eq 1 -and !$springs.Count){$springs=@(0,0,0,0,0,0)}else{Check $code 'Supports.GetSpring'}
  Near "$($node.id).springCount" $springs.Count 6 0
  for($i=0;$i -lt 6;$i++){Near "$($node.id).spring.$i" $springs[$i] $node.springs[$i]}
  [pscustomobject]@{node=$node.id;restraints=$restraint;springs=$springs}
 }
}

function Read-StaticSupportReactions($Supports,[string]$Output,[string]$Step,[double]$StepNumber) {
 foreach($node in $Supports){
  $name=$pointNames[$node.id]
  $n=0;[string[]]$obj=@();[string[]]$elem=@();[string[]]$cases=@();[string[]]$steps=@();[double[]]$numbers=@()
  [double[]]$fx=@();[double[]]$fy=@();[double[]]$fz=@();[double[]]$mx=@();[double[]]$my=@();[double[]]$mz=@()
  Check ($sap.Results.JointReact($name,[ETABSv1.eItemTypeElm]::ObjectElm,[ref]$n,[ref]$obj,[ref]$elem,[ref]$cases,[ref]$steps,[ref]$numbers,[ref]$fx,[ref]$fy,[ref]$fz,[ref]$mx,[ref]$my,[ref]$mz)) "Supports.JointReact $Output $($node.id) ($name)"
  if($n -ne 1){throw "Reacción no unívoca en $($node.id) para $Output."}
  Same 'Supports.reactionObject' $obj[0] $name
  Same 'Supports.reactionCase' $cases[0] $Output
  Same 'Supports.reactionStep' $steps[0] $Step
  Near 'Supports.reactionStepNumber' $numbers[0] $StepNumber 0
  $force=@($fx[0],$fy[0],$fz[0]);$moment=@($mx[0],$my[0],$mz[0])
  AssertFinite ($force+$moment)
  [pscustomobject]@{node=$node.id;force=$force;moment=$moment}
 }
}

function Confirm-StaticSupportBalance($Supports,$Reactions,[double[]]$Reference,[double[]]$Force,[double[]]$Moment) {
 [double[]]$totalForce=@(0,0,0);[double[]]$totalMoment=@(0,0,0)
 for($i=0;$i -lt $Supports.Count;$i++){
  $node=$Supports[$i];$row=$Reactions[$i]
  $x=$node.x-$Reference[0];$y=$node.y-$Reference[1];$z=$node.z-$Reference[2]
  $fx,$fy,$fz=$row.force
  $transport=@(($y*$fz-$z*$fy),($z*$fx-$x*$fz),($x*$fy-$y*$fx))
  for($axis=0;$axis -lt 3;$axis++){
   $totalForce[$axis]+=$row.force[$axis]
   $totalMoment[$axis]+=$row.moment[$axis]+$transport[$axis]
  }
 }
 for($axis=0;$axis -lt 3;$axis++){
  Near "Supports.balance.force.$axis" $totalForce[$axis] $Force[$axis] ([Math]::Max(1e-5,[Math]::Abs($Force[$axis])*1e-6))
  Near "Supports.balance.moment.$axis" $totalMoment[$axis] $Moment[$axis] ([Math]::Max(1e-5,[Math]::Abs($Moment[$axis])*1e-6))
 }
}

function Confirm-SpringReactions($Displacements,[string]$Output,[string]$Step,[double]$StepNumber){
 foreach($node in $plan.nodes){
  if($node.PSObject.Properties.Name -notcontains 'springs' -or !@($node.springs | Where-Object {$_ -gt 0}).Count){continue}
  $displacement=@($Displacements | Where-Object {$_.node -ceq $node.id})[0]
  $name=$pointNames[$node.id]
  $n=0;[string[]]$obj=@();[string[]]$elem=@();[string[]]$cases=@();[string[]]$steps=@();[double[]]$numbers=@()
  [double[]]$fx=@();[double[]]$fy=@();[double[]]$fz=@();[double[]]$mx=@();[double[]]$my=@();[double[]]$mz=@()
  Check ($sap.Results.JointReact($name,[ETABSv1.eItemTypeElm]::ObjectElm,[ref]$n,[ref]$obj,[ref]$elem,[ref]$cases,[ref]$steps,[ref]$numbers,[ref]$fx,[ref]$fy,[ref]$fz,[ref]$mx,[ref]$my,[ref]$mz)) 'Supports.JointReact'
  Near 'Supports.reactionCount' $n 1 0
  Same 'Supports.reactionCase' $cases[0] $Output
  Same 'Supports.reactionStep' $steps[0] $Step
  Near 'Supports.reactionStepNumber' $numbers[0] $StepNumber 0
  $reaction=@($fx[0],$fy[0],$fz[0],$mx[0],$my[0],$mz[0])
  $degrees=@($displacement.u)+@($displacement.rotation)
  for($i=0;$i -lt 6;$i++){
   if($node.springs[$i] -gt 0){
    $expected=-$node.springs[$i]*$degrees[$i]
    AssertLinear "$($node.id).springReaction.$i" $reaction[$i] $expected
    [pscustomobject]@{node=$node.id;dof=$i;stiffness=$node.springs[$i];displacement=$degrees[$i];reaction=$reaction[$i];expected=$expected}
   }
  }
 }
}

function Confirm-ReopenedFloorSupports($Outputs,$Supports){
 foreach($row in $Outputs){
  if(!$row.PSObject.Properties['supportReactions']){continue}
  Check ($sap.Results.Setup.DeselectAllCasesAndCombosForOutput()) 'Reopen.DeselectOutput'
  if($row.kind -eq 'combination'){
   $outputName='NX_B_'+$row.case
   Check ($sap.Results.Setup.SetComboSelectedForOutput($outputName,$true)) 'Reopen.SelectCombo'
  }else{
   $outputName='NX_C_'+$row.case
   Check ($sap.Results.Setup.SetCaseSelectedForOutput($outputName,$true)) 'Reopen.SelectCase'
  }
  $again=@(Read-StaticSupportReactions $Supports $outputName $row.supportStep.type $row.supportStep.number)
  Confirm-StaticSupportBalance $Supports $again $row.reference $row.reaction $row.reactionMoment
  for($j=0;$j -lt $Supports.Count;$j++){
   $before=$row.supportReactions[$j]
   Same 'Reopen.Support' $again[$j].node $before.node
   foreach($field in @('force','moment')){
    for($axis=0;$axis -lt 3;$axis++){
     Near "Reopen.$outputName.$($before.node).$field.$axis" $again[$j].$field[$axis] $before.$field[$axis] 1e-6
    }
   }
  }
  $row | Add-Member -NotePropertyName reopenedSupportReactions -NotePropertyValue $again
 }
}
