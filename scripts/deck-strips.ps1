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
 $file=Join-Path $dir "$Engine-deck.$ext"
 if(Test-Path $file){throw 'Carpeta ocupada'}
 Check ($sap.InitializeNewModel($units)) Init
 Check ($sap.File.NewBlank()) Blank
 Check ($sap.SetPresentUnits($units)) Units
 Check ($sap.LoadPatterns.Add('NX',8,0,$true)) Pattern
 $i=0;$beam=@{};$mid=@{}
 foreach($p in $cases.rows){
  $i++;$s="S$i";$mat="E$i"
  Check ($sap.PropMaterial.SetMaterial($mat,2,-1,'','')) Material
  Check ($sap.PropMaterial.SetMPIsotropic($mat,($p.E*1000),.2,.00001,0)) Modulus
  $h=[math]::Pow(12*$p.I/1e12,1.0/3)
  Check ($sap.PropFrame.SetRectangle($s,$mat,$h,1,-1,'','')) Section
  [double[]]$mods=@(1,100000,100000,1,1,1,1,1)
  Check ($sap.PropFrame.SetModifiers($s,[ref]$mods)) Euler
  $y=2*$i
  foreach($j in 0,1){
   $name='';$start='';$end=''
   Check ($sap.FrameObj.AddByCoord(($j*$p.L/2),$y,0,(($j+1)*$p.L/2),$y,0,[ref]$name,$s,"F$i-$j",'Global')) Beam
   Check ($sap.FrameObj.SetEndLengthOffset($name,$false,0,0,0,0)) Offset
   Check ($sap.FrameObj.GetPoints($name,[ref]$start,[ref]$end)) Points
   Check ($sap.FrameObj.SetLoadDistributed($name,'NX',1,6,0,1,(-$p.q),(-$p.q),'Global',$true,$true,0)) Load
   [bool[]]$support=@(($j -eq 0),$true,$true,$true,$false,$true)
   if(!$j){
    Check ($sap.PointObj.SetRestraint($start,[ref]$support,0)) Left
    $mid[$p.id]=$end;$beam[$p.id]=$name
   }else{
    if($mid[$p.id] -ne $start){throw 'Franja desconectada'}
    Check ($sap.PointObj.SetRestraint($end,[ref]$support,0)) Right
    [bool[]]$free=@($false,$true,$false,$true,$false,$true)
    Check ($sap.PointObj.SetRestraint($start,[ref]$free,0)) Mid
    if($p.P -gt 0){
     [double[]]$forces=@(0,0,(-$p.P),0,0,0)
     Check ($sap.PointObj.SetLoadForce($start,'NX',[ref]$forces,$true,'Global',0)) Point
    }
   }
  }
 }
 Check ($sap.Analyze.SetRunCaseFlag('',$false,$true)) Disable
 Check ($sap.Analyze.SetRunCaseFlag('NX',$true,$false)) Run
 Check ($sap.File.Save($file)) Save
 Check ($sap.Analyze.RunAnalysis()) Analyze
 Check ($sap.Results.Setup.DeselectAllCasesAndCombosForOutput()) Clear
 Check ($sap.Results.Setup.SetCaseSelectedForOutput('NX',$true)) Output
 $out=@{}
 foreach($p in $cases.rows){
  $name=$beam[$p.id]
  $num=0;[string[]]$obj=@();[double[]]$os=@();[string[]]$elm=@();[double[]]$es=@();[string[]]$lc=@();[string[]]$st=@();[double[]]$sn=@();[double[]]$ax=@();[double[]]$v2=@();[double[]]$v3=@();[double[]]$tor=@();[double[]]$m2=@();[double[]]$m3=@()
   Check ($sap.Results.FrameForce($name,0,[ref]$num,[ref]$obj,[ref]$os,[ref]$elm,[ref]$es,[ref]$lc,[ref]$st,[ref]$sn,[ref]$ax,[ref]$v2,[ref]$v3,[ref]$tor,[ref]$m2,[ref]$m3)) Results
   if($num -lt 2){throw "Faltan estaciones $name"}


  if($num -lt 2 -or $lc[0] -ne 'NX'){throw 'Sin estaciones'}
  $moment=($m3|Measure-Object -Maximum).Maximum
  $shear=($v2|ForEach-Object {[math]::Abs($_)}|Measure-Object -Maximum).Maximum
  $num=0;[double[]]$u=@();[double[]]$w=@();[double[]]$z=@();[double[]]$rx=@();[double[]]$ry=@();[double[]]$rz=@()
  Check ($sap.Results.JointDispl($mid[$p.id],0,[ref]$num,[ref]$obj,[ref]$elm,[ref]$lc,[ref]$st,[ref]$sn,[ref]$u,[ref]$w,[ref]$z,[ref]$rx,[ref]$ry,[ref]$rz)) Displ
  if($num -ne 1 -or $lc[0] -ne 'NX'){throw 'Sin desplazamiento'}
  $out[$p.id]=@{M=$moment;V=$shear;delta=(-1000*$z[0])}
 }
 @{version=$v;engine=$Engine;input=(Get-FileHash $InputPath).Hash;rows=$out}|ConvertTo-Json -Depth 6|Set-Content "$file.json"
 Write-Output "$Engine $v $i franjas"
}finally{if($owned){$api.ApplicationExit($false)}}
