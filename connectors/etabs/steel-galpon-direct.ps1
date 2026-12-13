function Read-GalponNominalService($report,$plan){
 $case=@($report.staticResults.combinations|Where-Object case -ceq 'V_S_GRAV')
 if($case.Count -ne 1 -or $case[0].status -ne 'finished' -or $case[0].displacements.Count -ne $plan.nodes.Count){throw 'Falta el resultado de servicio nominal verificado.'}
 $maxima=@{}
 foreach($row in $case[0].displacements){
  if($row.u.Count -ne 3){throw 'Desplazamiento nominal incompleto.'}
  $u=$row.u;$magnitude=[Math]::Sqrt($u[0]*$u[0]+$u[1]*$u[1]+$u[2]*$u[2])
  foreach($i in 0..3){
   $key=@('UX','UY','UZ','Magnitud')[$i];$value=if($i -eq 3){$magnitude}else{$u[$i]}
   if(![double]::IsFinite($value)){throw 'Desplazamiento nominal fuera de rango.'}
   if(!$maxima.ContainsKey($key) -or [Math]::Abs($value) -gt [Math]::Abs($maxima[$key].value)){
    $maxima[$key]=@{joint=$row.node;value=$value}
   }
  }
 }
 return @{combination='V_S_GRAV';formula='D + Lr';stiffness='nominal';scope='model_nodes';maxima=$maxima}
}

function New-GalponNotionalLoads($sap,$plan,$report){
 $weights=@{}
 $elements=@{}
 $free=@{}
 $nodes=@{}
 foreach($node in $plan.nodes){$nodes[$node.id]=$node;$free[$node.id]=$node.restraint -contains $false;$weights[$node.id]=@{D=0.0;R=0.0}}
 foreach($element in $plan.elements){$elements[$element.id]=$element}
 $gravity=@(foreach($load in $plan.static.loads){
  if($load.pattern -notin 'D','R'){continue}
  if($load.type -ne 'uniform' -or $load.direction -ne 'Z' -or $load.value -gt 0){throw 'El piloto requiere gravedad uniforme vertical en sus barras.'}
  $bar=$elements[$load.target]
  $a=$nodes[$bar.start];$b=$nodes[$bar.end]
  $length=[Math]::Sqrt(($a.x-$b.x)*($a.x-$b.x)+($a.y-$b.y)*($a.y-$b.y)+($a.z-$b.z)*($a.z-$b.z))
  @{bar=$bar;pattern=$load.pattern;weight=-$load.value*$length}
 })
 $selfWeight=@{};foreach($load in $report.selfWeightReadback){$selfWeight[$load.element]=$load.modelWeight}
 foreach($load in $plan.static.selfWeight){
  if(!$selfWeight.ContainsKey($load.element)){throw "Falta el peso verificado de $($load.element)."}
  $gravity+=@{bar=$elements[$load.element];pattern=$load.pattern;weight=$selfWeight[$load.element]}
 }
 foreach($load in $gravity){
  $ends=@(@($load.bar.start,$load.bar.end)|Where-Object {$free[$_]})
  if(!$ends.Count){$ends=@($load.bar.start,$load.bar.end)}
  if(![double]::IsFinite($load.weight) -or $load.weight -lt 0){throw 'Peso tributario inválido en el galpón.'}
  foreach($node in $ends){$weights[$node][$load.pattern]+=$load.weight/$ends.Count}
 }
 foreach($pattern in 'D','R'){
  $sum=($weights.Values | ForEach-Object {$_[$pattern]} | Measure-Object -Sum).Sum
  $expected=-($report.staticResults.cases|Where-Object case -ceq $pattern).appliedForce[2]
  if($sum -le 0 -or [Math]::Abs($sum-$expected) -gt 1e-5){throw "El peso tributario $pattern no coincide con las cargas verticales."}
  foreach($axis in 0,1){
   $name="NX_N_${pattern}_$('XY'[$axis])"
   Check ($sap.LoadPatterns.Add($name,[ETABSv1.eLoadPatternType]::Other,0.0,$false)) "Crear $name"
   foreach($point in $weights.Keys){
    if(!$weights[$point][$pattern]){continue}
    [double[]]$force=@(0,0,0,0,0,0);$force[$axis]=.003*$weights[$point][$pattern]
    Check ($sap.PointObj.SetLoadForce("NX_$point",$name,[ref]$force,$true,'Global',[ETABSv1.eItemType]::Objects)) "Asignar $name a $point"
   }
  }
 }
 return $weights
}

function Add-GalponDirectCases($sap,$plan,$report){
 $nl=$sap.LoadCases.StaticNonlinear
 $linear=@{};foreach($case in $plan.static.cases){$linear[$case.id]=$case}
 $applied=@{};foreach($row in $report.staticResults.combinations){$applied[$row.case]=$row.appliedForce}
 $vertical=@{};foreach($row in $report.staticResults.cases){$vertical[$row.case]=$row.appliedForce[2]}
 $monitor=(@($plan.nodes|Where-Object {$_.restraint -notcontains $false}))[0].id
 foreach($combo in ($plan.static.outputRequests|Where-Object {$_.kind -eq 'combination' -and $_.purpose -eq 'strength'})){
  $factors=@{}
  foreach($term in $combo.terms){
   $case=$linear[$term.case]
   if($case.type -ne 'linear_static' -or $case.terms.Count -ne 1 -or $case.terms[0].pattern -cne $case.id -or $case.terms[0].factor -ne 1){throw 'El galpón requiere casos unitarios por patrón.'}
   $factors[$case.id]=$term.factor
  }
  $gravity=-($factors['D']*$vertical['D']+$factors['R']*$vertical['R'])
  foreach($axis in 'X','Y'){foreach($sign in 1,-1){
   $caseName='NX_D_'+$combo.id+'_'+$axis+$(if($sign -gt 0){'P'}else{'M'})
   $terms=@(foreach($term in $combo.terms){@{pattern='NX_P_'+$term.case;factor=$term.factor}})
   $terms+=@(foreach($pattern in 'D','R'){if($factors.ContainsKey($pattern)){@{pattern="NX_N_${pattern}_$axis";factor=$sign*$factors[$pattern]}}})
   [string[]]$types=@($terms|ForEach-Object {'Load'});[string[]]$patterns=$terms.pattern;[double[]]$scales=$terms.factor
   Check ($nl.SetCase($caseName)) "Crear $caseName"
   Check ($nl.SetInitialCase($caseName,'')) "Inicializar $caseName"
   Check ($nl.SetGeometricNonlinearity($caseName,1)) "Activar P-Delta en $caseName"
   Check ($nl.SetLoadApplication($caseName,1,1,0.0,1,1,"NX_$monitor",'')) "Aplicar carga total en $caseName"
   Check ($nl.SetResultsSaved($caseName,$false,1,1,$true)) "Guardar estado final en $caseName"
   Set-NexoDirectIteration $nl $caseName
   Check ($nl.SetLoads($caseName,$patterns.Count,[ref]$types,[ref]$patterns,[ref]$scales)) "Cargar $caseName"
   $count=$geometry=0;$initial='?';[string[]]$readTypes=@();[string[]]$readPatterns=@();[double[]]$readScales=@()
   Check ($nl.GetInitialCase($caseName,[ref]$initial)) "Leer estado inicial $caseName"
   Check ($nl.GetGeometricNonlinearity($caseName,[ref]$geometry)) "Leer P-Delta $caseName"
   Check ($nl.GetLoads($caseName,[ref]$count,[ref]$readTypes,[ref]$readPatterns,[ref]$readScales)) "Leer cargas $caseName"
   if($initial -notin '','None' -or $geometry -ne 1 -or $count -ne $terms.Count){throw "Caso de segundo orden incorrecto: $caseName."}
   foreach($term in $terms){
    $i=[Array]::IndexOf($readPatterns,$term.pattern)
    if($i -lt 0 -or $readTypes[$i] -ne 'Load' -or $readScales[$i] -ne $term.factor){throw "Carga incorrecta en $caseName."}
   }
   $name=$caseName -replace '^NX_D_', 'NX_BD_'
   Check ($sap.RespCombo.Add($name,0)) "Crear $name"
   $type=[ETABSv1.eCNameType]::LoadCase
   Check ($sap.RespCombo.SetCaseList($name,[ref]$type,$caseName,1.0)) "Asignar $name"
   [double[]]$expected=$applied[$combo.id].Clone()
   $axisIndex=if($axis -eq 'X'){0}else{1}
   $expected[$axisIndex]+=$gravity*.003*$sign
   $sense=if($sign -gt 0){'+'}else{'−'}
   @{name=$name;case=$caseName;base=$combo.id;axis=$axis;sign=$sign;terms=$terms;expectedForce=$expected;formula="$($combo.name) $sense N$axis"}
  }}
 }
}

function Read-GalponDirectEquilibrium($sap,$combos){
 foreach($combo in $combos){
  $actual=@(Read-NexoReactions $sap $combo.case)[-1].values[0..2]
  for($i=0;$i -lt 3;$i++){
   if(![double]::IsFinite($actual[$i]) -or [Math]::Abs($actual[$i]+$combo.expectedForce[$i]) -gt 1e-5){
    throw "El caso $($combo.case) no equilibró $('XYZ'[$i]): reacción $($actual[$i]), carga $($combo.expectedForce[$i]) kN."
   }
  }
  @{case=$combo.case;reaction=$actual;expectedForce=$combo.expectedForce}
 }
}
