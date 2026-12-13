# Define casos completos e independientes. P-Delta: estado inicial cero y control de carga total.
$nlReadback=[Collections.Generic.List[object]]::new()
foreach($caseDefinition in $static.cases){
 $caseName='NX_C_'+$caseDefinition.id;$casePd=$caseDefinition.type -eq 'p_delta_static'
 $caseApi=if($casePd){$sap.LoadCases.StaticNonlinear}else{$sap.LoadCases.StaticLinear}
 Check ($caseApi.SetCase($caseName)) 'Static.SetCase'
 Check ($caseApi.SetInitialCase($caseName,'')) 'Static.SetInitialCase'
 [string[]]$caseTypes=@($caseDefinition.terms | ForEach-Object {'Load'});[string[]]$casePatterns=@($caseDefinition.terms | ForEach-Object {'NX_P_'+$_.pattern});[double[]]$caseFactors=@($caseDefinition.terms | ForEach-Object {$_.factor})
 Check ($caseApi.SetLoads($caseName,$caseTypes.Count,[ref]$caseTypes,[ref]$casePatterns,[ref]$caseFactors)) 'Static.SetLoads'
 $caseN=0;[string[]]$caseRt=@();[string[]]$caseRn=@();[double[]]$caseRf=@();Check ($caseApi.GetLoads($caseName,[ref]$caseN,[ref]$caseRt,[ref]$caseRn,[ref]$caseRf)) 'Static.GetLoads';Near 'case.termCount' $caseN $caseTypes.Count 0
 for($caseI=0;$caseI -lt $caseN;$caseI++){Same 'case.pattern' $caseRn[$caseI] $casePatterns[$caseI];Same 'case.type' $caseRt[$caseI] 'Load';Near 'case.factor' $caseRf[$caseI] $caseFactors[$caseI]}
 $caseInitial='unexpected';Check ($caseApi.GetInitialCase($caseName,[ref]$caseInitial)) 'Static.GetInitialCase';$caseIsZero=$caseInitial -in @('','None');Same 'case.initialStateIsZero' $caseIsZero $true
 if(!$casePd){continue}
 Check ($caseApi.SetGeometricNonlinearity($caseName,1)) 'PD.SetGeometricNonlinearity';$caseGeom=-1;Check ($caseApi.GetGeometricNonlinearity($caseName,[ref]$caseGeom)) 'PD.GetGeometricNonlinearity';Near 'PD.geometry' $caseGeom 1 0
 $caseMonitor=@($plan.nodes | Where-Object {!($_.restraint -notcontains $false)})[0].id
 Check ($caseApi.SetLoadApplication($caseName,1,1,0.0,1,1,$pointNames[$caseMonitor],'')) 'PD.SetLoadApplication'
 $caseControl=0;$caseDispType=0;$caseDisp=0.0;$caseMon=0;$caseDof=0;$casePoint='';$caseGeneral='';Check ($caseApi.GetLoadApplication($caseName,[ref]$caseControl,[ref]$caseDispType,[ref]$caseDisp,[ref]$caseMon,[ref]$caseDof,[ref]$casePoint,[ref]$caseGeneral)) 'PD.GetLoadApplication';Near 'PD.fullLoadControl' $caseControl 1 0
 $caseSol=$caseDefinition.solution
 Check ($caseApi.SetSolControlParameters($caseName,$caseSol.maxSteps,100,10,$caseSol.maxIterations,$caseSol.tolerance,$false,0.01,20,0.1,1.618)) 'PD.SetSolControlParameters'
 $caseTotal=0;$caseFailed=0;$caseCs=0;$caseNr=0;$caseTol=0.0;$caseEvent=$true;$caseTolEvent=0.0;$caseLs=0;$caseTolLs=0.0;$caseLsFact=0.0
 Check ($caseApi.GetSolControlParameters($caseName,[ref]$caseTotal,[ref]$caseFailed,[ref]$caseCs,[ref]$caseNr,[ref]$caseTol,[ref]$caseEvent,[ref]$caseTolEvent,[ref]$caseLs,[ref]$caseTolLs,[ref]$caseLsFact)) 'PD.GetSolControlParameters'
 Near 'PD.maxSteps' $caseTotal $caseSol.maxSteps 0;Near 'PD.failedSubsteps' $caseFailed 100 0;Near 'PD.constantIterations' $caseCs 10 0;Near 'PD.newtonIterations' $caseNr $caseSol.maxIterations 0;Near 'PD.tolerance' $caseTol $caseSol.tolerance 1e-12;Same 'PD.eventStepping' $caseEvent $false;Near 'PD.eventTolerance' $caseTolEvent .01;Near 'PD.lineSearches' $caseLs 20 0;Near 'PD.lineTolerance' $caseTolLs .1;Near 'PD.lineFactor' $caseLsFact 1.618
 Check ($caseApi.SetResultsSaved($caseName,$false,1,1,$true)) 'PD.SetResultsSaved'
 $caseMultiple=$true;$caseMin=0;$caseMax=0;$casePositive=$false;Check ($caseApi.GetResultsSaved($caseName,[ref]$caseMultiple,[ref]$caseMin,[ref]$caseMax,[ref]$casePositive)) 'PD.GetResultsSaved';Same 'PD.finalOnly' $caseMultiple $false
 Check ($caseApi.SetTargetForceParameters($caseName,$caseSol.tolerance,10,1.0,$false)) 'PD.SetTargetForceParameters'
 $caseForceTol=0.0;$caseForceIter=0;$caseAccel=0.0;$caseNoStop=$true;Check ($caseApi.GetTargetForceParameters($caseName,[ref]$caseForceTol,[ref]$caseForceIter,[ref]$caseAccel,[ref]$caseNoStop)) 'PD.GetTargetForceParameters';Same 'PD.noForcedContinuation' $caseNoStop $false
 $nlReadback.Add([ordered]@{case=$caseDefinition.id;geometricNonlinearity=$caseGeom;initialCase=$caseInitial;loadControl=$caseControl;finalStateOnly=!$caseMultiple;maxSteps=$caseTotal;maxIterations=$caseNr;tolerance=$caseTol;noStop=$caseNoStop;referenceCase=$caseDefinition.referenceCase})
}
$report.secondOrderConfiguration=$nlReadback.ToArray()
