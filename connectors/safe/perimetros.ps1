# La copia de relectura puede recalcularse sin alterar el FDB entregado.
function Read-PunchingAlternatives {
 $db=$sap.DatabaseTables
 $variants=New-Item -ItemType Directory -Path (Join-Path $folder 'perimetros')
 $key='Concrete Slab Design Overwrites - Punching Shear - General'
 foreach($mode in 'Interior','Edge 1','Edge 2','Edge 3','Edge 4','Corner 1','Corner 2','Corner 3','Corner 4'){
  if($sap.GetModelIsLocked()){Assert-SafeCode ($sap.SetModelIsLocked($false)) "Desbloquear copia para $mode"}
  [string[]]$values=@(foreach($s in $transfer.supports){
   $s.base;'Program Determined';$mode;'Auto';'Auto';'Auto';'None'
  })
  Set-DesignTable $key 'UniqueName CheckPunchingShear LocationType Perimeter EffDepthType OpeningDef RebarType' $values
  Save-SafeTableChanges
  $path=Join-Path $variants.FullName ('perimetro-'+$mode.Replace(' ','-')+'.fdb')
  Assert-SafeCode ($sap.File.Save($path)) "Guardar hipótesis $mode"
  # Evitar referencias a archivos auxiliares del análisis anterior al cambiar de FDB.
  Assert-SafeCode ($sap.File.OpenFile($path)) "Reabrir hipótesis $mode"
  if($sap.GetModelFilename($true) -ine $path){throw "SAFE abrió otra hipótesis para $mode."}
  Assert-SafeCode ($sap.Analyze.RunAnalysis()) "Análisis $mode"
  Assert-SafeCode ($sap.DesignConcreteSlab.StartSlabDesign()) "Punzonamiento $mode"
  $item=@{mode=$mode;settings=Read-AnalysisTable $key
   balance=Read-AnalysisTable 'Base Reactions';messages=Read-AnalysisTable 'Analysis Messages'
   combos=Read-AnalysisTable 'Concrete Slab Design Load Combination Data'
   punch=Read-AnalysisTable 'Concrete Slab Design - Punching Shear Data'}
  $item | ConvertTo-Json -Depth 6 -Compress | Set-Content -LiteralPath ($path+'.json') -Encoding utf8NoBOM
  $item
 }
}
