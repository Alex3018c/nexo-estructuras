'use strict';
const {classify}=require('../../slabs');
function prepare(model,plan,review,mesh){
 const nodes=new Map(plan.nodes.map(n=>[n.id,n]));
 const rows=classify(model);
 check(review.sourceHash===plan.sourceHash&&review.panels.length>0,'revisión no coincidente');
 check(!plan.static.loads.some(l=>plan.static.combinations.some(c=>c.purpose==='strength'&&c.terms.some(t=>
  plan.static.cases.find(x=>x.id===t.case)?.terms.some(a=>a.pattern===l.pattern)))),'cargas de barra o nudo no transferibles por paño');
 const panels=review.panels.map((p,i)=>{
  if(!p.bars)throw Error('Completa antes el armado de '+p.id);
  const r=rows.find(v=>v.id===p.id),panel=plan.floorSystem.panels.find(v=>v.id===p.id);
  const g=r.geometry,[x0,,y0]=g.bounds;
  check(p.cases.every(c=>c.q>0)&&g.width>=2*mesh&&g.depth>=2*mesh&&
   Math.ceil(g.width*2/mesh)*Math.ceil(g.depth*2/mesh)<=2500,'luz, presión o malla fuera de alcance');
  if(p.assigned==='XY'&&!p.cases.every(c=>c.strips))throw Error('Repite la estática de ETABS para obtener momentos por elemento.');
  check(plan.materials.find(t=>t.id===r.material)?.poisson===.2,'se requiere ν = 0,20 para el hormigón');
  const frames=[],columns=[];
  const levels=plan.elements.filter(b=>b.type==='column'&&[b.start,b.end].some(k=>panel.nodes.includes(k)));
  function section(b){
   const s=plan.sections.find(v=>v.id===b.section);
   if(!s||s.shape!=='RECT'||s.material!==r.material||b.angle||b.insertion||b.releases||b.modifiers)throw Error('Se requiere hormigón rectangular centrado sin liberaciones en '+b.id);
   return {id:b.id,w:s.width,h:s.depth};
  }
  for(const b of levels){
   const a=nodes.get(b.start),z=nodes.get(b.end);
   if(a.x!==z.x||a.y!==z.y||a.z>=z.z)throw Error('Columna incompatible '+b.id);
   columns.push({...section(b),x:a.x-x0,y:a.y-y0,offset:a.z===g.z?z.z-g.z:a.z-g.z});
  }
  if(panel.nodes.some(id=>levels.filter(c=>c.end===id).length!==1||levels.filter(c=>c.start===id).length>1))throw Error('Se requieren cuatro columnas inferiores por paño.');
  check(columns.every(c=>Math.abs(c.w-c.h)<1e-8),'se requieren columnas cuadradas para reproducir los ejes de SAFE');
  const cases=p.cases.map((c,j)=>{
   const comb=plan.static.combinations.find(v=>v.id===c.combo);
   const factor=id=>comb.terms.reduce((v,t)=>v+t.factor*plan.static.cases.find(s=>s.id===t.case).terms.reduce((s,a)=>s+(a.pattern===id?a.factor:0),0),0);
   const dead=plan.static.patterns.reduce((v,t)=>v+factor(t.id)*t.selfWeightMultiplier,0);
   return {...c,key:'R'+(j+1),pattern:'NX'+(j+1),dead};
  });
  for(const [j,e] of r.edges.entries()){
   const b=plan.elements.find(v=>v.id===e.beam),s=section(b);
   const a=nodes.get(b.start),z=nodes.get(b.end);
   const loads=cases.map(c=>{
    let q=s.w*s.h*r.gamma*c.dead;
    for(const k of e.neighbors){
     const t=rows.find(v=>v.id===k);
     if(t.type!=='filled_deck')throw Error('Paño macizo contiguo. Requiere modelo continuo de piso.');
     if(t.assigned!==(j%2?'X':'Y'))continue;
     const d=plan.floorSystem.panels.find(v=>v.id===k);
     const terms=plan.static.combinations.find(v=>v.id===c.combo).terms;
     const live=terms.reduce((v,f)=>v+f.factor*plan.static.cases.find(v=>v.id===f.case).terms.reduce((w,u)=>w-u.factor*(d.loads.find(l=>l.pattern===u.pattern)?.value??0),0),0);
     q+=(live+t.weight*c.dead)*(j%2?d.width:d.depth)/2;
    }
    return q;
   });
   frames.push({...s,x:a.x-x0,y:a.y-y0,X2:z.x-x0,Y2:z.y-y0,loads});
  }
  return {id:p.id,axis:r.assigned,name:'P'+(i+1),x:g.width,y:g.depth,fc:r.fc,E:r.E,t:p.h/1000,columns,frames,cases};
 });
 return {panels,mesh,cover:review.options.cover/1000,hash:plan.sourceHash};
}

const {records,number}=require('./analysis');
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
function check(ok,msg){if(!ok)throw Error('SAFE · '+msg)}
function read(p,d,config,mesh){
 check(d.id===p.id&&d.hash===config.hash&&d.mesh===mesh&&d.version,'resultado de otra revisión');
 const prefs=records(d.preferences)[0];
 check(number(prefs.CoverTop)===config.cover&&number(prefs.CoverBot)===config.cover&&prefs.InnerLayer==='Layer B'&&number(prefs.BarSize)===12,'recubrimiento o capas distintos');
 const expected=[1,1,1,p.axis==='Y'?.001:1,p.axis==='X'?.001:1,p.axis==='XY'?1:.001,1,1,1,1];
 check(expected.every((x,i)=>d.modifiers[i]===x),'rigidez de placa distinta');
 const combos=records(d.combinations),forces=records(d.forces),flex=records(d.flexure),reactions=records(d.restraints);
 check(combos.length===p.cases.length&&records(d.strips).length===6,'inventario de franjas o combinaciones');
 const balances=p.cases.map((c,i)=>{
  check(combos.some(v=>v.ComboType==='Strength'&&v.ComboName===c.key),'falta '+c.combo);
  const applied=c.q*p.x*p.y+p.frames.reduce((s,b)=>s+b.loads[i]*Math.hypot(b.X2-b.x,b.Y2-b.y),0);
  const rows=reactions.filter(r=>r.OutputCase===c.pattern);
  const sum=rows.reduce((s,r)=>s+number(r.FZ),0);
  check(rows.length>=4&&Math.abs(applied-sum)<.01,'no cierra el equilibrio vertical en '+p.id+' '+c.combo);
  return {combo:c.combo,applied,sum};
 });
 const bands=[];
 for(const axis of ['X','Y'])for(let i=1;i<=3;i++){
  const layer=axis==='X'?'A':'B',name='S'+layer+i;
  const length=axis==='X'?p.x:p.y,total=axis==='X'?p.y:p.x;
  const width=total/(i===2?2:4),center=total*[.125,.5,.875][i-1];
  const cases=p.cases.map(c=>{
   const rows=forces.filter(v=>v.StripObject===name&&v.OutputCase===c.pattern&&v.CaseType==='LinStatic');
   const stations=rows.map(v=>{
    const x=number(v.Station);
    check(Math.abs(number(v.CutWidth)-width)<1e-5&&Math.abs(number(v['Global'+axis])-x)<1e-4&&
     Math.abs(number(v[axis==='X'?'GlobalY':'GlobalX'])-center)<1e-4,'eje o ancho distinto en '+name);
    return {x,side:v.Location,m:number(v.M3)/width};
   });
   check(rows.length>=6&&Math.min(...stations.map(v=>v.x))===0&&Math.abs(Math.max(...stations.map(v=>v.x))-length)<1e-5,'franja incompleta '+name);
   return {combo:c.combo,top:Math.max(0,...stations.map(v=>-v.m)),bottom:Math.max(0,...stations.map(v=>v.m)),stations};
  });
  const rows=flex.filter(v=>v.StripObject===name);
  check(rows.length>=3&&rows.every(v=>v.Layer===layer&&v.Status&&(!number(v.ConcWidth)||Math.abs(number(v.ConcWidth)-width)<1e-5)),'diseño ausente o incompatible '+name);
  function face(key){
   const points=rows.map(r=>{
    const moment=number(r[key+'Moment']),area=number(r[key+'Area']),min=number(r[key+'AMin']);
    const c=p.cases.find(c=>c.key===r[key+'Combo']);
    check((c||!moment&&!area)&&area>=0&&min>=0,'combinación o acero inválido '+name);
    return {station:number(r.Station),moment:Math.abs(moment)/width,combo:c?.combo,as:Math.max(area,min)*1e6/width};
   });
   return {moment:Math.max(...points.map(t=>t.moment)),as:Math.max(...points.map(t=>t.as)),points};
  }
  bands.push({name,axis,width,cases,top:face('FTop'),bottom:face('FBot'),ok:rows.every(v=>v.Status==='OK'&&number(v.VArea)===0)});
 }
 return {version:d.version,mesh,balances,bands};
}
function compare(a,b){
 check(a.version===b.version,'cambió la versión');
 const differences=[];
 const compareValue=(name,key,x,y,tolerance)=>{
  const delta=Math.abs(x-y),limit=Math.max(tolerance,.05*Math.abs(y));
  differences.push({name,key,x,y,delta,limit,ok:delta<=limit});
 };
 for(const [i,t] of b.bands.entries()){
  const s=a.bands[i];
  for(const side of ['top','bottom']){
   for(const [j,c] of t.cases.entries())compareValue(t.name,c.combo+' '+side,s.cases[j][side],c[side],.25);
   compareValue(t.name,'Mu '+side,s[side].moment,t[side].moment,.25);
   compareValue(t.name,'As '+side,s[side].as,t[side].as,5);
  }
 }
 return {differences,converged:differences.every(x=>x.ok)};
}

// Contrastar M de flexión sin torsión en la misma sección y por metro.
// No interpolar a través de un salto de elemento ni de un apoyo.
function centers(panel,fine){
 const rows=[];
 for(const c of panel.cases)for(const strip of c.strips||[]){
  const band=fine.bands.find(b=>b.name===strip.name);
  const sample=band?.cases.find(b=>b.combo===c.combo);
  const center=strip.length/2;
  const e=strip.cuts.filter(t=>Math.abs(t.station-center)<1e-6).map(t=>t.moment/strip.width);
  const s=sample?.stations.filter(t=>Math.abs(t.x-center)<1e-5).map(t=>t.m);
  check(e.length&&sample&&Math.abs(strip.width-band.width)<1e-6,'corte incompatible');
  const etabs=Math.max(...e),safe=s.length?Math.max(...s):null;
  rows.push({combo:c.combo,name:strip.name,center,etabs,safe,delta:safe==null?null:safe-etabs});
 }
 return rows;
}
async function recover(folder,input,review){
 for(const p of input.panels){
  const r=review.panels.find(r=>r.id===p.id);
  const passes=[];
  for(const [prefix,mesh] of [['',input.mesh],['F',input.mesh/2]]){
   const raw=JSON.parse(await fs.readFile(path.join(folder,prefix+p.name+'.json'),'utf8'));
   passes.push(read(p,raw,input,mesh));
  }
  const [first,last]=passes;
  check(last.bands.every((t,i)=>t.cases.every((c,j)=>c.stations.length>first.bands[i].cases[j].stations.length)),'no se confirmó el refinamiento en '+p.id);
  r.safe={...compare(first,last),passes,centers:centers(r,last)};
  for(const b of r.bars){
   const bands=passes.flatMap(x=>x.bands).filter(t=>t.axis===b.axis);
   b.safeAs=Math.max(...bands.map(t=>t[b.face].as));
   b.safeMu=Math.max(...bands.map(t=>t[b.face].moment));
   b.covers=b.provided>=b.safeAs&&b.capacity>=b.safeMu;
  }
  if(!r.safe.converged)r.notes.push('SAFE sin convergencia. Revisar franjas antes de adoptar el armado.');
  if(r.bars.some(b=>!b.covers)||passes.some(x=>x.bands.some(t=>!t.ok)))r.notes.push('Revisar armado, estado o cortante de SAFE.');
 }
 return review;
}
async function transfer({root,execute,powershell},model,plan,review){
 const input=prepare(model,plan,review,.5);
 const id=crypto.randomUUID(),folder=path.join(root,'results-local','safe','losas-'+id);
 await fs.mkdir(folder,{recursive:true});
 const filename=path.join(folder,'input.json');
 await fs.writeFile(filename,JSON.stringify(input));
 await execute(powershell,['-NoProfile','-NonInteractive','-File',path.join(root,'connectors/safe/slabs.ps1'),'-InputPath',filename],{timeout:1800000});
 const result=await recover(folder,input,review);
 result.safeRun=id;
 await fs.writeFile(path.join(folder,'review.json'),JSON.stringify(result));
 return result;
}
module.exports={prepare,read,compare,recover,transfer,centers};