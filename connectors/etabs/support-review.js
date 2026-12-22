'use strict';
const {buildTransfer}=require('../safe/transfer');
const {buildBaseDesign,readCombination}=require('../idea/export-base');

// Un estado por combinación. Nunca sumar la columna a la reacción del apoyo.
function supportReview(model,plan,job) {
 const transfer=buildTransfer(plan,job);
 const supports=transfer.combinations[0].supports.map(({node})=>{
  const {x,y,z}=plan.nodes.find(n=>n.id===node);
  const connected=plan.elements.filter(e=>e.start===node||e.end===node);
  const columns=connected.filter(e=>e.type==='column');
  const assigned=columns.filter(e=>e.start===node&&model.basePlates?.some(p=>p.member===e.id));
  const column=assigned.length===1?assigned[0]:columns.length===1?columns[0]:null;
  const section=plan.sections.find(s=>s.id===column?.section);
  const material=model.materials.find(m=>m.id===section?.material);
  let plate=null,issue='';
  if(assigned.length>1)issue='Más de una placa en este nudo. Revisa la asignación.';
  else if(!assigned.length)issue='Sin placa asignada en el extremo I.';
  else try {
   plate=buildBaseDesign(model,plan,job.report,column.id).preliminary;
  } catch(e){issue=e.message}
  const states=transfer.combinations.map(({id,purpose,supports})=>{
   const {reaction,action}=supports.find(s=>s.node===node);
   const state={id,purpose,reaction,action};
   if(column?.start===node&&!column.insertion){
    try {
     const {N,Vy,Vz,Mx,My,Mz}=readCombination(job.report,column.id,id);
     const frames=job.report.staticResults.combinations.find(c=>c.case===id).frameForces;
     state.endI=frames.find(r=>r.frame===column.id&&Number.isFinite(r.station)&&Math.abs(r.station)<1e-7).force;
     if(plate)state.idea=[N,Vy,Vz,Mx,My,Mz].map(v=>v/1000);
    } catch(e){state.issue=e.message}
   }else state.issue='Sin extremo I único y centrado para esta consulta.';
   return state;
  });
  return {base:node,x,y,z,connected:connected.map(e=>e.id),columns:columns.map(e=>e.id),
   member:column?.id,section,material,states,plate,issue};
 });
 return {revision:plan.sourceRevision,sourceHash:transfer.sourceHash,jobId:transfer.jobId,
  reportSha256:transfer.reportSha256,etabsVersion:transfer.etabsVersion,units:transfer.units,
  axes:transfer.axes,components:transfer.components,supports};
}
module.exports={supportReview};
