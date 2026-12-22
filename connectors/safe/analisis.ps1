. (Join-Path $PSScriptRoot 'franjas.ps1')
. (Join-Path $PSScriptRoot 'perimetros.ps1')
# Análisis lineal. Solo Uz, Rx y Ry para el modelo de flexión vertical.
function Set-ServiceAnalysis {
 $db=$sap.DatabaseTables
 if($soil.PSObject.Properties['design']){Set-FootingDesign}
 $key='Analysis Options - Automatic Mesh Settings for Floors'
 $ver=0;$n=0;[string[]]$fields=@();[string[]]$vals=@()
 Assert-SafeCode ($db.GetTableForEditingArray($key,'All',[ref]$ver,[ref]$fields,[ref]$n,[ref]$vals)) 'Malla de zapatas'
 if($n -ne 1 -or 'MaxMeshSize' -notin $fields){throw 'Malla incompatible.'}
 if($soil.PSObject.Properties['design']){
  foreach($k in 'MeshOpt','Localized','MergeJoints'){
   $j=[array]::IndexOf($fields,$k);if($j -lt 0){throw "Malla incompatible $k"}
   $vals[$j]=if($k -eq 'MeshOpt'){'Rectangular'}else{'Yes'}
  }
 }
 $vals[[array]::IndexOf($fields,'MaxMeshSize')]=([double]$soil.mesh).ToString([Globalization.CultureInfo]::InvariantCulture)
 Assert-SafeCode ($db.SetTableForEditingArray($key,[ref]$ver,[ref]$fields,$n,[ref]$vals)) 'Malla de zapatas'
 $fatal=0;$err=0;$warn=0;$info=0;$msg=''
 Assert-SafeCode ($db.ApplyEditedTables($true,[ref]$fatal,[ref]$err,[ref]$warn,[ref]$info,[ref]$msg)) 'Malla de zapatas'
 if($fatal -or $err -or $warn){throw "Error de mallado $msg"}
 if($soil.PSObject.Properties['localMesh']){
  $values=@(foreach($item in $soil.localMesh){
   $f=@($footings | Where-Object base -CEQ $item.base)
   if($f.Count -ne 1 -or $item.divisions -lt 2 -or $item.divisions%2){throw 'Refinamiento local incompatible.'}
   $f[0].area;'Mesh N1 x N2';[string]$item.divisions;[string]$item.divisions;'No'
  })
  Set-DesignTable 'Area Assignments - Floor Auto Mesh Options' 'UniqueName MeshOption N1 N2 Restraints' $values
  Save-SafeTableChanges
 }
 [bool[]]$dof=@($false,$false,$true,$true,$true,$false)
 Assert-SafeCode ($sap.Analyze.SetActiveDOF([ref]$dof)) 'Grados de libertad verticales'
 Assert-SafeCode ($sap.Analyze.SetRunCaseFlag('', $false,$true)) 'Limpiar selección'
 foreach($c in $transfer.combinations){
  if($c.weightFactor -gt 0){
   Assert-SafeCode ($sap.Analyze.SetRunCaseFlag($c.pattern,$true,$false)) "Activar $($c.id)"
  }
 }
}
function Read-AnalysisTable([string]$key){
 [string[]]$fields=@();[string[]]$inc=@();[string[]]$v=@();$version=0;$m=0
 Assert-SafeCode ($sap.DatabaseTables.GetTableForDisplayArray($key,[ref]$fields,'All',[ref]$version,[ref]$inc,[ref]$m,[ref]$v)) $key
 if(!$m -or $v.Length -ne $inc.Length*$m){throw "Tabla incompleta de SAFE · $key"}
 @{fields=$inc;values=$v;count=$m}
}
function Invoke-ServiceAnalysis {
 [bool[]]$dof=@()
 Assert-SafeCode ($sap.Analyze.GetActiveDOF([ref]$dof)) 'Verificar grados de libertad'
 if(($dof -join ',') -ne 'False,False,True,True,True,False'){throw "Grados de libertad distintos $dof"}
 Assert-SafeCode ($sap.Analyze.RunAnalysis()) 'Analizar zapatas'
 $n=0;[string[]]$names=@();[int[]]$states=@()
 Assert-SafeCode ($sap.Analyze.GetCaseStatus([ref]$n,[ref]$names,[ref]$states)) 'Estado del análisis'
 foreach($c in $transfer.combinations){
  if($c.weightFactor -le 0){continue}
  $i=[array]::IndexOf($names,[string]$c.pattern)
  if($i -lt 0 -or $states[$i] -ne 4){throw "Análisis incompleto en $($c.id)."}
 }
 Assert-SafeCode ($sap.SetPresentUnits([SAFEv1.eUnits]::kN_m_C)) 'Presiones en kPa'
 $data=@{pressure=Read-AnalysisTable 'Soil Pressures';balance=Read-AnalysisTable 'Base Reactions'
  mesh=Read-AnalysisTable 'Analysis Options - Automatic Mesh Settings for Floors'
  messages=Read-AnalysisTable 'Analysis Messages'}
 if($soil.PSObject.Properties['design']){
  if($soil.PSObject.Properties['localMesh']){$data.localMesh=Read-AnalysisTable 'Area Assignments - Floor Auto Mesh Options'}
  Read-FootingDesign
  $data.concrete=Read-AnalysisTable 'Material Properties - Concrete Data'
  $data.steel=Read-AnalysisTable 'Material Properties - Rebar Data'
 }
 Assert-SafeCode ($sap.SetPresentUnits([SAFEv1.eUnits]::kN_mm_C)) 'Desplazamientos en mm'
 $data.displacement=Read-AnalysisTable 'Joint Displacements (Including Internal Mesh Joints)'
 Assert-SafeCode ($sap.SetPresentUnits([SAFEv1.eUnits]::kN_m_C)) 'Restaurar unidades'
 if($soil.PSObject.Properties['design'] -and $soil.PSObject.Properties['checkPerimeters'] -and $soil.checkPerimeters){
  # Conservar la lectura principal si SAFE interrumpe una variante.
  $data | ConvertTo-Json -Depth 6 -Compress | Set-Content -LiteralPath (Join-Path $folder 'tablas-principales.json') -Encoding utf8NoBOM
  $data.alternatives=@(Read-PunchingAlternatives)
 }
 $data | ConvertTo-Json -Depth 6 -Compress | Set-Content -LiteralPath (Join-Path $folder 'tablas.json') -Encoding utf8NoBOM
}
