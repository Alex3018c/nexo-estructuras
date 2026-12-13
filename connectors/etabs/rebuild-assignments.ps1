function Get-RebuildMassRows($sap){
 $version=0;[string[]]$fields=@();$count=0;[string[]]$data=@()
 Check ($sap.DatabaseTables.GetTableForEditingArray('Mass Source Definition','',[ref]$version,[ref]$fields,[ref]$count,[ref]$data)) ReadMassSources
 $nameIndex=[Array]::IndexOf($fields,'Name')
 if($nameIndex -lt 0 -or $fields.Count*$count -ne $data.Count){throw 'Tabla de fuentes de masa incompleta.'}
 $names=@(for($i=0;$i -lt $count;$i++){$data[$i*$fields.Length+$nameIndex]})
 [pscustomobject]@{version=$version;fields=$fields;data=$data;count=$count;nameIndex=$nameIndex;names=$names}
}
function Restore-RebuildMassSources($sap,$expected){
 if(!$expected.Count){return @()}
 $rows=Get-RebuildMassRows $sap
 try{
  $missing=@($expected|Where-Object {$_ -cnotin $rows.names})
  if($missing.Count){throw "ETABS omitió fuentes de masa del .estruct: $($missing -join ', ')."}
  $extra=@($rows.names|Where-Object {$_ -cnotin $expected}|Sort-Object -Unique)
  if(!$extra.Count){return @()}
  if($extra.Count -ne 1 -or $extra[0] -cne 'MsSrc1'){throw "Fuentes inesperadas en la reconstrucción: $($extra -join ', ')."}
  $keep=[Collections.Generic.List[string]]::new();$count=0
  for($i=0;$i -lt $rows.count;$i++){
   $start=$i*$rows.fields.Length
   if($rows.data[$start+$rows.nameIndex] -ceq 'MsSrc1'){continue}
   for($j=0;$j -lt $rows.fields.Length;$j++){$keep.Add($rows.data[$start+$j])}
   $count++
  }
  $version=$rows.version;[string[]]$fields=$rows.fields;[string[]]$data=$keep.ToArray()
  Check ($sap.DatabaseTables.SetTableForEditingArray('Mass Source Definition',[ref]$version,[ref]$fields,$count,[ref]$data)) WriteMassSources
  $fatal=$errors=$warnings=$information=0;$log=''
  Check ($sap.DatabaseTables.ApplyEditedTables($true,[ref]$fatal,[ref]$errors,[ref]$warnings,[ref]$information,[ref]$log)) ApplyMassSources
  if($fatal -or $errors){throw 'ETABS rechazó la restauración de fuentes de masa.'}
 }finally{$null=$sap.DatabaseTables.CancelTableEditing()}
 $actual=Get-RebuildMassRows $sap
 try{
  if(@($actual.names|Where-Object {$_ -cnotin $expected}).Count -or @($expected|Where-Object {$_ -cnotin $actual.names}).Count){throw 'ETABS mantuvo fuentes de masa diferentes del .estruct.'}
 }finally{$null=$sap.DatabaseTables.CancelTableEditing()}
 return $extra
}
function Restore-RebuildAssignments($sap,$settings){
 $removed=@(Restore-RebuildMassSources $sap $settings.massSources)
 $restored=[Collections.Generic.List[object]]::new()
 foreach($item in $settings.pointDiaphragms){
  $point=''
  Check ($sap.PointObj.GetNameFromLabel($item.label,$item.story,[ref]$point)) "FindPoint $($item.label)/$($item.story)"
  if(!$point){throw 'No se pudo identificar el nodo con diafragma explícito.'}
  $expected=if($item.diaphragm -in @('None','DISCONNECTED')){[ETABSv1.eDiaphragmOption]::Disconnect}else{[ETABSv1.eDiaphragmOption]::DefinedDiaphragm}
  $mode=[ETABSv1.eDiaphragmOption]::Disconnect;$value=''
  Check ($sap.PointObj.GetDiaphragm($point,[ref]$mode,[ref]$value)) ReadPointDiaphragm
  if($mode -eq $expected -and ($expected -eq [ETABSv1.eDiaphragmOption]::Disconnect -or $value.Trim() -ceq $item.diaphragm.Trim())){continue}
  $target=if($expected -eq [ETABSv1.eDiaphragmOption]::Disconnect){''}else{$item.diaphragm}
  Check ($sap.PointObj.SetDiaphragm($point,$expected,$target)) "RestorePointDiaphragm $($item.label)/$($item.story): $($item.diaphragm)"
  Check ($sap.PointObj.GetDiaphragm($point,[ref]$mode,[ref]$value)) VerifyPointDiaphragm
  if($mode -ne $expected -or $expected -eq [ETABSv1.eDiaphragmOption]::DefinedDiaphragm -and $value.Trim() -cne $item.diaphragm.Trim()){throw 'ETABS no conservó el diafragma restaurado.'}
  $restored.Add($item)
 }
 $massCorrections=@(Restore-RebuildDensity $sap $settings)
 [ordered]@{removedMassSources=$removed;restoredPointDiaphragms=$restored.ToArray();massCorrections=$massCorrections}
}
function Restore-RebuildDensity($sap,$settings){
 $units=$sap.GetPresentUnits()
 try{
  Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) DensityUnits
  foreach($family in @('frameSections','areaSections')){
   if(!$settings.PSObject.Properties[$family]){continue}
   $properties=if($family -eq 'frameSections'){$sap.PropFrame}else{$sap.PropArea}
   # ETABS almacena consecutivamente el modificador de masa y el de peso propio.
   $massIndex=if($family -eq 'frameSections'){6}else{8}
   foreach($section in $settings.$family){
    $weight=$mass=0.0
    Check ($sap.PropMaterial.GetWeightAndMass($section.id,[ref]$weight,[ref]$mass,0.0)) ReadSectionDensity
    # El E2K redondea las propiedades. Conserva el valor importado dentro de esa precisión.
    if([Math]::Abs($weight-$section.weight) -gt 1e-7*(1+[Math]::Abs($section.weight))){throw "Peso por volumen distinto en $($section.id): esperado $($section.weight), leído $weight."}
    if([Math]::Abs($mass-$section.mass) -le 1e-7*(1+[Math]::Abs($section.mass))){continue}
    if($mass -le 0 -or $section.mass -le 0){throw "No se puede preservar la masa de $($section.name)."}
    if($family -eq 'areaSections' -and $section.type -eq 'Filled'){throw 'El deck compuesto necesita una comprobación independiente de ambas masas.'}
    [double[]]$factors=@()
    Check ($properties.GetModifiers($section.name,[ref]$factors)) ReadMassModifier
    if($factors.Count -le $massIndex+1){throw 'Factores de sección incompletos.'}
    # Conserva la masa efectiva original sin cambiar el peso importado ni su modificador.
    $factors[$massIndex]*=$section.mass/$mass
    Check ($properties.SetModifiers($section.name,[ref]$factors)) ApplyMassModifier
    [double[]]$back=@()
    Check ($properties.GetModifiers($section.name,[ref]$back)) VerifyMassModifier
    if($back.Count -ne $factors.Count){throw 'ETABS devolvió factores incompletos.'}
    for($i=0;$i -lt $back.Count;$i++){if([Math]::Abs($back[$i]-$factors[$i]) -gt 1e-12*(1+[Math]::Abs($factors[$i]))){throw 'ETABS no conservó los factores de masa y peso.'}}
    [ordered]@{family=$family;section=$section.name;material=$section.id;weight=$weight;massImported=$mass;massSource=$section.mass;factor=$factors[$massIndex];weightFactor=$factors[$massIndex+1]}
   }
  }
 }finally{Check ($sap.SetPresentUnits($units)) RestoreDensityUnits}
}
