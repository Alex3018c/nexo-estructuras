# Casos centrados y excéntricos para edificios de Nexo. No se combinan envolventes con vectores estáticos.
. (Join-Path $PSScriptRoot 'spectral-run.ps1')
. (Join-Path $PSScriptRoot 'nec-design-run.ps1')

. (Join-Path $PSScriptRoot 'nec-stability.ps1')
. (Join-Path $PSScriptRoot 'nec-ax.ps1')
. (Join-Path $PSScriptRoot 'nec-story-read.ps1')

. (Join-Path $PSScriptRoot 'building-ax.ps1')
. (Join-Path $PSScriptRoot 'building-convergence.ps1')
function Set-BuildingSpectrum($cfg){
 $initial=Add-NecInitialCase $sap $cfg 'CENTRO' 0 0 -ReplaceBlankMass
 New-NecModalCase $sap 'NEXO_MODAL' $initial $cfg.modes
 if($cfg.PSObject.Properties['review']){
  foreach($c in $cfg.cases[2..5]){
   $ini=Add-NecInitialCase $sap $cfg $c.suffix $c.shift[0] $c.shift[1]
   New-NecModalCase $sap $c.modal $ini $cfg.modes
  }
 }
 Set-NexoHorizontalCurve $sap $cfg.spectrum 'NEXO_SA_HORIZONTAL'
 Set-NexoSpectralCases $sap $cfg.cases $cfg.spectrum 'NEXO_SA_HORIZONTAL' $cfg.scale
 if($cfg.PSObject.Properties['review']){Add-NecDirectionalCombinations $sap}
}
function Enable-BuildingSpectrum($cfg,[switch]$Reopen){
 if($cfg.PSObject.Properties['review']){
  foreach($c in $cfg.cases[2..5]){
   Check ($sap.Analyze.SetRunCaseFlag("NEXO_INICIAL_$($c.suffix)",$true,$false)) EnableInitial
   Check ($sap.Analyze.SetRunCaseFlag($c.modal,$true,$false)) EnableModal
  }
  if($Reopen -and $report.buildingSpectrum.details.ax){
   foreach($c in $cfg.review.axCases){
    foreach($name in $c.name,$c.modal,"NEXO_INICIAL_$($c.suffix)"){Check ($sap.Analyze.SetRunCaseFlag($name,$true,$false)) EnableAxReopen}
   }
  }
  if($Reopen){foreach($q in 'GRAVEDAD','X','Y'){Check ($sap.Analyze.SetRunCaseFlag("NEXO_QI_$q",$true,$false)) EnableQi}}
 }
 foreach($caseName in @('NEXO_INICIAL_CENTRO','NEXO_MODAL')+@($cfg.cases.name)){
  Check ($sap.Analyze.SetRunCaseFlag($caseName,$true,$false)) "Activar $caseName"
 }
}
function Read-BuildingSpectrum($cfg,$adjustments=$null){
 $n=0;[string[]]$names=@();[int[]]$statuses=@()
 Check ($sap.Analyze.GetCaseStatus([ref]$n,[ref]$names,[ref]$statuses)) 'NEC.Status'
 foreach($caseName in @('NEXO_INICIAL_CENTRO','NEXO_MODAL')+@($cfg.cases.name)){
  try{Assert-CaseFinished $caseName $names $statuses}catch{throw "$caseName no terminó. Casos $($names -join ',') estados $($statuses -join ',') "}
 }
 $initial=''
 Check ($sap.LoadCases.ModalEigen.GetInitialCase('NEXO_MODAL',[ref]$initial)) 'NEC.Initial'
 Same 'NEC.initial' $initial 'NEXO_INICIAL_CENTRO'
 Confirm-NexoHorizontalCurve $sap $cfg.spectrum 'NEXO_SA_HORIZONTAL'
 Confirm-NexoSpectralCases $sap $cfg.cases $cfg.spectrum 'NEXO_SA_HORIZONTAL' $cfg.scale -Adjustments $adjustments
 $assembled=Read-NecAssembledMass $sap 'NEXO_MASA_CENTRO' $cfg.weightKN @{}
 $modes=@(Read-NecShiftParticipation $sap 'NEXO_MODAL' $cfg.spectrum.t0 -Details)
 $participation=@($modes[-1].sumX,$modes[-1].sumY)
 $results=@(foreach($item in $cfg.cases){
  $reactions=@(Read-NexoReactions $sap $item.name)
  if(!$reactions.Count){throw "Sin respuesta espectral en $($item.name)"}
  [pscustomobject]@{name=$item.name;axis=$item.axis;reactions=$reactions}
 })
 $details=$null
 if($adjustments -and $cfg.PSObject.Properties['review']){
  $details=Read-BuildingDetails $cfg
  if($cfg.PSObject.Properties['auto']){$details.driftEdges=@(Read-BuildingDriftEdges $cfg)}
  $details.ax=$null
  if($adjustments[0].Contains('ax')){$details.ax=Read-BuildingAx $cfg $adjustments[0].ax}
 }
 [ordered]@{details=$details;modes=$modes;adjustments=$adjustments;mass=$assembled;participation=$participation;cases=$results;scale=$cfg.scale;points=$cfg.spectrum.points.Count;weightKN=$cfg.weightKN;designReady=$false}
}

function Invoke-BuildingScaling($cfg,$path){
 $raw=Read-BuildingSpectrum $cfg
 if(!$cfg.PSObject.Properties['baseShear']){return $raw}
 $ref=$cfg.baseShear
 $design=@{ta=$ref.ta;dynamicFactor=$cfg.factor;minimumRatio=$ref.minimumRatio}
 $variants=@(if($cfg.PSObject.Properties['review']){New-BuildingAx $cfg})
 $before=@(foreach($c in $raw.cases){[pscustomobject]@{name=$c.name;base=$c.reactions}})
 if($cfg.PSObject.Properties['review']){
  $design.gravity=$cfg.gravity
  Invoke-NecStability $sap $path $design $cfg.spectrum $cfg.weightKN @($pointNames.Values) -PrepareOnly
 }
 if($variants.Count){Set-BuildingAx $cfg $variants}
 $adj=@(Scale-NecSpectralCases $sap $path $cfg.cases $before $cfg.spectrum $design $cfg.weightKN 'NEXO_SA_HORIZONTAL' $cfg.scale)
 if($cfg.PSObject.Properties['review'] -and !@($adj | Where-Object factor -GT 1).Count){
  Check ($sap.File.Save($path)) SaveQi
  Check ($sap.Analyze.RunAnalysis()) RunQi
 }
 foreach($item in $cfg.cases){
  $a=$adj | Where-Object name -CEQ $item.name
  $a.ta=$ref.ta[$item.axis]
  $a.height=$ref.height
  $a.minimumRatio=$ref.minimumRatio
  $a.finalScale=$cfg.scale*$a.factor
 }
 if($variants.Count){
  $cases=$cfg.review.axCases
  $beforeAx=@(Read-NexoSpectralOutputs $sap $cases)
  $adj[0].ax=@(Scale-NecSpectralCases $sap $path $cases $beforeAx $cfg.spectrum $design $cfg.weightKN 'NEXO_SA_HORIZONTAL' $cfg.scale)
 }
 $state=Read-BuildingSpectrum $cfg $adj
 if($cfg.PSObject.Properties['auto']){return Invoke-BuildingConvergence $cfg $path $state}
 return $state
}

function Read-BuildingDetails($cfg){
 $design=@{ta=$cfg.baseShear.ta;dynamicFactor=$cfg.factor;gravity=$cfg.gravity}
 $qi=@(Invoke-NecStability $sap '' $design $cfg.spectrum $cfg.weightKN @($pointNames.Values) -ReadOnly)
 $masses=@(Read-NecMassPoints $sap 'NEXO_MASA_CENTRO' | Where-Object diaphragm)
 $generated=[Collections.Generic.HashSet[string]]::new()
 foreach($m in $masses){$null=$generated.Add($m.point)}
 $nodes=Get-NecAxCandidates $sap $masses $generated @($pointNames.Values)
 $variants=@(foreach($c in $cfg.cases[2..5]){
  $shifted=@(Read-NecMassPoints $sap "NEXO_MASA_$($c.suffix)" | Where-Object diaphragm)
  $edges=Read-NecAxEdges $sap $c $nodes $true
  $participation=@(Read-NecShiftParticipation $sap $c.modal $cfg.spectrum.t0)
  foreach($m in $masses){
   $b=@($shifted | Where-Object story -CEQ $m.story)
   if($b.Count -ne 1){throw "Masa ambigua en $($m.story)"}
   [ordered]@{story=$m.story;name=$c.name;center=@($m.x,$m.y);dx=$b[0].x-$m.x;dy=$b[0].y-$m.y;mass=$b[0].mass;edge=$edges[$m.story];participation=$participation}
  }
 })
 $gravity=@(Read-NecGravity $sap (@('NEXO_INICIAL_CENTRO')+@($cfg.cases[2..5]|ForEach-Object {"NEXO_INICIAL_$($_.suffix)"})))
 $review=Read-NecStoryReview $sap $cfg.cases
 [ordered]@{qi=$qi;variants=$variants;gravity=$gravity;review=$review}
}
