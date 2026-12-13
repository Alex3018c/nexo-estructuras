# Aporta N_medio * ((uJ-uI) x e1) por elemento real de análisis.
# Usa esfuerzos del motor: controla equilibrio de ensamblaje, no sustituye una referencia independiente.
foreach($geName in @($srElm | Select-Object -Unique)){
 $geRows=@(for($geIndex=0;$geIndex -lt $srN;$geIndex++){if($srElm[$geIndex] -ceq $geName){$geIndex}})
 $geMin=($geRows | Sort-Object {$srElmSta[$_]})[0];$geMax=($geRows | Sort-Object {$srElmSta[$_]} -Descending)[0]
 $geP1='';$geP2='';Check ($sap.LineElm.GetPoints($geName,[ref]$geP1,[ref]$geP2)) 'Geometric.GetPoints'
 $geCoordinates=[Collections.Generic.List[object]]::new();$geDisplacements=[Collections.Generic.List[object]]::new()
 foreach($gePoint in @($geP1,$geP2)){
  $geX=0.0;$geY=0.0;$geZ=0.0;Check ($sap.PointElm.GetCoordCartesian($gePoint,[ref]$geX,[ref]$geY,[ref]$geZ,'Global')) 'Geometric.GetCoord';$geCoordinates.Add([double[]]@($geX,$geY,$geZ))
  $geA=0.0;$geB=0.0;$geC=0.0;Check ($sap.PointElm.GetLocalAxes($gePoint,[ref]$geA,[ref]$geB,[ref]$geC)) 'Geometric.PointAxes';Near 'geometric.axes.a' $geA 0;Near 'geometric.axes.b' $geB 0;Near 'geometric.axes.c' $geC 0
  $geN=0;[string[]]$geObj=@();[string[]]$geElm=@();[string[]]$geLc=@();[string[]]$geStep=@();[double[]]$geNum=@();[double[]]$geU1=@();[double[]]$geU2=@();[double[]]$geU3=@();[double[]]$geR1=@();[double[]]$geR2=@();[double[]]$geR3=@()
  Check ($sap.Results.JointDispl($gePoint,[ETABSv1.eItemTypeElm]::Element,[ref]$geN,[ref]$geObj,[ref]$geElm,[ref]$geLc,[ref]$geStep,[ref]$geNum,[ref]$geU1,[ref]$geU2,[ref]$geU3,[ref]$geR1,[ref]$geR2,[ref]$geR3)) 'Geometric.JointDispl'
  if($geN -ne 1 -or $geLc[0] -cne $srName){throw 'Desplazamiento de elemento no unívoco.'};Same 'geometric.step' $geStep[0] $srFinalType;Near 'geometric.stepNumber' $geNum[0] $srFinalNumber 0
  $geU=[double[]]@($geU1[0],$geU2[0],$geU3[0]);AssertFinite $geU;$geDisplacements.Add($geU)
 }
 $geLength=[Math]::Sqrt([Math]::Pow($geCoordinates[1][0]-$geCoordinates[0][0],2)+[Math]::Pow($geCoordinates[1][1]-$geCoordinates[0][1],2)+[Math]::Pow($geCoordinates[1][2]-$geCoordinates[0][2],2));Near 'geometric.station.I' $srElmSta[$geMin] 0 1e-7;Near 'geometric.station.J' $srElmSta[$geMax] $geLength ([Math]::Max(1e-7,$geLength*1e-8))
 $geAxial=($srP[$geMin]+$srP[$geMax])/2.0;$geMoment=Get-FrameGeometricMoment $geCoordinates[0] $geCoordinates[1] $geDisplacements[0] $geDisplacements[1] $geAxial
 for($geAxis=0;$geAxis -lt 3;$geAxis++){$srGeometricMoment[$geAxis]+=$geMoment[$geAxis]}
 $srGeometricElements.Add([pscustomobject]@{frame=$srFrame.id;element=$geName;points=@($geP1,$geP2);length=$geLength;axialMean=$geAxial;moment=$geMoment})
}
