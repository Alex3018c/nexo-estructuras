function Add-NecInitialCase($sap,$plan,[string]$suffix,[double]$dx,[double]$dy,[string]$pattern,[switch]$IncludeVertical,[switch]$ReplaceBlankMass){
 $source="NEXO_MASA_$suffix";$initial="NEXO_INICIAL_$suffix"
 $invariant=[Globalization.CultureInfo]::InvariantCulture
 $massTerms=@(if($pattern){@{pattern=$pattern;factor=1}}else{$plan.weight})
 $rows=@(for($i=0;$i -lt $massTerms.Count;$i++){
  $term=$massTerms[$i];$row=@{Name=$source;LoadPattern=$term.pattern;Multiplier=[string]$term.factor}
  if($i -eq 0){
   $row+=@{IsDefault=if($ReplaceBlankMass){'Yes'}else{'No'};IncLateral='Yes';IncVertical=if($IncludeVertical){'Yes'}else{'No'};LumpMass=if($IncludeVertical){'No'}else{'Yes'};SourceSelf='No';SourceAdded='No';SourceLoads='Yes';MoveMass=if($dx -or $dy){'Yes'}else{'No'}}
   if($dx -or $dy){$row.RatioX=$dx.ToString('R',$invariant);$row.RatioY=$dy.ToString('R',$invariant)}
  }
  $row
 })
 Add-SpectrumTableRows $sap 'Mass Source Definition' $rows -UniqueName $source -ReplaceBlankMass:$ReplaceBlankMass
 . (Join-Path $PSScriptRoot 'rebuild-assignments.ps1')
 $saved=Get-RebuildMassRows $sap
 try{
  $read=@(for($i=0;$i -lt $saved.count;$i++){
   if($saved.names[$i] -cne $source){continue}
   $row=@{}
   for($j=0;$j -lt $saved.fields.Length;$j++){$row[$saved.fields[$j]]=$saved.data[$i*$saved.fields.Length+$j]}
   $row
  })
  if($read.Count -ne $rows.Count){throw 'ETABS no conservó todos los patrones de la fuente NEC.'}
  foreach($expected in $rows){
   $found=@($read | Where-Object LoadPattern -CEQ $expected.LoadPattern)
   if($found.Count -ne 1){throw 'Patrón sísmico duplicado o ausente en ETABS.'}
   foreach($key in $expected.Keys){
    if($key -in @('RatioX','RatioY','Multiplier')){
     if([Math]::Abs([double]$found[0][$key]-[double]$expected[$key]) -gt 1e-9){throw "Valor de masa NEC no conservado: $key."}
    }elseif($found[0][$key] -cne $expected[$key]){throw "Asignación de masa NEC no conservada: $key."}
   }
  }
 }finally{$null=$sap.DatabaseTables.CancelTableEditing()}
 $nl=$sap.LoadCases.StaticNonlinear
 Check ($nl.SetCase($initial)) CreateNecInitial
 $geometry=if($plan.gravity){1}else{0}
 Check ($nl.SetGeometricNonlinearity($initial,$geometry)) SetNecGeometry
 if($plan.gravity){
  [string[]]$types=@($plan.gravity | ForEach-Object {'Load'})
  [string[]]$patterns=@($plan.gravity | ForEach-Object {$_.pattern})
  [double[]]$factors=@($plan.gravity | ForEach-Object {$_.factor})
  Check ($nl.SetLoads($initial,$factors.Length,[ref]$types,[ref]$patterns,[ref]$factors)) SetPDeltaGravity
  $readGeometry=$readCount=0;[string[]]$readTypes=@();[string[]]$readPatterns=@();[double[]]$readFactors=@()
  Check ($nl.GetGeometricNonlinearity($initial,[ref]$readGeometry)) ReadPDeltaGeometry
  Check ($nl.GetLoads($initial,[ref]$readCount,[ref]$readTypes,[ref]$readPatterns,[ref]$readFactors)) ReadPDeltaGravity
  if($readGeometry -ne 1 -or $readCount -ne $plan.gravity.Count){throw "ETABS no conservó el caso P–Δ $initial."}
  foreach($term in $plan.gravity){
   $i=[Array]::IndexOf($readPatterns,[string]$term.pattern)
   if($i -lt 0 -or $readTypes[$i] -cne 'Load' -or $readFactors[$i] -ne $term.factor){throw "ETABS no conservó la carga gravitatoria $($term.pattern)."}
  }
 }
 Check ($nl.SetMassSource($initial,$source)) AssignNecMassSource
 $key='Load Case Definitions - Nonlinear Static'
 $version=$count=0;[string[]]$fields=@();[string[]]$data=@()
 Check ($sap.DatabaseTables.GetTableForEditingArray($key,'',[ref]$version,[ref]$fields,[ref]$count,[ref]$data)) ReadNecMassSource
 try{
  $nameCol=[Array]::IndexOf($fields,'Name');$sourceCol=[Array]::IndexOf($fields,'MassSource')
  if($nameCol -lt 0 -or $sourceCol -lt 0){throw 'Faltan los campos de fuente de masa y caso inicial de ETABS.'}
  $matches=@(for($i=0;$i -lt $count;$i++){
   $start=$i*$fields.Length
   if($data[$start+$nameCol] -ceq $initial -and $data[$start+$sourceCol]){$data[$start+$sourceCol]}
  })
  $matches=@($matches | Select-Object -Unique)
  if($matches.Count -ne 1 -or $matches[0] -cne $source){throw "Fuente de masa de $initial incorrecta. Esperada $source y leída [$($matches -join ', ')]."}
 }finally{$null=$sap.DatabaseTables.CancelTableEditing()}
 return $initial
}

function Read-NecGravity($sap,$initials){
 $count=0;[string[]]$names=@();[int[]]$status=@()
 Check ($sap.Analyze.GetCaseStatus([ref]$count,[ref]$names,[ref]$status)) ReadPDeltaStatus
 foreach($initial in $initials){
  $i=[Array]::IndexOf($names,$initial)
  if($i -lt 0 -or $status[$i] -ne 4){throw "El caso P–Δ $initial no terminó."}
  $reactions=@(Read-NexoReactions $sap $initial)
  $vertical=$reactions[0].values[2]
  if(![double]::IsFinite($vertical) -or $vertical -le 0 -or @($reactions | Where-Object {[Math]::Abs($_.values[2]-$vertical) -gt 1e-8}).Count){
   throw "Reacción gravitatoria final inválida para $initial."
  }
  [ordered]@{case=$initial;reaction=$vertical}
 }
}

function Read-NexoReactions($sap,[string]$case){
 Check ($sap.Results.Setup.DeselectAllCasesAndCombosForOutput()) DeselectForReactions
 Check ($sap.Results.Setup.SetCaseSelectedForOutput($case,$true)) SelectForReactions
 $n=0;[string[]]$selected=@();[string[]]$step=@();$number=$fx=$fy=$fz=$mx=$my=$mz=[double[]]@();$gx=$gy=$gz=0.0
 Check ($sap.Results.BaseReact([ref]$n,[ref]$selected,[ref]$step,[ref]$number,[ref]$fx,[ref]$fy,[ref]$fz,[ref]$mx,[ref]$my,[ref]$mz,[ref]$gx,[ref]$gy,[ref]$gz)) "Read reactions $case"
 if($n -lt 1 -or @($selected | Where-Object {$_ -cne $case}).Count){throw "Reacciones incompletas para $case."}
 for($i=0;$i -lt $n;$i++){[ordered]@{step=$step[$i];number=$number[$i];values=@($fx[$i],$fy[$i],$fz[$i],$mx[$i],$my[$i],$mz[$i])}}
}

function Set-NecWeightCase($sap,$plan){
 $name='NEXO_NEC_W'
 $case=$sap.LoadCases.StaticLinear
 Check ($case.SetCase($name)) CreateWeightCase
 [string[]]$types=@($plan.weight | ForEach-Object {'Load'})
 [string[]]$patterns=@($plan.weight | ForEach-Object {$_.pattern})
 [double[]]$factors=@($plan.weight | ForEach-Object {$_.factor})
 Check ($case.SetLoads($name,$factors.Length,[ref]$types,[ref]$patterns,[ref]$factors)) SetWeightPatterns
 return $name
}

function New-NecModalCase($sap,[string]$name,[string]$initial,[int]$modes){
 $modal=$sap.LoadCases.ModalEigen
 Check ($modal.SetCase($name)) CreateEigenCase
 Check ($modal.SetInitialCase($name,$initial)) SetModalInitial
 Check ($modal.SetNumberModes($name,$modes,1)) SetModeCount
 $read=''
 Check ($modal.GetInitialCase($name,[ref]$read)) ReadModalInitial
 if($read -cne $initial){throw 'ETABS no conservó el caso inicial del análisis modal.'}
}

function Read-NecShiftParticipation($sap,[string]$case,[double]$t0,[switch]$Vertical,[switch]$Details){
 Check ($sap.Results.Setup.DeselectAllCasesAndCombosForOutput()) ClearShiftResults
 Check ($sap.Results.Setup.SetCaseSelectedForOutput($case,$true)) SelectShiftModes
 $count=0;[string[]]$cases=@();[string[]]$steps=@()
 $mode=$period=$ux=$uy=$uz=$sx=$sy=$sz=$rx=$ry=$rz=$srx=$sry=$srz=[double[]]@()
 Check ($sap.Results.ModalParticipatingMassRatios([ref]$count,[ref]$cases,[ref]$steps,[ref]$mode,[ref]$period,[ref]$ux,[ref]$uy,[ref]$uz,[ref]$sx,[ref]$sy,[ref]$sz,[ref]$rx,[ref]$ry,[ref]$rz,[ref]$srx,[ref]$sry,[ref]$srz)) ReadShiftParticipation
 $indices=@(for($i=0;$i -lt $count;$i++){if($cases[$i] -ceq $case){$i}})
 if(!$indices.Count){throw "No hay resultados modales para $case."}
 $first=$indices[0];$last=$indices[-1]
 if($Vertical){
  if(![double]::IsFinite($sz[$last]) -or $sz[$last] -lt .9){throw "El caso $case necesita más modos: masa efectiva Z $($sz[$last])."}
  return @{modes=[int]$mode[$last];massZ=$sz[$last]}
 }
 if($mode[$first] -ne 1 -or $period[$first] -lt $t0 -or $sx[$last] -lt .9 -or $sy[$last] -lt .9){throw "El caso $case necesita más modos o un tratamiento específico del primer modo."}
 if($Details){
  foreach($i in $indices){
   [pscustomobject]@{mode=[int]$mode[$i];period=$period[$i];ux=$ux[$i];uy=$uy[$i];rz=$rz[$i];sumX=$sx[$i];sumY=$sy[$i];sumRz=$srz[$i]}
  }
  return
 }
 return @($sx[$last],$sy[$last])
}

function Read-NecAssembledMass($sap,[string]$source,[double]$weight,$coordinates){
 $n=0;[string[]]$points=@();[string[]]$sources=@()
 $mx=$my=$mz=$rx=$ry=$rz=[double[]]@()
 Check ($sap.Results.AssembledJointMass_1($source,'ALL',[ETABSv1.eItemTypeElm]::GroupElm,[ref]$n,[ref]$points,[ref]$sources,[ref]$mx,[ref]$my,[ref]$mz,[ref]$rx,[ref]$ry,[ref]$rz)) ReadAssembledMass
 $extra=if($points.Length -eq $n+1 -and !$points[-1] -and !$mx[-1] -and !$my[-1] -and !$sources[-1]){1}else{0}
 if(!$n -or @($points.Length,$mx.Length,$my.Length,$sources.Length | Where-Object {$_ -ne $n+$extra}).Count -or @($sources[0..($n-1)] | Where-Object {$_ -cne $source}).Count){throw "Masa ensamblada incompleta: $source."}
 $mass=$firstX=$firstY=0.0
 for($i=0;$i -lt $n;$i++){
  $value=($mx[$i]+$my[$i])/2.0
  if($value -eq 0){continue}
  $point=$points[$i]
  if(!$coordinates.ContainsKey($point)){
   $x=$y=$z=0.0
   Check ($sap.PointElm.GetCoordCartesian($point,[ref]$x,[ref]$y,[ref]$z,'Global')) ReadMassPoint
   $coordinates[$point]=@($x,$y)
  }
  $mass+=$value;$firstX+=$value*$coordinates[$point][0];$firstY+=$value*$coordinates[$point][1]
 }
 if($mass -le 0 -or [Math]::Abs($mass*9.80665-$weight) -gt 1e-5*(1+$weight)){throw "El peso de la masa ensamblada difiere de la reacción gravitatoria: $source."}
 return [ordered]@{mass=$mass;center=@(($firstX/$mass),($firstY/$mass))}
}
