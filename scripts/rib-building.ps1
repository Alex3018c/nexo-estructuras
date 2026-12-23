param([ValidateSet('ETABS','SAFE')][string]$Engine,[string]$InputPath,[string]$Exe)
$ErrorActionPreference='Stop'
function Check($code,$label){if($code -ne 0){throw "$label ($code)"}}
if(Get-Process $Engine -ErrorAction Ignore){throw "$Engine ocupado. Guarda y cierra primero."}
$dir=Split-Path (Resolve-Path $InputPath).Path
$cases=Get-Content $InputPath -Raw|ConvertFrom-Json
$lib=$Engine+'v1'
Add-Type -Path (Join-Path (Split-Path $Exe) "$lib.dll")
if($Engine -eq 'ETABS'){
 $api=([ETABSv1.cHelper][ETABSv1.Helper]::new()).CreateObject($Exe)
 $units=[ETABSv1.eUnits]::kN_m_C
 $ext='edb'
}else{
 $api=([SAFEv1.cHelper][SAFEv1.Helper]::new()).CreateObject($Exe)
 $units=[SAFEv1.eUnits]::kN_m_C
 $ext='fdb'
}
$owned=$false
try{
 Check ($api.ApplicationStart()) Start
 $sap=$api.SapModel
 if($sap.GetModelFilename($true) -notin @('', '(Untitled)',$null)){throw 'Modelo ocupado'}
 $owned=$true
 $v='';$nv=0.0;Check ($sap.GetVersion([ref]$v,[ref]$nv)) Version
 if($v -ne '23.3.2'){throw "Versión sin contraste de rigidez de vigas $v"}
 $idx=0
 foreach($p in $cases){
  $idx++
  $file=Join-Path $dir "$Engine-$idx.$ext"
  if(Test-Path $file){throw 'Carpeta ocupada'}
  Check ($sap.InitializeNewModel($units)) Init
  Check ($sap.File.NewBlank()) Blank
  $levels=@($p.nodes.z|Sort-Object -Unique)
  [string[]]$sn=@();[double[]]$sh=@();[bool[]]$ma=@();[string[]]$sim=@();[bool[]]$sp=@();[double[]]$zh=@();[int[]]$co=@()
  for($j=1;$j -lt $levels.Count;$j++){
   $sn+="P$j";$sh+=($levels[$j]-$levels[$j-1]);$ma+=$true;$sim+='None';$sp+=$false;$zh+=0;$co+=-1
  }
  Check ($sap.Story.SetStories_2($levels[0],$sn.Count,[ref]$sn,[ref]$sh,[ref]$ma,[ref]$sim,[ref]$sp,[ref]$zh,[ref]$co)) Stories
  Check ($sap.PropMaterial.SetMPIsotropic('4000Psi',$p.E*1000,0.2,.00001,0.0)) E
  Check ($sap.PropMaterial.SetOConcrete('4000Psi',$p.fc*1000,$false,1.0,1,1,.002,.003,0,0,0)) Fc
  Check ($sap.PropMaterial.SetMaterial('N420',6,-1,'','')) Rebar
  Check ($sap.PropMaterial.SetMPIsotropic('N420',200000000,.3,.000012,0)) Es
  Check ($sap.PropMaterial.SetORebar('N420',420000,630000,420000,630000,1,1,.01,.1,$false,0)) Fy
  $beams=@{}
  foreach($f in $p.frames){if($p.nodes[$f.a].z -eq $p.nodes[$f.b].z){$beams[$f.s]=1}}
  foreach($s in $p.sections){
   if($s.t){
    Check ($sap.PropFrame.SetTee($s.id,'4000Psi',$s.h,$s.f,$s.t,$s.b,-1,'','')) Tee
    Check ($sap.PropFrame.SetRebarBeam($s.id,'N420','N420',$s.ct,$s.cb,0,0,0,0)) Cover
   }else{Check ($sap.PropFrame.SetRectangle($s.id,'4000Psi',$s.h,$s.b,-1,'','')) Rect
    if($beams[$s.id]){Check ($sap.PropFrame.SetRebarBeam($s.id,'N420','N420',.05,.05,0,0,0,0)) Beam}
   }
  }
  foreach($c in $p.cases){
   Check ($sap.LoadPatterns.Add($c.id,8,0,$true)) Pattern
   if($c.strength){
    Check ($sap.RespCombo.Add("U"+$c.id,0)) Combo
    $kind=if($Engine -eq 'ETABS'){[ETABSv1.eCNameType]0}else{[SAFEv1.eCNameType]0}
    Check ($sap.RespCombo.SetCaseList("U"+$c.id,[ref]$kind,$c.id,1)) Factor
   }
  }
  $pts=@{};$frames=@{};$i=0
  foreach($f in $p.frames){
   $a=$p.nodes[$f.a];$b=$p.nodes[$f.b];$name=''
   Check ($sap.FrameObj.AddByCoord($a.x,$a.y,$a.z,$b.x,$b.y,$b.z,[ref]$name,$f.s,"F$i",'Global')) Frame
   # SAFE aplica 0,1 J internamente a vigas. Se contrasta la sección bruta en los dos motores.
   if($Engine -eq 'SAFE' -and $a.z -eq $b.z){
    [double[]]$mods=@(1,1,1,10,1,1,1,1)
    Check ($sap.FrameObj.SetModifiers($name,[ref]$mods,0)) BeamJ
   }
   [double[]]$off1=@(0,0,0);[double[]]$off2=@(0,0,0)
   Check ($sap.FrameObj.SetInsertionPoint_1($name,10,$false,$false,$false,[ref]$off1,[ref]$off2,'Global',0)) Centroid
   Check ($sap.FrameObj.SetEndLengthOffset($name,$false,0,0,0,0)) Offset
   $start='';$end=''
   Check ($sap.FrameObj.GetPoints($name,[ref]$start,[ref]$end)) Points
   foreach($j in $f.a,$f.b){
    $pt=if($j -eq $f.a){$start}else{$end}
    if($pts[[int]$j] -and $pts[[int]$j] -ne $pt){throw 'Nudo discontinuo'}
    $pts[[int]$j]=$pt
   }
   if($f.rib){$frames[$name]=$i}
   $i++
  }
  $ds=@{}
  for($i=0;$i -lt $p.nodes.Count;$i++){
   $n=$p.nodes[$i];$pt=$pts[$i];if(!$pt){throw "Nudo ausente $i"}
   [bool[]]$fix=@(($n.support -eq 'fixed'))*6
   Check ($sap.PointObj.SetRestraint($pt,[ref]$fix,0)) Fix
   if($n.d){
    if(!$ds[$n.d]){Check ($sap.Diaphragm.SetDiaphragm($n.d,$false)) Dia;$ds[$n.d]=1}
    Check ($sap.PointObj.SetDiaphragm($pt,3,$n.d)) "Assign $pt $i $($n.d)"
   }
   for($j=0;$j -lt $p.cases.Count;$j++){
    if(!$n.load[$j]){continue}
    [double[]]$forces=@(0,0,(-$n.load[$j]),0,0,0)
    Check ($sap.PointObj.SetLoadForce($pt,$p.cases[$j].id,[ref]$forces,$true,'Global',0)) Force
   }
  }
  Check ($sap.Analyze.SetRunCaseFlag('',$false,$true)) Disable
  foreach($c in $p.cases){Check ($sap.Analyze.SetRunCaseFlag($c.id,$true,$false)) Run}
  Check ($sap.DesignConcrete.SetCode('ACI 318-19')) Code
  foreach($c in $p.cases){if($c.strength){Check ($sap.DesignConcrete.SetComboStrength("U"+$c.id,$true)) Strength}}
  if($Engine -eq 'SAFE'){
   $ver=0;$count=0;[string[]]$fields=@();[string[]]$values=@()
   Check ($sap.DatabaseTables.GetTableForEditingArray('Concrete Design Preferences - ACI 318-19','All',[ref]$ver,[ref]$fields,[ref]$count,[ref]$values)) Pref
   $pref=@{CoverTopBm='0.03';CoverBotBm='0.03';BarSizeFlex='12';BarSizeShr='10'}
   foreach($k in $pref.Keys){
    $ix=[array]::IndexOf($fields,$k);if($ix -lt 0){throw $k}
    $values[$ix]=$pref[$k]
   }
   Check ($sap.DatabaseTables.SetTableForEditingArray('Concrete Design Preferences - ACI 318-19',[ref]$ver,[ref]$fields,$count,[ref]$values)) SetPrefs
   $fatal=0;$err=0;$warn=0;$info=0;$msg=''
   Check ($sap.DatabaseTables.ApplyEditedTables($true,[ref]$fatal,[ref]$err,[ref]$warn,[ref]$info,[ref]$msg)) Apply
   if($fatal -or $err -or $warn){throw $msg}
  }
  Check ($sap.File.Save($file)) Save
  Check ($sap.Analyze.RunAnalysis()) Analyze
  Check ($sap.Results.Setup.DeselectAllCasesAndCombosForOutput()) Clear
  foreach($c in $p.cases){Check ($sap.Results.Setup.SetCaseSelectedForOutput($c.id,$true)) Output}
  $num=0;[string[]]$lc=@();[string[]]$st=@();[double[]]$sn=@();[double[]]$fx=@();[double[]]$fy=@();[double[]]$fz=@();[double[]]$mx=@();[double[]]$my=@();[double[]]$mz=@();$gx=0.0;$gy=0.0;$gz=0.0
  Check ($sap.Results.BaseReact([ref]$num,[ref]$lc,[ref]$st,[ref]$sn,[ref]$fx,[ref]$fy,[ref]$fz,[ref]$mx,[ref]$my,[ref]$mz,[ref]$gx,[ref]$gy,[ref]$gz)) Base
  $base=@{}
  for($k=0;$k -lt $num;$k++){$base[$lc[$k]]=$fz[$k]}
  $out=@{}
  foreach($name in $frames.Keys){
   $num=0;[string[]]$obj=@();[double[]]$os=@();[string[]]$elm=@();[double[]]$es=@();[string[]]$lc=@();[string[]]$st=@();[double[]]$sn=@();[double[]]$ax=@();[double[]]$v2=@();[double[]]$v3=@();[double[]]$tor=@();[double[]]$m2=@();[double[]]$m3=@()
   Check ($sap.Results.FrameForce($name,0,[ref]$num,[ref]$obj,[ref]$os,[ref]$elm,[ref]$es,[ref]$lc,[ref]$st,[ref]$sn,[ref]$ax,[ref]$v2,[ref]$v3,[ref]$tor,[ref]$m2,[ref]$m3)) Results
   if($num -lt 2){throw "Faltan estaciones $name"}

   $rows=@{}
   for($k=0;$k -lt $num;$k++){
    $id=$lc[$k]
    if(!$rows[$id]){$rows[$id]=@($m3[$k],$m3[$k],$v2[$k],$os[$k],$os[$k],$tor[$k])}
    $row=$rows[$id];if([math]::Abs($tor[$k]) -gt [math]::Abs($row[5])){$row[5]=$tor[$k]}
    if($os[$k] -lt $row[3]){$row[0]=$m3[$k];$row[3]=$os[$k]}
    if($os[$k] -gt $row[4]){$row[1]=$m3[$k];$row[4]=$os[$k]}
   }
   if($rows.Count -ne $p.cases.Count){throw "Casos incompletos $name"}
   $out[[string]$frames[$name]]=$rows
  }
  $result=@{engine=$Engine;version=$v;beamJ=$(if($Engine -eq "SAFE"){10}else{1});model=$p.modelHash;input=(Get-FileHash $InputPath).Hash;base=$base;forces=$out;steel=@{}}
  $result|ConvertTo-Json -Depth 9 -Compress|Set-Content "$file.json"
  Write-Output "Analizado $file"
  try{
   Check ($sap.DesignConcrete.StartDesign()) Design
   foreach($name in $frames.Keys){
    $num=0;[string[]]$obj=@();[double[]]$loc=@();[string[]]$tc=@();[double[]]$ta=@();[string[]]$bc=@();[double[]]$ba=@();[string[]]$vc=@();[double[]]$va=@();[string[]]$lc=@();[double[]]$la=@();[string[]]$tt=@();[double[]]$at=@();[string[]]$er=@();[string[]]$wa=@()
    Check ($sap.DesignConcrete.GetSummaryResultsBeam($name,[ref]$num,[ref]$obj,[ref]$loc,[ref]$tc,[ref]$ta,[ref]$bc,[ref]$ba,[ref]$vc,[ref]$va,[ref]$lc,[ref]$la,[ref]$tt,[ref]$at,[ref]$er,[ref]$wa,0)) Steel
    if(!$num){throw "Sin armado $name"}
    $result.steel[[string]$frames[$name]]=@{top=($ta|Measure-Object -Maximum).Maximum*1e6;bottom=($ba|Measure-Object -Maximum).Maximum*1e6;errors=($er|Select-Object -Unique);warnings=($wa|Select-Object -Unique);combos=(($tc+$bc)|Select-Object -Unique)}
   }
  }catch{$result.problem=$_.Exception.Message;Write-Warning $result.problem}
  $result|ConvertTo-Json -Depth 9 -Compress|Set-Content "$file.json"
  Write-Output "Armado $($result.steel.Count)"
 }
}finally{if($owned){$api.ApplicationExit($false)}}