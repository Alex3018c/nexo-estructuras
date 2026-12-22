'use strict';
// NEC-SE-DS 5.2. Pórticos con diafragma rígido y paños rectangulares.
// El contorno se evalúa sobre la unión de los paños, sin sumar áreas solapadas.
function footprint(panels){
 const sorted=k=>[...new Set(panels.flat().map(n=>n[k]))].sort((a,b)=>a-b);
 const xs=sorted('x'),ys=sorted('y'),nx=xs.length-1,ny=ys.length-1;
 if(!nx||!ny||nx*ny>250000)throw Error('Contorno de piso vacío o demasiado complejo.');
 const cells=Array.from({length:nx},()=>new Uint8Array(ny));
 for(const nodes of panels){
  const x=[...new Set(nodes.map(n=>xs.indexOf(n.x)))].sort((a,b)=>a-b);
  const y=[...new Set(nodes.map(n=>ys.indexOf(n.y)))].sort((a,b)=>a-b);
  if(nodes.length!==4||x.length!==2||y.length!==2)throw Error('La clasificación requiere paños rectangulares alineados con X/Y.');
  for(let i=x[0];i<x[1];i++)for(let j=y[0];j<y[1];j++){
   if(cells[i][j])throw Error('Paños solapados en la revisión de planta.');
   cells[i][j]=1;
  }
 }
 const occupied=(i,j)=>cells[i]?.[j]===1;
 const width=xs[nx]-xs[0],depth=ys[ny]-ys[0];
 let area=0,opening=0,groups=0;
 const corners=[];
 for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){
  if(occupied(i,j)){area+=(xs[i+1]-xs[i])*(ys[j+1]-ys[j]);continue}
  if(cells[i][j])continue;
  const stack=[[i,j]],voids=[];
  let exterior=false;
  while(stack.length){
   const [a,b]=stack.pop();
   if(a<0||b<0||a>=nx||b>=ny){exterior=true;continue}
   if(cells[a][b])continue;
   cells[a][b]=2;voids.push([a,b]);
   stack.push([a+1,b],[a-1,b],[a,b+1],[a,b-1]);
  }
  for(const [a,b] of voids){
   if(!exterior){opening+=(xs[a+1]-xs[a])*(ys[b+1]-ys[b]);continue}
   for(const u of [-1,1])for(const v of [-1,1]){
    if(!occupied(a+u,b)||!occupied(a,b+v)||!occupied(a+u,b+v))continue;
    let x=a,y=b;
    while(occupied(x,b+v)&&!occupied(x,b))x-=u;
    while(occupied(a+u,y)&&!occupied(a,y))y-=v;
    corners.push([Math.abs(xs[x+(u>0?1:0)]-xs[a+(u>0?1:0)])/width,
     Math.abs(ys[y+(v>0?1:0)]-ys[b+(v>0?1:0)])/depth]);
   }
  }
 }
 for(let i=0;i<nx;i++)for(let j=0;j<ny;j++)if(occupied(i,j)){
  groups++;
  const stack=[[i,j]];
  while(stack.length){
   const [a,b]=stack.pop();if(!occupied(a,b))continue;
   cells[a][b]=3;stack.push([a-1,b],[a+1,b],[a,b-1],[a,b+1]);
  }
 }
 if(groups!==1)throw Error('Paños desconectados. Revisa los diafragmas antes de clasificar.');
 return {area,openRatio:opening/(area+opening),corners};
}
function geometry(m,cfg){
 if(!cfg.review||cfg.baseShear.systems.includes('walls'))
  throw Error('La clasificación automática requiere pórticos con revisión por piso. Los sistemas con muros o duales requieren evaluación específica.');
 const nodes=new Map(m.nodes.map(n=>[n.id,n])),floor=m.floorSystem;
 const checks=m.project.site.seismic.analysis.floorChecks||[];
 const ds=floor.diaphragms.slice().sort((a,b)=>a.z-b.z);
 if(ds.length!==cfg.review.levels.length||checks.some(r=>!ds.some(d=>d.id===r.id)))throw Error('Revisa la correspondencia de niveles y diafragmas.');
 const floors=cfg.review.levels.map((level,index)=>{
  const d=ds[index];
  const values=checks.find(r=>r.id===d.id)?.values;
  const panels=floor.panels.filter(p=>p.diaphragm===d.id).map(p=>p.nodes.map(id=>nodes.get(id)));
  const members=m.elements.map(e=>({type:e.type,a:nodes.get(e.start),b:nodes.get(e.end)}));
  const columns=members.filter(({type,a,b})=>type==='column'&&Math.max(a.z,b.z)===d.z&&Math.min(a.z,b.z)<d.z);
  if(columns.some(({a,b})=>a.x!==b.x||a.y!==b.y))throw Error('Hay columnas inclinadas. Se requiere revisión específica.');
  const top=columns.map(({a,b})=>a.z===d.z?a:b);
  const edges=['y','x'].map(k=>{
   const coords=top.map(n=>n[k]);
   if(new Set(coords).size<2)throw Error('Faltan alineaciones resistentes en '+level.story);
   return [Math.min(...coords),Math.max(...coords)].map(value=>({value,ids:top.filter(n=>n[k]===value).map(n=>n.id)}));
  });
  const skew=members.some(({type,a,b})=>type==='beam'&&a.z===d.z&&b.z===d.z&&Math.abs(a.x-b.x)>1e-7&&Math.abs(a.y-b.y)>1e-7);
  return {story:level.story,...(values?{values}:{}),...footprint(panels),edges,skew,span:edges.map(s=>s[1].value-s[0].value).reverse()};
 });
 return {method1:[...cfg.baseShear.ta],roof:m.project.site.seismic.analysis.autoRegularity==='roof',floors};
}
function classify(cfg,state){
 const d=state.details;
 const review=require('./building-review').reviewBuilding(cfg,d);
 return evaluate(cfg,state,review);
}
function evaluate(cfg,state,review){
 const {floors,roof}=cfg.auto,d=state.details;
 if(d.driftEdges?.length!==4*floors.length)throw Error('Faltan derivas nodales de extremos.');
 const pending=new Set();
 const rows=floors.map((f,i)=>{
  const edges=cfg.cases.slice(2).map(c=>{
   const entries=d.driftEdges.filter(a=>a.name===c.name&&a.story===f.story);
   const ends=entries[0]?.ends;
   if(entries.length!==1||ends?.length!==2||!ends.every((e,j)=>f.edges[c.axis][j].ids.includes(e.id)&&Number.isFinite(e.drift)&&e.drift>=0))
    throw Error('Derivas extremas incompatibles en '+f.story);
   const [a,b]=ends.map(e=>e.drift),ratio=a+b?2*Math.max(a,b)/(a+b):1;
   return {name:c.name,a,b,ratio};
  });
  const axes=['X','Y'].map(axis=>{
   const q=review.stories.find(v=>v.story===f.story&&v.axis===axis);
   if(!(q.drift>0))throw Error('Rigidez indeterminada en '+f.story);
   return {axis,mass:q.mass,k:q.shear/q.drift};
  });
  if(Math.abs(axes[0].mass-axes[1].mass)>1e-6)throw Error('Masa de piso contradictoria entre ejes.');
  const upper=floors[i+1];
  return {story:f.story,edges,axes,mass:axes[0].mass,span:f.span,area:f.area,
   P1:edges.some(e=>e.ratio>1.2),P2:f.corners.some(([x,y])=>x>.15&&y>.15),
   P3:f.openRatio>.5,P4:f.skew,E1:false,E2:false,
   E3:!!upper&&f.span.some((w,j)=>Math.max(w,upper.span[j])>1.3*Math.min(w,upper.span[j]))};
 });
 for(let i=0;i<rows.length-1;i++){
  const row=rows[i],up=rows[i+1],lighterRoof=roof&&i===rows.length-2&&up.mass<row.mass;
  const lowerData=floors[i].values,upperData=floors[i+1].values;
  if(floors[i].shear&&floors[i+1].shear){
   row.shearRatios=floors[i].shear.map((k,j)=>k/floors[i+1].shear[j]);
   row.P3||=row.shearRatios.some(r=>Math.abs(r-1)>.5+1e-9);
  }else if(lowerData?.[0]&&upperData?.[0]){
   row.inPlaneRatio=lowerData[0]/upperData[0];
   row.P3||=Math.abs(row.inPlaneRatio-1)>.5;
  }else pending.add('variación de rigidez en el plano');
  row.E2=!lighterRoof&&Math.max(row.mass,up.mass)>1.5*Math.min(row.mass,up.mass);
  for(const [j,a] of row.axes.entries()){
   if(lowerData?.[j+1]&&upperData?.[j+1]){
    a.strengthRatio=lowerData[j+1]/upperData[j+1];
    a.weak=a.strengthRatio<.7;
   }else pending.add('piso débil por resistencia');
   a.nextRatio=a.k/up.axes[j].k;
   const three=rows.slice(i+1,i+4);
   a.meanRatio=three.length===3?3*a.k/three.reduce((s,r)=>s+r.axes[j].k,0):null;
   a.soft=a.nextRatio<.7||(a.meanRatio!==null&&a.meanRatio<.8);
   row.E1||=a.soft;
  }
 }
 const penalty=(...types)=>rows.some(row=>types.some(t=>row[t])) ? .9 : 1;
 const phiP=penalty('P1','P2','P3')*penalty('P4'),phiE=penalty('E1')*penalty('E2','E3');
 const regularity=phiP*phiE<1?'irregular':'regular',minimumRatio=regularity==='regular' ? .8 : .85;
 const factor=cfg.importance/(cfg.structure.r*phiP*phiE),scale=factor*9.80665;
 const periods=review.periods.map(p=>p.adopted);
 const change=Math.max(...review.periods.map(p=>p.change));
 const stable=change<=.1&&cfg.structure.phiP===phiP&&cfg.structure.phiE===phiE&&
  cfg.baseShear.minimumRatio===minimumRatio&&review.periods.every((p,i)=>Math.abs(p.baseKN-state.adjustments[i].static)<=1e-5*Math.max(1,p.baseKN));
 if(review.requiresAx&&!review.appliedAx)pending.add('amplificación torsional Ax');
 return {pending:[...pending],rows,periods,phiP,phiE,regularity,minimumRatio,factor,scale,change,stable};
}
function advance(cfg,next){
 return {...cfg,scale:next.scale,factor:next.factor,
  structure:{...cfg.structure,phiP:next.phiP,phiE:next.phiE,regularity:next.regularity},
  baseShear:{...cfg.baseShear,ta:next.periods,minimumRatio:next.minimumRatio}};
}
function resolve(cfg,first,second,validate){
 if(!Array.isArray(first.history)||!first.history.length||first.history.length>5)throw Error('Falta trazabilidad de iteraciones NEC.');
 const steps=[];
 for(const state of [...first.history,first]){
  if(validate)validate(state,cfg);
  const next=classify(cfg,state);
  steps.push({phiP:cfg.structure.phiP,phiE:cfg.structure.phiE,ta:cfg.baseShear.ta,periods:next.periods,change:next.change,base:state.adjustments[0].static});
  if(state===first){
   const reopened=classify(cfg,second);
   for(const [i,row] of next.rows.entries())for(const [j,e] of row.edges.entries()){
    const other=reopened.rows[i].edges[j];
    if(Math.abs(e.a-other.a)>1e-8||Math.abs(e.b-other.b)>1e-8)
     throw Error('Cambió la deriva de extremo al reabrir el EDB.');
   }
   if(!next.stable||!reopened.stable||JSON.stringify(next.rows.map(r=>[r.P1,r.P2,r.P3,r.P4,r.E1,r.E2,r.E3]))!==
     JSON.stringify(reopened.rows.map(r=>[r.P1,r.P2,r.P3,r.P4,r.E1,r.E2,r.E3])))throw Error('Clasificación o períodos sin convergencia tras reabrir.');
   return {cfg,classification:{...reopened,steps}};
  }
  cfg=advance(cfg,next);
 }
}
if(require.main===module){
 try{
  const {cfg,state}=JSON.parse(require('fs').readFileSync(0,'utf8').replace(/^\uFEFF/,''));
  console.log(JSON.stringify(classify(cfg,state)));
 }catch(e){console.log(e.message);process.exitCode=1}
}
module.exports={classify,geometry,footprint,resolve,advance,evaluate};
