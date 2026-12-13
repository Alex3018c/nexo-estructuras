function Test-NexoFrameVector($expected,$actual){
 if($actual.Count -ne 3){return $false}
 for($k=0;$k -lt 3;$k++){if([Math]::Abs($expected[$k]-$actual[$k]) -gt 1e-8){return $false}}
 return $true
}

function Read-NexoFrameAssignments($sap,[string]$name){
 $section=$auto=$system='';$automatic=$mirror=$transform=$false
 $i=$j=$rigid=0.0;$cardinal=0
 [double[]]$offsetI=@();[double[]]$offsetJ=@();[double[]]$springI=@();[double[]]$springJ=@()
 [bool[]]$releaseI=@();[bool[]]$releaseJ=@()
 Check ($sap.FrameObj.GetSection($name,[ref]$section,[ref]$auto)) ReadEditableSection
 Check ($sap.FrameObj.GetEndLengthOffset($name,[ref]$automatic,[ref]$i,[ref]$j,[ref]$rigid)) ReadEditableEndOffset
 Check ($sap.FrameObj.GetInsertionPoint($name,[ref]$cardinal,[ref]$mirror,[ref]$transform,[ref]$offsetI,[ref]$offsetJ,[ref]$system)) ReadEditableInsertion
 Check ($sap.FrameObj.GetReleases($name,[ref]$releaseI,[ref]$releaseJ,[ref]$springI,[ref]$springJ)) ReadEditableReleases
 return @{
  section=$section;autoSection=$auto
  endOffsets=@{automatic=$automatic;i=$i;j=$j;rigidZone=$rigid}
  insertion=@{cardinal=$cardinal;mirror=$mirror;stiffTransform=$transform;offsetI=$offsetI;offsetJ=$offsetJ;system=$system}
  torsion=@{i=$releaseI[3];j=$releaseJ[3]}
  releaseI=$releaseI;releaseJ=$releaseJ;springI=$springI;springJ=$springJ
 }
}

function Test-NexoEndOffset($expected,$actual){
 if($expected.automatic -ne $actual.automatic -or [Math]::Abs($expected.rigidZone-$actual.rigidZone) -gt 1e-8){return $false}
 return $expected.automatic -or ([Math]::Abs($expected.i-$actual.i) -le 1e-8 -and [Math]::Abs($expected.j-$actual.j) -le 1e-8)
}

function Test-NexoInsertion($expected,$actual){
 return $expected.cardinal -eq $actual.cardinal -and $expected.mirror -eq $actual.mirror -and
  $expected.stiffTransform -eq $actual.stiffTransform -and $expected.system -ieq $actual.system -and
  (Test-NexoFrameVector $expected.offsetI $actual.offsetI) -and (Test-NexoFrameVector $expected.offsetJ $actual.offsetJ)
}

function Restore-NexoFrameAssignments($sap,$rows){
 $kind=[ETABSv1.eItemType]::Objects
 foreach($row in $rows){
  $name=''
  Check ($sap.FrameObj.GetNameFromLabel($row.label,$row.story,[ref]$name)) "FindEditableFrame $($row.id)"
  $old=Read-NexoFrameAssignments $sap $name
  $section=if($row.autoSection){$row.autoSection}else{$row.section}
  if($row.autoSection -cne $old.autoSection -or (!$row.autoSection -and $old.section -cne $row.section)){
   Check ($sap.FrameObj.SetSection($name,$section,$kind,0.0,0.0)) "SetEditableSection $($row.id)"
  }
  $ends=$row.endOffsets
  if(!(Test-NexoEndOffset $ends $old.endOffsets)){
   Check ($sap.FrameObj.SetEndLengthOffset($name,$ends.automatic,$ends.i,$ends.j,$ends.rigidZone,$kind)) "SetEditableEndOffset $($row.id)"
  }
  $p=$row.insertion
  if(!(Test-NexoInsertion $p $old.insertion)){
   [double[]]$i=$p.offsetI;[double[]]$j=$p.offsetJ
   Check ($sap.FrameObj.SetInsertionPoint($name,$p.cardinal,$p.mirror,$p.stiffTransform,[ref]$i,[ref]$j,$p.system,$kind)) "SetEditableInsertion $($row.id)"
  }
  if($row.torsion.i -ne $old.torsion.i -or $row.torsion.j -ne $old.torsion.j){
   [bool[]]$ri=$old.releaseI;[bool[]]$rj=$old.releaseJ
   [double[]]$si=$old.springI;[double[]]$sj=$old.springJ
   $ri[3]=$row.torsion.i;$rj[3]=$row.torsion.j
   Check ($sap.FrameObj.SetReleases($name,[ref]$ri,[ref]$rj,[ref]$si,[ref]$sj,$kind)) "SetEditableTorsion $($row.id)"
  }
  $actual=Read-NexoFrameAssignments $sap $name
  if($actual.autoSection -cne $row.autoSection -or (!$row.autoSection -and $actual.section -cne $row.section) -or
     !(Test-NexoEndOffset $ends $actual.endOffsets) -or !(Test-NexoInsertion $p $actual.insertion) -or
     $actual.torsion.i -ne $row.torsion.i -or $actual.torsion.j -ne $row.torsion.j){
   throw "ETABS cambió una asignación de barra de $($row.id)."
  }
  [ordered]@{id=$row.id;section=$actual.section;autoSection=$actual.autoSection;endOffsets=$actual.endOffsets;insertion=$actual.insertion;torsion=$actual.torsion}
 }
}
