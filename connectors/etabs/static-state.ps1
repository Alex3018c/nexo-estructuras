# Lectura limitada al formato inglés de LOG de ETABS 23.3.2.
# Este control de rigidez tangente no sustituye pandeo, capacidad ni revisión de modelación.
function Read-BasicStability([string]$Text,[string[]]$Cases){
 $blocks=[regex]::Matches($Text,'(?ms)^\s*CASE:\s*(\S+)[^\r\n]*\r?\n(.*?)(?=^\s*CASE:|\z)');$rows=[Collections.Generic.List[object]]::new()
 foreach($name in $Cases){$selected=@($blocks | Where-Object {$_.Groups[1].Value -ceq $name});if($selected.Count -ne 1){throw "Falta bloque de estabilidad unívoco para $name"};$matches=[regex]::Matches($selected[0].Groups[2].Value,'NUMBER FOUND AT FINAL CONVERGED STATE\s*=\s*(\d+)');if($matches.Count -ne 1){throw "No se encontró control de rigidez tangente final para $name"};$count=[int]$matches[0].Groups[1].Value;$rows.Add([pscustomobject]@{case=$name;negativeStiffnessEigenvalues=$count;status=$(if($count -eq 0){'no_negative_eigenvalues_reported'}else{'negative_stiffness_detected'})})}
 return $rows.ToArray()
}
function Assert-CaseFinished([string]$Name,[string[]]$Names,[int[]]$Statuses){
 $indices=@(for($i=0;$i -lt $Names.Count;$i++){if($Names[$i] -ceq $Name){$i}})
 if($indices.Count -ne 1 -or $Statuses[$indices[0]] -ne 4){throw "Caso sin terminar: $Name. No se acepta un estado parcial."}
}
function Assert-FinalOutput([bool]$PDelta,[string]$StepType,[double]$StepNumber){
 if($StepType -in @('Max','Min') -or ($PDelta -and ($StepType -cne 'Single Value' -or $StepNumber -ne 0))){throw 'Se requiere un único estado final; no se aceptan envolventes ni pasos intermedios.'}
}
function Get-FrameGeometricMoment([double[]]$Start,[double[]]$End,[double[]]$StartDisplacement,[double[]]$EndDisplacement,[double]$AxialMean){
 foreach($vector in @($Start,$End,$StartDisplacement,$EndDisplacement)){if($vector.Count -ne 3){throw 'Vector geométrico incompleto.'};foreach($value in $vector){if([double]::IsNaN($value) -or [double]::IsInfinity($value)){throw 'Vector geométrico no finito.'}}}
 $dx=$End[0]-$Start[0];$dy=$End[1]-$Start[1];$dz=$End[2]-$Start[2];$length=[Math]::Sqrt($dx*$dx+$dy*$dy+$dz*$dz);if($length -lt 1e-9 -or [double]::IsNaN($AxialMean) -or [double]::IsInfinity($AxialMean)){throw 'Barra o axial inválidos.'}
 $ux=$EndDisplacement[0]-$StartDisplacement[0];$uy=$EndDisplacement[1]-$StartDisplacement[1];$uz=$EndDisplacement[2]-$StartDisplacement[2]
 return [double[]]@(($AxialMean*($uy*$dz-$uz*$dy)/$length),($AxialMean*($uz*$dx-$ux*$dz)/$length),($AxialMean*($ux*$dy-$uy*$dx)/$length))
}
