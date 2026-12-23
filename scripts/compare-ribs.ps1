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
 $idx=0
 foreach($p in $cases){
  $idx++
  $file=Join-Path $dir "$Engine-$idx.$ext"
  if(Test-Path $file){throw 'Usa una carpeta nueva'}
  Check ($sap.InitializeNewModel($units)) Init
  Check ($sap.File.NewBlank()) Blank
  Check ($sap.PropMaterial.SetMPIsotropic('4000Psi',$p.E*1000,0.2,.00001,0.0)) E
  Check ($sap.LoadPatterns.Add('NX',8,0.0,$true)) Pattern
  $frames=@{};$interior=@{}
  foreach($a in $p.axes){
   $s=$a.axis
   Check ($sap.PropFrame.SetTee($s,'4000Psi',$p.h,$a.flange,$p.t,$a.b,-1,'','')) Tee
   # Parrilla de Euler-Bernoulli con torsión despreciable.
   [double[]]$mods=@(1,10000,10000,.000001,1,1,1,1)
   Check ($sap.PropFrame.SetModifiers($s,[ref]$mods)) Mod
   $n=if($s -eq 'X'){$p.nx}else{$p.ny}
   $m=if($s -eq 'X'){$p.ny}else{$p.nx}
   for($i=1;$i -lt $m;$i++){
    for($k=0;$k -lt $n;$k++){
     if($s -eq 'X'){$x=$k*$p.dx;$y=$i*$p.dy;$xx=$x+$p.dx;$yy=$y}
     else{$x=$i*$p.dx;$y=$k*$p.dy;$xx=$x;$yy=$y+$p.dy}
     $name=''
     Check ($sap.FrameObj.AddByCoord($x,$y,0,$xx,$yy,0,[ref]$name,$s,"$s$i-$k",'Global')) Beam
     Check ($sap.FrameObj.SetEndLengthOffset($name,$false,0,0,0,0)) Offsets
     $frames[$name]=$s
     $start='';$end=''
     Check ($sap.FrameObj.GetPoints($name,[ref]$start,[ref]$end)) Points
     [bool[]]$fix=@($true,$true,$true,($s -eq 'X'),($s -eq 'Y'),$true)
     if($k -eq 0){Check ($sap.PointObj.SetRestraint($start,[ref]$fix,0)) StartFix}
     if($k -eq $n-1){Check ($sap.PointObj.SetRestraint($end,[ref]$fix,0)) EndFix}
     if($k -gt 0 -and $s -eq $p.axes[0].axis){
      $interior[$start]=$true
      [double[]]$forces=@(0,0,(-$p.q*$p.dx*$p.dy),0,0,0)
      Check ($sap.PointObj.SetLoadForce($start,'NX',[ref]$forces,$true,'Global',0)) Force
     }
    }
   }
  }
  # ETABS restringe por defecto los puntos del nivel Base. Liberar UZ tras crear todas las barras.
  foreach($pt in $interior.Keys){
   [bool[]]$free=@($true,$true,$false,($p.axes.Count -eq 1 -and $p.axes[0].axis -eq 'X'),($p.axes.Count -eq 1 -and $p.axes[0].axis -eq 'Y'),$true)
   Check ($sap.PointObj.SetRestraint($pt,[ref]$free,0)) Interior
  }
  Check ($sap.Analyze.SetRunCaseFlag('',$false,$true)) Disable
  Check ($sap.Analyze.SetRunCaseFlag('NX',$true,$false)) Select
  Check ($sap.File.Save($file)) Save
  Check ($sap.Analyze.RunAnalysis()) Analyze
  Check ($sap.Results.Setup.DeselectAllCasesAndCombosForOutput()) Clear
  Check ($sap.Results.Setup.SetCaseSelectedForOutput('NX',$true)) Output
  $out=@{}
  foreach($name in $frames.Keys){
   $s=$frames[$name]
   if(!$out[$s]){$out[$s]=@{moment=0.0;shear=0.0}}
   $num=0;[string[]]$obj=@();[double[]]$os=@();[string[]]$elm=@();[double[]]$es=@();[string[]]$lc=@();[string[]]$st=@();[double[]]$sn=@();[double[]]$ax=@();[double[]]$v2=@();[double[]]$v3=@();[double[]]$tor=@();[double[]]$m2=@();[double[]]$m3=@()
   Check ($sap.Results.FrameForce($name,0,[ref]$num,[ref]$obj,[ref]$os,[ref]$elm,[ref]$es,[ref]$lc,[ref]$st,[ref]$sn,[ref]$ax,[ref]$v2,[ref]$v3,[ref]$tor,[ref]$m2,[ref]$m3)) Results
   if($num -lt 2){throw "Faltan estaciones $name"}
   for($k=0;$k -lt $num;$k++){
    if($lc[$k] -ne 'NX'){throw 'Caso incorrecto'}
    $out[$s].moment=[math]::Max($out[$s].moment,[math]::Abs($m3[$k]))
    $out[$s].shear=[math]::Max($out[$s].shear,[math]::Abs($v2[$k]))
   }
  }
  foreach($a in $p.axes){if(!($out[$a.axis].moment -gt 0 -and $out[$a.axis].shear -gt 0)){throw 'Esfuerzos nulos o ausentes'}}
  $result=@{engine=$Engine;version=$v;id=$p.id;input=(Get-FileHash $InputPath).Hash;axes=$out}
  $result|ConvertTo-Json -Depth 6|Set-Content "$file.json"
  $result|ConvertTo-Json -Depth 6 -Compress
 }
}finally{if($owned){$api.ApplicationExit($false)}}
