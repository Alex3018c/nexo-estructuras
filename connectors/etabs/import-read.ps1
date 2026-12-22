# Lectura de la sesión indicada. No inicializa, desbloquea, guarda ni analiza.
# La única escritura sobre la sesión es la unidad de presentación, restaurada en finally.
if($ProcessId -le 0 -or !$OutputDirectory){throw 'Import requiere una sesión y una carpeta nueva.'}
$running=@(Get-Process ETABS -ErrorAction SilentlyContinue)
if($running.Count -ne 1 -or $running[0].Id -ne $ProcessId){throw 'Deja una única sesión de ETABS para importar.'}
$instance=$running[0];$startedAt=$instance.StartTime.ToUniversalTime().ToString('o')
if($instance.Path -ine $EtabsPath){throw 'La sesión no corresponde a la instalación configurada.'}
$out=[IO.Path]::GetFullPath($OutputDirectory)
if(Test-Path -LiteralPath $out){throw 'La carpeta de importación debe ser nueva.'}
New-Item -ItemType Directory -Path $out | Out-Null
$api=$helper.GetObjectProcess('CSI.ETABS.API.ETABSObject',$ProcessId)
if($null -eq $api){throw 'No fue posible leer la sesión de ETABS. Revisa si hay un diálogo abierto.'}
$sap=$api.SapModel;$originalUnits=$sap.GetPresentUnits();$originalFile=$sap.GetModelFilename($true);$originalLocked=$sap.GetModelIsLocked()
$warnings=[Collections.Generic.List[string]]::new()
function Names($Object,[bool]$Cases=$false){$count=0;[string[]]$names=@();if($Cases){Check ($Object.GetNameList([ref]$count,[ref]$names,([Enum]::ToObject([ETABSv1.eLoadCaseType],0)))) 'Import.CaseNames'}else{Check ($Object.GetNameList([ref]$count,[ref]$names)) 'Import.GetNameList'};if($count -ne $names.Count){throw 'Lista de objetos incompleta.'};return ,$names}
function OptionalRows([int]$Code,[int]$Count,[string]$Operation){if($Code -ne 0 -and !($Code -eq 1 -and $Count -eq 0)){throw "$Operation no pudo leerse ($Code)."}}
function Point-Forces([string]$Name){
 $n=0;[string[]]$objects=@();[string[]]$patterns=@();[int[]]$steps=@();[string[]]$systems=@();[double[]]$f1=@();[double[]]$f2=@();[double[]]$f3=@();[double[]]$m1=@();[double[]]$m2=@();[double[]]$m3=@()
 $code=$sap.PointObj.GetLoadForce($Name,[ref]$n,[ref]$objects,[ref]$patterns,[ref]$steps,[ref]$systems,[ref]$f1,[ref]$f2,[ref]$f3,[ref]$m1,[ref]$m2,[ref]$m3,[ETABSv1.eItemType]::Objects);OptionalRows $code $n 'Import.PointForces'
 $rows=@(for($i=0;$i -lt $n;$i++){[ordered]@{pattern=$patterns[$i];system=$systems[$i];step=$steps[$i];values=@($f1[$i],$f2[$i],$f3[$i],$m1[$i],$m2[$i],$m3[$i])}});return ,$rows
}
try{
 Check ($sap.SetPresentUnits([ETABSv1.eUnits]::kN_m_C)) 'Import.SetUnits'
 $nodeNames=Names $sap.PointObj;$frameNames=Names $sap.FrameObj;$areaNames=Names $sap.AreaObj;$linkNames=Names $sap.LinkObj
 if($nodeNames.Count -gt 2000 -or $frameNames.Count -gt 2000 -or $areaNames.Count -gt 1000){throw "NEXO_IMPORT_LIMIT: $($nodeNames.Count) puntos, $($frameNames.Count) barras y $($areaNames.Count) areas. Limites: 2000 puntos, 2000 barras y 1000 areas."}
 $nodes=@(foreach($name in $nodeNames){
  $x=0.0;$y=0.0;$z=0.0;Check ($sap.PointObj.GetCoordCartesian($name,[ref]$x,[ref]$y,[ref]$z,'Global')) 'Import.PointCoord'
  [bool[]]$r=@();Check ($sap.PointObj.GetRestraint($name,[ref]$r)) 'Import.PointRestraint'
  $special=$false;Check ($sap.PointObj.GetSpecialPoint($name,[ref]$special)) 'Import.PointSpecial'
  [double[]]$mass=@();Check ($sap.PointObj.GetMass($name,[ref]$mass)) 'Import.PointMass'
  [double[]]$spring=@();$code=$sap.PointObj.GetSpring($name,[ref]$spring);OptionalRows $code $spring.Count 'Import.PointSpring'
  [double[]]$springMatrix=@();$code=$sap.PointObj.GetSpringCoupled($name,[ref]$springMatrix);OptionalRows $code $springMatrix.Count 'Import.PointSpringCoupled'
  $dn='';$option=[ETABSv1.eDiaphragmOption]::Disconnect;Check ($sap.PointObj.GetDiaphragm($name,[ref]$option,[ref]$dn)) 'Import.PointDiaphragm'
  $a=0.0;$b=0.0;$c=0.0;$advanced=$false;Check ($sap.PointObj.GetLocalAxes($name,[ref]$a,[ref]$b,[ref]$c,[ref]$advanced)) 'Import.PointAxes'
  $n=0;[int[]]$types=@();[string[]]$objects=@();[int[]]$indices=@();Check ($sap.PointObj.GetConnectivity($name,[ref]$n,[ref]$types,[ref]$objects,[ref]$indices)) 'Import.PointConnectivity'
  [ordered]@{id=$name;x=$x;y=$y;z=$z;restraint=$r;mass=$mass;spring=$spring;springMatrix=$springMatrix;special=$special;connectivity=$n;diaphragm=$dn;diaphragmOption=$option.ToString();axes=@($a,$b,$c);advancedAxes=$advanced;forces=(Point-Forces $name)}
 })
 $frames=@(foreach($name in $frameNames){
  $p1='';$p2='';Check ($sap.FrameObj.GetPoints($name,[ref]$p1,[ref]$p2)) 'Import.FramePoints'
  $section='';$auto='';Check ($sap.FrameObj.GetSection($name,[ref]$section,[ref]$auto)) 'Import.FrameSection'
  if([string]::IsNullOrWhiteSpace($section)){$section='None'}
  $orientation=[ETABSv1.eFrameDesignOrientation]::Beam;Check ($sap.FrameObj.GetDesignOrientation($name,[ref]$orientation)) 'Import.FrameOrientation'
  $angle=0.0;$advanced=$false;Check ($sap.FrameObj.GetLocalAxes($name,[ref]$angle,[ref]$advanced)) 'Import.FrameAxes'
  [bool[]]$ri=@();[bool[]]$rj=@();[double[]]$si=@();[double[]]$sj=@();Check ($sap.FrameObj.GetReleases($name,[ref]$ri,[ref]$rj,[ref]$si,[ref]$sj)) 'Import.FrameReleases'
  [double[]]$modifiers=@();Check ($sap.FrameObj.GetModifiers($name,[ref]$modifiers)) 'Import.FrameModifiers'
  $automatic=$false;$oi=0.0;$oj=0.0;$rz=0.0;Check ($sap.FrameObj.GetEndLengthOffset($name,[ref]$automatic,[ref]$oi,[ref]$oj,[ref]$rz)) 'Import.FrameOffsets'
  $cardinal=0;$mirror=$false;$stiff=$false;[double[]]$off1=@();[double[]]$off2=@();$cs='';Check ($sap.FrameObj.GetInsertionPoint($name,[ref]$cardinal,[ref]$mirror,[ref]$stiff,[ref]$off1,[ref]$off2,[ref]$cs)) 'Import.FrameInsertion'
  $curveType=0;$curveAngle=0.0;$curvePoints=0;[double[]]$cx=@();[double[]]$cy=@();[double[]]$cz=@();$curveCode=$sap.FrameObj.GetCurved_2($name,[ref]$curveType,[ref]$curveAngle,[ref]$curvePoints,[ref]$cx,[ref]$cy,[ref]$cz)
  if($curveCode -ne 0 -and !($curveCode -eq 1 -and $curveType -eq 0 -and $curvePoints -eq 0 -and $curveAngle -eq 0 -and $cx.Count -eq 0 -and $cy.Count -eq 0 -and $cz.Count -eq 0)){throw 'No se pudo comprobar si una barra es recta.'}
  $n=0;[string[]]$objects=@();[string[]]$patterns=@();[int[]]$types=@();[string[]]$systems=@();[int[]]$dirs=@();[double[]]$rd1=@();[double[]]$rd2=@();[double[]]$d1=@();[double[]]$d2=@();[double[]]$v1=@();[double[]]$v2=@()
  $code=$sap.FrameObj.GetLoadDistributed($name,[ref]$n,[ref]$objects,[ref]$patterns,[ref]$types,[ref]$systems,[ref]$dirs,[ref]$rd1,[ref]$rd2,[ref]$d1,[ref]$d2,[ref]$v1,[ref]$v2,[ETABSv1.eItemType]::Objects);OptionalRows $code $n 'Import.Distributed'
  $distributed=@(for($i=0;$i -lt $n;$i++){[ordered]@{pattern=$patterns[$i];type=$types[$i];system=$systems[$i];direction=$dirs[$i];start=$rd1[$i];end=$rd2[$i];value1=$v1[$i];value2=$v2[$i]}})
  $n=0;[double[]]$rd=@();[double[]]$d=@();[double[]]$v=@();$code=$sap.FrameObj.GetLoadPoint($name,[ref]$n,[ref]$objects,[ref]$patterns,[ref]$types,[ref]$systems,[ref]$dirs,[ref]$rd,[ref]$d,[ref]$v,[ETABSv1.eItemType]::Objects);OptionalRows $code $n 'Import.PointOnFrame'
  $pointLoads=@(for($i=0;$i -lt $n;$i++){[ordered]@{pattern=$patterns[$i];type=$types[$i];system=$systems[$i];direction=$dirs[$i];relativeDistance=$rd[$i];distance=$d[$i];value=$v[$i]}})
  if($n -and $orientation.ToString() -ne 'Null'){$warnings.Add("Barra $name : $n cargas puntuales sobre barra no se convierten.")}
  [ordered]@{id=$name;start=$p1;end=$p2;section=$section;autoSection=$auto;orientation=$orientation.ToString();angle=$angle;advancedAxes=$advanced;releases=@{i=$ri;j=$rj;springI=$si;springJ=$sj};modifiers=$modifiers;offsets=@{automatic=$automatic;i=$oi;j=$oj;rigidZone=$rz;cardinal=$cardinal;mirror=$mirror;stiffTransform=$stiff;offset1=$off1;offset2=$off2;system=$cs};curveType=$curveType;distributed=$distributed;pointLoadCount=$n;pointLoads=$pointLoads}
 })
 $sectionIds=@($frames.section | Sort-Object -Unique);$materialIds=[Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
 $sections=@(foreach($name in $sectionIds){
  if($name -ieq 'None'){[ordered]@{id=$name;type='None'};continue}
  $type=[ETABSv1.eFramePropType]::I
  $propertyCode=$sap.PropFrame.GetTypeOAPI($name,[ref]$type)
  if($propertyCode -ne 0){[ordered]@{id=$name;type='Unresolved';apiCode=$propertyCode};continue}
  $material='';Check ($sap.PropFrame.GetMaterial($name,[ref]$material)) 'Import.SectionMaterial';$null=$materialIds.Add($material)
  $file='';$depth=0.0;$width=0.0;$tf=0.0;$tw=0.0;$bw=0.0;$bt=0.0;$radius=0.0;$color=0;$notes='';$guid='';$webAtFlange=0.0;$webAtTip=0.0;$mirrorTee=$false
  $lip=0.0;$lipAngle=90.0;$mirrored=$false;$legacyProfile=$false
  switch($type.ToString()){
   'Circle'{Check ($sap.PropFrame.GetCircle($name,[ref]$file,[ref]$material,[ref]$depth,[ref]$color,[ref]$notes,[ref]$guid)) 'Import.Circle';$width=$depth}
   'Pipe'{Check ($sap.PropFrame.GetPipe($name,[ref]$file,[ref]$material,[ref]$depth,[ref]$tw,[ref]$color,[ref]$notes,[ref]$guid)) 'Import.Pipe';$width=$depth}
   'Angle'{
    $rc=($sap.PropFrame.GetAngle_1($name,[ref]$file,[ref]$material,[ref]$depth,[ref]$width,[ref]$tf,[ref]$tw,[ref]$radius,[ref]$color,[ref]$notes,[ref]$guid))
    if($rc -eq -99){
     # ETABS 23.3.2 no siempre implementa las firmas ampliadas de ETABSv1.
     $rc=($sap.PropFrame.GetAngle($name,[ref]$file,[ref]$material,[ref]$depth,[ref]$width,[ref]$tf,[ref]$tw,[ref]$color,[ref]$notes,[ref]$guid))
     $legacyProfile=$true
    }
    Check $rc 'Import.Angle'
   }
   'Channel'{
    $rc=($sap.PropFrame.GetChannel_2($name,[ref]$file,[ref]$material,[ref]$depth,[ref]$width,[ref]$tf,[ref]$tw,[ref]$radius,[ref]$mirrored,[ref]$color,[ref]$notes,[ref]$guid))
    if($rc -eq -99){
     # ETABS 23.3.2 no siempre implementa las firmas ampliadas de ETABSv1.
     $rc=($sap.PropFrame.GetChannel($name,[ref]$file,[ref]$material,[ref]$depth,[ref]$width,[ref]$tf,[ref]$tw,[ref]$color,[ref]$notes,[ref]$guid))
     $legacyProfile=$true
    }
    Check $rc 'Import.Channel'
   }
   'Cold_C'{
    $rc=($sap.PropFrame.GetColdC_1($name,[ref]$file,[ref]$material,[ref]$depth,[ref]$width,[ref]$tw,[ref]$radius,[ref]$lip,[ref]$mirrored,[ref]$color,[ref]$notes,[ref]$guid))
    if($rc -eq -99){
     # ETABS 23.3.2 no siempre implementa las firmas ampliadas de ETABSv1.
     $rc=($sap.PropFrame.GetColdC($name,[ref]$file,[ref]$material,[ref]$depth,[ref]$width,[ref]$tw,[ref]$radius,[ref]$lip,[ref]$color,[ref]$notes,[ref]$guid))
     $legacyProfile=$true
    }
    Check $rc 'Import.ColdC'
   }
   'Cold_Z'{
    $rc=($sap.PropFrame.GetColdZ_1($name,[ref]$file,[ref]$material,[ref]$depth,[ref]$width,[ref]$tw,[ref]$radius,[ref]$lip,[ref]$lipAngle,[ref]$mirrored,[ref]$color,[ref]$notes,[ref]$guid))
    if($rc -eq -99){
     # ETABS 23.3.2 no siempre implementa las firmas ampliadas de ETABSv1.
     $rc=($sap.PropFrame.GetColdZ($name,[ref]$file,[ref]$material,[ref]$depth,[ref]$width,[ref]$tw,[ref]$radius,[ref]$lip,[ref]$lipAngle,[ref]$color,[ref]$notes,[ref]$guid))
     $legacyProfile=$true
    }
    Check $rc 'Import.ColdZ'
   }
   'I'{Check ($sap.PropFrame.GetISection($name,[ref]$file,[ref]$material,[ref]$depth,[ref]$width,[ref]$tf,[ref]$tw,[ref]$bw,[ref]$bt,[ref]$color,[ref]$notes,[ref]$guid)) 'Import.ISection'}
   'Box'{Check ($sap.PropFrame.GetTube_1($name,[ref]$file,[ref]$material,[ref]$depth,[ref]$width,[ref]$tf,[ref]$tw,[ref]$radius,[ref]$color,[ref]$notes,[ref]$guid)) 'Import.TubeSection'}
   'Rectangular'{Check ($sap.PropFrame.GetRectangle($name,[ref]$file,[ref]$material,[ref]$depth,[ref]$width,[ref]$color,[ref]$notes,[ref]$guid)) 'Import.Rectangle'}
   'ConcreteTee'{Check ($sap.PropFrame.GetConcreteTee($name,[ref]$file,[ref]$material,[ref]$depth,[ref]$width,[ref]$tf,[ref]$webAtFlange,[ref]$webAtTip,[ref]$mirrorTee,[ref]$color,[ref]$notes,[ref]$guid)) 'Import.ConcreteTee'}
  }
  [double[]]$modifiers=@();Check ($sap.PropFrame.GetModifiers($name,[ref]$modifiers)) 'Import.SectionModifiers'
  $row=[ordered]@{id=$name;type=$type.ToString();material=$material;depth=$depth;width=$width;flangeThickness=$tf;webThickness=$tw;bottomWidth=$bw;bottomThickness=$bt;cornerRadius=$radius;modifiers=$modifiers}
  if($type.ToString() -in @('Cold_C','Cold_Z','Channel','Angle')){$row.mirrored=if($legacyProfile -and $notes -ne 'Nexo'){$null}else{$mirrored};$row.lip=$lip;$row.lipAngle=$lipAngle}
  if($type.ToString() -eq 'I' -and $notes -eq 'Nexo'){$row.nexoBuilt=$true}
  if($type.ToString() -eq 'ConcreteTee'){$row.webWidthAtFlange=$webAtFlange;$row.webWidthAtTip=$webAtTip;$row.mirrorAbout3=$mirrorTee}
  if($type.ToString() -eq 'Concrete_L'){
   $mirror2=$false
   Check ($sap.PropFrame.GetConcreteL($name,[ref]$file,[ref]$material,[ref]$depth,[ref]$width,[ref]$tf,[ref]$webAtFlange,[ref]$webAtTip,[ref]$mirror2,[ref]$mirrorTee,[ref]$color,[ref]$notes,[ref]$guid)) 'Import.ConcreteL'
   $row.depth=$depth;$row.width=$width
   $row.concreteL=[ordered]@{flangeThickness=$tf;webWidthAtCorner=$webAtFlange;webWidthAtTip=$webAtTip;mirrorAbout2=$mirror2;mirrorAbout3=$mirrorTee}
  }
  if($type.ToString() -in @('ConcreteTee','SD','General','Concrete_L')){
   $area=$as2=$as3=$torsion=$i22=$i33=$s22=$s33=$z22=$z33=$r22=$r33=0.0
   Check ($sap.PropFrame.GetSectProps($name,[ref]$area,[ref]$as2,[ref]$as3,[ref]$torsion,[ref]$i22,[ref]$i33,[ref]$s22,[ref]$s33,[ref]$z22,[ref]$z33,[ref]$r22,[ref]$r33)) 'Import.SectionProperties'
   $row.properties=[ordered]@{area=$area;as2=$as2;as3=$as3;torsion=$torsion;i22=$i22;i33=$i33;s22=$s22;s33=$s33;z22=$z22;z33=$z33;r22=$r22;r33=$r33}
  }
  if($type.ToString() -eq 'General'){
   Check ($sap.PropFrame.GetGeneral($name,[ref]$file,[ref]$material,[ref]$depth,[ref]$width,[ref]$area,[ref]$as2,[ref]$as3,[ref]$torsion,[ref]$i22,[ref]$i33,[ref]$s22,[ref]$s33,[ref]$z22,[ref]$z33,[ref]$r22,[ref]$r33,[ref]$color,[ref]$notes,[ref]$guid)) 'Import.GeneralSection'
   $row.depth=$depth;$row.width=$width
  }
  if($type.ToString() -eq 'SD'){
   $count=0;[string[]]$shapeNames=@();[int[]]$shapeTypes=@();$designType=0
   Check ($sap.PropFrame.GetSDSection($name,[ref]$material,[ref]$count,[ref]$shapeNames,[ref]$shapeTypes,[ref]$designType,[ref]$color,[ref]$notes,[ref]$guid)) 'Import.SectionDesigner'
   if($shapeNames.Count -ne $count -or $shapeTypes.Count -ne $count){throw 'Section Designer: lista de componentes incompleta.'}
   $row.designer=[ordered]@{designType=$designType;shapes=@(for($i=0;$i -lt $count;$i++){[ordered]@{name=$shapeNames[$i];type=$shapeTypes[$i]}})}
  }
  $row
 })
 $areas=@(foreach($name in $areaNames){
  $n=0;[string[]]$points=@();Check ($sap.AreaObj.GetPoints($name,[ref]$n,[ref]$points)) 'Import.AreaPoints'
  $section='';Check ($sap.AreaObj.GetProperty($name,[ref]$section)) 'Import.AreaSection'
  $orientation=[Enum]::ToObject([ETABSv1.eAreaDesignOrientation],0)
  Check ($sap.AreaObj.GetDesignOrientation($name,[ref]$orientation)) 'Import.AreaOrientation'
  $pier='';$spandrel=''
  if($orientation.ToString() -eq 'Wall'){
   Check ($sap.AreaObj.GetPier($name,[ref]$pier)) 'Import.WallPier'
   Check ($sap.AreaObj.GetSpandrel($name,[ref]$spandrel)) 'Import.WallSpandrel'
  }
  $angle=0.0;$advanced=$false;Check ($sap.AreaObj.GetLocalAxes($name,[ref]$angle,[ref]$advanced)) 'Import.AreaAxes'
  $dn='';Check ($sap.AreaObj.GetDiaphragm($name,[ref]$dn)) 'Import.AreaDiaphragm'
  [double[]]$modifiers=@();Check ($sap.AreaObj.GetModifiers($name,[ref]$modifiers)) 'Import.AreaModifiers'
  $n=0;[string[]]$objects=@();[string[]]$patterns=@();[string[]]$systems=@();[int[]]$dirs=@();[double[]]$values=@()
  $code=$sap.AreaObj.GetLoadUniform($name,[ref]$n,[ref]$objects,[ref]$patterns,[ref]$systems,[ref]$dirs,[ref]$values,[ETABSv1.eItemType]::Objects);OptionalRows $code $n 'Import.AreaLoads'
  $loads=@(for($i=0;$i -lt $n;$i++){[ordered]@{pattern=$patterns[$i];system=$systems[$i];direction=$dirs[$i];value=$values[$i]}})
  [ordered]@{id=$name;nodes=$points;section=$section;orientation=$orientation.ToString();pier=$pier;spandrel=$spandrel;angle=$angle;advancedAxes=$advanced;diaphragm=$dn;modifiers=$modifiers;loads=$loads}
 })
 $floorSections=@(foreach($name in @($areas | ForEach-Object { $_.section } | Sort-Object -Unique)){
  $type=0;Check ($sap.PropArea.GetTypeOAPI($name,[ref]$type)) 'Import.AreaType'
  $row=[ordered]@{id=$name;apiType=$type;type='unsupported'}
  # GetTypeOAPI agrupa propiedades de piso. Consultar la lectura específica.
  $kind=[ETABSv1.eDeckType]::Filled;$shell=[ETABSv1.eShellType]::Membrane;$material='';$thickness=0.0;$color=0;$notes='';$guid=''
  $isDeck=$sap.PropArea.GetDeck($name,[ref]$kind,[ref]$shell,[ref]$material,[ref]$thickness,[ref]$color,[ref]$notes,[ref]$guid) -eq 0
  if($isDeck){
   $deckMaterial='';$tc=0.0;$hr=0.0;$wt=0.0;$wb=0.0;$spacing=0.0;$shear=0.0;$weight=0.0;$diameter=0.0;$height=0.0;$fu=0.0
   Check ($sap.PropArea.GetDeck_1($name,[ref]$kind,[ref]$material,[ref]$deckMaterial,[ref]$tc,[ref]$hr,[ref]$wt,[ref]$wb,[ref]$spacing,[ref]$shear,[ref]$weight,[ref]$diameter,[ref]$height,[ref]$fu,[ref]$color,[ref]$notes,[ref]$guid)) 'Import.DeckParameters'
   [double[]]$modifiers=@();Check ($sap.PropArea.GetModifiers($name,[ref]$modifiers)) 'Import.AreaSectionModifiers'
   $row.type=$kind.ToString();$row.material=$material;$row.shell=$shell.ToString();$row.modifiers=$modifiers
   if($kind -eq [ETABSv1.eDeckType]::SolidSlab){
    $depth=0.0;$diameter=0.0;$height=0.0;$strength=0.0
    Check ($sap.PropArea.GetDeckSolidSlab($name,[ref]$depth,[ref]$diameter,[ref]$height,[ref]$strength)) 'Import.SolidDeckDepth'
    $row.parameters=[ordered]@{thickness=$depth}
   }
   if($kind -eq [ETABSv1.eDeckType]::Filled){
    $row.deckMaterial=$deckMaterial
    $row.parameters=[ordered]@{topping=$tc;ribDepth=$hr;ribWidthTop=$wt;ribWidthBottom=$wb;ribSpacing=$spacing;shearThickness=$shear;deckWeight=$weight;studDiameter=$diameter;studHeight=$height;studFu=($fu/1000)}
    $null=$materialIds.Add($deckMaterial)
   }
   if($material){$null=$materialIds.Add($material)}
  }else{
   $kind=[ETABSv1.eSlabType]::Slab;$shell=[ETABSv1.eShellType]::ShellThin;$material='';$thickness=0.0;$color=0;$notes='';$guid=''
   $code=$sap.PropArea.GetSlab($name,[ref]$kind,[ref]$shell,[ref]$material,[ref]$thickness,[ref]$color,[ref]$notes,[ref]$guid)
   if($code -eq 0 -and $kind -eq [ETABSv1.eSlabType]::Slab){
    [double[]]$modifiers=@();Check ($sap.PropArea.GetModifiers($name,[ref]$modifiers)) 'Import.SlabSectionModifiers'
    $row.type='Slab';$row.shell=$shell.ToString();$row.material=$material;$row.modifiers=$modifiers;$row.parameters=[ordered]@{thickness=$thickness}
    $null=$materialIds.Add($material)
   }
   if($row.type -eq 'unsupported'){
    $wall=[Enum]::ToObject([ETABSv1.eWallPropType],0)
    $code=$sap.PropArea.GetWall($name,[ref]$wall,[ref]$shell,[ref]$material,[ref]$thickness,[ref]$color,[ref]$notes,[ref]$guid)
    if($code -eq 0){
     [double[]]$modifiers=@();Check ($sap.PropArea.GetModifiers($name,[ref]$modifiers)) 'Import.WallSectionModifiers'
     $row.type='Wall';$row.wallType=$wall.ToString();$row.shell=$shell.ToString();$row.material=$material
     $row.parameters=[ordered]@{thickness=$thickness};$row.modifiers=$modifiers
     if($material){$null=$materialIds.Add($material)}
    }
   }
  }
  $row
 })
 $materials=@(foreach($name in $materialIds){
  $type=[ETABSv1.eMatType]::Steel;$symmetry=0;Check ($sap.PropMaterial.GetTypeOAPI($name,[ref]$type,[ref]$symmetry)) 'Import.MaterialType'
  $elastic=0.0;$nu=0.0;$alpha=0.0;$g=0.0;Check ($sap.PropMaterial.GetMPIsotropic($name,[ref]$elastic,[ref]$nu,[ref]$alpha,[ref]$g,0.0)) 'Import.MaterialElastic'
  $weight=0.0;$materialMass=0.0;Check ($sap.PropMaterial.GetWeightAndMass($name,[ref]$weight,[ref]$materialMass,0.0)) 'Import.MaterialWeight'
  $fy=0.0;$fu=0.0;$efy=0.0;$efu=0.0;$st=0;$sh=0;$e1=0.0;$e2=0.0;$e3=0.0;$fc=0.0;$light=$false;$factor=0.0;$e4=0.0
  if($type -eq [ETABSv1.eMatType]::Steel){Check ($sap.PropMaterial.GetOSteel($name,[ref]$fy,[ref]$fu,[ref]$efy,[ref]$efu,[ref]$st,[ref]$sh,[ref]$e1,[ref]$e2,[ref]$e3,0.0)) 'Import.MaterialSteel'}
  if($type -eq [ETABSv1.eMatType]::Concrete){Check ($sap.PropMaterial.GetOConcrete($name,[ref]$fc,[ref]$light,[ref]$factor,[ref]$st,[ref]$sh,[ref]$e1,[ref]$e2,[ref]$e3,[ref]$e4,0.0)) 'Import.MaterialConcrete'}
  [ordered]@{id=$name;type=$type.ToString();symmetry=$symmetry;E=($elastic/1000);poisson=$nu;thermal=$alpha;gamma=$weight;massDensity=$materialMass;fy=($fy/1000);fu=($fu/1000);fc=($fc/1000);lightweight=$light}
 })
 $patternRows=@(foreach($name in (Names $sap.LoadPatterns)){
  $type=[ETABSv1.eLoadPatternType]::Other;Check ($sap.LoadPatterns.GetLoadType($name,[ref]$type)) 'Import.PatternType'
  $weight=0.0;Check ($sap.LoadPatterns.GetSelfWTMultiplier($name,[ref]$weight)) 'Import.PatternWeight'
  $seismic='';$wind='';if($type -eq [ETABSv1.eLoadPatternType]::Quake){Check ($sap.LoadPatterns.GetAutoSeismicCode($name,[ref]$seismic)) 'Import.AutoSeismic'};if($type -eq [ETABSv1.eLoadPatternType]::Wind){Check ($sap.LoadPatterns.GetAutoWindCode($name,[ref]$wind)) 'Import.AutoWind'}
  [ordered]@{id=$name;type=$type.ToString();selfWeightMultiplier=$weight;autoSeismic=$seismic;autoWind=$wind}
 })
 $cases=@(foreach($name in (Names $sap.LoadCases $true)){
  $type=[ETABSv1.eLoadCaseType]::LinearStatic;$sub=0;Check ($sap.LoadCases.GetTypeOAPI($name,[ref]$type,[ref]$sub)) 'Import.CaseType'
  $terms=@();if($type -eq [ETABSv1.eLoadCaseType]::LinearStatic){$n=0;[string[]]$types=@();[string[]]$names=@();[double[]]$factors=@();Check ($sap.LoadCases.StaticLinear.GetLoads($name,[ref]$n,[ref]$types,[ref]$names,[ref]$factors)) 'Import.CaseLoads';$terms=@(for($i=0;$i -lt $n;$i++){[ordered]@{type=$types[$i];pattern=$names[$i];factor=$factors[$i]}})}
  [ordered]@{id=$name;type=$type.ToString();subType=$sub;terms=$terms}
 })
 $combos=@(foreach($name in (Names $sap.RespCombo)){
  $type=0;Check ($sap.RespCombo.GetTypeCombo($name,[ref]$type)) 'Import.ComboType'
  $n=0;[ETABSv1.eCNameType[]]$types=@();[string[]]$names=@();[double[]]$factors=@();Check ($sap.RespCombo.GetCaseList($name,[ref]$n,[ref]$types,[ref]$names,[ref]$factors)) 'Import.ComboTerms'
  [ordered]@{id=$name;type=$type;terms=@(for($i=0;$i -lt $n;$i++){[ordered]@{type=$types[$i].ToString();case=$names[$i];factor=$factors[$i]}})}
 })
 $assignedDiaphragms=@($areas | ForEach-Object { $_.diaphragm })+@($nodes | Where-Object diaphragmOption -EQ 'DefinedDiaphragm' | ForEach-Object { $_.diaphragm })
 $diaphragms=@(foreach($name in @($assignedDiaphragms | Where-Object {$_ -and $_ -ne 'None'} | Sort-Object -Unique)){
  $semi=$false
  Check ($sap.Diaphragm.GetDiaphragm($name,[ref]$semi)) 'Import.Diaphragm'
  [ordered]@{id=$name;rigid=(!$semi)}
 })
 # Inventario completo de tablas para mostrar áreas de datos no cubiertas por esta lectura.
 $n=0;[string[]]$keys=@();[string[]]$labels=@();[int[]]$imports=@();[bool[]]$empty=@();Check ($sap.DatabaseTables.GetAllTables([ref]$n,[ref]$keys,[ref]$labels,[ref]$imports,[ref]$empty)) 'Import.TableInventory'
 $tables=@(for($i=0;$i -lt $n;$i++){if(!$empty[$i]){[ordered]@{key=$keys[$i];name=$labels[$i];importType=$imports[$i]}}})
 if($sap.GetModelFilename($true) -cne $originalFile -or $sap.GetModelIsLocked() -ne $originalLocked){throw 'El modelo cambió durante la lectura. Repite sin editar ETABS.'}
 foreach($pair in @(@($sap.PointObj,$nodeNames),@($sap.FrameObj,$frameNames),@($sap.AreaObj,$areaNames),@($sap.LinkObj,$linkNames))){$now=Names $pair[0];if(($now -join '|') -cne ($pair[1] -join '|')){throw 'Los objetos cambiaron durante la lectura.'}}
 $snapshot=[ordered]@{format='nexo-etabs-snapshot';version='0.1';units='kN_m_C';capturedAt=[DateTime]::UtcNow.ToString('o');source=[ordered]@{processId=$ProcessId;startedAt=$startedAt;file=$originalFile;locked=$originalLocked;fileVersion=(Get-Item -LiteralPath $EtabsPath).VersionInfo.FileVersion;originalUnits=$originalUnits.ToString()};nodes=$nodes;frames=$frames;sections=$sections;materials=$materials;areas=$areas;floorSections=$floorSections;diaphragms=$diaphragms;patterns=$patternRows;cases=$cases;combinations=$combos;links=$linkNames;tableInventory=$tables;warnings=$warnings.ToArray()}
}finally{Check ($sap.SetPresentUnits($originalUnits)) 'Import.RestoreUnits';if($sap.GetPresentUnits() -ne $originalUnits){throw 'No se pudieron restaurar las unidades de presentación.'}}
$snapshot.source.unitsRestored=$true
$json=$snapshot | ConvertTo-Json -Depth 30
if([Text.Encoding]::UTF8.GetByteCount($json) -gt 10485760){throw 'La captura supera los 10 MB permitidos.'}
$json | Set-Content -LiteralPath (Join-Path $out 'snapshot.json') -Encoding utf8
[ordered]@{snapshotFile='snapshot.json';processId=$ProcessId;status='read';unitsRestored=$true} | ConvertTo-Json
