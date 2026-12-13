function Get-NexoDirectShiftPatterns($sap,$center,$targets){
 $patterns=@{}
 foreach($suffix in 'XPOS','XNEG','YPOS','YNEG'){
  $rows=@($targets | Where-Object suffix -CEQ $suffix)
  $shifts=@{}
  foreach($row in $rows){$shifts[$row.key]=$row.expected}
  $deltas=Get-ImportedSemiCorrections $center $shifts $rows[0].axis
  $name="NEXO_DIRECT_SHIFT_$suffix"
  Check ($sap.LoadPatterns.Add($name,[ETABSv1.eLoadPatternType]::Other,0.0,$false)) AddDirectShift
  foreach($point in $deltas.Keys){
   if([Math]::Abs($deltas[$point]) -lt 1e-10){continue}
   [double[]]$load=@(0,0,(-9.80665*$deltas[$point]),0,0,0)
   Check ($sap.PointObj.SetLoadForce($point,$name,[ref]$load,$true,'Global',[ETABSv1.eItemType]::Objects)) ApplyDirectShift
  }
  $patterns[$suffix]=$name
 }
 return $patterns
}

function Add-NexoDirectResponseCombination($sap,[string]$name,[int]$kind,$terms){
 Check ($sap.RespCombo.Add($name,$kind)) "Create $name"
 foreach($term in $terms){
  $type=if($term.combo){[ETABSv1.eCNameType]::LoadCombo}else{[ETABSv1.eCNameType]::LoadCase}
  Check ($sap.RespCombo.SetCaseList($name,[ref]$type,$term.name,1.0)) "Assign $name"
 }
 $count=$actualKind=0;[ETABSv1.eCNameType[]]$types=@();[string[]]$names=@();[double[]]$factors=@()
 Check ($sap.RespCombo.GetTypeCombo($name,[ref]$actualKind)) "Read type $name"
 Check ($sap.RespCombo.GetCaseList($name,[ref]$count,[ref]$types,[ref]$names,[ref]$factors)) "Read terms $name"
 if($count -ne $terms.Count -or $actualKind -ne $kind){throw "Combinación directa no confirmada: $name."}
 foreach($term in $terms){
  $i=[Array]::IndexOf($names,[string]$term.name)
  if($i -lt 0 -or $factors[$i] -ne 1 -or [int]$types[$i] -ne [int]$term.combo){throw "Término no confirmado: $name / $($term.name)."}
 }
}

function Invoke-NexoDirectSeismic($sap,[string]$file,$setup,$direct,$weight,$center,$targets,$groups,[string]$progress){
 $patterns=Get-NexoDirectShiftPatterns $sap $center $targets
 $horizontal=[Collections.Generic.List[object]]::new()
 $vertical=[Collections.Generic.List[object]]::new()
 $strength=[Collections.Generic.List[object]]::new()
 $directional=[Collections.Generic.List[object]]::new()
 $initials=[Collections.Generic.List[object]]::new()
 foreach($gravity in @(@{id=5;factors=@(1.2,1);formula='1.2 D + L'},@{id=7;factors=@(.9,0);formula='0.9 D'})){
  foreach($axis in 'X','Y'){foreach($sign in 1,-1){
   $prefix="D$($gravity.id)$axis$(if($sign -gt 0){'P'}else{'N'})"
   $gravityTerms=@(@{pattern='Dead';factor=$gravity.factors[0]},@{pattern="NEXO_N_Dead_$axis";factor=($sign*$gravity.factors[0])})
   if($gravity.factors[1]){$gravityTerms+=@(@{pattern='Live';factor=$gravity.factors[1]})}
   $batch=@{}
   foreach($suffix in 'XPOS','XNEG','YPOS','YNEG','Z'){
    $tag=$prefix+'_'+$suffix
    $isVertical=$suffix -eq 'Z'
    $massTerms=@($weight)
    if(!$isVertical){$massTerms+=@(@{pattern=$patterns[$suffix];factor=1})}
    $initial=Add-NecInitialCase $sap @{weight=$massTerms;gravity=$gravityTerms} $tag 0 0 -IncludeVertical:$isVertical
    Set-NexoDirectIteration $sap.LoadCases.StaticNonlinear $initial
    $modal="NEXO_MODAL_$tag"
    New-NecModalCase $sap $modal $initial $(if($isVertical){240}else{$modes})
    $case=@{name="NEXO_SPECTRAL_$tag";axis='XYZ'.IndexOf($suffix[0]);modal=$modal;initial=$initial;dx=0;dy=0;suffix=$suffix;massSuffix=$tag}
    $batch[$suffix]=$case
    $initials.Add(@{case=$initial;axis=$axis;sign=$sign;factors=$gravity.factors})
    if($isVertical){$vertical.Add($case)}else{$horizontal.Add($case)}
   }
   foreach($x in 'XPOS','XNEG'){foreach($y in 'YPOS','YNEG'){
    $tag="${prefix}_${x}_$y"
    $srss="NEXO_SRSS_$tag"
    $components=@(@{name=$batch[$x].name;combo=$false},@{name=$batch[$y].name;combo=$false})
    $directional.Add(@{name=$srss;terms=$components})
    # Los tres estados iniciales tienen idéntica carga estática y difieren solo en la fuente de masa.
    $terms=@(@{name=$batch.Z.initial;combo=$false},@{name=$srss;combo=$true},@{name=$batch.Z.name;combo=$false})
    $name="NEXO_NEC_$tag"
    $strength.Add(@{name=$name;formula="$($gravity.formula) $(if($sign -gt 0){'+'}else{'−'}) N$axis ± (Eh + Ev)";
     directionalRule='SRSS';terms=@($terms|ForEach-Object {@{name=$_.name;factor=1;combo=$_.combo}})})
   }}
  }}
 }
 $h=$horizontal.ToArray();$v=$vertical.ToArray()
 $verticalScale=9.80665*2/3
 $combos=@($direct.combinations)+$strength.ToArray()
 Check ($sap.Analyze.SetRunCaseFlag('', $false,$true)) DisableOtherDirectCases
 Set-NexoSpectralCases $sap $h $plan $function $spectralScale
 Set-NexoSpectralCases $sap $v $plan $function $verticalScale
 foreach($row in $directional){Add-NexoDirectResponseCombination $sap $row.name 3 $row.terms}
 foreach($row in $strength){Add-NexoDirectResponseCombination $sap $row.name 0 $row.terms}
 Select-NexoSteelStrength $sap $combos
 foreach($row in $direct.combinations){Check ($sap.Analyze.SetRunCaseFlag($row.case,$true,$false)) EnableDirectGravity}
 $required=@($h.name)+@($v.name)+@($direct.combinations.case)+@($initials.ToArray().case)
 Add-Content -LiteralPath $progress -Value "Análisis directo $($h.Count) espectros horizontales y $($v.Count) verticales."
 Invoke-ImportedAnalysis $sap $file $required
 $unscaled=@(Read-NexoSpectralOutputs $sap $h)
 $adjustments=@(Scale-NecSpectralCases $sap $file $h $unscaled $plan $design $direct.weight.dead $function $spectralScale {
  param($model,$adjustedCases,$path)
  Invoke-ImportedAnalysis $model $path $required
 })
 $adjusted=@(Read-NexoSpectralOutputs $sap $h)
 $massChecks=[Collections.Generic.List[object]]::new()
 $basal=@(foreach($case in $h){
  $adjustment=$adjustments | Where-Object name -CEQ $case.name
  $output=$adjusted | Where-Object name -CEQ $case.name
  $after=($output.base|ForEach-Object {[Math]::Abs($_.values[$case.axis])}|Measure-Object -Maximum).Maximum
  if($after+1e-5 -lt $adjustment.minimum -or [Math]::Abs($after-$adjustment.factor*$adjustment.unscaled) -gt 1e-5*(1+$after)){
   throw "Ajuste basal no confirmado en $($case.name)."
  }
  $adjustment.final=$after
  $adjustment.participation=@(Read-NecShiftParticipation $sap $case.modal $plan.t0)
  $masses=Read-ImportedSemiMass $sap $case.massSuffix $groups
  foreach($row in ($targets|Where-Object suffix -CEQ $case.suffix)){
   $mass=$masses[$row.key]
   $actual=Confirm-ImportedShift $center[$row.key] $mass $case.axis $row.expected "$($case.name) $($row.key)"
   $massChecks.Add(@{case=$case.name;group=$row.key;expected=$row.expected;actual=$actual;mass=$mass.mass})
  }
  $adjustment
 })
 $verticalOutputs=@(Read-NexoSpectralOutputs $sap $v)
 $verticalCases=@(foreach($case in $v){
  $participation=Read-NecShiftParticipation $sap $case.modal $plan.t0 -Vertical
  $output=$verticalOutputs|Where-Object name -CEQ $case.name
  $reaction=($output.base|ForEach-Object {[Math]::Abs($_.values[2])}|Measure-Object -Maximum).Maximum
  if(!$reaction -or ![double]::IsFinite($reaction)){throw "Espectro vertical inválido: $($case.name)."}
  @{name=$case.name;initial=$case.initial;modal=$case.modal;modes=$participation.modes;massZ=$participation.massZ;baseReaction=$reaction}
 })
 Check ($sap.Results.Setup.SetOptionNLStatic(3)) SelectDirectFinalStep
 $check=Read-NexoSteelCheck $sap $setup $combos -CaptureAnalysisMesh
 $direct.seismicInitials=$initials.ToArray()
 $check.stability=Read-NexoDirectStability $sap $direct $check $setup
 $check.analysis='direct_second_order_three_component_spectra'
 $check.seismic=@{weight=$direct.weight.dead;basal=$basal;massShifts=$massChecks.ToArray();vertical=@{direction='U3';elasticSpectrumFactor=2/3;
  combinationFactor=1;scale=$verticalScale;cases=$verticalCases}}
 Check ($sap.File.Save($file)) SaveDirectSeismic
 $check|ConvertTo-Json -Depth 14|Set-Content -LiteralPath (Join-Path $dir 'steel-results.json') -Encoding utf8
 Add-Content -LiteralPath $progress -Value 'Cotejo nativo del análisis directo terminado.'
}
