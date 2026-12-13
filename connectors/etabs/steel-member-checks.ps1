function Invoke-NexoSteelAnalysis($sap,[string]$file,$cases){
 Check ($sap.Analyze.SetRunCaseFlag('',$false,$true)) ClearSteelRuns
 foreach($name in $cases){Check ($sap.Analyze.SetRunCaseFlag($name,$true,$false)) EnableSteelCase}
 Check ($sap.File.Save($file)) SaveSteelInputs
 $run=$sap.Analyze.RunAnalysis()
 $n=0;[string[]]$names=@();[int[]]$statuses=@()
 Check ($sap.Analyze.GetCaseStatus([ref]$n,[ref]$names,[ref]$statuses)) SteelAnalysisStatus
 foreach($name in $cases){
  $i=[Array]::IndexOf($names,$name)
  if($i -lt 0 -or $statuses[$i] -ne 4){throw "ETABS no terminó $name (código $run)."}
 }
}

function Initialize-NexoSteelCheck($sap,$assignments){
 $byName=@{}
 $item=[ETABSv1.eItemType]::Objects
 foreach($row in $assignments){
  $name='';$section=$list=$material='';$type=[ETABSv1.eMatType]::Steel
  Check ($sap.FrameObj.GetNameFromLabel($row.label,$row.story,[ref]$name)) FindSteelFrame
  Check ($sap.FrameObj.GetSection($name,[ref]$section,[ref]$list)) ReadSteelSection
  Check ($sap.PropFrame.GetMaterial($section,[ref]$material)) ReadSteelMaterial
  $symmetry=0
  Check ($sap.PropMaterial.GetTypeOAPI($material,[ref]$type,[ref]$symmetry)) ReadSteelMaterialType
  if($type -ne [ETABSv1.eMatType]::Steel){throw "La barra $($row.id) queda fuera del ensayo de acero."}
  Check ($sap.FrameObj.SetSection($name,$section,$item,0.0,0.0)) FixAnalysisSection
  $proc=0
  Check ($sap.FrameObj.SetDesignProcedure($name,1,$item)) SetSteelProcedure
  Check ($sap.FrameObj.GetDesignProcedure($name,[ref]$proc)) ReadSteelProcedure
  if($proc -ne 1){throw "ETABS no conservó el procedimiento de acero en $($row.id)."}
  $byName[$name]=@{id=$row.id;label=$row.label;story=$row.story;section=$section}
 }
 $steel=$sap.DesignSteel
 Check ($steel.SetCode('AISC 360-10')) SetSteelCode
 $code='';Check ($steel.GetCode([ref]$code)) ReadSteelCode
 if($code -cne 'AISC 360-10'){throw "Código de acero no verificado: $code."}
 $count=$version=0;[string[]]$fields=@();[string[]]$preferences=@()
 Check ($sap.DatabaseTables.GetTableForEditingArray('Steel Frame Design Preferences - AISC 360-10','',
  [ref]$version,[ref]$fields,[ref]$count,[ref]$preferences)) ReadSteelPreferences
 try{
  $methodIndex=[Array]::IndexOf($fields,'DesProv')
  if($count -ne 1 -or $methodIndex -lt 0 -or $preferences[$methodIndex] -cne 'LRFD'){throw 'ETABS no confirmó el método LRFD.'}
  $analysisMethod=$preferences[[Array]::IndexOf($fields,'AnalMethod')]
 }finally{Check ($sap.DatabaseTables.CancelTableEditing()) CloseSteelPreferences}
 $terms=@(@{pattern='Dead';factor=1.0},@{pattern='Live';factor=1.0})
 $cases=@('NEXO_GRAV_D','NEXO_GRAV_L')
 for($i=0;$i -lt $cases.Count;$i++){Set-NecStabilityLinear $sap $cases[$i] @($terms[$i])}
 $service='NEXO_SERVICIO_D_L'
 Check ($sap.RespCombo.Add($service,0)) AddNecServiceCombination
 foreach($case in $cases){
  $term=[ETABSv1.eCNameType]::LoadCase
  Check ($sap.RespCombo.SetCaseList($service,[ref]$term,$case,1.0)) SetNecServiceCombination
 }
 return @{bars=$byName;code=$code;analysisPreference=$analysisMethod;gravityCases=$cases;service=$service}
}

function Add-NexoSteelCombinations($sap,$setup,[switch]$HorizontalSeismic,[string]$VerticalCase){
 $definitions=@(
  @{name='NEXO_NEC_G1';formula='1.4 D';factors=@(1.4,0);terms=@()},
  @{name='NEXO_NEC_G2';formula='1.2 D + 1.6 L';factors=@(1.2,1.6);terms=@()}
 )
 if($HorizontalSeismic){
  foreach($pair in (Get-NecDirectionalCombinations 'AX_')){
   $suffix=$pair.name -replace '^NEXO_AX_SRSS_',''
   $rules=if($VerticalCase){@('SRSS')}else{@('X30Y','Y30X','SRSS')}
   foreach($rule in $rules){
    $terms=switch($rule){
     X30Y{@{name=$pair.members[0];factor=1;combo=$false};@{name=$pair.members[1];factor=.3;combo=$false}}
     Y30X{@{name=$pair.members[0];factor=.3;combo=$false};@{name=$pair.members[1];factor=1;combo=$false}}
     SRSS{@{name=$pair.name;factor=1;combo=$true}}
    }
    $effect='Eh'
    if($VerticalCase){
     $terms=@($terms)+@(@{name=$VerticalCase;factor=1;combo=$false})
     $effect='(Eh + Ev)'
    }
    $definitions+=@(
     @{name="NEXO_NEC_5_${rule}_$suffix";formula="1.2 D + L ± $effect";factors=@(1.2,1);terms=@($terms);directionalRule=$rule},
     @{name="NEXO_NEC_7_${rule}_$suffix";formula="0.9 D ± $effect";factors=@(.9,0);terms=@($terms);directionalRule=$rule}
    )
   }
  }
 }
 foreach($combo in $definitions){
  $terms=@(for($i=0;$i -lt $setup.gravityCases.Count;$i++){
   if($combo.factors[$i]){@{name=$setup.gravityCases[$i];factor=$combo.factors[$i];combo=$false}}
  })+@($combo.terms)
  Check ($sap.RespCombo.Add($combo.name,0)) AddSteelStrengthCombination
  foreach($term in $terms){
   $type=if($term.combo){[ETABSv1.eCNameType]::LoadCombo}else{[ETABSv1.eCNameType]::LoadCase}
   Check ($sap.RespCombo.SetCaseList($combo.name,[ref]$type,$term.name,$term.factor)) AssignSteelStrengthTerm
  }
  $n=$kind=0;[ETABSv1.eCNameType[]]$types=@();[string[]]$names=@();[double[]]$factors=@()
  Check ($sap.RespCombo.GetTypeCombo($combo.name,[ref]$kind)) ReadSteelStrengthType
  Check ($sap.RespCombo.GetCaseList($combo.name,[ref]$n,[ref]$types,[ref]$names,[ref]$factors)) ReadSteelStrengthTerms
  if($kind -ne 0 -or $n -ne $terms.Count){throw "Combinación de acero incorrecta: $($combo.name)."}
  foreach($term in $terms){
   $i=[Array]::IndexOf($names,[string]$term.name)
   if($i -lt 0 -or $factors[$i] -ne $term.factor -or [int]$types[$i] -ne [int]$term.combo){throw "Término incorrecto en $($combo.name): $($term.name)."}
  }
  $combo.terms=$terms
 }
 return $definitions
}

function Select-NexoSteelStrength($sap,$combos){
 $steel=$sap.DesignSteel
 $n=0;[string[]]$old=@()
 Check ($steel.GetComboStrength([ref]$n,[ref]$old)) ReadInitialSteelCombos
 foreach($name in $old){Check ($steel.SetComboStrength($name,$false)) RemoveSteelDefaultCombo}
 foreach($combo in $combos){Check ($steel.SetComboStrength($combo.name,$true)) SelectSteelStrengthCombo}
 Check ($steel.GetComboStrength([ref]$n,[ref]$old)) ReadSteelCombos
 if($n -ne $combos.Count -or @($combos | Where-Object {$_.name -cnotin $old}).Count){throw 'Combinaciones de resistencia distintas de las solicitadas.'}
}

function Read-NexoSteelService($sap,[string]$service){
 [string[]]$empty=@();[string[]]$selected=@($service)
 Check ($sap.DatabaseTables.SetLoadCasesSelectedForDisplay([ref]$empty)) ClearSteelServiceCases
 Check ($sap.DatabaseTables.SetLoadCombinationsSelectedForDisplay([ref]$selected)) SelectSteelServiceCombo
 $maxima=@{}
 $invariant=[Globalization.CultureInfo]::InvariantCulture
 foreach($row in (Read-NecStabilityTable $sap 'Joint Displacements (Including Internal Mesh Joints)')){
  if($row.OutputCase -cne $service){throw 'Salida fuera de la combinación de servicio.'}
  $xyz=@(foreach($axis in 'Ux','Uy','Uz'){[double]::Parse($row[$axis],$invariant)})
  $size=[Math]::Sqrt($xyz[0]*$xyz[0]+$xyz[1]*$xyz[1]+$xyz[2]*$xyz[2])
  if(![double]::IsFinite($size)){throw 'Desplazamiento de servicio no válido.'}
  foreach($component in 0,1,2,3){
   $value=if($component -eq 3){$size}else{$xyz[$component]}
   $key=@('UX','UY','UZ','Magnitud')[$component]
   if(!$maxima.ContainsKey($key) -or [Math]::Abs($value) -gt [Math]::Abs($maxima[$key].value)){
    $maxima[$key]=@{story=$row.Story;joint=$row.UniqueName;value=$value}
   }
  }
 }
 if($maxima.Count -ne 4){throw 'Desplazamientos de servicio incompletos.'}
 return @{combination=$service;formula='D + L';stiffness='nominal';maxima=$maxima}
}

function Read-NexoSteelCheck($sap,$setup,$combos,[switch]$CaptureAnalysisMesh){
 $steel=$sap.DesignSteel
 $byName=$setup.bars
 $service=$setup.service
 Check ($steel.StartDesign()) StartSteelCheck
 if(!$steel.GetResultsAvailable()){throw 'ETABS no devolvió resultados de resistencia.'}

 $n=0;[string[]]$frame=@();[ETABSv1.eFrameDesignOrientation[]]$orientation=@()
 $designSection=$status=$pmmCombo=$v2Combo=$v3Combo=[string[]]@()
 $pmm=$axial=$mMajor=$mMinor=$vMajor=$vMinor=[double[]]@()
 Check ($steel.GetSummaryResults_3('ALL',[ref]$n,[ref]$frame,[ref]$orientation,[ref]$designSection,[ref]$status,
  [ref]$pmmCombo,[ref]$pmm,[ref]$axial,[ref]$mMajor,[ref]$mMinor,[ref]$v2Combo,[ref]$vMajor,
  [ref]$v3Combo,[ref]$vMinor,[ETABSv1.eItemType]::Group)) ReadSteelSummary
 if($n -ne $byName.Count){throw "ETABS devolvió $n de $($byName.Count) barras de acero."}
 $designed=[Collections.Generic.HashSet[string]]::new()
 $rows=@(for($i=0;$i -lt $n;$i++){
  $f=$byName[$frame[$i]]
  if(!$f -or !$designed.Add($frame[$i]) -or $f.section -cne $designSection[$i]){throw "Sección de diseño distinta de la analizada en $($frame[$i])."}
  [ordered]@{id=$f.id;story=$f.story;label=$f.label;section=$f.section;orientation=$orientation[$i].ToString();status=$status[$i];
   interaction=$pmm[$i];combination=$pmmCombo[$i];axialAtInteraction=$axial[$i];momentMajorAtInteraction=$mMajor[$i];momentMinorAtInteraction=$mMinor[$i];
   shearMajor=$vMajor[$i];shearMajorCombination=$v2Combo[$i];shearMinor=$vMinor[$i];shearMinorCombination=$v3Combo[$i]}
 })
 $strengthNames=@($combos.name)
 Check ($sap.Results.Setup.DeselectAllCasesAndCombosForOutput()) ClearSteelForces
 foreach($name in $strengthNames){Check ($sap.Results.Setup.SetComboSelectedForOutput($name,$true)) SelectSteelForces}
 $n=0;[string[]]$objects=@();[string[]]$elements=@();[string[]]$load=@();[string[]]$step=@()
 $station=$elementStation=$stepNumber=$p=$v2=$v3=$torsion=$m2=$m3=[double[]]@()
 Check ($sap.Results.FrameForce('ALL',[ETABSv1.eItemTypeElm]::GroupElm,[ref]$n,[ref]$objects,[ref]$station,
  [ref]$elements,[ref]$elementStation,[ref]$load,[ref]$step,[ref]$stepNumber,[ref]$p,[ref]$v2,[ref]$v3,
  [ref]$torsion,[ref]$m2,[ref]$m3)) ReadSteelForceEnvelope
 $envelopes=@{}
 $mesh=@{}
 $spectralRanges=@{}
 foreach($combo in $combos){if($combo.ContainsKey('directionalRule')){$spectralRanges[$combo.name]=@{Max=0;Min=0}}}
 $components=@{P=$p;V2=$v2;V3=$v3;T=$torsion;M2=$m2;M3=$m3}
 for($i=0;$i -lt $n;$i++){
  $name=$objects[$i]
  if(!$byName.ContainsKey($name) -or $load[$i] -cnotin $strengthNames){throw 'Fila de esfuerzos fuera del alcance de la envolvente.'}
  if($CaptureAnalysisMesh){
   if(!$mesh.ContainsKey($name)){$mesh[$name]=[Collections.Generic.HashSet[string]]::new()}
   $null=$mesh[$name].Add($elements[$i])
  }
  if($spectralRanges.ContainsKey($load[$i]) -and $step[$i] -in 'Max','Min'){$spectralRanges[$load[$i]][$step[$i]]++}
  if(!$envelopes.ContainsKey($name)){$envelopes[$name]=@{}}
  $envelope=$envelopes[$name]
  foreach($component in $components.Keys){
   $value=$components[$component][$i]
   if(![double]::IsFinite($value)){throw "Esfuerzo $component no válido en $name."}
   $point=@{value=$value;case=$load[$i];station=$station[$i]}
   if(!$envelope.ContainsKey($component)){$envelope[$component]=@{min=$point;max=$point};continue}
   $quantity=$envelope[$component]
   if($value -lt $quantity.min.value){$quantity.min=$point}
   if($value -gt $quantity.max.value){$quantity.max=$point}
  }
 }
 if($envelopes.Count -ne $rows.Count){throw 'No hay envolvente para todas las barras.'}
 foreach($name in $spectralRanges.Keys){
  $range=$spectralRanges[$name]
  if(!$range.Max -or $range.Max -ne $range.Min){throw "ETABS no confirmó ambos extremos de $name."}
 }
 for($i=0;$i -lt $rows.Count;$i++){$rows[$i].envelope=$envelopes[$frame[$i]]}

 $serviceResult=if($setup.ContainsKey('nominalService')){$setup.nominalService}else{Read-NexoSteelService $sap $service}
 $report=[ordered]@{code=$setup.code;method='LRFD';steelDesignPreference=$setup.analysisPreference;combinations=$combos;bars=$rows;spectralRanges=$spectralRanges;
  service=$serviceResult}
 if($CaptureAnalysisMesh){
  $report.analysisMesh=@{}
  foreach($name in $mesh.Keys){$report.analysisMesh[$byName[$name].id]=$mesh[$name].Count}
 }
 return $report
}
