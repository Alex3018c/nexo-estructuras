'use strict';
const {labelKey}=require('./rebuild-project');

function mapModeShapes(model,raw,modes){
 const input=model.analysis.etabsRebuild.labels.nodes;
 const byLabel=new Map(input.filter(node=>!node.generated).map(node=>[labelKey(node.label,node.story),node.modelId]));
 const nodeIds=[...new Set([
  ...model.elements.flatMap(element=>[element.start,element.end]),
  ...(model.floorSystem?.panels||[]).flatMap(panel=>panel.nodes),
  ...(model.analysis.etabsImport?.areas||[]).flatMap(area=>area.nodes),
  ...(model.analysis.etabsImport?.nullLines||[]).flatMap(line=>line.nodes)
 ])];
 const index=new Map(nodeIds.map((id,i)=>[id,i]));
 const byObject=new Map(Object.entries(raw.labels).map(([id,[label,story]])=>[id,index.get(byLabel.get(labelKey(label,story)))]));
 if(raw.modes.length!==modes.length)throw Error('La captura de ETABS no cubre todos los modos.');
 const shapes=raw.modes.map((rows,i)=>{
  const vectors=Array(nodeIds.length).fill(null);
  for(const [id,...xyz] of rows){
   const position=byObject.get(id);
   if(position===undefined)continue;
   if(xyz.length!==3||!xyz.every(Number.isFinite)||vectors[position])throw Error('Forma modal ambigua en '+nodeIds[position]+'.');
   vectors[position]=xyz;
  }
  const missing=vectors.indexOf(null);
  if(missing!==-1)throw Error('Falta forma modal para el nodo '+nodeIds[missing]+'.');
  return {mode:modes[i].mode,vectors};
 });
 return {nodeIds,shapes};
}
module.exports={mapModeShapes};
