/** Construye únicamente la referencia plana de los pórticos ficticios 0.9. */
'use strict';
function portalInput(model,group,caseId){
 const c=model.loadSetup,definition=c.cases.find(c=>c.id===caseId),factors=new Map(definition.terms.map(t=>[t.pattern,t.factor]));
 const nodes=model.nodes.filter(n=>n.id.startsWith(group+'_')).map(n=>({...n,fixed:n.support==='fixed'}));
 const members=model.elements.filter(e=>e.id.startsWith(group+'_')).map(e=>{
  const s=model.sections.find(s=>s.id===e.section),material=model.materials.find(m=>m.id===s.material);if(s.shape!=='RECT')throw Error('Referencia limitada a RECT');
  const A=s.depth*s.width,density=c.densities.find(d=>d.id===material.id),q=[0,-density.gamma*A*(factors.get('G')||0)];
  for(const l of c.loads.filter(l=>l.type==='uniform'&&l.target===e.id)){if(l.direction==='Y')throw Error('La referencia es plana');q[l.direction==='X'?0:1]+=l.value*(factors.get(l.pattern)||0)}
  return {...e,E:material.E*1000,nu:material.type==='steel'?.3:.2,A,I:s.width*s.depth**3/12,As:5*A/6,q};
 });
 const nodal=Object.fromEntries(nodes.map(n=>[n.id,[0,0,0]]));
 for(const l of c.loads.filter(l=>l.type==='nodal'&&Object.hasOwn(nodal,l.target))){if(l.direction==='Y')throw Error('La referencia es plana');nodal[l.target][l.direction==='X'?0:1]+=l.value*(factors.get(l.pattern)||0)}
 return {nodes,members,nodal};
}
module.exports={portalInput};
