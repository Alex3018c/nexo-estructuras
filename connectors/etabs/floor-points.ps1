# ETABS puede guardar un punto especial de centro de diafragma. Solo se admite
# sin conexión física, cargas, apoyos, masa ni resortes asignados, dentro del piso.
function Confirm-FloorAuxiliaryPoints([string[]]$AllNames){
 $rows=[Collections.Generic.List[object]]::new();$used=@{}
 $maxCenters=if($buildingSpectrum -and $plan.buildingSpectrum.PSObject.Properties['review']){9}else{1}
 foreach($node in $plan.nodes){Same 'Reopen.nodeExists' ($AllNames -ccontains $pointNames[$node.id]) $true;$x=0.0;$y=0.0;$z=0.0;Check ($sap.PointObj.GetCoordCartesian($pointNames[$node.id],[ref]$x,[ref]$y,[ref]$z,'Global')) 'Reopen.GetCoord';Near 'Reopen.x' $x $node.x;Near 'Reopen.y' $y $node.y;Near 'Reopen.z' $z $node.z}
 foreach($name in $AllNames){if($name -cin @($pointNames.Values)){continue}
  $special=$false;Check ($sap.PointObj.GetSpecialPoint($name,[ref]$special)) 'Auxiliary.GetSpecial';Same 'Auxiliary.special' $special $true
  $dn='';$option=[ETABSv1.eDiaphragmOption]::Disconnect;Check ($sap.PointObj.GetDiaphragm($name,[ref]$option,[ref]$dn)) 'Auxiliary.GetDiaphragm';Same 'Auxiliary.diaphragmOption' ($option.ToString()) 'DefinedDiaphragm'
  $matches=@($plan.floorSystem.diaphragms|Where-Object {('NX_D_'+$_.id) -ceq $dn -and $_.rigid});if($matches.Count -ne 1 -or $used[$dn] -ge $maxCenters){throw 'Punto auxiliar no compatible con un único diafragma rígido.'};$d=$matches[0];$used[$dn]++
  $x=0.0;$y=0.0;$z=0.0;Check ($sap.PointObj.GetCoordCartesian($name,[ref]$x,[ref]$y,[ref]$z,'Global')) 'Auxiliary.GetCoord';Near 'Auxiliary.z' $z $d.z
  $dnodes=@($plan.nodes|Where-Object {$_.id -cin $d.nodes});$xs=@($dnodes|ForEach-Object {$_.x});$ys=@($dnodes|ForEach-Object {$_.y});Same 'Auxiliary.inFloor' ($x -ge (($xs|Measure-Object -Minimum).Minimum-1e-8) -and $x -le (($xs|Measure-Object -Maximum).Maximum+1e-8) -and $y -ge (($ys|Measure-Object -Minimum).Minimum-1e-8) -and $y -le (($ys|Measure-Object -Maximum).Maximum+1e-8)) $true
  $count=0;[int[]]$types=@();[string[]]$objects=@();[int[]]$numbers=@();Check ($sap.PointObj.GetConnectivity($name,[ref]$count,[ref]$types,[ref]$objects,[ref]$numbers)) 'Auxiliary.GetConnectivity';Near 'Auxiliary.connectivity' $count 0 0
  [bool[]]$restraint=@();Check ($sap.PointObj.GetRestraint($name,[ref]$restraint)) 'Auxiliary.GetRestraint';Same 'Auxiliary.restraint' ($restraint -join ',') 'False,False,False,False,False,False'
  [double[]]$mass=@();Check ($sap.PointObj.GetMass($name,[ref]$mass)) 'Auxiliary.GetMass';Near 'Auxiliary.massCount' $mass.Count 6 0;foreach($v in $mass){Near 'Auxiliary.mass' $v 0 0}
  [double[]]$spring=@();$springCode=$sap.PointObj.GetSpring($name,[ref]$spring);if($springCode -ne 0 -and !($springCode -eq 1 -and $spring.Count -eq 0)){throw 'No se pudo verificar la ausencia de resortes auxiliares.'};foreach($v in $spring){Near 'Auxiliary.spring' $v 0 0}
  $n=0;[string[]]$pn=@();[string[]]$lp=@();[int[]]$step=@();[string[]]$cs=@();[double[]]$f1=@();[double[]]$f2=@();[double[]]$f3=@();[double[]]$m1=@();[double[]]$m2=@();[double[]]$m3=@()
  $loadCode=$sap.PointObj.GetLoadForce($name,[ref]$n,[ref]$pn,[ref]$lp,[ref]$step,[ref]$cs,[ref]$f1,[ref]$f2,[ref]$f3,[ref]$m1,[ref]$m2,[ref]$m3,[ETABSv1.eItemType]::Objects);if($loadCode -ne 0 -and !($loadCode -eq 1 -and $n -eq 0)){throw 'No se pudo verificar la ausencia de cargas auxiliares.'};Near 'Auxiliary.loadCount' $n 0 0
  $rows.Add([pscustomobject]@{name=$name;diaphragm=$d.id;position=@($x,$y,$z);special=$special;connectivity=$count;restraint=$restraint;mass=$mass;spring=$spring;loadCount=$n})
 }
 return ,$rows.ToArray()
}
