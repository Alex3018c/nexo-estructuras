# Tras abrir un EDB, ETABS no expone siempre la malla interna de análisis.
# Recalcular desde los objetos guardados permite comprobar su reproducibilidad.
$originalMesh=$report.shellMesh
$originalResults=$report.staticResults
if($sap.GetModelIsLocked()){Check ($sap.SetModelIsLocked($false)) 'Shell.ReopenUnlock'}
Check ($sap.Analyze.SetRunCaseFlag('',$false,$true)) 'Shell.ReopenDisableCases'
foreach($analysis in $static.cases){Check ($sap.Analyze.SetRunCaseFlag(('NX_C_'+$analysis.id),$true,$false)) 'Shell.ReopenEnableCase'}
if($buildingSpectrum){Enable-BuildingSpectrum $plan.buildingSpectrum -Reopen}
Check ($sap.Analyze.RunAnalysis()) 'Shell.ReopenRunAnalysis'
if($buildingSpectrum){$report.reopenedSpectrum=Read-BuildingSpectrum $plan.buildingSpectrum $report.buildingSpectrum.adjustments}
$n=0;[string[]]$caseNames=@();[int[]]$caseStatuses=@()
Check ($sap.Analyze.GetCaseStatus([ref]$n,[ref]$caseNames,[ref]$caseStatuses)) 'Shell.ReopenCaseStatus'
foreach($analysis in $static.cases){Assert-CaseFinished ('NX_C_'+$analysis.id) $caseNames $caseStatuses}
. (Join-Path $PSScriptRoot 'static-results.ps1')
$report.reopenedShellMesh=$report.shellMesh
$report.shellMesh=$originalMesh
Compare-ShellMesh $originalMesh $report.reopenedShellMesh
$before=@($originalResults.cases)+@($originalResults.combinations)
$after=@($report.staticResults.cases)+@($report.staticResults.combinations)
$report.reopenedShellResults=@(for($output=0;$output -lt $before.Count;$output++){
  $previous=$before[$output];$current=$after[$output]
  Same 'Shell.reopen.case' $current.case $previous.case
  Same 'Shell.reopen.kind' $current.kind $previous.kind
  for($axis=0;$axis -lt 3;$axis++){
    AssertLinear 'Shell.reopen.reaction' $current.reaction[$axis] $previous.reaction[$axis]
    AssertLinear 'Shell.reopen.reactionMoment' $current.reactionMoment[$axis] $previous.reactionMoment[$axis]
  }
  for($i=0;$i -lt $previous.shellPanels.Count;$i++){
    $a=$previous.shellPanels[$i];$b=$current.shellPanels[$i]
    Same 'Shell.reopen.resultPanel' $b.panel $a.panel
    foreach($component in @('M11','M22','M12','UZ')){
      AssertLinear "Shell.reopen.$component.min" $b.extrema[$component].min.value $a.extrema[$component].min.value
      AssertLinear "Shell.reopen.$component.max" $b.extrema[$component].max.value $a.extrema[$component].max.value
    }
  }
  [pscustomobject]@{case=$current.case;kind=$current.kind;reaction=$current.reaction;reactionMoment=$current.reactionMoment;shellPanels=$current.shellPanels}
})
$report.staticResults=$originalResults
Check ($sap.File.Save($report.modelFile)) 'Shell.SaveRecalculated'
