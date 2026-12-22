param([string]$InputPath,[string]$SafeExe=$env:NEXO_SAFE_PATH)
$ErrorActionPreference='Stop'
if(Get-Process SAFE -ErrorAction Ignore){throw 'SAFE ocupado. Cierra la sesión tras guardar.'}
if(!$SafeExe){
 $install=Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*' | Where-Object DisplayName -eq 'SAFE 23' | Select-Object -First 1
 if(!$install.InstallLocation){throw 'Indica el ejecutable en NEXO_SAFE_PATH.'}
 $SafeExe=Join-Path $install.InstallLocation 'SAFE.exe'
}
$exe=(Resolve-Path $SafeExe).Path
Add-Type -Path (Join-Path (Split-Path $exe) SAFEv1.dll)
function Assert-SafeCode($c,$where){if($c -ne 0){throw "$where $c"}}
. (Join-Path $PSScriptRoot 'analisis.ps1')
$dir=Split-Path (Resolve-Path $InputPath).Path
$config=Get-Content $InputPath -Raw|ConvertFrom-Json
$db=$null
$api=([SAFEv1.cHelper][SAFEv1.Helper]::new()).CreateObject($exe)
try{
 Assert-SafeCode ($api.ApplicationStart()) Start
 $sap=$api.SapModel
 if($sap.GetModelFilename($true) -notin @('', '(Untitled)',$null)){throw 'Ocupado'}
 $v='';$nv=0.0;Assert-SafeCode ($sap.GetVersion([ref]$v,[ref]$nv)) Version
 foreach($mesh in @($config.mesh,($config.mesh/2))){
 foreach($panel in $config.panels){
 $id=if($mesh -eq $config.mesh){$panel.name}else{'F'+$panel.name}
 Assert-SafeCode ($sap.InitializeNewModel([SAFEv1.eUnits]::kN_m_C)) Init
 Assert-SafeCode ($sap.File.NewBlank()) Blank
 $db=$sap.DatabaseTables
 $mat='4000Psi'
 Assert-SafeCode ($sap.PropMaterial.SetOConcrete($mat,($panel.fc*1000),$false,1.0,1,1,0.002,0.003,0.0,0.0,0.0)) Fc
 Assert-SafeCode ($sap.PropMaterial.SetMPIsotropic($mat,($panel.E*1000),0.2,.000012,0.0)) E
 Assert-SafeCode ($sap.PropArea.SetSlab('NXPL',[SAFEv1.eSlabType]::Slab,[SAFEv1.eShellType]::ShellThin,$mat,$panel.t,-1,'Nexo','')) Slab
 $w=$panel.x;$h=$panel.y
 [double[]]$xs=@(0,$w,$w,0);[double[]]$ys=@(0,0,$h,$h);[double[]]$zs=@(0,0,0,0);$area=''
 Assert-SafeCode ($sap.AreaObj.AddByCoord(4,[ref]$xs,[ref]$ys,[ref]$zs,[ref]$area,'NXPL',$id,'Global')) Area
 [double[]]$mods=@(1,1,1,1,1,1,1,1,1,1)
 if($panel.axis -ne 'XY'){
  if($panel.axis -eq 'X'){$mods[4]=0.001}else{$mods[3]=0.001}
  $mods[5]=0.001
  Assert-SafeCode ($sap.AreaObj.SetModifiers($area,[ref]$mods,[SAFEv1.eItemType]::Objects)) Modifiers
 }
 [double[]]$actual=@()
 Assert-SafeCode ($sap.AreaObj.GetModifiers($area,[ref]$actual)) ReadModifiers
 if(($actual -join ',') -ne ($mods -join ',')){throw "Modificadores distintos $actual"}
 $combos=@()
 foreach($c in $panel.cases){
  Assert-SafeCode ($sap.LoadPatterns.Add($c.pattern,[SAFEv1.eLoadPatternType]::Other,0.0,$true)) Load
  Assert-SafeCode ($sap.AreaObj.SetLoadUniform($area,$c.pattern,(-$c.q),6,$true,'Global',[SAFEv1.eItemType]::Objects)) Pressure
  Assert-SafeCode ($sap.RespCombo.Add($c.key,0)) Combo
  $type=[SAFEv1.eCNameType]::LoadCase
  Assert-SafeCode ($sap.RespCombo.SetCaseList($c.key,[ref]$type,$c.pattern,1.0)) ComboCase
  $combos+=@('Strength',$c.key)
 }
 # Los tramos de columna se cortan en los niveles vecinos. La cabeza superior queda libre en Z.
 $i=0
 foreach($b in @($panel.frames)+@($panel.columns)){
  $i++;$prop="NX$i";$name=''
  Assert-SafeCode ($sap.PropFrame.SetRectangle($prop,$mat,$b.h,$b.w,-1,'','')) Section
  if($b.offset){
   Assert-SafeCode ($sap.FrameObj.AddByCoord($b.x,$b.y,0,$b.x,$b.y,$b.offset,[ref]$name,$prop,"C$i",'Global')) Column
   $a='';$z=''
   Assert-SafeCode ($sap.FrameObj.GetPoints($name,[ref]$a,[ref]$z)) Ends
   [bool[]]$rest=@($true,$true,($b.offset -lt 0),$true,$true,$true)
   Assert-SafeCode ($sap.PointObj.SetRestraint($z,[ref]$rest,[SAFEv1.eItemType]::Objects)) Support
  }else{
   Assert-SafeCode ($sap.FrameObj.AddByCoord($b.x,$b.y,0,$b.X2,$b.Y2,0,[ref]$name,$prop,"B$i",'Global')) Beam
   $j=0
   foreach($c in $panel.cases){
    $q=-$b.loads[$j++]
    Assert-SafeCode ($sap.FrameObj.SetLoadDistributed($name,$c.pattern,1,6,0,1,$q,$q,'Global',$true,$true,[SAFEv1.eItemType]::Objects)) LineLoad
   }
  }
 }
 $strips=@()
 foreach($axis in 'A','B'){
  $i=0
  foreach($ratio in .125,.5,.875){
   $i++;$pt=@()
   foreach($end in 0,1){
    if($axis -eq 'A'){$x=$end*$w;$y=$ratio*$h;$half=$h/8}else{$x=$ratio*$w;$y=$end*$h;$half=$w/8}
    $point=''
    Assert-SafeCode ($sap.PointObj.AddCartesian($x,$y,0,[ref]$point,"NX$axis$i-$end",'Global',$false,0)) Point
    $pt+=$point
   }
   if($i -eq 2){$half*=2}
   $strips+=@(("S"+$axis+$i),$pt[0],$pt[1],$half,$half,$half,$half,'No',$axis)
  }
 }
 Set-DesignTable 'Strip Object Connectivity' 'Name StartPoint EndPoint WStartLeft WStartRight WEndLeft WEndRight AutoWiden Layer' $strips
 Set-DesignTable 'Concrete Slab Design Load Combination Data' 'ComboType ComboName' $combos
 Save-SafeTableChanges
 $key='Concrete Design Preferences - ACI 318-19'
 $ver=0;$count=0;[string[]]$fields=@();[string[]]$values=@()
 Assert-SafeCode ($db.GetTableForEditingArray($key,'All',[ref]$ver,[ref]$fields,[ref]$count,[ref]$values)) Pref
 foreach($k in 'CoverTop','CoverBot','BarSize','InnerLayer'){
  $ix=[array]::IndexOf($fields,$k);if($ix -lt 0){throw $k}
  $values[$ix]=switch($k){'BarSize'{'12'} 'InnerLayer'{'Layer B'} default{$config.cover.ToString([Globalization.CultureInfo]::InvariantCulture)}}
 }
 Assert-SafeCode ($db.SetTableForEditingArray($key,[ref]$ver,[ref]$fields,$count,[ref]$values)) Pref
 Save-SafeTableChanges
 $soil=[pscustomobject]@{mesh=$mesh};$transfer=@{combinations=@(foreach($c in $panel.cases){@{pattern=$c.pattern;weightFactor=1}})}
 Set-ServiceAnalysis
 Assert-SafeCode ($sap.File.Save("$dir/$id.fdb")) Save
 Assert-SafeCode ($sap.Analyze.RunAnalysis()) Analyze
 [string[]]$cases=$panel.cases.pattern
 Assert-SafeCode ($db.SetLoadCasesSelectedForDisplay([ref]$cases)) Select
 [string[]]$selected=$panel.cases.key
 Assert-SafeCode ($db.SetLoadCombinationsSelectedForDisplay([ref]$selected)) SelectCombo
 $data=@{id=$panel.id;version=$v;hash=$config.hash;mesh=$mesh}
 $data.forces=Read-AnalysisTable 'Strip Forces'
 $data.modifiers=$actual
 $data.combinations=Read-AnalysisTable 'Concrete Slab Design Load Combination Data'
 $data.restraints=Read-AnalysisTable 'Joint Reactions'
 Assert-SafeCode ($sap.DesignConcreteSlab.StartSlabDesign()) Design
 $data.flexure=Read-AnalysisTable 'Concrete Slab Design - Flexure and Shear Data'
 $data.preferences=Read-AnalysisTable $key
 $data.strips=Read-AnalysisTable 'Strip Object Connectivity'
 $data|ConvertTo-Json -Depth 7 -Compress|Set-Content "$dir/$id.json"
 Write-Output "$id $v"
 }
}
}finally{$api.ApplicationExit($false)}
