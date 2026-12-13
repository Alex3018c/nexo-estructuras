function Read-NecStoryTable($sap,[string]$table,$cases,$columns){
 $v=$n=0;[string[]]$requested=@();[string[]]$fields=@();[string[]]$data=@()
 Check ($sap.DatabaseTables.GetTableForDisplayArray($table,[ref]$requested,'',[ref]$v,[ref]$fields,[ref]$n,[ref]$data)) "Read $table"
 if($fields.Length*$n -ne $data.Length){throw "Filas de piso incompletas en $table."}
 $index=@{}
 foreach($key in @('Story','OutputCase','StepType','Direction')+$columns){
  $index[$key]=[Array]::IndexOf($fields,$key)
  if($index[$key] -lt 0){throw "Columna $key ausente en $table."}
 }
 $directions=@{}
 foreach($case in $cases){$directions[$case.name]=if($null -ne $case.axis){('X','Y')[$case.axis]}else{''}}
 $numberFormat=[Globalization.CultureInfo]::InvariantCulture
 for($i=0;$i -lt $n;$i++){
  $start=$i*$fields.Length;$case=$data[$start+$index.OutputCase];$direction=$data[$start+$index.Direction]
  if(!$directions.ContainsKey($case) -or ($directions[$case] -and $direction -cne $directions[$case]) -or $data[$start+$index.StepType] -cne 'Max'){continue}
  $values=@(foreach($key in $columns){
   $value=0.0;$cell=$data[$start+$index[$key]]
   if(![double]::TryParse($cell,[Globalization.NumberStyles]::Float,$numberFormat,[ref]$value) -or ![double]::IsFinite($value) -or $value -lt 0){throw "Valor de piso inválido en $table para $case."}
   $value
  })
  [ordered]@{story=$data[$start+$index.Story];case=$case;axis=$direction;values=$values}
 }
}

function Get-NecDirectionalCombinations([string]$stage=''){
 foreach($x in 'POS','NEG'){foreach($y in 'POS','NEG'){
  [ordered]@{name="NEXO_${stage}SRSS_X${x}_Y${y}";axis=$null;members=@("NEXO_SPECTRAL_${stage}X$x","NEXO_SPECTRAL_${stage}Y$y")}
 }}
}

function Add-NecDirectionalCombinations($sap,[string]$stage=''){
 $combos=$sap.RespCombo
 foreach($combo in (Get-NecDirectionalCombinations $stage)){
  Check ($combos.Add($combo.name,3)) CreateNecSRSS
  foreach($member in $combo.members){
   $type=[ETABSv1.eCNameType]::LoadCase
   Check ($combos.SetCaseList($combo.name,[ref]$type,$member,1.0)) SetNecSRSS
  }
  $count=$kind=0;[ETABSv1.eCNameType[]]$types=@();[string[]]$names=@();[double[]]$scales=@()
  Check ($combos.GetTypeCombo($combo.name,[ref]$kind)) ReadNecSRSS
  Check ($combos.GetCaseList($combo.name,[ref]$count,[ref]$types,[ref]$names,[ref]$scales)) ReadNecSRSSCases
  if($count -ne 2 -or $kind -ne 3 -or @($combo.members | Where-Object {$_ -cnotin $names}).Count -or @($scales | Where-Object {$_ -ne 1}).Count){throw "Combinación SRSS inválida: $($combo.name)."}
 }
}

function Read-NecStoryReview($sap,$cases){
 [string[]]$names=@($cases | ForEach-Object {$_.name})
 [string[]]$empty=@()
 Check ($sap.DatabaseTables.SetLoadCasesSelectedForDisplay([ref]$names)) SelectStoryCases
 Check ($sap.DatabaseTables.SetLoadCombinationsSelectedForDisplay([ref]$empty)) ClearStoryCombos
 $review=[ordered]@{
  displacements=@(Read-NecStoryTable $sap 'Story Max Over Avg Displacements' $cases @('Maximum','Average'))
  drifts=@(Read-NecStoryTable $sap 'Story Drifts' $cases @('Drift'))
 }
 $review.directional=@(Read-NecDirectionalDrifts $sap)
 $review
}

function Read-NecDirectionalDrifts($sap,[string]$stage=''){
 $combos=@(Get-NecDirectionalCombinations $stage)
 [string[]]$empty=@()
 [string[]]$names=@($combos | ForEach-Object {$_.name})
 Check ($sap.DatabaseTables.SetLoadCasesSelectedForDisplay([ref]$empty)) ClearStoryCases
 Check ($sap.DatabaseTables.SetLoadCombinationsSelectedForDisplay([ref]$names)) SelectStoryCombos
 Read-NecStoryTable $sap 'Story Drifts' $combos @('Drift')
}
