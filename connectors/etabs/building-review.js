'use strict';
const {stabilityRows,readDirectional}=require('./dynamic-compare');
const {prepareStoryReview}=require('./nec-story-review');

function requireNear(x,y,eps=1e-6){
 if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x-y)>eps*Math.max(1,Math.abs(y)))
  throw Error('Dato sísmico de piso incompatible con el plan o la reapertura.');
}
function one(rows,test){
 const selected=rows.filter(test);
 if(selected.length!==1)throw Error('Dato sísmico ausente o ambiguo por piso y caso.');
 return selected[0];
}
function checkAx(cfg,ax,torsion,stories){
 const {levels,gravityKN,axCases}=cfg.review;
 if(ax.rows?.length!==torsion.length||ax.gravity?.length!==4||ax.cases?.length!==4||ax.adjustments?.length!==4)
  throw Error('Revisión Ax incompleta.');
 for(const c of axCases){
  const a=one(ax.adjustments,a=>a.name===c.name),out=one(ax.cases,a=>a.name===c.name);
  requireNear(one(ax.gravity,g=>g.case==='NEXO_INICIAL_'+c.suffix).reaction,gravityKN);
  const t=cfg.baseShear.ta[c.axis],s=cfg.spectrum;
  const v=cfg.factor*cfg.weightKN*s.eta*s.fa*s.z*Math.min(1,(s.tc/t)**s.r);
  requireNear(a.static,v);
  requireNear(a.minimum,v*cfg.baseShear.minimumRatio);
  if(!(a.unscaled>0)||out.base?.length!==1||out.base[0].step!=='Max')throw Error('Cortante Ax inválido.');
  requireNear(a.factor,Math.max(1,a.minimum/a.unscaled));
  requireNear(Math.abs(out.base[0].values[c.axis]),Math.max(a.unscaled,a.minimum),1e-5);
  for(const l of levels){
   const b=one(ax.rows,b=>b.name===c.name&&b.story===l.story);
   const t=one(torsion,t=>t.story===l.story&&t.name===c.name.replace('_AX_','_'));
   requireNear(b.mass,one(stories,q=>q.story===l.story&&q.axis==='XY'[c.axis]).mass);
   requireNear(b.inertia,b.original);
   requireNear(b.dx,t.dx*t.ax);
   requireNear(b.dy,t.dy*t.ax);
   if(b.participation?.length!==2||!b.participation.every(v=>Number.isFinite(v)&&v>=.9&&v<=1.00001))
    throw Error('Participación modal insuficiente en Ax.');
   t.actual=c.axis===0?b.dy:b.dx;
  }
 }
}

function reviewBuilding(cfg,data){
 const {levels,limit,gravityKN}=cfg.review,{spectrum:s,baseShear:base}=cfg;
 if(data?.variants?.length!==4*levels.length||data.gravity?.length!==5||data.qi?.length!==2*levels.length)
  throw Error('Faltan fuentes de masa o resultados por piso.');
 for(const suffix of ['CENTRO',...cfg.cases.slice(2).map(c=>c.suffix)])
  requireNear(one(data.gravity,g=>g.case==='NEXO_INICIAL_'+suffix).reaction,gravityKN);
 const single=prepareStoryReview(data.review,cfg.cases,cfg.structure.r);
 const combined=[...readDirectional(data.review.directional,single,cfg.structure.r).values()];
 if(single.length!==6*levels.length)throw Error('Derivas espectrales incompletas.');
 const amplified=data.ax?[...readDirectional(data.ax.directional,single,cfg.structure.r,'AX_').values()]:[];
 const qi=[...stabilityRows(data.qi).values()];
 const periods=[],stories=[],torsion=[];
 for(const [i,axis] of ['X','Y'].entries()){
  const trial=base.ta[i],t1=cfg.auto?.method1[i]??trial,k=Math.max(1,Math.min(2,.75+.5*trial));
  const v=t=>cfg.factor*cfg.weightKN*s.eta*s.fa*s.z*Math.min(1,(s.tc/t)**s.r);
  let height=0,numerator=0,denominator=0,lower=0,shear=v(trial);
  const rows=levels.map(l=>{
   const row=one(qi,q=>q.story===l.story&&q.axis===axis);
   requireNear(row.height,l.height);
   if(!(row.mass>0)||!Number.isFinite(row.u))throw Error('Masa o desplazamiento inválido para método 2.');
   height+=l.height;
   return {...row,w:row.mass*height**k};
  });
  const sum=rows.reduce((a,b)=>a+b.w,0);
  requireNear(height,base.height);
  requireNear(rows[0].gravity,gravityKN,1e-5);
  for(const row of rows){
   const force=v(trial)*row.w/sum;
   requireNear(row.shear,shear,1e-4);
   requireNear(row.drift,Math.abs(row.u-lower),1e-8);
   numerator+=row.mass*row.u**2;
   denominator+=force*row.u;
   lower=row.u;
   shear-=force;
   const candidates=[...combined,...amplified,...single].filter(c=>c.story===row.story&&c.axis===axis);
   if(candidates.length!==(data.ax?11:7))throw Error('Cobertura de casos de deriva incompleta.');
   const critical=candidates.reduce((a,b)=>a.elasticDrift>b.elasticDrift?a:b);
   stories.push({...row,force,critical:critical.case,elastic:critical.elasticDrift,
    inelastic:critical.inelasticDrift,limit,withinDrift:critical.inelasticDrift<=limit});
  }
  // masa en t = wi/g, fuerzas en kN y desplazamientos en m.
  if(!(denominator>0))throw Error('Trabajo lateral no positivo para el método 2.');
  const t2=2*Math.PI*Math.sqrt(numerator/denominator),adopted=Math.min(t2,1.3*t1);
  if(!Number.isFinite(t2))throw Error('Período no finito.');
  periods.push({axis,t1,t2,cap:1.3*t1,adopted,baseKN:v(adopted),change:Math.abs(adopted/trial-1),
   rescale:v(adopted)>v(trial)+1e-6});
 }
 for(const c of cfg.cases.slice(2))for(const l of levels){
  const a=one(data.variants,r=>r.name===c.name&&r.story===l.story);
  const q=one(stories,r=>r.story===l.story&&r.axis==='XY'[c.axis]);
  requireNear(a.mass,q.mass);
  requireNear(a.dx,c.shift[0]*l.span[0]);
  requireNear(a.dy,c.shift[1]*l.span[1]);
  requireNear(a.edge.span,l.span[1-c.axis]);
  if(a.participation?.length!==2||!a.participation.every(v=>Number.isFinite(v)&&v>=.9&&v<=1.00001)||
   !(a.edge.average>0)||!(a.edge.maximum>=a.edge.average)||!Number.isFinite(a.edge.maximum))
   throw Error('Participación o respuesta de extremos inválida.');
  const ratio=a.edge.maximum/a.edge.average,ax=Math.min(3,Math.max(1,(ratio/1.2)**2));
  torsion.push({story:l.story,name:c.name,dx:a.dx,dy:a.dy,ratio,ax,target:(a.dx||a.dy)*ax});
 }
 if(data.ax)checkAx(cfg,data.ax,torsion,stories);
 return {periods,stories,torsion,appliedAx:!!data.ax,requiresAx:torsion.some(t=>t.ax>1+1e-6),designReady:false};
}

function compareDetails(cfg,first,second){
 const a=reviewBuilding(cfg,first),b=reviewBuilding(cfg,second);
 for(const table of ['directional','drifts','displacements']){
  for(const row of first.review[table]){
   const copy=one(second.review[table],r=>r.story===row.story&&r.case===row.case&&r.axis===row.axis);
   row.values.forEach((v,i)=>requireNear(v,copy.values[i],1e-7));
  }
 }
 if(first.ax&&second.ax){
  for(const row of first.ax.directional){
   const copy=one(second.ax.directional,r=>r.story===row.story&&r.case===row.case&&r.axis===row.axis);
   requireNear(row.values[0],copy.values[0],1e-7);
  }
  for(const c of first.ax.cases){
   const copy=one(second.ax.cases,r=>r.name===c.name);
   c.base[0].values.forEach((v,i)=>requireNear(v,copy.base[0].values[i],1e-5));
  }
 }
 if(a.appliedAx!==b.appliedAx)throw Error('Se perdió la amplificación torsional al reabrir.');
 for(const key of ['stories','periods','torsion'])for(const [i,row] of a[key].entries()){
  for(const [field,value] of Object.entries(row)){
   const other=b[key][i][field];
   if(typeof value==='number')requireNear(other,value,1e-7);
   else if(other!==value)throw Error('Cambió la revisión sísmica al reabrir.');
  }
 }
 return b;
}
module.exports={reviewBuilding,compareDetails};
