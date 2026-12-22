'use strict';
// Ensayo de cortante entre bordes opuestos. Franjas paralelas con paños en serie.
// Se usa exclusivamente el hormigón continuo, sin atribuir rigidez a la chapa.
function shear(panels,gt){
 return [0,1].map(axis=>{
  const cuts=[...new Set(panels.flatMap(p=>p.bounds.slice(2*axis,2*axis+2)))].sort((a,b)=>a-b);
  const offset=2*(1-axis);
  const ends=panels.flatMap(p=>p.bounds.slice(offset,offset+2));
  const start=Math.min(...ends),finish=Math.max(...ends);
  let k=0;
  for(let i=1;i<cuts.length;i++){
   const width=cuts[i]-cuts[i-1],mid=(cuts[i]+cuts[i-1])/2;
   const strip=panels.filter(p=>p.bounds[2*axis]<mid&&mid<p.bounds[2*axis+1]).sort((a,b)=>a.bounds[offset]-b.bounds[offset]);
   let end=start,flex=0;
   for(const p of strip){
    if(p.bounds[offset]!==end||!(gt[p.section]>0))throw Error('Franja discontinua o sin rigidez de membrana.');
    end=p.bounds[offset+1];
    flex+=(end-p.bounds[offset])/(gt[p.section]*width);
   }
   if(end!==finish||!(flex>0))throw Error('La revisión por franjas requiere una planta rectangular continua.');
   k+=1/flex;
  }
  return k;
 });
}
function prepare(m,p,cfg){
 const input=m.project.site.seismic.analysis.floorMechanics;
 if(!input)return;
 if(!cfg.auto||cfg.auto.floors.some(f=>f.values)||cfg.baseShear.systems.some(s=>s!=='rcFrame'))
  throw Error('Usa revisión automática de pórticos de hormigón sin datos manuales por piso.');
 const coupons=p.floorSystem.sections.map(s=>{
  const mat=p.materials.find(a=>a.id===s.material);
  if(mat?.type!=='concrete')throw Error('Se necesita hormigón continuo en los paños.');
  return {id:s.id,E:mat.E,nu:mat.poisson,t:s.type==='filled_deck'?s.parameters.topping:s.parameters.thickness};
 });
 const gt=Object.fromEntries(coupons.map(c=>[c.id,c.E*c.t/(2*(1+c.nu))]));
 const gravity=cfg.gravity.map(g=>{
  const match=p.static.cases.filter(c=>c.terms.length===1&&c.terms[0].factor===1&&'NX_P_'+c.terms[0].pattern===g.pattern);
  if(match.length!==1)throw Error('Se requiere un caso unitario para '+g.pattern);
  return match[0].id;
 });
 const nodes=new Map(p.nodes.map(n=>[n.id,n]));
 if(p.elements.some(e=>!['column','beam'].includes(e.type)))throw Error('El mecanismo de piso solo admite vigas y columnas.');
 const levels=cfg.auto.floors.map((f,i)=>{
  const level=p.stories.levels[i],dia=p.floorSystem.diaphragms.find(d=>d.z===level.elevation);
  f.shear=shear(p.floorSystem.panels.filter(panel=>panel.diaphragm===dia.id),gt);
  const columns=p.elements.filter(e=>e.type==='column'&&Math.max(nodes.get(e.start).z,nodes.get(e.end).z)===dia.z).map(e=>{
   const s=p.sections.find(s=>s.id===e.section),mat=m.materials.find(a=>a.id===s.material);
   const bars=input.find(b=>b.section===s.id);
   if(!bars||s.shape!=='RECT'||mat.type!=='concrete'||!(mat.fc>=17&&mat.fc<=55)||e.releases||e.insertion||
      Math.abs(Math.abs(nodes.get(e.start).z-nodes.get(e.end).z)-level.height)>1e-6)
    throw Error('Falta armado o la columna no es rectangular continua de un piso: '+e.id);
   const side=Math.min(s.width,s.depth)*1000;
   if(side<=2*(bars.cover+bars.tie+2*bars.bar)||8*Math.PI*bars.bar**2/4>=.08*s.width*s.depth*1e6)
    throw Error('El armado no cabe en '+e.id);
   return {id:e.id,section:s.id,fc:mat.fc,width:s.width,depth:s.depth,bars};
  });
  return {id:dia.id,story:f.story,height:level.height,columns};
 });
 if(input.some(b=>!levels.some(l=>l.columns.some(c=>c.section===b.section))))throw Error('Sección de armado sin columna.');
 if(levels.flatMap(l=>l.columns).length!==p.elements.filter(e=>e.type==='column').length)throw Error('Columna sin nivel.');
 return {coupons,levels,gravity};
}

// Cribado de pórticos. Compresión positiva, MPa, mm, kN y kN·m.
// Tres barras por cara extrema y dos en el plano medio. Se descuenta el
// hormigón desplazado por cada círculo dentro del bloque de compresión.
function moment(b,h,fc,detail,p){
 const {bar,tie,cover,fy}=detail,r=bar/2,as=Math.PI*r*r,edge=cover+tie+r;
 const beta=Math.max(.65,.85-.05*Math.max(0,fc-28)/7);
 function section(c){
  const a=Math.min(beta*c,h);
  let force=.85*fc*a*b,m=force*(h-a)/2;
  for(const [x,n] of [[edge,3],[h/2,2],[h-edge,3]]){
   const stress=Math.max(-fy,Math.min(fy,200000*.003*(1-x/c)));
   const u=Math.max(-1,Math.min(1,(a-x)/r));
   const voidArea=r*r*(Math.acos(-u)+u*Math.sqrt(1-u*u));
   const f=n*(as*stress-.85*fc*voidArea);
   force+=f;
   m+=f*(h/2-x)-n*.85*fc*2/3*r**3*(1-u*u)**1.5;
  }
  return {p:force/1000,m:m/1e6};
 }
 let lo=1e-5,hi=100*h;
 if(!Number.isFinite(p)||p<section(lo).p||p>section(hi).p)
  throw Error('Axial fuera del dominio de la sección armada.');
 for(let i=0;i<70;i++){
  const c=(lo+hi)/2;
  if(section(c).p<p)lo=c;else hi=c;
 }
 const res=section((lo+hi)/2);
 if(Math.abs(res.p-p)>1e-5||!(res.m>0))throw Error('Equilibrio axial no resuelto.');
 return res.m;
}
function columnCapacity(col,height,axial){
 const {fc,bars}=col,{cover,tie,bar,fy,spacing}=bars;
 const directions=[0,1].map(i=>{
  // Columna sin giro: eje local 2 paralelo a X, peralte t3 en esa dirección.
  const b=1000*(i?col.depth:col.width),h=1000*(i?col.width:col.depth);
  const d=h-cover-tie-bar/2;
  const moments=axial.map(p=>moment(b,h,fc,bars,p));
  const flexure=(moments[0]+moments[1])/height;
  // Hipótesis sísmica de ensayo Vc = 0. Dos ramas efectivas.
  const shear=Math.min(2*Math.PI*tie**2/4*fy*d/spacing,.66*Math.sqrt(fc)*b*d)/1000;
  return {moments,flexure,shear,capacity:Math.min(flexure,shear)};
 });
 return {id:col.id,axial,directions};
}
function unique(rows,predicate){
 const found=rows?.filter(predicate);
 if(found?.length!==1)throw Error('Resultado de piso ausente o ambiguo.');
 return found[0];
}
function check(plan,report){
 const {levels,gravity,coupons}=plan.floorMechanics;
 if(report.floorCoupons?.length!==coupons.length)throw Error('Faltan probetas de membrana de ETABS.');
 const gt=Object.create(null);
 for(const c of coupons){
  const test=unique(report.floorCoupons,t=>t.id===c.id),k=c.E*c.t/(2*(1+c.nu));
  if(![test.left,test.right].every(u=>Number.isFinite(u)&&u>0&&Math.abs(k*u-1)<.001)||
     !Number.isFinite(test.stiffness)||Math.abs(test.stiffness-2/(test.left+test.right))>k*1e-8)
   throw Error('Rigidez de membrana incompatible en '+c.id);
  gt[c.id]=test.stiffness;
 }
 const cases=gravity.map(id=>unique(report.staticResults.cases,c=>c.case===id));
 const results=levels.map((l,i)=>{
  const panels=plan.floorSystem.panels.filter(p=>p.diaphragm===l.id);
  const native=shear(panels,gt),k=plan.buildingSpectrum.auto.floors[i].shear;
  const columns=l.columns.map(col=>{
   const axial=[0,l.height].map(z=>-cases.reduce((sum,c)=>{
    const row=unique(c.frameForces,f=>f.frame===col.id&&Math.abs(f.station-z)<1e-6);
    if(row.localAxesAngle!==0||!Number.isFinite(row.force[0]))throw Error('Revisa ejes y axiales de '+col.id);
    return sum+row.force[0];
   },0));
   return columnCapacity(col,l.height,axial);
  });
  const strength=[0,1].map(j=>columns.reduce((sum,c)=>sum+c.directions[j].capacity,0));
  return {story:l.story,columns,k,native,strength};
 });
 for(let i=0;i<results.length-1;i++){
  const row=results[i],up=results[i+1];
  row.axes=[0,1].map(j=>{
   const ratio=row.strength[j]/up.strength[j],stiffness=row.k[j]/up.k[j],measured=row.native[j]/up.native[j];
   if(!Number.isFinite(ratio)||!Number.isFinite(stiffness)||Math.abs(stiffness-measured)>.002*stiffness)
    throw Error('No se pudo contrastar el piso '+row.story);
   return {ratio,weak:ratio<.7,stiffness,measured,discontinuous:Math.abs(stiffness-1)>.5+1e-9};
  });
 }
 return results;
}
function attach(plan,report,classification){
 const results=check(plan,report);
 for(const [i,r] of classification.rows.entries()){
  const result=results[i];
  r.mechanics=result;
  if(!result.axes)continue;
  for(const [j,a] of r.axes.entries()){
   a.strengthRatio=result.axes[j].ratio;
   a.weak=result.axes[j].weak;
  }
 }
 classification.pending=classification.pending.filter(v=>v!=='piso débil por resistencia');
 return classification;
}
module.exports={prepare,shear,columnCapacity,moment,check,attach};
