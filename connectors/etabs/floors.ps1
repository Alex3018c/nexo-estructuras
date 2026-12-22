# Deck con membrana o maciza ShellThin. Carga uniforme en Z global.
# No asigna vigas compuestas ni ejecuta diseño de conectores/losa.
$areaNames=@{}
function Initialize-Floors {
 foreach($fs in $plan.floorSystem.sections){
  if($fs.PSObject.Properties['fc']){
   Check ($sap.PropMaterial.SetOConcrete($fs.material,($fs.fc*1000),$false,1.0,1,1,0.002,0.003,0.0,0.0,0.0)) 'Floor.SetFc'
  }
 }
 foreach($fs in $plan.floorSystem.sections){$fp=$fs.parameters
  switch($fs.type){
   'filled_deck' {Check ($sap.PropArea.SetDeck_1($fs.id,[ETABSv1.eDeckType]::Filled,$fs.material,$fs.deckMaterial,$fp.topping,$fp.ribDepth,$fp.ribWidthTop,$fp.ribWidthBottom,$fp.ribSpacing,$fp.shearThickness,$fp.deckWeight,$fp.studDiameter,$fp.studHeight,($fp.studFu*1000),-1,'Nexo: piloto ficticio sin diseno','')) 'Floor.SetDeck_1'}
   'solid_two_way' {Check ($sap.PropArea.SetSlab($fs.id,[ETABSv1.eSlabType]::Slab,[ETABSv1.eShellType]::ShellThin,$fs.material,$fp.thickness,-1,'Nexo: placa elastica sin diseno','')) 'Floor.SetSlab'}
   'solid_one_way' {Check ($sap.PropArea.SetDeck_1($fs.id,[ETABSv1.eDeckType]::SolidSlab,$fs.material,'',$fp.thickness,0,0,0,0,0,0,0,0,0,-1,'Nexo: maciza unidireccional sin diseno','')) 'Floor.SetSolidDeck'}
   default {throw "Tipo de losa sin adaptador: $($fs.type)"}
  }
  [double[]]$ones=@(1,1,1,1,1,1,1,1,1,1);Check ($sap.PropArea.SetModifiers($fs.id,[ref]$ones)) 'Floor.SectionModifiers'
 }
 foreach($fd in $plan.floorSystem.diaphragms){Check ($sap.Diaphragm.SetDiaphragm(('NX_D_'+$fd.id),(!$fd.rigid))) 'Floor.DefineDiaphragm'}
 foreach($fa in $plan.floorSystem.panels){[string[]]$points=@($fa.nodes|ForEach-Object {$pointNames[$_]});$name='';Check ($sap.AreaObj.AddByPoint(4,[ref]$points,[ref]$name,$fa.section,('NX_'+$fa.id))) 'Floor.AddByPoint';$areaNames[$fa.id]=$name
  Check ($sap.AreaObj.SetLocalAxes($name,$fa.angle,[ETABSv1.eItemType]::Objects)) 'Floor.SetLocalAxes'
  Check ($sap.AreaObj.SetDiaphragm($name,('NX_D_'+$fa.diaphragm))) 'Floor.AreaDiaphragm'
  Check ($sap.AreaObj.SetEdgeConstraint($name,$false,[ETABSv1.eItemType]::Objects)) 'Floor.EdgeConstraint'
  [double[]]$ones=@(1,1,1,1,1,1,1,1,1,1);Check ($sap.AreaObj.SetModifiers($name,[ref]$ones,[ETABSv1.eItemType]::Objects)) 'Floor.ObjectModifiers'
 }
 foreach($fd in $plan.floorSystem.diaphragms){foreach($node in $fd.nodes){Check ($sap.PointObj.SetDiaphragm($pointNames[$node],[ETABSv1.eDiaphragmOption]::DefinedDiaphragm,('NX_D_'+$fd.id))) 'Floor.PointDiaphragm'}}
}
function Assign-FloorLoads {
 foreach($fa in $plan.floorSystem.panels){foreach($load in $fa.loads){Check ($sap.AreaObj.SetLoadUniform($areaNames[$fa.id],('NX_P_'+$load.pattern),$load.value,6,$true,'Global',[ETABSv1.eItemType]::Objects)) 'Floor.SetLoadUniform'}}
}
function Confirm-Floors([bool]$WithLoads){
 $sectionRows=[Collections.Generic.List[object]]::new();$panelRows=[Collections.Generic.List[object]]::new();$diaphragmRows=[Collections.Generic.List[object]]::new()
 foreach($fs in $plan.floorSystem.sections){
  if($fs.type -eq 'solid_two_way'){
   $sectionRows.Add((Read-SolidSection $fs))
   continue
  }
  $kind=[ETABSv1.eDeckType]::Filled;$shell=[ETABSv1.eShellType]::Membrane;$material='';$thickness=0.0;$color=0;$notes='';$guid=''
  Check ($sap.PropArea.GetDeck($fs.id,[ref]$kind,[ref]$shell,[ref]$material,[ref]$thickness,[ref]$color,[ref]$notes,[ref]$guid)) 'Floor.GetDeck'
  if($fs.type -eq 'solid_one_way'){
   $depth=0.0;$diameter=0.0;$height=0.0;$strength=0.0
   Check ($sap.PropArea.GetDeckSolidSlab($fs.id,[ref]$depth,[ref]$diameter,[ref]$height,[ref]$strength)) 'Floor.GetSolidDeckDepth'
   Same 'Floor.kind' $kind 'SolidSlab';Same 'Floor.shell' $shell 'Membrane';Same 'Floor.material' $material $fs.material
   Near 'Floor.solidDeckDepth' $depth $fs.parameters.thickness
   [double[]]$mod=@();Check ($sap.PropArea.GetModifiers($fs.id,[ref]$mod)) 'Floor.GetSectionModifiers';Near 'Floor.sectionModifierCount' $mod.Count 10 0;foreach($v in $mod){Near 'Floor.sectionModifier' $v 1 0}
   $sectionRows.Add([pscustomobject]@{id=$fs.id;type=$fs.type;shell='Membrane';material=$material;thickness=$depth;parameters=@{thickness=$depth};modifiers=$mod})
   continue
  }
  # GetDeck_1 es autoritativo para ambos materiales y toda la geometría.
  $deckMaterial='';$tc=0.0;$hr=0.0;$wt=0.0;$wb=0.0;$spacing=0.0;$shear=0.0;$weight=0.0;$diameter=0.0;$height=0.0;$fu=0.0
  Check ($sap.PropArea.GetDeck_1($fs.id,[ref]$kind,[ref]$material,[ref]$deckMaterial,[ref]$tc,[ref]$hr,[ref]$wt,[ref]$wb,[ref]$spacing,[ref]$shear,[ref]$weight,[ref]$diameter,[ref]$height,[ref]$fu,[ref]$color,[ref]$notes,[ref]$guid)) 'Floor.GetDeck_1'
  $thickness=$tc;Same 'Floor.deckMaterial' $deckMaterial $fs.deckMaterial
  Same 'Floor.kind' ($kind.ToString()) 'Filled';Same 'Floor.shell' ($shell.ToString()) 'Membrane';Same 'Floor.material' $material $fs.material;Near 'Floor.thickness' $thickness $fs.parameters.topping
  $values=[ordered]@{topping=$tc;ribDepth=$hr;ribWidthTop=$wt;ribWidthBottom=$wb;ribSpacing=$spacing;shearThickness=$shear;deckWeight=$weight;studDiameter=$diameter;studHeight=$height;studFu=($fu/1000)}
  foreach($key in $values.Keys){Near ('Floor.'+$fs.id+'.'+$key) $values[$key] $fs.parameters.$key}
  [double[]]$mod=@();Check ($sap.PropArea.GetModifiers($fs.id,[ref]$mod)) 'Floor.GetSectionModifiers';Near 'Floor.sectionModifierCount' $mod.Count 10 0;foreach($v in $mod){Near 'Floor.sectionModifier' $v 1 0}
  $sectionRows.Add([pscustomobject]@{id=$fs.id;type='filled_deck';material=$material;deckMaterial=$deckMaterial;thickness=$thickness;parameters=$values;modifiers=$mod})
 }
 foreach($fd in $plan.floorSystem.diaphragms){$semi=$true;Check ($sap.Diaphragm.GetDiaphragm(('NX_D_'+$fd.id),[ref]$semi)) 'Floor.GetDiaphragm';Same 'Floor.diaphragmRigid' (!$semi) $fd.rigid
  foreach($node in $fd.nodes){$option=[ETABSv1.eDiaphragmOption]::Disconnect;$dn='';Check ($sap.PointObj.GetDiaphragm($pointNames[$node],[ref]$option,[ref]$dn)) 'Floor.GetPointDiaphragm';Same 'Floor.pointDiaphragmOption' ($option.ToString()) 'DefinedDiaphragm';Same 'Floor.pointDiaphragm' $dn ('NX_D_'+$fd.id)}
  $diaphragmRows.Add([pscustomobject]@{id=$fd.id;rigid=(!$semi);nodes=$fd.nodes})
 }
 $areaCount=0;[string[]]$allAreas=@();Check ($sap.AreaObj.GetNameList([ref]$areaCount,[ref]$allAreas)) 'Floor.GetNameList';Near 'Floor.count' $areaCount $plan.floorSystem.panels.Count 0
 foreach($fa in $plan.floorSystem.panels){$name=$areaNames[$fa.id];$count=0;[string[]]$points=@();Check ($sap.AreaObj.GetPoints($name,[ref]$count,[ref]$points)) 'Floor.GetPoints';Near 'Floor.pointCount' $count 4 0
  for($i=0;$i -lt 4;$i++){Same 'Floor.point' $points[$i] $pointNames[$fa.nodes[$i]]}
  $section='';Check ($sap.AreaObj.GetProperty($name,[ref]$section)) 'Floor.GetProperty';Same 'Floor.section' $section $fa.section
  $angle=0.0;$advanced=$false;Check ($sap.AreaObj.GetLocalAxes($name,[ref]$angle,[ref]$advanced)) 'Floor.GetAxes';Near 'Floor.angle' $angle $fa.angle;Same 'Floor.advancedAxes' $advanced $false
  $dn='';Check ($sap.AreaObj.GetDiaphragm($name,[ref]$dn)) 'Floor.GetAreaDiaphragm';Same 'Floor.areaDiaphragm' $dn ('NX_D_'+$fa.diaphragm)
  $edge=$true;Check ($sap.AreaObj.GetEdgeConstraint($name,[ref]$edge)) 'Floor.GetEdgeConstraint';Same 'Floor.edgeConstraint' $edge $false
  [double[]]$mod=@();Check ($sap.AreaObj.GetModifiers($name,[ref]$mod)) 'Floor.GetObjectModifiers';Near 'Floor.objectModifierCount' $mod.Count 10 0;foreach($v in $mod){Near 'Floor.objectModifier' $v 1 0}
  $loads=[Collections.Generic.List[object]]::new()
  if($WithLoads){$n=0;[string[]]$objects=@();[string[]]$patterns=@();[string[]]$csys=@();[int[]]$directions=@();[double[]]$values=@()
   Check ($sap.AreaObj.GetLoadUniform($name,[ref]$n,[ref]$objects,[ref]$patterns,[ref]$csys,[ref]$directions,[ref]$values,[ETABSv1.eItemType]::Objects)) 'Floor.GetLoadUniform';Near 'Floor.loadCount' $n $fa.loads.Count 0
   foreach($load in $fa.loads){$indices=@(0..($n-1)|Where-Object {$patterns[$_] -ceq ('NX_P_'+$load.pattern)});if($indices.Count -ne 1){throw 'Carga de losa ausente o repetida.'};$i=$indices[0];$value=$values[$i];if($directions[$i] -eq 10){$value=-$value}elseif($directions[$i] -ne 6){throw 'Dirección de carga de losa no compatible.'};Same 'Floor.loadSystem' $csys[$i] 'Global';Near 'Floor.loadValue' $value $load.value;$loads.Add([pscustomobject]@{pattern=$load.pattern;value=$value})}
  }
  $panelRows.Add([pscustomobject]@{id=$fa.id;nodes=$fa.nodes;section=$section;angle=$angle;diaphragm=$fa.diaphragm;modifiers=$mod;loads=$loads.ToArray()})
 }
 foreach($row in $sectionRows){
  $fc=$factor=$e1=$e2=$e3=$e4=0.0
  $light=$false
  $curve=$hyst=0
  Check ($sap.PropMaterial.GetOConcrete($row.material,[ref]$fc,[ref]$light,[ref]$factor,[ref]$curve,[ref]$hyst,[ref]$e1,[ref]$e2,[ref]$e3,[ref]$e4,0.0)) 'Floor.ReadFc'
  $row | Add-Member -NotePropertyName fc -NotePropertyValue ($fc/1000)
 }
 return [pscustomobject]@{sections=$sectionRows.ToArray();panels=$panelRows.ToArray();diaphragms=$diaphragmRows.ToArray();loadsIncluded=$WithLoads}
}
