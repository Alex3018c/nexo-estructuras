# Derivas relativas por nudo de ETABS, ya combinadas dentro del caso modal.
function Read-BuildingDriftEdges($cfg){
 foreach($c in $cfg.cases[2..5]){
  Check ($sap.Results.Setup.DeselectAllCasesAndCombosForOutput()) ClearDriftCases
  Check ($sap.Results.Setup.SetCaseSelectedForOutput($c.name,$true)) SelectDriftCase
  $n=0;[string[]]$stories=@();[string[]]$labels=@();[string[]]$names=@();[string[]]$cases=@();[string[]]$types=@()
  $steps=$ux=$uy=$dx=$dy=[double[]]@()
  Check ($sap.Results.JointDrifts([ref]$n,[ref]$stories,[ref]$labels,[ref]$names,[ref]$cases,[ref]$types,[ref]$steps,[ref]$ux,[ref]$uy,[ref]$dx,[ref]$dy)) ReadBuildingJointDrifts
  foreach($l in $cfg.auto.floors){
   $bounds=@(foreach($side in $l.edges[$c.axis]){
    $values=@(foreach($id in $side.ids){
     for($j=0;$j -lt $n;$j++){
      if($names[$j] -ceq $pointNames[$id] -and $cases[$j] -ceq $c.name -and $stories[$j] -ceq $l.story -and $types[$j] -eq 'Max'){
       $drift=if($c.axis -eq 0){$dx[$j]}else{$dy[$j]}
       [pscustomobject]@{id=$id;drift=[Math]::Abs($drift)}
      }
     }
    })
    if(!$values.Count){throw "Sin deriva extrema $($c.name) $($l.story), nudos $($side.ids -join ',') · ETABS $n $($names -join ',') $($types[0])"}
    $values|Sort-Object drift -Descending|Select-Object -First 1
   })
   [ordered]@{story=$l.story;name=$c.name;ends=$bounds}
  }
 }
}

function Update-BuildingCases($cfg,$adjustments,$cases,$ratio){
 foreach($c in $cases){
  $a=$adjustments|Where-Object name -CEQ $c.name
  $a.unscaled*=$ratio
  $a.static=Get-NecStaticBase $cfg.spectrum @{ta=$cfg.baseShear.ta;dynamicFactor=$cfg.factor} $cfg.weightKN $c.axis
  $a.minimum=$a.static*$cfg.baseShear.minimumRatio
  $a.factor=[Math]::Max(1.0,$a.minimum/$a.unscaled)
  $a.ta=$cfg.baseShear.ta[$c.axis];$a.minimumRatio=$cfg.baseShear.minimumRatio
  $a.finalScale=$cfg.scale*$a.factor
  [string[]]$dir=@("U$($c.axis+1)");[string[]]$func=@('NEXO_SA_HORIZONTAL')
  [string[]]$sys=@('Global');[double[]]$angle=@(0);[double[]]$sf=@($a.finalScale)
  Check ($sap.LoadCases.ResponseSpectrum.SetLoads($c.name,1,[ref]$dir,[ref]$func,[ref]$sf,[ref]$sys,[ref]$angle)) UpdateBuildingSpectrum
 }
}

function Invoke-BuildingConvergence($cfg,$path,$state){
 $history=@()
 for($i=0;$i -lt 6;$i++){
  $json=@{cfg=$cfg;state=$state}|ConvertTo-Json -Compress -Depth 18
  $decision=$json | & $NodePath (Join-Path $PSScriptRoot 'building-regularity.js')
  if($LASTEXITCODE -ne 0){throw "Clasificación NEC interrumpida. $decision"}
  $next=$decision|ConvertFrom-Json
  if($i -gt 0 -and $next.stable){
   $state.history=$history
   return $state
  }
  $history+=$state
  $ratio=$next.scale/$cfg.scale
  $cfg.scale=$next.scale;$cfg.factor=$next.factor
  $cfg.baseShear.ta=$next.periods;$cfg.baseShear.minimumRatio=$next.minimumRatio
  $cfg.structure.phiP=$next.phiP;$cfg.structure.phiE=$next.phiE;$cfg.structure.regularity=$next.regularity
  $adj=@($state.adjustments | ConvertTo-Json -Depth 10 | ConvertFrom-Json -AsHashtable)
  $design=@{ta=$cfg.baseShear.ta;dynamicFactor=$cfg.factor;gravity=$cfg.gravity}
  Invoke-NecStability $sap $path $design $cfg.spectrum $cfg.weightKN @($pointNames.Values) -PrepareOnly -Update
  Update-BuildingCases $cfg $adj $cfg.cases $ratio
  if($adj[0].Contains('ax')){Update-BuildingCases $cfg $adj[0].ax $cfg.review.axCases $ratio}
  Check ($sap.File.Save($path)) SaveBuildingIteration
  Check ($sap.Analyze.RunAnalysis()) RunBuildingIteration
  $state=Read-BuildingSpectrum $cfg $adj
 }
 throw 'No convergieron los períodos, el cortante y la clasificación NEC en seis iteraciones.'
}
