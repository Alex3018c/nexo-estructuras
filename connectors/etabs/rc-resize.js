'use strict';
// Una iteración por análisis. No se reutilizan esfuerzos tras cambiar rigideces.
function propose(plan,columns,seismic,{step=50,limit=900}={},joints=[]){
 if(!Number.isInteger(step)||step<10||step>200||!Number.isInteger(limit)||limit<300||limit>2000)
  throw Error('Paso de columna entre 10 y 200 mm y límite entre 300 y 2000 mm.');
 const result={step,limit,changes:[],pending:[],sourceHash:plan.sourceHash};
 if(!seismic?.stable)return result;
 for(const s of plan.sections){
  const family=columns.filter(c=>c.section===s.id);
  const controls=joints.flatMap(j=>j.directions.filter(d=>d.shearRatio>1||d.ratio>1)
   .filter(()=>family.some(c=>j.columns.includes(c.id)))
   .map(d=>({node:j.id,axis:d.dir,columns:j.columns,shear:d.shearRatio,hierarchy:d.ratio})));
  const failed=family.filter(c=>!c.valid||controls.some(j=>j.columns.includes(c.id)));
  if(!failed.length)continue;
  const reject=reason=>result.pending.push({id:s.id,reason});
  if(failed.some(c=>!c.available)||plan.elements.some(e=>e.section===s.id&&e.type!=='column')){
   reject('Falta armado evaluable o la sección también se usa en otros elementos.');continue;
  }
  const w=s.width*1000,h=s.depth*1000;
  // Escala cúbica de referencia a cuantía constante. Solo orienta el siguiente ensayo.
  const ratio=Math.max(1,...failed.filter(c=>!c.valid).map(c=>c.critical.ratio??1));
  const n=Math.max(1,Math.min(2,Math.ceil(Math.min(w,h)*(Math.cbrt(ratio)-1)/step)));
  const grow=Math.min(n,Math.floor((limit-Math.max(w,h)+1e-7)/step))*step;
  if(grow<=0){reject('Límite alcanzado. Revisar solicitaciones, restricciones y sistema.');continue}
  result.changes.push({id:s.id,width:(w+grow)/1000,depth:(h+grow)/1000,oldWidth:s.width,oldDepth:s.depth,
   controls,columns:family.map(c=>c.id),failed:failed.map(c=>c.id)});
 }
 return result;
}
module.exports={propose};
