<# Configuración explícita del modelo de ejes, sin offsets ni resortes parciales. #>
. (Join-Path $PSScriptRoot 'frame-modifiers.ps1')
$report.stiffnessModifiers=Confirm-StiffnessModifiers $true
$frReadback=[Collections.Generic.List[object]]::new()
foreach($frElement in $plan.elements){
 $frName=$frameNames[$frElement.id];Check ($sap.FrameObj.SetEndLengthOffset($frName,$false,0.0,0.0,0.0,[ETABSv1.eItemType]::Objects)) 'SetEndLengthOffset'
 $frAuto=$true;$frLi=1.0;$frLj=1.0;$frRz=1.0;Check ($sap.FrameObj.GetEndLengthOffset($frName,[ref]$frAuto,[ref]$frLi,[ref]$frLj,[ref]$frRz)) 'GetEndLengthOffset';Same 'offset.auto' $frAuto $false;Near 'offset.I' $frLi 0;Near 'offset.J' $frLj 0;Near 'offset.rigidZone' $frRz 0
 [bool[]]$frI=@($false,$false,$false,$false,$false,$false);[bool[]]$frJ=@($false,$false,$false,$false,$false,$false)
 if($frElement.PSObject.Properties.Name -contains 'releases'){$frI[4]=$frElement.releases.i.m2;$frI[5]=$frElement.releases.i.m3;$frJ[4]=$frElement.releases.j.m2;$frJ[5]=$frElement.releases.j.m3}
 [double[]]$frStart=@(0.0,0.0,0.0,0.0,0.0,0.0);[double[]]$frEnd=@(0.0,0.0,0.0,0.0,0.0,0.0)
 Check ($sap.FrameObj.SetReleases($frName,[ref]$frI,[ref]$frJ,[ref]$frStart,[ref]$frEnd,[ETABSv1.eItemType]::Objects)) 'SetReleases'
 [bool[]]$frRi=@();[bool[]]$frRj=@();[double[]]$frRs=@();[double[]]$frRe=@();Check ($sap.FrameObj.GetReleases($frName,[ref]$frRi,[ref]$frRj,[ref]$frRs,[ref]$frRe)) 'GetReleases';Same ($frElement.id+'.release.I') ($frRi -join ',') ($frI -join ',');Same ($frElement.id+'.release.J') ($frRj -join ',') ($frJ -join ',');for($frK=0;$frK -lt 6;$frK++){Near 'release.spring.I' $frRs[$frK] 0;Near 'release.spring.J' $frRe[$frK] 0}
 Check ($sap.FrameObj.SetOutputStations($frName,2,0.0,5,$false,$false,[ETABSv1.eItemType]::Objects)) 'SetOutputStations'
 $frType=0;$frSpacing=0.0;$frStations=0;$frNoEnds=$true;$frNoLoads=$true;Check ($sap.FrameObj.GetOutputStations($frName,[ref]$frType,[ref]$frSpacing,[ref]$frStations,[ref]$frNoEnds,[ref]$frNoLoads)) 'GetOutputStations';Near 'stations.type' $frType 2 0;Near 'stations.minimum' $frStations 5 0;Same 'stations.ends' $frNoEnds $false;Same 'stations.loads' $frNoLoads $false
 $frReadback.Add([ordered]@{frame=$frElement.id;i=@{m2=$frRi[4];m3=$frRi[5]};j=@{m2=$frRj[4];m3=$frRj[5]};offsets=@($frLi,$frLj);rigidZone=$frRz})
}
$report.frameConfiguration=$frReadback.ToArray()
