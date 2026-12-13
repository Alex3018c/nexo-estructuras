function Set-NexoDirectStiffness($sap,$setup){
 $objects=[ETABSv1.eItemType]::Objects
 $pointCount=0;[string[]]$areas=@()
 Check ($sap.AreaObj.GetNameList([ref]$pointCount,[ref]$areas)) ReadDirectAreas
 foreach($collection in @(
  @{api=$sap.FrameObj;names=@($setup.bars.Keys);components=6;length=8},
  @{api=$sap.AreaObj;names=$areas;components=8;length=10}
 )){
  foreach($name in $collection.names){
   [double[]]$original=@()
   Check ($collection.api.GetModifiers($name,[ref]$original)) "Read stiffness $name"
   if($original.Count -ne $collection.length){throw "Modificadores inesperados en $name."}
   [double[]]$reduced=$original.Clone()
   for($i=0;$i -lt $collection.components;$i++){$reduced[$i]*=.8}
   Check ($collection.api.SetModifiers($name,[ref]$reduced,$objects)) "Reduce stiffness $name"
   [double[]]$actual=@()
   Check ($collection.api.GetModifiers($name,[ref]$actual)) "Confirm stiffness $name"
   for($i=0;$i -lt $reduced.Count;$i++){
    if($actual.Count -ne $reduced.Count -or [Math]::Abs($actual[$i]-$reduced[$i]) -gt 1e-9){throw "Reducción de rigidez no confirmada en $name."}
   }
  }
 }
 return @{bars=$setup.bars.Count;areas=$areas.Count;factor=.8}
}

function Set-NexoDirectMesh($sap,$setup){
 $key='Frame Assignments - Frame Auto Mesh Options'
 $tables=$sap.DatabaseTables
 foreach($readback in $false,$true){
  $version=$n=0;[string[]]$fields=@();[string[]]$values=@()
  Check ($tables.GetTableForEditingArray($key,'',[ref]$version,[ref]$fields,[ref]$n,[ref]$values)) ReadDirectMesh
  try{
   $columns=@{}
   foreach($field in 'UniqueName','AutoMesh','MinNumber','NumSegments'){
    $columns[$field]=[Array]::IndexOf($fields,$field)
    if($columns[$field] -lt 0){throw "Campo de malla ausente: $field."}
   }
   $found=[Collections.Generic.HashSet[string]]::new()
   for($i=0;$i -lt $n;$i++){
    $j=$i*$fields.Count
    $name=$values[$j+$columns.UniqueName]
    if(!$setup.bars.ContainsKey($name) -or !$found.Add($name)){throw "Barra de malla inesperada: $name."}
    foreach($assignment in @{AutoMesh='Yes';MinNumber='Yes';NumSegments='4'}.GetEnumerator()){
     $index=$j+$columns[$assignment.Key]
     if($readback){
      if($values[$index] -ne $assignment.Value){throw "ETABS no confirmó el mallado de $name."}
     }else{$values[$index]=$assignment.Value}
    }
   }
   if($found.Count -ne $setup.bars.Count){throw 'Malla de barras incompleta.'}
   if(!$readback){
    Check ($tables.SetTableForEditingArray($key,[ref]$version,[ref]$fields,$n,[ref]$values)) SetDirectMesh
    $fatal=$errors=$warnings=$info=0;$log=''
    Check ($tables.ApplyEditedTables($true,[ref]$fatal,[ref]$errors,[ref]$warnings,[ref]$info,[ref]$log)) ApplyDirectMesh
    if($fatal -or $errors){throw "ETABS no aplicó el mallado: $log"}
   }
  }finally{$null=$tables.CancelTableEditing()}
 }
}

function Get-NexoDirectTributaryWeight($sap,$setup,[string]$file){
 $groups=Get-ImportedSemiGroups $sap
 $initial=Add-NecInitialCase $sap @{weight=@(@{pattern='Dead';factor=1});gravity=$null} 'DIRECT_W' 0 0
 $modal='NEXO_MODAL_DIRECT_W'
 New-NecModalCase $sap $modal $initial 1
 Invoke-NexoSteelAnalysis $sap $file (@($setup.gravityCases)+@($modal))
 $setup.nominalService=Read-NexoSteelService $sap $setup.service
 $dead=@(Read-NexoReactions $sap $setup.gravityCases[0])[-1].values[2]
 $live=@(Read-NexoReactions $sap $setup.gravityCases[1])[-1].values[2]
 if($dead -le 0 -or [Math]::Abs($live) -gt 1e-6){throw 'Este ensayo requiere peso permanente positivo y el patrón Live sin carga asignada.'}
 $capture=Read-ImportedSemiMass $sap 'DIRECT_W' $groups -CapturePoints
 $points=$capture.points
 $base=($points | Measure-Object z -Minimum).Minimum
 $first=($groups.Values | Measure-Object z -Minimum).Minimum
 $atFirst=@{}
 foreach($name in (Get-NecModelPointNames $sap)){
  $x=$y=$z=0.0
  Check ($sap.PointObj.GetCoordCartesian($name,[ref]$x,[ref]$y,[ref]$z,'Global')) DirectNodalCoordinates
  if([Math]::Abs($z-$first) -lt 1e-6){$atFirst[(Get-SemiQiCoordinates $x $y $first)]=$name}
 }
 $tributary=@{};$stories=@{};$baseTributary=0.0
 foreach($node in $points){
  $weight=$node.mass*9.80665
  if([Math]::Abs($node.z-$base) -lt 1e-6){
   $name=$atFirst[(Get-SemiQiCoordinates $node.x $node.y $first)]
   if(!$name){throw "Masa tributaria inferior sin nudo correspondiente en el primer piso: $($node.element)."}
   $baseTributary+=$weight
   $arms=@(@{id=$name;factor=1.0})
   $elevation=$first
  }else{
   $arms=@(Get-SemirigidQiLoadArms $node $groups)
   $elevation=$node.z
  }
  foreach($arm in $arms){$tributary[$arm.id]+=$weight*$arm.factor}
  $stories[[string][Math]::Round($elevation,6)]+=$weight
 }
 $total=($tributary.Values | Measure-Object -Sum).Sum
 if($stories.Count -ne 3 -or [Math]::Abs($total-$dead) -gt 1e-5*(1+$dead)){
  throw "Peso tributario no equilibrado: $total frente a $dead kN."
 }
 Check ($sap.SetModelIsLocked($false)) UnlockDirectTributary
 return @{nodes=$tributary;stories=$stories;dead=$dead;live=$live;baseTributary=$baseTributary}
}

function Set-NexoDirectIteration($nl,[string]$case){
 $total=$failed=$constant=$newton=$line=0
 $tolerance=$eventTolerance=$lineTolerance=$lineStep=0.0
 $eventStepping=$false
 Check ($nl.GetSolControlParameters($case,[ref]$total,[ref]$failed,[ref]$constant,[ref]$newton,[ref]$tolerance,
  [ref]$eventStepping,[ref]$eventTolerance,[ref]$line,[ref]$lineTolerance,[ref]$lineStep)) "Read iteration controls $case"
 Check ($nl.SetSolControlParameters($case,$total,$failed,$constant,$newton,1e-8,
  $eventStepping,$eventTolerance,$line,$lineTolerance,$lineStep)) "Set equilibrium tolerance $case"
}

function Add-NexoDirectGravityCases($sap,$weight){
 $multiplier=.003
 for($axis=0;$axis -lt 2;$axis++){
  $name="NEXO_N_Dead_$('XY'[$axis])"
  Check ($sap.LoadPatterns.Add($name,[ETABSv1.eLoadPatternType]::Other,0.0,$false)) "Create notional $name"
  foreach($point in $weight.nodes.Keys){
   [double[]]$force=@(0,0,0,0,0,0)
   $force[$axis]=$multiplier*$weight.nodes[$point]
   Check ($sap.PointObj.SetLoadForce($point,$name,[ref]$force,$true,'Global',[ETABSv1.eItemType]::Objects)) "Apply notional $name at $point"
  }
 }

 $nl=$sap.LoadCases.StaticNonlinear
 $combos=@(foreach($gravity in @(@{id=1;factors=@(1.4,0);formula='1.4 D'},@{id=2;factors=@(1.2,1.6);formula='1.2 D + 1.6 L'})){
  foreach($axis in 'X','Y'){foreach($sign in 1,-1){
   $suffix="G$($gravity.id)_$axis$(if($sign -gt 0){'POS'}else{'NEG'})"
   $case="NEXO_DA_$suffix"
   [string[]]$patterns=@('Dead',"NEXO_N_Dead_$axis")
   [double[]]$scales=@($gravity.factors[0],($sign*$gravity.factors[0]))
   if($gravity.factors[1]){
    $patterns+=@('Live')
    $scales+=@($gravity.factors[1])
   }
   [string[]]$types=@($patterns | ForEach-Object {'Load'})
   Check ($nl.SetCase($case)) "Create $case"
   Check ($nl.SetGeometricNonlinearity($case,1)) "P-Delta $case"
   Set-NexoDirectIteration $nl $case
   $desired=[double[]]$scales.Clone()
   Check ($nl.SetLoads($case,$patterns.Count,[ref]$types,[ref]$patterns,[ref]$scales)) "Set loads $case"
   $geom=$readCount=0;$readTypes=$readLoads=[string[]]@();[double[]]$readFactors=@()
   Check ($nl.GetGeometricNonlinearity($case,[ref]$geom)) "Read geometry $case"
   Check ($nl.GetLoads($case,[ref]$readCount,[ref]$readTypes,[ref]$readLoads,[ref]$readFactors)) "Read loads $case"
   if($geom -ne 1 -or $readCount -ne $patterns.Count){throw "Segundo orden no confirmado: $case."}
   $terms=@(for($i=0;$i -lt $patterns.Count;$i++){
    $j=[Array]::IndexOf($readLoads,$patterns[$i])
    if($j -lt 0 -or $readTypes[$j] -ne 'Load' -or $readFactors[$j] -ne $desired[$i]){throw "Carga de estabilidad no confirmada: $case."}
    @{pattern=$patterns[$i];factor=$desired[$i]}
   })
   $name="NEXO_NEC_DA_$suffix"
   Check ($sap.RespCombo.Add($name,0)) "Create $name"
   $type=[ETABSv1.eCNameType]::LoadCase
   Check ($sap.RespCombo.SetCaseList($name,[ref]$type,$case,1.0)) "Assign $name"
   @{name=$name;case=$case;formula="$($gravity.formula) $(if($sign -gt 0){'+'}else{'−'}) N$axis";axis=$axis;sign=$sign;
     factors=$gravity.factors;terms=$terms}
  }}
 })
 return @{combinations=$combos;notional=$multiplier;tauB=1;minimumSegments=4;weight=$weight}
}

function Read-NexoDirectMemberStability($sap,$direct,$result,$setup){
 $invariant=[Globalization.CultureInfo]::InvariantCulture
 $byId=@{}
 foreach($row in $result.bars){$byId[$row.id]=$row}
 $n=0;$maximumDifference=0.0;$interactionTableOnly=0
 $seen=[Collections.Generic.HashSet[string]]::new()
 $summaries=Read-NecStabilityTable $sap 'Steel Frame Design Summary - AISC 360-10'
 foreach($group in ($summaries | Group-Object UniqueName)){
  $frame=$setup.bars[$group.Name]
  if(!$frame -or !$seen.Add($group.Name)){throw 'Resumen nativo de estabilidad incompleto o duplicado.'}
  $row=$byId[$frame.id]
  $matching=@($group.Group | Where-Object PMMCombo -CEQ $row.combination)
  if($matching.Count -ne 1){throw "La combinación gobernante de $($row.id) falta en el resumen de ETABS."}
  $native=$matching[0]
  if($native.DesignSect -cne $row.section){throw "La sección difiere en la tabla de ETABS: $($row.id)."}
  foreach($field in @(@('PMMRatio','interaction'),@('VMajRatio','shearMajor'),@('VMinRatio','shearMinor'))){
   $value=0.0
   if(![double]::TryParse($native[$field[0]],[Globalization.NumberStyles]::Float,$invariant,[ref]$value)){
    if(!$native[$field[0]] -and $row[$field[1]] -eq 0){continue}
    throw "Cociente nativo ausente: $($row.id) $($field[0])."
   }
   $difference=[Math]::Abs($value-$row[$field[1]])
   if($difference -gt .00051){
    # ETABS puede bloquear el cociente P–M de la API por detallado sísmico.
    if($field[1] -ceq 'interaction' -and $row.interaction -eq 0 -and [double]::IsFinite($value) -and
     $value -gt 0 -and $row.status -match 'not seismically compact|^\s*Lb/ry\s*>'){
     $row.interactionFromNativeTable=$value
     $interactionTableOnly++
     continue
    }
    throw "El diseño de $($row.id) difiere en $($field[0]): $value y $($row[$field[1]])."
   }
   $maximumDifference=[Math]::Max($maximumDifference,$difference)
   $n++
  }
 }
 if($seen.Count -ne $result.bars.Count){throw 'La tabla nativa de ETABS no incluye todas las barras.'}

 foreach($native in (Read-NecStabilityTable $sap 'Steel Design - Decision Parameters - AISC 360-10')){
  $frame=$setup.bars[$native.UniqueName]
  if(!$frame){throw 'Parámetros de estabilidad de una barra desconocida.'}
  $row=$byId[$frame.id]
  if($row.Contains('stability')){throw "Parámetros de estabilidad duplicados: $($row.id)."}
  $metrics=@{}
  foreach($field in 'AlphaPrOPy','AlphaPrOPe','Taub','EAFactor','EIFactor'){
   $value=0.0
   if([double]::TryParse($native[$field],[Globalization.NumberStyles]::Float,$invariant,[ref]$value) -and [double]::IsFinite($value)){$metrics[$field]=$value}
  }
  if($metrics.Taub -ne $direct.tauB -or $metrics.EAFactor -ne $direct.stiffness.factor -or $metrics.EIFactor -ne $direct.stiffness.factor){
   throw "ETABS no confirmó las hipótesis de estabilidad de $($row.id)."
  }
  $row.stability=$metrics
 }
 if(@($result.bars | Where-Object {!$_.Contains('stability')}).Count){throw 'Parámetros de estabilidad incompletos.'}
 $minimumMesh=($result.analysisMesh.Values | Measure-Object -Minimum).Minimum
 if($result.analysisMesh.Count -ne $setup.bars.Count -or $minimumMesh -lt $direct.minimumSegments){
  throw "ETABS devolvió una malla de estabilidad incompleta (mínimo $minimumMesh segmentos)."
 }
 return @{minimumSegments=$minimumMesh;nativeComparison=@{bars=$seen.Count;values=$n;maximumDifference=$maximumDifference;interactionTableOnly=$interactionTableOnly}}
}

function Read-NexoDirectStability($sap,$direct,$result,$setup){
 $members=Read-NexoDirectMemberStability $sap $direct $result $setup
 $reactionCases=@($direct.combinations)
 if($direct.ContainsKey('seismicInitials')){$reactionCases+=@($direct.seismicInitials)}
 $reactions=@(foreach($combination in $reactionCases){
  $values=@(Read-NexoReactions $sap $combination.case)[-1].values
  $axis=if($combination.axis -eq 'X'){0}else{1}
  $gravity=$direct.weight.dead*$combination.factors[0]+$direct.weight.live*$combination.factors[1]
  if([Math]::Abs($values[2]-$gravity) -gt 1e-5*$gravity){throw "El caso $($combination.case) no alcanzó toda la gravedad mayorada."}
  $expected=-$combination.sign*$direct.notional*$gravity
  $actual=$values[$axis]
  if([Math]::Abs($actual-$expected) -gt 1e-4*[Math]::Abs($expected)){
   throw "La reacción nocional de $($combination.case) no coincide: $actual frente a $expected kN."
  }
  @{case=$combination.case;actual=$actual;expected=$expected;gravity=$values[2]}
 })
 return [ordered]@{method='AISC 360-10 C2';scope=if($direct.ContainsKey('seismicInitials')){'gravity_and_three_component_spectra'}else{'gravity'};tauB=$direct.tauB;notional=$direct.notional;
  minimumSegments=$members.minimumSegments;stiffness=$direct.stiffness;reactionChecks=$reactions;
  tributaryWeightByElevation=$direct.weight.stories;baseTributaryAtFirstFloor=$direct.weight.baseTributary;
  nativeComparison=$members.nativeComparison}
}
