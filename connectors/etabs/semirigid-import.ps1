param([Parameter(Mandatory)][int]$ProcessId,[Parameter(Mandatory)][string]$EtabsPath,
 [Parameter(Mandatory)][string]$TrialRoot,[Parameter(Mandatory)][string]$TrialDir,
 [Parameter(Mandatory)][string]$SourcePath,[Parameter(Mandatory)][string]$SourceHash,[switch]$Editable,[switch]$Nec,[switch]$Steel,[switch]$Vertical,[switch]$DirectStability)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
function Check([int]$code,[string]$name){if($code){throw "${name}: código $code."}}
foreach($script in 'spectral-run','nec-design-run','nec-ax','nec-story-read','semirigid-mass','semirigid-import-mass','nec-stability','semirigid-stability'){. (Join-Path $PSScriptRoot "$script.ps1")}
if($Steel -and (!$Editable -or !$Nec)){throw 'La resistencia sísmica requiere una reconstrucción con configuración NEC.'}
if($Vertical -and !$Steel){throw 'El espectro vertical se aplica a la comprobación de acero.'}
if($DirectStability -and !$Vertical){throw 'Este análisis directo requiere las tres componentes sísmicas.'}
$root=[IO.Path]::GetFullPath($TrialRoot)+[IO.Path]::DirectorySeparatorChar
$dir=[IO.Path]::GetFullPath($TrialDir)
$source=[IO.Path]::GetFullPath($SourcePath)
if(!$dir.StartsWith($root,[StringComparison]::OrdinalIgnoreCase) -or !$source.StartsWith($root,[StringComparison]::OrdinalIgnoreCase)){throw 'Se requiere una copia de ensayo local.'}
$reference=Join-Path $dir 'referencia.edb'
$rebuilt=Join-Path $dir 'reconstruido.edb'
$exchange=Join-Path $dir 'modelo.e2k'
foreach($file in $reference,$rebuilt){if(Test-Path -LiteralPath $file){throw 'Los archivos de este cotejo ya existen.'}}
if((Test-Path -LiteralPath $exchange) -ne $Editable.IsPresent){throw 'Intercambio del cotejo incoherente.'}
$running=@(Get-Process ETABS -ErrorAction SilentlyContinue)
if($running.Count -ne 1 -or $running[0].Id -ne $ProcessId -or $running[0].Path -ine $EtabsPath){throw 'Se requiere una única instancia ETABS de ensayo.'}
Add-Type -Path (Join-Path (Split-Path -Parent $EtabsPath) 'ETABSv1.dll')
$sap=([ETABSv1.cHelper][ETABSv1.Helper]::new()).GetObjectProcess('CSI.ETABS.API.ETABSObject',$ProcessId).SapModel
$active=[IO.Path]::ChangeExtension($sap.GetModelFilename($true),'.edb')
if(!$active -or !$active.StartsWith($root,[StringComparison]::OrdinalIgnoreCase)){throw 'El ensayo necesita una copia de ensayo abierta en ETABS.'}
if(!$Editable -and $active -ine $source){throw 'La sesión de ETABS ya no tiene abierto el EDB importado.'}
if((Get-FileHash -LiteralPath $source).Hash -ine $SourceHash){throw 'El EDB cambió después de importarlo.'}
$plan=Get-Content -LiteralPath (Join-Path $dir 'spectrum.json') -Raw|ConvertFrom-Json
$design=if($Nec){Get-Content -LiteralPath (Join-Path $dir 'nec-design.json') -Raw|ConvertFrom-Json}else{$null}
$spectralScale=if($Nec){9.80665*$design.dynamicFactor}else{9.80665}
$modes=if($Nec){80}else{40}
$function='NEXO_IMPORT_SA'
$invariant=[Globalization.CultureInfo]::InvariantCulture
$ordinates=@(for($i=0;$i -lt $plan.points.Count;$i++){
 $p=$plan.points[$i]
 @{Name=$function;Period=$p[0].ToString('R',$invariant);Value=$p[1].ToString('R',$invariant);DampRatio=if(!$i){'0.05'}else{''}}
})

function Add-ImportedCase($sap,$weight,[string]$suffix,[int]$axis,$deltas){
 $terms=@($weight)
 if($null -ne $deltas){
  $pat="NEXO_MALLA_$suffix"
  Check ($sap.LoadPatterns.Add($pat,[ETABSv1.eLoadPatternType]::Other,0.0,$false)) CreateMeshCorrection
  foreach($point in $deltas.Keys){
   if([Math]::Abs($deltas[$point]) -lt 1e-10){continue}
   [double[]]$load=@(0,0,(-9.80665*$deltas[$point]),0,0,0)
   Check ($sap.PointObj.SetLoadForce($point,$pat,[ref]$load,$true,'Global',[ETABSv1.eItemType]::Objects)) "AssignMeshCorrection $point $pat"
  }
  $terms+=@{pattern=$pat;factor=1}
 }
 $initial=Add-NecInitialCase $sap @{weight=$terms;gravity=if($Nec){$design.gravity}else{$null}} $suffix 0 0
 $modal="NEXO_MODAL_$suffix"
 New-NecModalCase $sap $modal $initial $modes
 return @{name="NEXO_SPECTRAL_$suffix";axis=$axis;modal=$modal;initial=$initial;dx=0;dy=0}
}

function Invoke-ImportedAnalysis($sap,[string]$file,$names){
 Check ($sap.File.Save($file)) SaveImportedAx
 $code=$sap.Analyze.RunAnalysis()
 if($code){
  $log=[IO.Path]::ChangeExtension($file,'.LOG')
  if($code -ne 1 -or !(Test-Path -LiteralPath $log) -or
    !(Select-String -LiteralPath $log -Pattern 'A N A L Y S I S\s+C O M P L E T E' -Quiet) -or
    (Select-String -LiteralPath $log -Pattern '\b(?:ERROR|WARNING|UNSTABLE)\b' -Quiet)){
   Check $code RunImportedAx
  }
 }
 $count=0;[string[]]$available=@();[int[]]$status=@()
 Check ($sap.Analyze.GetCaseStatus([ref]$count,[ref]$available,[ref]$status)) CheckImportedAnalysis
 foreach($name in $names){
  $index=[Array]::IndexOf($available,[string]$name)
  if($index -lt 0 -or $status[$index] -ne 4){throw "ETABS no terminó $name (código $code)."}
 }
}

function Invoke-ImportedCases($sap,$cases,[string]$file,[switch]$Directional,[string]$WeightCase,$steelSetup,$verticalCase){
 Check ($sap.Analyze.SetRunCaseFlag('', $false,$true)) DisableOtherImportedCases
 Set-NexoSpectralCases $sap $cases $plan $function $spectralScale
 $names=@($cases.name)
 if($WeightCase){Check ($sap.Analyze.SetRunCaseFlag($WeightCase,$true,$false)) EnableWeightForImportedAx;$names+=@($WeightCase)}
 if($Directional){Add-NecDirectionalCombinations $sap 'AX_'}
 if($steelSetup){
  foreach($name in $steelSetup.gravityCases){
   Check ($sap.Analyze.SetRunCaseFlag($name,$true,$false)) EnableSteelCase
   $names+=@($name)
  }
  if($verticalCase){
   Set-NexoSpectralCases $sap @($verticalCase) $plan $function $verticalCase.scale
   $names+=@($verticalCase.name)
  }
  $steelSetup.combinations=@(Add-NexoSteelCombinations $sap $steelSetup -HorizontalSeismic -VerticalCase $(if($verticalCase){$verticalCase.name}))
  Select-NexoSteelStrength $sap $steelSetup.combinations
 }
 Invoke-ImportedAnalysis $sap $file $names
 Read-NexoSpectralOutputs $sap $cases
}

function Invoke-ImportedAx($sap,[string]$file,$steelSetup,$direct){
 $progress=Join-Path $dir ([IO.Path]::GetFileNameWithoutExtension($file)+'-stages.log')
 Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) SetImportedUnits
 if($sap.GetModelIsLocked()){Check ($sap.SetModelIsLocked($false)) UnlockImportedCopy}
 $groups=Get-ImportedSemiGroups $sap
 $n=0;[string[]]$patterns=@()
 Check ($sap.LoadPatterns.GetNameList([ref]$n,[ref]$patterns)) ReadImportedPatterns
 $weight=@(foreach($p in $patterns){
  $sw=0.0
  Check ($sap.LoadPatterns.GetSelfWTMultiplier($p,[ref]$sw)) ReadImportedSelfWeight
  if($sw -eq 1){@{pattern=$p;factor=1}}
 })
 if($weight.Count -ne 1){throw 'Este cotejo requiere un único patrón de peso propio unitario.'}
 $weightCase=''
 if($Nec){$weight=$design.weight;$weightCase=Set-NecWeightCase $sap $design}
 Add-SpectrumTableRows $sap 'Functions - Response Spectrum - User Defined' $ordinates
 $central=@(Add-ImportedCase $sap $weight 'CENTRO' 0 $null)
 $null=Invoke-ImportedCases $sap $central $file -WeightCase $weightCase
 $codeReport=$null
 if($Nec){
  $capture=Read-ImportedSemiMass $sap 'CENTRO' $groups -CapturePoints
  $center=$capture.groups
  $assembled=($capture.points|Measure-Object mass -Sum).Sum
  $reaction=@(Read-NexoReactions $sap $weightCase)[0].values[2]
  if($assembled -le 0 -or $reaction -le 0 -or [Math]::Abs($assembled*9.80665-$reaction) -gt 1e-5*(1+$reaction)){throw 'La masa ensamblada no coincide con la reacción del peso sísmico.'}
  $codeReport=[ordered]@{weight=$reaction;assembledMass=$assembled}
 }else{$center=Read-ImportedSemiMass $sap 'CENTRO' $groups}
 Add-Content -LiteralPath $progress -Value 'Masa central de ETABS verificada.'
 $edges=@{};foreach($key in $groups.Keys){$edges[$key]=$groups[$key].edges}
 $basic=[Collections.Generic.List[object]]::new()
 $targets=[Collections.Generic.List[object]]::new()
 Check ($sap.SetModelIsLocked($false)) UnlockImportedBasic
 foreach($axis in 0,1){foreach($sign in 1,-1){
  $suffix="$('XY'[$axis])$(if($sign -gt 0){'POS'}else{'NEG'})"
  $dimensions=Read-NecAxEdges $sap @{axis=$axis} $edges $false
  $shifts=@{}
  foreach($key in $groups.Keys){
   $group=$groups[$key]
   $shift=$sign*.05*$dimensions[$group.story].span
   $shifts[$key]=$shift
   $targets.Add([ordered]@{story=$group.story;diaphragm=$group.dia;key=$key;suffix=$suffix;axis=$axis;basic=$shift})
  }
  $basic.Add((Add-ImportedCase $sap $weight "B5_$suffix" $axis (Get-ImportedSemiCorrections $center $shifts $axis)))
 }}
 $null=Invoke-ImportedCases $sap $basic.ToArray() $file
 foreach($case in $basic){
  $suffix=$case.name.Split('_')[-1]
  $displacements=Read-NecAxEdges $sap $case $edges $true
  $masses=Read-ImportedSemiMass $sap "B5_$suffix" $groups
  foreach($row in $targets|Where-Object suffix -EQ $suffix){
   $edge=$displacements[$row.story];$key=$row.key
   if(!$edge -or $edge.average -le 0){throw "Faltan desplazamientos en $($row.story)."}
   $row.ax=[Math]::Min(3.0,[Math]::Max(1.0,[Math]::Pow($edge.maximum/(1.2*$edge.average),2)))
   $row.expected=$row.basic*$row.ax
   $row.actualBasic=Confirm-ImportedShift $center[$key] $masses[$key] $row.axis $row.basic "B5 $key $suffix"
  }
 }
 Add-Content -LiteralPath $progress -Value 'Traslados básicos por piso y diafragma verificados.'
 Check ($sap.SetModelIsLocked($false)) UnlockImportedAmplified
 if($direct){
  Invoke-NexoDirectSeismic $sap $file $steelSetup $direct $weight $center $targets $groups $progress
  return @{targets=$targets.ToArray()}
 }
 $cases=@(foreach($suffix in 'XPOS','XNEG','YPOS','YNEG'){
  $rows=@($targets|Where-Object suffix -EQ $suffix)
  $axis=$rows[0].axis
  $shifts=@{};foreach($row in $rows){$shifts[$row.key]=$row.expected}
  Add-ImportedCase $sap $weight "AX_$suffix" $axis (Get-ImportedSemiCorrections $center $shifts $axis)
 })
 $verticalCase=if($Vertical){
  $initial=Add-NecInitialCase $sap @{weight=$weight;gravity=$design.gravity} 'VERTICAL' 0 0 -IncludeVertical
  $modal='NEXO_MODAL_VERTICAL'
  New-NecModalCase $sap $modal $initial 240
  @{name='NEXO_SPECTRAL_VERTICAL';axis=2;modal=$modal;initial=$initial;dx=0;dy=0;scale=9.80665*2/3}
 }
 $unscaled=@(Invoke-ImportedCases $sap $cases $file -Directional -SteelSetup $steelSetup -VerticalCase $verticalCase)
 if($Nec){
  $adjustments=@(Scale-NecSpectralCases $sap $file $cases $unscaled $plan $design $codeReport.weight $function $spectralScale {
   param($model,$adjustedCases,$path)
   $names=@($adjustedCases.name)
   if($steelSetup){$names+=@($steelSetup.gravityCases)}
   if($verticalCase){$names+=@($verticalCase.name)}
   Invoke-ImportedAnalysis $model $path $names
  })
  $adjusted=@(Read-NexoSpectralOutputs $sap $cases)
  $codeReport.basal=@(foreach($item in $cases){
   $a=$adjustments|Where-Object name -CEQ $item.name
   $result=$adjusted|Where-Object name -CEQ $item.name
   $after=($result.base|ForEach-Object {[Math]::Abs($_.values[$item.axis])}|Measure-Object -Maximum).Maximum
   if($after+1e-5 -lt $a.minimum -or [Math]::Abs($after-$a.factor*$a.unscaled) -gt 1e-5*(1+$after)){throw "ETABS no confirmó el ajuste de $($item.name)."}
   $a.final=$after
   $a.participation=@(Read-NecShiftParticipation $sap $item.modal $plan.t0)
   $a
  })
  $codeReport.gravity=@(Read-NecGravity $sap @($cases.initial))
 }
 Add-Content -LiteralPath $progress -Value 'Casos espectrales con Ax terminados.'
 foreach($suffix in 'XPOS','XNEG','YPOS','YNEG'){
  $masses=Read-ImportedSemiMass $sap "AX_$suffix" $groups
  foreach($row in $targets|Where-Object suffix -EQ $suffix){
   $key=$row.key
   $row.actual=Confirm-ImportedShift $center[$key] $masses[$key] $row.axis $row.expected "Ax $key $suffix"
   $row.mass=$masses[$key].mass
   $row.meshMass=$masses[$key].meshMass
   $row.meshNodes=$masses[$key].meshCount
  }
 }
 Add-Content -LiteralPath $progress -Value 'Traslados amplificados por piso y diafragma verificados.'
 $directional=@(Read-NecDirectionalDrifts $sap 'AX_')
 Add-Content -LiteralPath $progress -Value 'Derivas SRSS de ETABS leídas.'
 $result=[ordered]@{targets=$targets.ToArray();directional=$directional}
 if($steelSetup){
  $check=Read-NexoSteelCheck $sap $steelSetup $steelSetup.combinations
  $check.analysis='horizontal_spectra_with_p_delta'
  $check.seismic=[ordered]@{weight=$codeReport.weight;basal=$codeReport.basal;gravity=$codeReport.gravity}
  if($verticalCase){
   $verticalOutput=@(Read-NexoSpectralOutputs $sap @($verticalCase))[0]
   $verticalReaction=($verticalOutput.base|ForEach-Object {[Math]::Abs($_.values[2])}|Measure-Object -Maximum).Maximum
   if(!$verticalReaction -or ![double]::IsFinite($verticalReaction)){throw 'La reacción espectral vertical es nula o inválida.'}
   $verticalMass=Read-NecShiftParticipation $sap $verticalCase.modal $plan.t0 -Vertical
   $check.analysis='three_component_spectra_with_p_delta'
   $check.seismic.vertical=[ordered]@{name=$verticalCase.name;direction='U3';elasticSpectrumFactor=2/3;combinationFactor=1;
    scale=$verticalCase.scale;modal=$verticalCase.modal;initial=$verticalCase.initial;modes=$verticalMass.modes;massZ=$verticalMass.massZ;baseReaction=$verticalReaction}
  }
  Check ($sap.File.Save($file)) SaveSteelSeismicCheck
  $check | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath (Join-Path $dir 'steel-results.json') -Encoding utf8
 }elseif($Nec){
  $codeReport.stability=@(Invoke-SemirigidStability $sap $file $design $plan $codeReport.weight $capture.points $groups)
  $result.nec=$codeReport
 }
 return $result
}

if($Nec -and !$Steel){
 Copy-Item -LiteralPath $source -Destination $reference
 if($active -ine $source){Check ($sap.File.OpenFile($reference)) OpenNecImportedReference}
 else{Check ($sap.File.Save($reference)) SaveNecImportedReference}
 $native=Invoke-ImportedAx $sap $reference
 $native|ConvertTo-Json -Depth 10|Set-Content -LiteralPath (Join-Path $dir 'native-results.json') -Encoding utf8
}elseif(!$Editable){
 Copy-Item -LiteralPath $source -Destination $reference
 Check ($sap.File.Save($reference)) SaveImportedReferenceCopy
 if($sap.GetModelIsLocked()){Check ($sap.SetModelIsLocked($false)) UnlockImportedReference}
 Check ($sap.File.ExportFile($exchange,[ETABSv1.eFileTypeIO]::TextFile)) ExportImportedReference
 $native=Invoke-ImportedAx $sap $reference
 $native|ConvertTo-Json -Depth 8|Set-Content -LiteralPath (Join-Path $dir 'native-results.json') -Encoding utf8
}
Check ($sap.InitializeNewModel([ETABSv1.eUnits]::kN_m_C)) InitializeImportedRoundTrip
Check ($sap.File.ImportFile($exchange,[ETABSv1.eFileTypeIO]::TextFile,0)) RebuildImportedRoundTrip
$steelSetup=$null
$direct=$null
if($Editable){
 Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) EditableFrameUnits
 . (Join-Path $PSScriptRoot 'rebuild-frames.ps1')
 $rows=Get-Content -LiteralPath (Join-Path $dir 'frames.json') -Raw|ConvertFrom-Json
 $readback=@(Restore-NexoFrameAssignments $sap $rows)
 $readback|ConvertTo-Json -Depth 8|Set-Content -LiteralPath (Join-Path $dir 'frame-readback.json') -Encoding utf8
 if($Steel){
  . (Join-Path $PSScriptRoot 'steel-member-checks.ps1')
  $steelSetup=Initialize-NexoSteelCheck $sap $rows
 }
}
Check ($sap.File.Save($rebuilt)) SaveImportedRoundTrip
if($DirectStability){
 . (Join-Path $PSScriptRoot 'steel-direct-stability.ps1')
 . (Join-Path $PSScriptRoot 'steel-direct-seismic.ps1')
 $weight=Get-NexoDirectTributaryWeight $sap $steelSetup $rebuilt
 $stiffness=Set-NexoDirectStiffness $sap $steelSetup
 Set-NexoDirectMesh $sap $steelSetup
 $direct=Add-NexoDirectGravityCases $sap $weight
 $direct.stiffness=$stiffness
}
$nexo=Invoke-ImportedAx $sap $rebuilt $steelSetup $direct
$nexo|ConvertTo-Json -Depth 8|Set-Content -LiteralPath (Join-Path $dir 'rebuilt-results.json') -Encoding utf8
