# Probetas cuadradas aisladas, cortante elástico unitario en el plano.
# Se ejecutan en la misma instancia antes de crear el edificio.
function Invoke-FloorCoupons($sap,$coupons,$folder){
 Check ($sap.InitializeNewModel([ETABSv1.eUnits]::kN_m_C)) CouponInitialize
 Check ($sap.File.NewBlank()) CouponBlank
 Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) CouponUnits
 [string[]]$sn=@('ENSAYO');[double[]]$sh=@(3);[bool[]]$yes=@($true);[bool[]]$no=@($false)
 [string[]]$similar=@('');[double[]]$zero=@(0);[int[]]$colors=@(-1)
 Check ($sap.Story.SetStories_2(0,1,[ref]$sn,[ref]$sh,[ref]$yes,[ref]$similar,[ref]$no,[ref]$zero,[ref]$colors)) CouponStory
 $case='CORTE'
 Check ($sap.LoadPatterns.Add($case,[ETABSv1.eLoadPatternType]::Other,0.0,$true)) CouponPattern
 $index=0;$targets=@()
 foreach($c in $coupons){
  $index++;$mat="MC$index";$sec="SC$index"
  Check ($sap.PropMaterial.SetMaterial($mat,[ETABSv1.eMatType]::Concrete,-1,'Ensayo elastico','')) CouponMaterial
  Check ($sap.PropMaterial.SetMPIsotropic($mat,$c.E,$c.nu,.00001,0.0)) CouponElastic
  Check ($sap.PropArea.SetSlab($sec,[ETABSv1.eSlabType]::Slab,[ETABSv1.eShellType]::ShellThin,$mat,$c.t,-1,'Ensayo','')) CouponSection
  [string[]]$points=@()
  foreach($i in 0..3){
   $x=2*$index+@(0,1,1,0)[$i];$y=@(0,0,1,1)[$i];$name=''
   Check ($sap.PointObj.AddCartesian($x,$y,3,[ref]$name,'','Global',$false,0)) CouponNode
   [bool[]]$fix=@(($i -lt 2),$true,$true,$true,$true,$false)
   Check ($sap.PointObj.SetRestraint($name,[ref]$fix,[ETABSv1.eItemType]::Objects)) CouponSupport
   if($i -ge 2){
    [double[]]$f=@(.5,0,0,0,0,0)
    Check ($sap.PointObj.SetLoadForce($name,$case,[ref]$f,$true,'Global',[ETABSv1.eItemType]::Objects)) CouponLoad
   }
   $points+=$name
  }
  $area=''
  Check ($sap.AreaObj.AddByPoint(4,[ref]$points,[ref]$area,$sec,"PL$index")) CouponArea
  $targets+=@{id=$c.id;left=$points[3];right=$points[2]}
 }
 Check ($sap.Analyze.SetRunCaseFlag('',$false,$true)) CouponDisable
 Check ($sap.Analyze.SetRunCaseFlag($case,$true,$false)) CouponEnable
 $file=Join-Path $folder 'membranas.edb'
 if(Test-Path -LiteralPath $file){throw 'Ya existe el ensayo de membranas.'}
 Check ($sap.File.Save($file)) CouponSave
 Check ($sap.Analyze.RunAnalysis()) CouponRun
 . (Join-Path $PSScriptRoot 'nec-stability.ps1')
 $u=Read-NecQiDisplacements $sap $case 0
 foreach($target in $targets){
  $l=$u[$target.left];$r=$u[$target.right]
  if($l -le 0 -or $r -le 0){throw 'Probeta de cortante sin desplazamiento.'}
  [ordered]@{id=$target.id;left=$l;right=$r;stiffness=2/($l+$r)}
 }
}
