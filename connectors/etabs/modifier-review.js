/** Contrasta las rigideces leídas antes del cálculo y después de reabrir el EDB. */
'use strict';
const keys=['area','shear2','shear3','torsion','i2','i3'];
function expectedFactors(element){return [...keys.map(k=>element.modifiers?.[k]??1),1,1]}
function verifyModifiers(report,plan){
 if(!['0.6','0.7','0.8','0.9','0.10','0.11'].includes(plan.version)||!plan.static)return;
 for(const stage of ['stiffnessModifiers','reopenedModifiers']){
  const read=report[stage];
  if(!read||read.massAndWeightFixed!==true)throw Error('Falta lectura comprobada de modificadores: '+stage);
  for(const [collection,definitions,idKey] of [['sections',plan.sections,'section'],['elements',plan.elements,'frame']]){
   const rows=read[collection];
   if(!Array.isArray(rows)||rows.length!==definitions.length||new Set(rows.map(r=>r?.[idKey])).size!==rows.length)throw Error('Lectura de modificadores incompleta o duplicada.');
   for(const definition of definitions){
    const row=rows.find(r=>r?.[idKey]===definition.id),expected=collection==='sections'?Array(8).fill(1):expectedFactors(definition);
    if(!row||!Array.isArray(row.factors)||row.factors.length!==8||row.factors.some((value,i)=>!Number.isFinite(value)||Math.abs(value-expected[i])>Math.abs(expected[i])*1e-10))throw Error('Modificadores no coincidentes: '+definition.id);
    if(collection==='elements'&&definition.modifiers&&row.source!==definition.modifiers.source)throw Error('Fuente de rigidez no coincidente: '+definition.id);
   }
  }
 }
}
module.exports={expectedFactors,verifyModifiers};
