function Read-NecMassPoints($sap,[string]$source){
 $n=0;[string[]]$points=@();[string[]]$sources=@()
 $mx=$my=$mz=$rx=$ry=$rz=[double[]]@()
 Check ($sap.Results.AssembledJointMass_1($source,'ALL',[ETABSv1.eItemTypeElm]::GroupElm,[ref]$n,[ref]$points,[ref]$sources,[ref]$mx,[ref]$my,[ref]$mz,[ref]$rx,[ref]$ry,[ref]$rz)) ReadAxMass
 if(!$n -or @($points.Length,$sources.Length,$mx.Length,$my.Length,$rz.Length | Where-Object {$_ -lt $n}).Count){throw "Masa incompleta en $source."}
 for($i=0;$i -lt $n;$i++){
  if($sources[$i] -cne $source -or $mx[$i] -lt 0 -or $rz[$i] -lt 0 -or [Math]::Abs($mx[$i]-$my[$i]) -gt 1e-9){throw "Masa incompatible con el traslado plano: $source."}
  if(!$mx[$i] -and !$rz[$i]){continue}
  $x=$y=$z=0.0
  Check ($sap.PointElm.GetCoordCartesian($points[$i],[ref]$x,[ref]$y,[ref]$z,'Global')) ReadAxCoordinate
  $obj='';$kind=0
  Check ($sap.PointElm.GetObj($points[$i],[ref]$obj,[ref]$kind)) ReadAxObject
  if(!$obj -or $kind -ne 1){throw "Masa sin objeto nodal reproducible: $($points[$i])."}
  $dia='';$opt=[ETABSv1.eDiaphragmOption]::Disconnect
  Check ($sap.PointObj.GetDiaphragm($obj,[ref]$opt,[ref]$dia)) ReadAxDiaphragm
  $label=$story=''
  Check ($sap.PointObj.GetLabelFromName($obj,[ref]$label,[ref]$story)) ReadAxStory
  [pscustomobject]@{point=$obj;story=$story;diaphragm=$dia;x=$x;y=$y;z=$z;mass=$mx[$i];inertia=$rz[$i]}
 }
}

function Get-NecModelPointNames($sap){
 $n=0;[string[]]$names=@()
 Check ($sap.PointObj.GetNameList([ref]$n,[ref]$names)) ReadAxCandidates
 return $names
}

function Get-NecAxCandidates($sap,$centers,$generated,$names){
 $groups=@{}
 foreach($center in $centers){
  $semi=$false
  Check ($sap.Diaphragm.GetDiaphragm($center.diaphragm,[ref]$semi)) ReadAxRigidity
  if($semi){throw "El traslado de Ax requiere diafragma rígido: $($center.diaphragm)."}
  $groups["$($center.story)|$($center.diaphragm)"]= [Collections.Generic.List[object]]::new()
 }
 foreach($name in $names){
  if($generated.Contains($name)){continue}
  $count=0;[int[]]$types=@();[int[]]$positions=@();[string[]]$connected=@()
  Check ($sap.PointObj.GetConnectivity($name,[ref]$count,[ref]$types,[ref]$connected,[ref]$positions)) ReadAxConnectivity
  if(2 -notin $types -and 5 -notin $types){continue}
  $dia='';$opt=[ETABSv1.eDiaphragmOption]::Disconnect
  Check ($sap.PointObj.GetDiaphragm($name,[ref]$opt,[ref]$dia)) ReadCandidateDiaphragm
  if(!$dia){continue}
  $label=$story=''
  Check ($sap.PointObj.GetLabelFromName($name,[ref]$label,[ref]$story)) ReadCandidateStory
  $group=$groups["$story|$dia"]
  if($null -eq $group){continue}
  $x=$y=$z=0.0
  Check ($sap.PointObj.GetCoordCartesian($name,[ref]$x,[ref]$y,[ref]$z,'Global')) ReadCandidateCoordinate
  $group.Add([pscustomobject]@{point=$name;x=$x;y=$y;z=$z})
 }
 return $groups
}

function Find-NecAxWeights($nodes,[double]$x,[double]$y,[double]$polar){
 # Dos interpolaciones baricéntricas con el mismo centro acotan el radio de giro al cuadrado.
 $points=@(foreach($node in $nodes){
  $u=$node.x-$x;$v=$node.y-$y
  [pscustomobject]@{point=$node.point;x=$u;y=$v;q=$u*$u+$v*$v}
 })
 $points=@($points | Sort-Object q,x,y)
 $low=$high=$null
 for($k=0;$k -lt $points.Count;$k++){
  $anchor=if($k%2 -eq 0){[int]($k/2)}else{$points.Count-1-[int](($k-1)/2)}
  $a=$points[$anchor]
  for($i=0;$i -lt $points.Count-1;$i++){
   if($i -eq $anchor){continue}
   $b=$points[$i]
   for($j=$i+1;$j -lt $points.Count;$j++){
    if($j -eq $anchor){continue}
    $c=$points[$j]
    $ab=$a.x*$b.y-$a.y*$b.x;$bc=$b.x*$c.y-$b.y*$c.x;$ca=$c.x*$a.y-$c.y*$a.x
    $area=$ab+$bc+$ca
    if([Math]::Abs($area) -lt 1e-10){continue}
    $wa=$bc/$area;$wb=$ca/$area;$wc=$ab/$area
    if([Math]::Min($wa,[Math]::Min($wb,$wc)) -lt 0){continue}
    $q=$wa*$a.q+$wb*$b.q+$wc*$c.q
    if($null -eq $low -and $q -le $polar){$low=@($q,@($a,$b,$c),@($wa,$wb,$wc))}
    if($null -eq $high -and $q -ge $polar){$high=@($q,@($a,$b,$c),@($wa,$wb,$wc))}
    if($null -ne $low -and $null -ne $high){
     $f=if($high[0] -gt $low[0]){($polar-$low[0])/($high[0]-$low[0])}else{0.0}
     $weights=@{}
     for($p=0;$p -lt 3;$p++){
      $weights[$low[1][$p].point]+=(1-$f)*$low[2][$p]
      $weights[$high[1][$p].point]+=$f*$high[2][$p]
     }
     return $weights
    }
   }
  }
 }
 throw 'No hay una distribución positiva que conserve centro e inercia con los nudos de este diafragma.'
}

function New-NecAxPlan($sap,$cases,$modelPoints,[string]$stage){
 $center=@(Read-NecMassPoints $sap 'NEXO_MASA_CENTRO')
 $diaphragms=@($center | Where-Object diaphragm)
 if(!$diaphragms.Count -or @($center | Where-Object {!$_.diaphragm -and $_.inertia}).Count){throw 'La condensación de masa no permite aplicar Ax con este método.'}
 $generated=[Collections.Generic.HashSet[string]]::new()
 foreach($p in $diaphragms){$null=$generated.Add($p.point)}
 $candidates=Get-NecAxCandidates $sap $diaphragms $generated $modelPoints
 if($candidates.Count -ne $diaphragms.Count){throw 'ETABS no devolvió un único centro por diafragma rígido.'}
 foreach($case in $cases){
  if(!$case.shift[0] -and !$case.shift[1]){continue}
  $suffix=$case.name.Split('_')[-1]
  $edges=Read-NecAxEdges $sap $case $candidates ($stage -eq 'AX_')
  $direction=[Math]::Sign($case.shift[1-$case.axis])
  $outside=@{}
  foreach($point in $center){if(!$point.diaphragm){$outside[$point.point]+=$point.mass}}
  $loads=$outside.Clone()
  $targets=@(foreach($point in $diaphragms){
   $edge=$edges[$point.story]
   if(!$edge -or $edge.span -le 0 -or ($stage -eq 'AX_' -and $edge.average -le 0) -or $point.mass -le 0){throw "Falta el diagnóstico de Ax para $($point.story)/$($point.diaphragm), $suffix."}
   $ax=if($stage -eq 'AX_'){[Math]::Clamp([Math]::Pow($edge.maximum/(1.2*$edge.average),2),1.0,3.0)}else{1.0}
   $shift=$direction*.05*$edge.span*$ax
   $x=if($case.axis -eq 1){$point.x+$shift}else{$point.x}
   $y=if($case.axis -eq 0){$point.y+$shift}else{$point.y}
   try{$w=Find-NecAxWeights $candidates["$($point.story)|$($point.diaphragm)"] $x $y ($point.inertia/$point.mass)}
   catch{throw "$($point.story)/$($point.diaphragm), ${suffix}: $($_.Exception.Message)"}
   foreach($node in $w.Keys){$loads[$node]+=$w[$node]*$point.mass}
   [ordered]@{story=$point.story;diaphragm=$point.diaphragm;ax=$ax;span=$edge.span;maximum=$edge.maximum;edgeAverage=$edge.average;mass=$point.mass;inertia=$point.inertia;x=$x;y=$y;dx=$x-$point.x;dy=$y-$point.y}
  })
  [ordered]@{suffix=$suffix;stage=$stage;axis=$case.axis;shift=$case.shift;targets=$targets;loads=$loads;outside=$outside}
 }
}

function Read-NecAxEdges($sap,$case,$candidates,[bool]$readDisplacements){
 $index=@{}
 $coordinate=if($case.axis -eq 0){'y'}else{'x'}
 if($readDisplacements){
  Check ($sap.Results.Setup.DeselectAllCasesAndCombosForOutput()) ClearAxOutput
  Check ($sap.Results.Setup.SetCaseSelectedForOutput($case.name,$true)) SelectAxOutput
  $n=0;[string[]]$obj=@();[string[]]$elm=@();[string[]]$selected=@();[string[]]$step=@()
  $number=$ux=$uy=$uz=$rx=$ry=$rz=[double[]]@()
  Check ($sap.Results.JointDispl('ALL',[ETABSv1.eItemTypeElm]::GroupElm,[ref]$n,[ref]$obj,[ref]$elm,[ref]$selected,[ref]$step,[ref]$number,[ref]$ux,[ref]$uy,[ref]$uz,[ref]$rx,[ref]$ry,[ref]$rz)) ReadAxEdgeDisplacements
  $response=if($case.axis -eq 0){$ux}else{$uy}
  for($i=0;$i -lt $n;$i++){
   if(!$obj[$i] -or $selected[$i] -cne $case.name){continue}
   $disp=[Math]::Abs($response[$i])
   if(!$index.ContainsKey($obj[$i]) -or $disp -gt $index[$obj[$i]]){$index[$obj[$i]]=$disp}
  }
 }
 $levels=@{}
 foreach($key in $candidates.Keys){
  $story=$key.Split('|')[0]
  if(!$levels.ContainsKey($story)){$levels[$story]=[Collections.Generic.List[object]]::new()}
  $levels[$story].AddRange($candidates[$key])
 }
 $edges=@{}
 foreach($story in $levels.Keys){
  $points=$levels[$story];$range=$points | Measure-Object $coordinate -Minimum -Maximum
  $lo=$hi=$max=0.0
  if($readDisplacements){foreach($node in $points){
   if(!$index.ContainsKey($node.point)){throw "Falta desplazamiento de un nudo de $story."}
   $d=$index[$node.point];$max=[Math]::Max($d,$max)
   if([Math]::Abs($node.$coordinate-$range.Minimum) -lt 1e-5){$lo=[Math]::Max($lo,$d)}
   if([Math]::Abs($node.$coordinate-$range.Maximum) -lt 1e-5){$hi=[Math]::Max($hi,$d)}
  }}
  $edges[$story]=@{maximum=$max;average=($lo+$hi)/2;span=$range.Maximum-$range.Minimum}
 }
 return $edges
}

function Set-NecAxPattern($sap,$variant){
 $pattern="NEXO_$($variant.stage)$($variant.suffix)"
 Check ($sap.LoadPatterns.Add($pattern,[ETABSv1.eLoadPatternType]::Other,0.0,$false)) CreateAxPattern
 foreach($point in $variant.loads.Keys){
  $mass=$variant.loads[$point]
  if($mass -le 0){continue}
  [double[]]$force=@(0,0,(-9.80665*$mass),0,0,0)
  Check ($sap.PointObj.SetLoadForce($point,$pattern,[ref]$force,$true,'Global',[ETABSv1.eItemType]::Objects)) SetAxNodalMass
 }
 return $pattern
}

function Read-NecAxVerification($sap,$variant,[double]$weight){
 $source="NEXO_MASA_$($variant.stage)$($variant.suffix)"
 $actual=@(Read-NecMassPoints $sap $source)
 $total=($actual | Measure-Object mass -Sum).Sum
 if([Math]::Abs($total*9.80665-$weight) -gt 1e-7*(1+$weight)){throw "El peso de $source cambió tras el traslado."}
 $remaining=@{}
 foreach($row in $actual){if(!$row.diaphragm){$remaining[$row.point]+=$row.mass}}
 if($remaining.Count -ne $variant.outside.Count){throw "Cambió la distribución de masas fuera de diafragma en $source."}
 foreach($point in $variant.outside.Keys){
  if(!$remaining.ContainsKey($point) -or [Math]::Abs($remaining[$point]-$variant.outside[$point]) -gt 1e-7*(1+$variant.outside[$point])){throw "Cambió la masa fuera de diafragma en $source."}
 }
 foreach($target in $variant.targets){
  $rows=@($actual | Where-Object {$_.story -ceq $target.story -and $_.diaphragm -ceq $target.diaphragm})
  if($rows.Count -ne 1){throw "Centro ensamblado ambiguo en $source / $($target.diaphragm)."}
  $row=$rows[0]
  if([Math]::Abs($row.x-$target.x) -gt 1e-6 -or [Math]::Abs($row.y-$target.y) -gt 1e-6 -or [Math]::Abs($row.mass-$target.mass) -gt 1e-7*(1+$target.mass) -or [Math]::Abs($row.inertia-$target.inertia) -gt 1e-7*(1+$target.inertia)){
   throw "ETABS no reprodujo el traslado de $source / $($target.diaphragm). Centro: $($row.x), $($row.y). Esperado: $($target.x), $($target.y). Masa: $($row.mass) / $($target.mass). Inercia: $($row.inertia) / $($target.inertia)."
  }
  $target.suffix=$variant.suffix
  $target.diaphragm=$target.diaphragm.Trim()
  $target.actualX=$row.x;$target.actualY=$row.y;$target.actualMass=$row.mass;$target.actualInertia=$row.inertia
  $target
 }
}

function Invoke-NecAxSpectrum($sap,[string]$modelPath,[string]$planFile,$design,[double]$weight,[int]$modes,$basic,$modelPoints){
 $plan=Get-Content -LiteralPath $planFile -Raw | ConvertFrom-Json
 $initial=@(New-NecAxPlan $sap $basic $modelPoints 'B5_')
 $first=Invoke-NecMassStage $sap $modelPath $plan $design $weight $modes $initial 'B5_'
 $variants=@(New-NecAxPlan $sap $first.spectrum $modelPoints 'AX_')
 $final=Invoke-NecMassStage $sap $modelPath $plan $design $weight $modes $variants 'AX_'
 $final.basicVerified=$first.verified
 $final
}

function Invoke-NecMassStage($sap,[string]$modelPath,$plan,$design,[double]$weight,[int]$modes,$variants,[string]$stage){
 $variants | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath ([IO.Path]::ChangeExtension($modelPath,"$($stage)mass-plan.json")) -Encoding utf8
 Check ($sap.SetModelIsLocked($false)) UnlockForAx
 Check ($sap.Analyze.SetRunCaseFlag('', $false,$true)) DisableBasicCases
 $cases=@(foreach($variant in $variants){
  $suffix="$stage$($variant.suffix)"
  $pattern=Set-NecAxPattern $sap $variant
  $initial=Add-NecInitialCase $sap $design $suffix 0 0 $pattern
  $modal="NEXO_MODAL_$suffix"
  New-NecModalCase $sap $modal $initial $modes
  @{name="NEXO_SPECTRAL_$suffix";axis=$variant.axis;modal=$modal;dx=$variant.shift[0];dy=$variant.shift[1]}
 })
 $functionName='NEXO_SA_HORIZONTAL'
 $scaleValue=9.80665*$design.dynamicFactor
 Set-NexoSpectralCases $sap $cases $plan $functionName $scaleValue
 if($stage -eq 'AX_'){Add-NecDirectionalCombinations $sap $stage}
 Check ($sap.File.Save($modelPath)) SaveAxCopy
 Check ($sap.Analyze.RunAnalysis()) RunAxCases
 $before=@(Read-NexoSpectralOutputs $sap $cases)
 $adjustments=@(Scale-NecSpectralCases $sap $modelPath $cases $before $plan $design $weight $functionName $scaleValue)
 $after=@(Read-NexoSpectralOutputs $sap $cases)
 foreach($item in $after){
  $adj=$adjustments | Where-Object name -CEQ $item.name
  $final=($item.base | ForEach-Object {[Math]::Abs($_.values[$item.axis])} | Measure-Object -Maximum).Maximum
  if([Math]::Abs($final-$adj.unscaled*$adj.factor) -gt 1e-5*(1+$final)){throw "No se verificó el cortante ajustado en $($item.name)."}
  $item.adjustment=$adj
  $item.massParticipation=@(Read-NecShiftParticipation $sap $item.modal $plan.t0)
 }
 $gravity=if($design.gravity){@(Read-NecGravity $sap @($variants | ForEach-Object {"NEXO_INICIAL_$stage$($_.suffix)"}))}
 [ordered]@{
  verified=@(foreach($variant in $variants){Read-NecAxVerification $sap $variant $weight})
  spectrum=$after
  directional=@(if($stage -eq 'AX_'){Read-NecDirectionalDrifts $sap $stage})
  gravity=@($gravity | Where-Object {$_})
 }
}
