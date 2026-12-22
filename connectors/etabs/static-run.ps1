<# Se ejecuta en el ámbito del puente: $sap, $plan, $report y mapas ya comprobados. #>
. (Join-Path $PSScriptRoot 'load-readback.ps1')
. (Join-Path $PSScriptRoot 'static-state.ps1')
$static=$plan.static
if($null -ne $static.PSObject.Properties['windPanels']){
 . (Join-Path $PSScriptRoot 'wind-panels.ps1')
 $report.windPanels=$static.windPanels
 $report.windPanelObjects=@(Add-NexoWindPanelObjects $sap $static.windPanels $pointNames)
 Confirm-NexoWindPanelObjects $sap $report.windPanelObjects
}
$swAreas=@{}
$swProperties=[Collections.Generic.List[object]]::new()
foreach($swMaterial in $plan.materials){$swWeight=0.0;$swMass=0.0;Check ($sap.PropMaterial.GetWeightAndMass($swMaterial.id,[ref]$swWeight,[ref]$swMass,0.0)) 'GetWeightAndMass';Near ($swMaterial.id+'.weightDensity') $swWeight $swMaterial.weight}
foreach($swSection in $plan.sections){if($swSection.PSObject.Properties.Name -notcontains 'expectedArea'){continue};$swA=0.0;$swAs2=0.0;$swAs3=0.0;$swJ=0.0;$swI22=0.0;$swI33=0.0;$swS22=0.0;$swS33=0.0;$swZ22=0.0;$swZ33=0.0;$swR22=0.0;$swR33=0.0;Check ($sap.PropFrame.GetSectProps($swSection.id,[ref]$swA,[ref]$swAs2,[ref]$swAs3,[ref]$swJ,[ref]$swI22,[ref]$swI33,[ref]$swS22,[ref]$swS33,[ref]$swZ22,[ref]$swZ33,[ref]$swR22,[ref]$swR33)) 'GetSectProps';Near ($swSection.id+'.area') $swA $swSection.expectedArea ([Math]::Max(1e-10,$swSection.expectedArea*$(if($swSection.shape -eq 'RHS'){0.002}else{1e-6})));$swAreas[$swSection.id]=$swA
 $swValues=@($swA,$swAs2,$swAs3,$swJ,$swI22,$swI33)
 for($swIndex=0;$swIndex -lt 6;$swIndex++){Same ($swSection.id+'.positiveProperty.'+$swIndex) ($swValues[$swIndex] -gt 0 -and ![double]::IsInfinity($swValues[$swIndex]) -and ![double]::IsNaN($swValues[$swIndex])) $true}
 $swProperties.Add([pscustomobject]@{section=$swSection.id;area=$swA;shear2=$swAs2;shear3=$swAs3;torsion=$swJ;i2=$swI22;i3=$swI33})
}
$report.sectionProperties=$swProperties.ToArray()
# Para peso propio se utiliza el área efectiva del modelo, leída y contrastada con geometría.
$swReadback=[Collections.Generic.List[object]]::new()
if($static.PSObject.Properties.Name -contains 'selfWeight'){foreach($swEntry in $static.selfWeight){$swEffective=$swEntry.weight*$swAreas[$swEntry.section]/$swEntry.area;$swDelta=$swEffective-$swEntry.weight;$swReadback.Add([ordered]@{element=$swEntry.element;geometricArea=$swEntry.area;modelArea=$swAreas[$swEntry.section];geometricWeight=$swEntry.weight;modelWeight=$swEffective});if([Math]::Abs($swDelta) -gt 1e-12){foreach($swRequest in $static.outputRequests){$swFactor=0.0;if($swRequest.kind -eq 'case'){foreach($swTerm in $swRequest.terms){if($swTerm.pattern -eq $swEntry.pattern){$swFactor+=$swTerm.factor}}}else{foreach($swTerm in $swRequest.terms){$swCase=@($static.cases | Where-Object {$_.id -eq $swTerm.case})[0];foreach($swLoadTerm in $swCase.terms){if($swLoadTerm.pattern -eq $swEntry.pattern){$swFactor+=$swTerm.factor*$swLoadTerm.factor}}}};$swRequest.expectedForce[2]-=$swDelta*$swFactor;$swRequest.expectedMoment[0]-=$swEntry.position[1]*$swDelta*$swFactor;$swRequest.expectedMoment[1]+=$swEntry.position[0]*$swDelta*$swFactor}}}}
$report.selfWeightReadback=$swReadback.ToArray()
foreach($p in $static.patterns){$type=switch($p.category){'dead'{[ETABSv1.eLoadPatternType]::Dead} 'live'{[ETABSv1.eLoadPatternType]::Live} 'wind'{[ETABSv1.eLoadPatternType]::Wind} 'seismic'{[ETABSv1.eLoadPatternType]::Quake} default{[ETABSv1.eLoadPatternType]::Other}};Check ($sap.LoadPatterns.Add(('NX_P_'+$p.id),$type,[double]$p.selfWeightMultiplier,$false)) 'LoadPatterns.Add';$wt=0.0;Check ($sap.LoadPatterns.GetSelfWTMultiplier(('NX_P_'+$p.id),[ref]$wt)) 'GetSelfWTMultiplier';Near ($p.id+'.selfWeight') $wt $p.selfWeightMultiplier}
if($plan.PSObject.Properties.Name -contains 'floorSystem'){Assign-FloorLoads;$report.floorReadback=Confirm-Floors $true}
foreach($l in $static.loads){
 $pattern='NX_P_'+$l.pattern
 if($l.type -eq 'nodal'){[double[]]$value=$l.vector;Check ($sap.PointObj.SetLoadForce($pointNames[$l.target],$pattern,[ref]$value,$false,'Global',[ETABSv1.eItemType]::Objects)) 'SetLoadForce'}
 else{$direction=@{X=4;Y=5;Z=6}[$l.direction];Check ($sap.FrameObj.SetLoadDistributed($frameNames[$l.target],$pattern,1,$direction,0.0,1.0,$l.value,$l.value,'Global',$true,$false,[ETABSv1.eItemType]::Objects)) 'SetLoadDistributed'}
}
# Comprobar valores asignados antes de ejecutar el solver.
foreach($l in $static.loads){
 $count=0;[string[]]$names=@();[string[]]$patterns=@();[string[]]$csys=@()
 if($l.type -eq 'nodal'){
  [int[]]$step=@();[double[]]$nodalForce1=@();[double[]]$nodalForce2=@();[double[]]$nodalForce3=@();[double[]]$m1=@();[double[]]$m2=@();[double[]]$m3=@()
  Check ($sap.PointObj.GetLoadForce($pointNames[$l.target],[ref]$count,[ref]$names,[ref]$patterns,[ref]$step,[ref]$csys,[ref]$nodalForce1,[ref]$nodalForce2,[ref]$nodalForce3,[ref]$m1,[ref]$m2,[ref]$m3,[ETABSv1.eItemType]::Objects)) 'GetLoadForce'
  $indices=@(0..($count-1) | Where-Object {$patterns[$_] -eq ('NX_P_'+$l.pattern)});if($indices.Count -ne 1){throw 'Asignación nodal no unívoca.'};$i=$indices[0];Same 'nodal.CSys' $csys[$i] 'Global';$actual=@($nodalForce1[$i],$nodalForce2[$i],$nodalForce3[$i],$m1[$i],$m2[$i],$m3[$i]);for($j=0;$j -lt 6;$j++){Near ($l.target+'.load.'+$j) $actual[$j] $l.vector[$j]}
 }else{
  [int[]]$types=@();[int[]]$dirs=@();[double[]]$rd1=@();[double[]]$rd2=@();[double[]]$d1=@();[double[]]$d2=@();[double[]]$v1=@();[double[]]$v2=@()
  Check ($sap.FrameObj.GetLoadDistributed($frameNames[$l.target],[ref]$count,[ref]$names,[ref]$patterns,[ref]$types,[ref]$csys,[ref]$dirs,[ref]$rd1,[ref]$rd2,[ref]$d1,[ref]$d2,[ref]$v1,[ref]$v2,[ETABSv1.eItemType]::Objects)) 'GetLoadDistributed'
  $indices=[Collections.Generic.List[int]]::new();$normalized=@{}
  for($ui=0;$ui -lt $count;$ui++){if($patterns[$ui] -eq ('NX_P_'+$l.pattern)){$uv=Read-GlobalUniform $dirs[$ui] $csys[$ui] $v1[$ui] $v2[$ui];if($uv.direction -eq $l.direction){$indices.Add($ui);$normalized[$ui]=$uv}}}
  if($indices.Count -ne 1){throw 'Asignación distribuida no unívoca.'};$i=$indices[0];Same 'uniform.CSys' $csys[$i] 'Global';Near 'uniform.type' $types[$i] 1 0;Near 'uniform.start' $rd1[$i] 0;Near 'uniform.end' $rd2[$i] 1;Near 'uniform.value1' $normalized[$i].start $l.value;Near 'uniform.value2' $normalized[$i].end $l.value
 }
}
. (Join-Path $PSScriptRoot 'static-cases.ps1')
foreach($c in $static.combinations){$name='NX_B_'+$c.id;Check ($sap.RespCombo.Add($name,0)) 'RespCombo.Add';foreach($t in $c.terms){$kind=[ETABSv1.eCNameType]::LoadCase;Check ($sap.RespCombo.SetCaseList($name,[ref]$kind,('NX_C_'+$t.case),$t.factor)) 'RespCombo.SetCaseList'}}
$buildingSpectrum=$null -ne $plan.PSObject.Properties['buildingSpectrum']
if($buildingSpectrum){
 . (Join-Path $PSScriptRoot 'building-spectrum.ps1')
 Set-BuildingSpectrum $plan.buildingSpectrum
}
Check ($sap.File.Save($report.modelFile)) 'SaveBeforeAnalysis'
foreach($combo in $static.combinations){$comboCount=0;[ETABSv1.eCNameType[]]$comboTypes=@();[string[]]$comboNames=@();[double[]]$comboFactors=@();Check ($sap.RespCombo.GetCaseList(('NX_B_'+$combo.id),[ref]$comboCount,[ref]$comboTypes,[ref]$comboNames,[ref]$comboFactors)) 'RespCombo.GetCaseList';Near 'combo.termCount' $comboCount $combo.terms.Count 0;for($ci=0;$ci -lt $comboCount;$ci++){Same 'combo.type' ($comboTypes[$ci].ToString()) 'LoadCase';Same 'combo.case' $comboNames[$ci] ('NX_C_'+$combo.terms[$ci].case);Near 'combo.factor' $comboFactors[$ci] $combo.terms[$ci].factor}}
Check ($sap.Analyze.SetRunCaseFlag('', $false,$true)) 'DisableAllCases'
foreach($c in $static.cases){Check ($sap.Analyze.SetRunCaseFlag(('NX_C_'+$c.id),$true,$false)) 'SelectStaticCase'}
if($buildingSpectrum){Enable-BuildingSpectrum $plan.buildingSpectrum}
Check ($sap.Analyze.RunAnalysis()) 'RunAnalysis'
if($buildingSpectrum){$report.buildingSpectrum=Invoke-BuildingScaling $plan.buildingSpectrum $report.modelFile}
$n=0;[string[]]$caseNames=@();[int[]]$caseStatuses=@();Check ($sap.Analyze.GetCaseStatus([ref]$n,[ref]$caseNames,[ref]$caseStatuses)) 'GetCaseStatus'
foreach($finishedCase in $static.cases){Assert-CaseFinished ('NX_C_'+$finishedCase.id) $caseNames $caseStatuses}
if($nlReadback.Count){$logPath=[IO.Path]::ChangeExtension($report.modelFile,'LOG');if(!(Test-Path -LiteralPath $logPath -PathType Leaf)){throw 'No hay registro del solver para verificar la rigidez tangente final.'};$pdNames=@($nlReadback | ForEach-Object {'NX_C_'+$_.case});$stabilityRows=@(Read-BasicStability (Get-Content -LiteralPath $logPath -Raw) $pdNames);$report.stabilityScreen=[ordered]@{scope='solver_negative_tangent_stiffness_check_only';source='ETABS LOG';cases=$stabilityRows;designReady=$false};if(@($stabilityRows | Where-Object {$_.negativeStiffnessEigenvalues -gt 0}).Count){throw 'ETABS detectó rigidez tangente negativa. Se rechaza el resultado de segundo orden.'}}
. (Join-Path $PSScriptRoot 'static-results.ps1')
