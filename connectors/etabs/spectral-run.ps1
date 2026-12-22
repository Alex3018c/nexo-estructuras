function Add-SpectrumTableRows($sap,[string]$key,$rows,[string]$UniqueName,[switch]$ReplaceBlankMass){
 $version=$count=0;[string[]]$fields=@();[string[]]$data=@()
 Check ($sap.DatabaseTables.GetTableForEditingArray($key,'',[ref]$version,[ref]$fields,[ref]$count,[ref]$data)) "Read $key"
 try{
  if($ReplaceBlankMass){
   $col=[Array]::IndexOf($fields,'Name')
   if($key -cne 'Mass Source Definition' -or $count -ne 1 -or $col -lt 0 -or $data[$col] -cne 'MsSrc1'){throw 'El modelo nuevo no tiene la fuente inicial esperada.'}
   $count=0;[string[]]$data=@()
  }
  if($UniqueName){$column=[Array]::IndexOf($fields,'Name');for($i=0;$i -lt $count;$i++){if($data[$i*$fields.Length+$column] -ieq $UniqueName){throw "Nombre reservado: $UniqueName."}}}
  foreach($row in $rows){foreach($field in $row.Keys){if($field -cnotin $fields){throw "Campo ausente en ${key}: $field."}}}
  $new=@(foreach($row in $rows){foreach($field in $fields){if($row.ContainsKey($field)){[string]$row[$field]}else{''}}})
  [string[]]$data=@($data)+$new
  Check ($sap.DatabaseTables.SetTableForEditingArray($key,[ref]$version,[ref]$fields,($count+$rows.Count),[ref]$data)) "Write $key"
  $fatal=$errors=$warnings=$info=0;$log=''
  Check ($sap.DatabaseTables.ApplyEditedTables($true,[ref]$fatal,[ref]$errors,[ref]$warnings,[ref]$info,[ref]$log)) "Apply $key"
  if($fatal -or $errors){throw "ETABS rechazó la tabla ${key}: $log"}
 }finally{$null=$sap.DatabaseTables.CancelTableEditing()}
}

function Invoke-NexoSpectrum($sap,[string]$modelPath,[string]$modal,$modes,[string]$planFile,$design,$weight,[int]$modeCount){
 $plan=Get-Content -LiteralPath $planFile -Raw | ConvertFrom-Json
 if($plan.family -eq 'NEC' -and $modes[0].period -lt $plan.t0){throw 'El período fundamental es menor que T0. Este modelo necesita un tratamiento separado del primer modo para aplicar NEC.'}
 if($modes[0].period -gt $plan.points[-1][0] -or $modes[-1].period -lt $plan.points[0][0]){throw 'El espectro no cubre todos los períodos calculados.'}
 if($plan.family -eq 'NEC' -and ($modes[-1].cumulative[0] -lt .9 -or $modes[-1].cumulative[1] -lt .9)){throw 'La masa modal acumulada es menor de 90 % en X o Y. Aumenta el número de modos.'}
 Check ($sap.SetModelIsLocked($false)) UnlockForSpectrum
 $functionName='NEXO_SA_HORIZONTAL'
 Set-NexoHorizontalCurve $sap $plan $functionName
 $cases=@(
  @{name='NEXO_SPECTRAL_X';axis=0;modal=$modal;dx=0;dy=0},
  @{name='NEXO_SPECTRAL_Y';axis=1;modal=$modal;dx=0;dy=0}
 )
 if($design){
  foreach($axis in 0,1){
   foreach($sign in 1,-1){
    $suffix="$('XY'[$axis])$(if($sign -eq 1){'POS'}else{'NEG'})"
    $dx=if($axis -eq 1){.05*$sign}else{0}
    $dy=if($axis -eq 0){.05*$sign}else{0}
    $initial=Add-NecInitialCase $sap $design $suffix $dx $dy
    $basis="NEXO_MODAL_$suffix"
    New-NecModalCase $sap $basis $initial $modeCount
    $cases+=@{name="NEXO_SPECTRAL_$suffix";axis=$axis;modal=$basis;dx=$dx;dy=$dy}
   }
  }
 }
 $scaleValue=if($design){9.80665*$design.dynamicFactor}else{9.80665}
 Set-NexoSpectralCases $sap $cases $plan $functionName $scaleValue
 if($design){Add-NecDirectionalCombinations $sap}
 Check ($sap.File.Save($modelPath)) SaveSpectrumCopy
 Check ($sap.Analyze.RunAnalysis()) RunSpectrumCases
 $before=@(Read-NexoSpectralOutputs $sap $cases)
 if(!$design){return $before}
 $adjustments=@(Scale-NecSpectralCases $sap $modelPath $cases $before $plan $design $weight $functionName $scaleValue)
 $after=@(Read-NexoSpectralOutputs $sap $cases)
 $coords=@{}
 $center=Read-NecAssembledMass $sap 'NEXO_MASA_CENTRO' $weight $coords
 foreach($item in $after){
  $adj=$adjustments | Where-Object name -CEQ $item.name
  $final=($item.base | ForEach-Object {[Math]::Abs($_.values[$item.axis])} | Measure-Object -Maximum).Maximum
  if([Math]::Abs($final-$adj.unscaled*$adj.factor) -gt 1e-5*(1+$final)){throw "ETABS no verificó el escalamiento en $($item.name)."}
  $item.adjustment=$adj
  $item.massParticipation=@(Read-NecShiftParticipation $sap $item.modal $plan.t0)
  $suffix=$item.name.Substring('NEXO_SPECTRAL_'.Length)
  $assembled=if($item.shift[0] -or $item.shift[1]){Read-NecAssembledMass $sap "NEXO_MASA_$suffix" $weight $coords}else{$center}
  $transverse=1-$item.axis
  $delta=$assembled.center[$transverse]-$center.center[$transverse]
  if($item.shift[$transverse] -and $delta*$item.shift[$transverse] -le 0){throw "No se verificó el signo del traslado de masa en $($item.name)."}
  $item.assembled=$assembled
  $item.centerShift=$delta
  $item
 }
}

function Set-NexoSpectralCases($sap,$cases,$plan,[string]$functionName,[double]$scaleValue){
 $names=@($cases | ForEach-Object {$_.name})
 $invariant=[Globalization.CultureInfo]::InvariantCulture
 $dampText=$plan.damping.ToString('R',$invariant)
 $n=0;[string[]]$caseNames=@()
 Check ($sap.LoadCases.GetNameList([ref]$n,[ref]$caseNames,([Enum]::ToObject([ETABSv1.eLoadCaseType],0)))) ReadCases
 $definitions=@(foreach($item in $cases){
  if($item.name -in $caseNames){throw "Nombre reservado de caso: $($item.name)."}
  @{Name=$item.name;LoadName="U$($item.axis+1)";Function=$functionName;TransAccSF=$scaleValue.ToString('R',$invariant);Angle='0';ModalCase=$item.modal;ModalCombo='CQC';RigidResp='No';DirCombo='SRSS';EccenRatio='0';DesignType='Program Determined'}
 })
 Add-SpectrumTableRows $sap 'Load Case Definitions - Response Spectrum' $definitions
 Add-SpectrumTableRows $sap 'Load Case Definitions - Damping - Modal' @($names | ForEach-Object {@{Name=$_;DampType='Constant';ConstDamp=$dampText}})
 Confirm-NexoSpectralCases $sap $cases $plan $functionName $scaleValue -Enable
}
function Confirm-NexoSpectralCases($sap,$cases,$plan,[string]$functionName,[double]$scaleValue,[switch]$Enable,$Adjustments){
 $response=$sap.LoadCases.ResponseSpectrum
 foreach($item in $cases){
  $case=$item.name
  $expectedScale=$scaleValue
  if($Adjustments){$expectedScale*=($Adjustments | Where-Object name -CEQ $case).factor}
  $realModal='';$damping=0.0;$type=0;$f1=$f2=$td=$eccentricity=0.0
  Check ($response.GetModalCase($case,[ref]$realModal)) ReadModalBasis
  Check ($response.GetDampConstant($case,[ref]$damping)) ReadDamping
  Check ($response.GetModalComb($case,[ref]$type,[ref]$f1,[ref]$f2,[ref]$td)) ReadModalCombination
  Check ($response.GetEccentricity($case,[ref]$eccentricity)) ReadEccentricity
  $n=0;[string[]]$direction=@();[string[]]$functions=@();[double[]]$scale=@();[string[]]$systems=@();[double[]]$angle=@()
  Check ($response.GetLoads($case,[ref]$n,[ref]$direction,[ref]$functions,[ref]$scale,[ref]$systems,[ref]$angle)) ReadSpectrumLoad
  if($realModal -cne $item.modal -or [Math]::Abs($damping-$plan.damping) -gt 1e-8 -or $type -ne 1 -or $eccentricity -ne 0 -or $n -ne 1 -or $direction[0] -ne "U$($item.axis+1)" -or $functions[0] -cne $functionName -or [Math]::Abs($scale[0]-$expectedScale) -gt 1e-6 -or $angle[0] -ne 0){throw 'ETABS no conservó los parámetros espectrales.'}
  if($Enable){Check ($sap.Analyze.SetRunCaseFlag($case,$true,$false)) EnableSpectrumCase}
 }
}

function Get-NecStaticBase($plan,$design,[double]$weight,[int]$axis){
 $ta=$design.ta[$axis]
 $sa=$plan.eta*$plan.z*$plan.fa
 if($ta -gt $plan.tc){$sa*=[Math]::Pow($plan.tc/$ta,$plan.r)}
 return $sa*$weight*$design.dynamicFactor
}

function Scale-NecSpectralCases($sap,[string]$modelPath,$cases,$before,$plan,$design,[double]$weight,[string]$functionName,[double]$scaleValue,[scriptblock]$RunAdjusted){
 $response=$sap.LoadCases.ResponseSpectrum
 $adjustments=@(foreach($item in $cases){
  $current=$before | Where-Object name -CEQ $item.name
  $cut=($current.base | ForEach-Object {[Math]::Abs($_.values[$item.axis])} | Measure-Object -Maximum).Maximum
  if($cut -le 0){throw 'Cortante basal dinámico nulo.'}
  $static=Get-NecStaticBase $plan $design $weight $item.axis
  $target=$static*$design.minimumRatio
  [ordered]@{name=$item.name;unscaled=$cut;static=$static;minimum=$target;factor=[Math]::Max(1.0,$target/$cut)}
 })
 if(@($adjustments | Where-Object factor -GT 1.0).Count){
  Check ($sap.SetModelIsLocked($false)) UnlockForScaling
  foreach($item in $cases){
   $adj=$adjustments | Where-Object name -CEQ $item.name
   if($adj.factor -le 1){continue}
   [string[]]$dir=@("U$($item.axis+1)");[string[]]$func=@($functionName);[string[]]$sys=@('Global');[double[]]$ang=@(0);[double[]]$sf=@($scaleValue*$adj.factor)
   Check ($response.SetLoads($item.name,1,[ref]$dir,[ref]$func,[ref]$sf,[ref]$sys,[ref]$ang)) ScaleSpectrum
  }
  Check ($sap.File.Save($modelPath)) SaveAdjustedSpectrum
  if($RunAdjusted){$null=& $RunAdjusted $sap $cases $modelPath}else{Check ($sap.Analyze.RunAnalysis()) RunAdjustedSpectrum}
 }
 return $adjustments
}

function Read-NexoSpectralOutputs($sap,$cases){
 $n=0;[string[]]$statusNames=@();[int[]]$status=@()
 Check ($sap.Analyze.GetCaseStatus([ref]$n,[ref]$statusNames,[ref]$status)) ReadSpectralCaseStatus
 foreach($item in $cases){
  $case=$item.name
  $index=[Array]::IndexOf($statusNames,$case)
  if($index -lt 0 -or $status[$index] -ne 4){throw "Caso espectral sin terminar: $case."}
  Check ($sap.Results.Setup.DeselectAllCasesAndCombosForOutput()) DeselectResults
  Check ($sap.Results.Setup.SetCaseSelectedForOutput($case,$true)) SelectSpectrumOutput
  $n=0;[string[]]$selected=@();[string[]]$step=@();$number=$fx=$fy=$fz=$mx=$my=$mz=[double[]]@();$gx=$gy=$gz=0.0
  Check ($sap.Results.BaseReact([ref]$n,[ref]$selected,[ref]$step,[ref]$number,[ref]$fx,[ref]$fy,[ref]$fz,[ref]$mx,[ref]$my,[ref]$mz,[ref]$gx,[ref]$gy,[ref]$gz)) ReadSpectralBase
  if($n -lt 1 -or @($selected | Where-Object {$_ -cne $case}).Count){throw "Reacciones incompletas para $case."}
  $base=@(for($i=0;$i -lt $n;$i++){[ordered]@{step=$step[$i];number=$number[$i];values=@($fx[$i],$fy[$i],$fz[$i],$mx[$i],$my[$i],$mz[$i])}})
  $n=0;[string[]]$points=@();[string[]]$elements=@();[string[]]$selected=@();[string[]]$step=@();$number=$ux=$uy=$uz=$rx=$ry=$rz=[double[]]@()
  Check ($sap.Results.JointDispl('ALL',[ETABSv1.eItemTypeElm]::GroupElm,[ref]$n,[ref]$points,[ref]$elements,[ref]$selected,[ref]$step,[ref]$number,[ref]$ux,[ref]$uy,[ref]$uz,[ref]$rx,[ref]$ry,[ref]$rz)) ReadSpectralDisplacements
  if($n -lt 1 -or @($selected | Where-Object {$_ -cne $case}).Count){throw "Desplazamientos incompletos para $case."}
  $peak=@(foreach($column in @($ux,$uy,$uz,$rx,$ry,$rz)){($column | ForEach-Object {[Math]::Abs($_)} | Measure-Object -Maximum).Maximum})
  [ordered]@{name=$case;base=$base;peak=$peak;modalCombinationId=1;axis=$item.axis;shift=@($item.dx,$item.dy);modal=$item.modal}
 }
}

function Set-NexoHorizontalCurve($sap,$plan,[string]$functionName){
 $n=0;[string[]]$functionNames=@()
 Check ($sap.Func.GetNameList([ref]$n,[ref]$functionNames,0)) ReadFunctions
 if($functionName -in $functionNames){throw 'El nombre de función espectral de Nexo ya existe.'}
 [double[]]$t=@($plan.points | ForEach-Object {$_[0]});[double[]]$sa=@($plan.points | ForEach-Object {$_[1]})
 $invariant=[Globalization.CultureInfo]::InvariantCulture
 $dampText=$plan.damping.ToString('R',$invariant)
 $rows=@(for($i=0;$i -lt $t.Length;$i++){
  @{Name=$functionName;Period=$t[$i].ToString('R',$invariant);Value=$sa[$i].ToString('R',$invariant);DampRatio=if($i -eq 0){$dampText}else{''}}
 })
 Add-SpectrumTableRows $sap 'Functions - Response Spectrum - User Defined' $rows
 Confirm-NexoHorizontalCurve $sap $plan $functionName
}
function Confirm-NexoHorizontalCurve($sap,$plan,[string]$functionName){
 [double[]]$t=@($plan.points | ForEach-Object {$_[0]});[double[]]$sa=@($plan.points | ForEach-Object {$_[1]})
 $n=0;[double[]]$readT=@();[double[]]$readSa=@()
 Check ($sap.Func.GetValues($functionName,[ref]$n,[ref]$readT,[ref]$readSa)) ReadUserSpectrum
 # GetValues puede devolver la posición cero de la matriz interna además de las N ordenadas.
 $offset=if($readT.Length -eq $n+1 -and $readT[0] -eq 0 -and $readSa[0] -eq 0){1}else{0}
 if($n -ne $t.Length -or $readT.Length -ne $n+$offset -or $readSa.Length -ne $n+$offset){throw 'ETABS no conservó todas las ordenadas del espectro.'}
 for($i=0;$i -lt $n;$i++){if([Math]::Abs($readT[$i+$offset]-$t[$i]) -gt 1e-8 -or [Math]::Abs($readSa[$i+$offset]-$sa[$i]) -gt 1e-8){throw 'Las ordenadas espectrales de ETABS difieren del espectro preparado.'}}
}
