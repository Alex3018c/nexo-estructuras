<# Lectura de casos y combinaciones. Variables sr* evitan colisiones de tipo con el puente. #>
$srOutputs=[Collections.Generic.List[object]]::new()
if($nlReadback.Count){Check ($sap.Results.Setup.SetOptionNLStatic(3)) 'PD.SetFinalOutput';$srNlOption=0;Check ($sap.Results.Setup.GetOptionNLStatic([ref]$srNlOption)) 'PD.GetFinalOutput';Near 'PD.output.final' $srNlOption 3 0}
$srRequests=if($static.PSObject.Properties.Name -contains 'outputRequests'){$static.outputRequests}else{@($static.cases | ForEach-Object {[pscustomobject]@{id=$_.id;kind='case';expectedForce=$_.expectedForce;expectedMoment=$_.expectedMoment}})}
function AssertFinite($values){foreach($v in $values){if([double]::IsNaN($v) -or [double]::IsInfinity($v)){throw 'Resultado no finito.'}}}
function AssertLinear([string]$key,[double]$actual,[double]$expected){Near $key $actual $expected ([Math]::Max(1e-8,[Math]::Abs($expected)*1e-6))}
$readFloorSupports=$plan.PSObject.Properties['floorSystem'] -and $plan.PSObject.Properties['execution'] -and $plan.execution.PSObject.Properties['floorReactions'] -and $plan.execution.floorReactions
$srSupports=@(if(!$plan.PSObject.Properties['floorSystem'] -or $readFloorSupports){
 foreach($node in $plan.nodes){
  if($true -in $node.restraint -or ($node.PSObject.Properties['springs'] -and @($node.springs | Where-Object {$_ -gt 0}).Count)){$node}
 }
})
if($hasSolidSlabs){$report.shellMesh=@(Confirm-ShellMesh);$shellSamples=@{}}
foreach($srRequest in $srRequests){
 $srPd=($srRequest.PSObject.Properties.Name -contains 'analysisType') -and $srRequest.analysisType -eq 'p_delta_static'
 $srCombo=$srRequest.kind -eq 'combination';$srName=if($srCombo){'NX_B_'+$srRequest.id}else{'NX_C_'+$srRequest.id}
 if(!$srCombo){$srIndex=[Array]::IndexOf($caseNames,$srName);if($srIndex -lt 0 -or $caseStatuses[$srIndex] -ne 4){throw "Caso sin terminar: $srName"}}
 Check ($sap.Results.Setup.DeselectAllCasesAndCombosForOutput()) 'DeselectOutput'
 if($srCombo){Check ($sap.Results.Setup.SetComboSelectedForOutput($srName,$true)) 'SelectComboOutput'}else{Check ($sap.Results.Setup.SetCaseSelectedForOutput($srName,$true)) 'SelectCaseOutput'}
 $srN=0;[string[]]$srLc=@();[string[]]$srStep=@();[double[]]$srNum=@();[double[]]$srFx=@();[double[]]$srFy=@();[double[]]$srFz=@();[double[]]$srMx=@();[double[]]$srMy=@();[double[]]$srMz=@();$srGx=0.0;$srGy=0.0;$srGz=0.0
 Check ($sap.Results.BaseReact([ref]$srN,[ref]$srLc,[ref]$srStep,[ref]$srNum,[ref]$srFx,[ref]$srFy,[ref]$srFz,[ref]$srMx,[ref]$srMy,[ref]$srMz,[ref]$srGx,[ref]$srGy,[ref]$srGz)) 'BaseReact'
 if($srN -ne 1 -or $srLc[0] -ne $srName){throw 'Reacciones no unívocas.'}
 [double[]]$srF=$srRequest.expectedForce;[double[]]$srM=$srRequest.expectedMoment;[double[]]$srR=@($srFx[0],$srFy[0],$srFz[0]);[double[]]$srRm=@($srMx[0],$srMy[0],$srMz[0]);[double[]]$srOffset=@(($srGy*$srF[2]-$srGz*$srF[1]),($srGz*$srF[0]-$srGx*$srF[2]),($srGx*$srF[1]-$srGy*$srF[0]))
 AssertFinite @($srR+$srRm)
 for($srI=0;$srI -lt 3;$srI++){Near ($srRequest.id+'.force.'+$srI) $srR[$srI] (-$srF[$srI]) ([Math]::Max(1e-5,[Math]::Abs($srF[$srI])*1e-5))}
 Assert-FinalOutput $srPd $srStep[0] $srNum[0];$srFinalType=$srStep[0];$srFinalNumber=$srNum[0]
 $srDisplacements=[Collections.Generic.List[object]]::new();$srForces=[Collections.Generic.List[object]]::new()
 foreach($srNode in $plan.nodes){
  $srN=0;[string[]]$srObj=@();[string[]]$srElm=@();[string[]]$srLc=@();[string[]]$srStep=@();[double[]]$srNum=@();[double[]]$srU1=@();[double[]]$srU2=@();[double[]]$srU3=@();[double[]]$srR1=@();[double[]]$srR2=@();[double[]]$srR3=@()
  Check ($sap.Results.JointDispl($pointNames[$srNode.id],[ETABSv1.eItemTypeElm]::ObjectElm,[ref]$srN,[ref]$srObj,[ref]$srElm,[ref]$srLc,[ref]$srStep,[ref]$srNum,[ref]$srU1,[ref]$srU2,[ref]$srU3,[ref]$srR1,[ref]$srR2,[ref]$srR3)) 'JointDispl'
  if($srN -ne 1 -or $srLc[0] -ne $srName){throw 'Desplazamiento no unívoco.'};Same 'output.nodeStep' $srStep[0] $srFinalType;Near 'output.nodeStepNumber' $srNum[0] $srFinalNumber 0;AssertFinite @($srU1[0],$srU2[0],$srU3[0],$srR1[0],$srR2[0],$srR3[0]);$srDisplacements.Add([pscustomobject]@{node=$srNode.id;u=@($srU1[0],$srU2[0],$srU3[0]);rotation=@($srR1[0],$srR2[0],$srR3[0])})
 }
 [double[]]$srGeometricMoment=@(0.0,0.0,0.0);$srGeometricElements=[Collections.Generic.List[object]]::new()
 foreach($srFrame in $plan.elements){
  $srN=0;[string[]]$srObj=@();[double[]]$srObjSta=@();[string[]]$srElm=@();[double[]]$srElmSta=@();[string[]]$srLc=@();[string[]]$srStep=@();[double[]]$srNum=@();[double[]]$srP=@();[double[]]$srV2=@();[double[]]$srV3=@();[double[]]$srT=@();[double[]]$srM2=@();[double[]]$srM3=@()
  Check ($sap.Results.FrameForce($frameNames[$srFrame.id],[ETABSv1.eItemTypeElm]::ObjectElm,[ref]$srN,[ref]$srObj,[ref]$srObjSta,[ref]$srElm,[ref]$srElmSta,[ref]$srLc,[ref]$srStep,[ref]$srNum,[ref]$srP,[ref]$srV2,[ref]$srV3,[ref]$srT,[ref]$srM2,[ref]$srM3)) 'FrameForce';if($srN -lt 2){throw 'No hay estaciones suficientes de esfuerzos.'}
  if($srPd){. (Join-Path $PSScriptRoot 'static-geometric-equilibrium.ps1')}
  $srAngle=0.0;$srAdvanced=$false;Check ($sap.FrameObj.GetLocalAxes($frameNames[$srFrame.id],[ref]$srAngle,[ref]$srAdvanced)) 'GetLocalAxes';if($srAdvanced){throw 'Ejes avanzados no soportados.'}
  if($srFrame.PSObject.Properties.Name -contains 'releases'){
   $srStartNode=@($plan.nodes | Where-Object {$_.id -eq $srFrame.start})[0];$srEndNode=@($plan.nodes | Where-Object {$_.id -eq $srFrame.end})[0];$srLength=[Math]::Sqrt([Math]::Pow($srEndNode.x-$srStartNode.x,2)+[Math]::Pow($srEndNode.y-$srStartNode.y,2)+[Math]::Pow($srEndNode.z-$srStartNode.z,2))
   foreach($srEnd in @('i','j')){$srTarget=if($srEnd -eq 'i'){0.0}else{$srLength};$srFound=0;for($srRi=0;$srRi -lt $srN;$srRi++){if([Math]::Abs($srObjSta[$srRi]-$srTarget) -lt 1e-7){$srFound++;if($srFrame.releases.$srEnd.m2){Near ($srRequest.id+'.'+$srFrame.id+'.'+$srEnd+'.releasedM2') $srM2[$srRi] 0 1e-5};if($srFrame.releases.$srEnd.m3){Near ($srRequest.id+'.'+$srFrame.id+'.'+$srEnd+'.releasedM3') $srM3[$srRi] 0 1e-5}}};if($srFound -lt 1){throw 'Falta estación de extremo para verificar la liberación.'}}
  }
  for($srI=0;$srI -lt $srN;$srI++){if($srLc[$srI] -ne $srName){throw 'Salida de esfuerzos de otro caso.'};Same 'output.frameStep' $srStep[$srI] $srFinalType;Near 'output.frameStepNumber' $srNum[$srI] $srFinalNumber 0;$srVector=@($srP[$srI],$srV2[$srI],$srV3[$srI],$srT[$srI],$srM2[$srI],$srM3[$srI]);AssertFinite @($srVector+$srObjSta[$srI]+$srElmSta[$srI]);$srForces.Add([pscustomobject]@{frame=$srFrame.id;element=$srElm[$srI];station=$srObjSta[$srI];elementStation=$srElmSta[$srI];localAxesAngle=$srAngle;force=$srVector})}
 }
 for($srAxis=0;$srAxis -lt 3;$srAxis++){Near ($srRequest.id+'.moment.'+$srAxis) $srRm[$srAxis] (-$srM[$srAxis]-$srGeometricMoment[$srAxis]+$srOffset[$srAxis]) ([Math]::Max(1e-5,[Math]::Abs($srM[$srAxis]+$srGeometricMoment[$srAxis])*1e-5))}
 $srOutputs.Add([pscustomobject]@{case=$srRequest.id;kind=$srRequest.kind;analysisType=$(if($srPd){'p_delta_static'}else{'linear_static'});equilibriumGeometry=$(if($srPd){'mean_axial_force_per_analysis_element'}else{'undeformed'});geometricMoment=$srGeometricMoment;geometricElements=$srGeometricElements.ToArray();usesSolverAxialForces=$srPd;finalState=@{stepType=$srFinalType;stepNumber=$srFinalNumber};status='finished';reaction=$srR;reactionMoment=$srRm;reference=@($srGx,$srGy,$srGz);appliedForce=$srF;appliedMomentAtOrigin=$srM;displacements=$srDisplacements.ToArray();frameForces=$srForces.ToArray()})
 if(!$srPd -and $srSupports.Count){
  $srSupportReactions=@(Read-StaticSupportReactions $srSupports $srName $srFinalType $srFinalNumber)
  Confirm-StaticSupportBalance $srSupports $srSupportReactions @($srGx,$srGy,$srGz) $srR $srRm
  if($readFloorSupports){
   $srOutputs[$srOutputs.Count-1] | Add-Member -NotePropertyName supportStep -NotePropertyValue ([pscustomobject]@{type=$srFinalType;number=$srFinalNumber})
  }
  $srOutputs[$srOutputs.Count-1] | Add-Member -NotePropertyName supportReactions -NotePropertyValue $srSupportReactions
 }
 if($plan.PSObject.Properties.Name -contains 'version' -and $plan.version -eq '0.10'){
  $springs=@(Confirm-SpringReactions $srDisplacements $srName $srFinalType $srFinalNumber)
  $srOutputs[$srOutputs.Count-1] | Add-Member -NotePropertyName springReactions -NotePropertyValue $springs
 }
 if($hasSolidSlabs){
  $samples=@{}
  $panelResults=@(Read-ShellResults $report.shellMesh $srName $srFinalType $srFinalNumber $samples)
  $srOutputs[$srOutputs.Count-1] | Add-Member -NotePropertyName shellPanels -NotePropertyValue $panelResults
  if($srCombo){
   foreach($key in $samples.Keys){
    for($component=0;$component -lt $samples[$key].Count;$component++){
     $expected=0.0
     foreach($term in $srRequest.terms){
      if(!$shellSamples.ContainsKey($term.case) -or !$shellSamples[$term.case].ContainsKey($key)){throw 'Falta una muestra de losa para la superposición.'}
      $expected+=$term.factor*$shellSamples[$term.case][$key][$component]
     }
     AssertLinear 'Shell.combinationSample' $samples[$key][$component] $expected
    }
   }
  }else{$shellSamples[$srRequest.id]=$samples}
 }
}
# Superposición independiente contra resultados de casos, incluidos esfuerzos en cada estación.
foreach($srComboResult in @($srOutputs | Where-Object {$_.kind -eq 'combination'})){
 $srDefinition=@($static.combinations | Where-Object {$_.id -eq $srComboResult.case})[0]
 foreach($srTerm in $srDefinition.terms){if(@($srOutputs | Where-Object {$_.kind -eq 'case' -and $_.case -eq $srTerm.case}).Count -ne 1){throw 'Caso de combinación no unívoco.'}}
 for($srI=0;$srI -lt 3;$srI++){foreach($srField in @('reaction','reactionMoment')){$srExpected=0.0;foreach($srTerm in $srDefinition.terms){$srSource=@($srOutputs | Where-Object {$_.kind -eq 'case' -and $_.case -eq $srTerm.case})[0];Same 'combination.reference' ($srSource.reference -join ',') ($srComboResult.reference -join ',');$srExpected+=$srSource.$srField[$srI]*$srTerm.factor};AssertLinear ('combination.'+$srField) $srComboResult.$srField[$srI] $srExpected}}
 for($srRow=0;$srRow -lt $srComboResult.displacements.Count;$srRow++){for($srI=0;$srI -lt 3;$srI++){foreach($srField in @('u','rotation')){$srExpected=0.0;foreach($srTerm in $srDefinition.terms){$srSource=@($srOutputs | Where-Object {$_.kind -eq 'case' -and $_.case -eq $srTerm.case})[0];Near 'combination.nodeCount' $srSource.displacements.Count $srComboResult.displacements.Count 0;Same 'combination.node' $srSource.displacements[$srRow].node $srComboResult.displacements[$srRow].node;$srExpected+=$srSource.displacements[$srRow].$srField[$srI]*$srTerm.factor};AssertLinear ('combination.'+$srField) $srComboResult.displacements[$srRow].$srField[$srI] $srExpected}}}
 for($srRow=0;$srRow -lt $srComboResult.frameForces.Count;$srRow++){for($srI=0;$srI -lt 6;$srI++){$srExpected=0.0;foreach($srTerm in $srDefinition.terms){$srSource=@($srOutputs | Where-Object {$_.kind -eq 'case' -and $_.case -eq $srTerm.case})[0];Near 'combination.stationCount' $srSource.frameForces.Count $srComboResult.frameForces.Count 0;$srA=$srSource.frameForces[$srRow];$srB=$srComboResult.frameForces[$srRow];Same 'combination.frame' $srA.frame $srB.frame;Same 'combination.element' $srA.element $srB.element;Near 'combination.station' $srA.station $srB.station;Near 'combination.elementStation' $srA.elementStation $srB.elementStation;$srExpected+=$srA.force[$srI]*$srTerm.factor};AssertLinear 'combination.frameForce' $srComboResult.frameForces[$srRow].force[$srI] $srExpected}}
}
$report.staticResults=[ordered]@{status='passed';units='kN_m_C';forceConvention='P,V2,V3,T,M2,M3 en ejes locales; estación desde extremo I';cases=@($srOutputs | Where-Object {$_.kind -eq 'case'});combinations=@($srOutputs | Where-Object {$_.kind -eq 'combination'});scope=$(if($nlReadback.Count){'elastic_static_with_p_delta'}else{'linear_static_only'});designReady=$false}
