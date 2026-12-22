'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const {buildBaseExport}=require('./export-base');
const {catalogEntry,reinforcedProject}=require('./catalog');
const {recover}=require('./saved');
const {trialBatch}=require('./trial');
const {buildTransfer,supportGeometry,chooseThickness}=require('../safe/transfer');
const {reinforcedGeometry}=require('../../idea-pedestal');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex').toUpperCase();
const read=async f=>JSON.parse((await fs.readFile(f,'utf8')).replace(/^\uFEFF/,''));

// El cálculo previo habilita una búsqueda. Nunca se escala su utilización a otro detalle.
function limits(result){
 if(result.originalDataMatch!==true||result.state!=='review'||result.modified||result.details.some(x=>x.status!=='true'))
  throw Error('Referencia modificada, fallida o sin resumen.');
 function maximum(group){
  const rows=result.details.filter(x=>x.group===group);
  if(!rows.length||rows.some(x=>x.unity==null||x.unity===''||!Number.isFinite(+x.unity)||+x.unity<0||+x.unity>100))
   throw Error('Falta comprobación válida de '+group);
  return Math.max(...rows.map(x=>+x.unity));
 }
 const anchor=maximum('CheckResAnchor'),weld=maximum('CheckResWeld'),block=maximum('CheckResConcreteBlock');
 return {anchor,weld,block,compact:Math.max(anchor,weld,block)<50};
}
async function referenceData(tools,folder,input,exports){
 const c=catalogEntry(input);
 const files=(await fs.readdir(folder)).filter(f=>/^\d+-/.test(f)&&f.includes('-'+c.member+'-'+c.family+'-')&&f.endsWith('.ideaCon'));
 if(files.length!==1)throw Error('Archivo de referencia ausente o ambiguo para '+c.member);
 const file=path.join(folder,files[0]),bytes=await fs.readFile(file);
 const original=await fs.readFile(file+'.backup'),hash=sha(original),dir=exports.get(hash);
 if(!dir)throw Error('Original sin trazabilidad para '+c.member);
 const old=catalogEntry(await read(path.join(dir,'entrada.json')));
 for(const key of ['sourceHash','reportHash','node','member','family','plate','anchors','ribs','head','pedestal','section','effects'])
  if(!equal(JSON.parse(JSON.stringify(c[key]??null)),old[key]??null))throw Error(c.member+' · referencia distinta en '+key);
 if(c.family==='BP1'&&c.effects.slice(1).some(e=>Object.values(e.forces).some(v=>v!==0)))
  throw Error('BP1 solo incluye U1. Hay otras combinaciones activas.');
 const result=await recover(tools,c,original,bytes);
 return {...limits(result),original:hash,calculated:sha(bytes),file:files[0]};
}
function quantities(p){
 const ribs=p.stiffeners_mm||[];
 const steel=p.steelEstimate_kg??(p.width_mm*p.depth_mm*p.thickness_mm+
  4*Math.PI*p.anchorDiameter_mm**2/4*(p.anchorEmbedment_mm+p.thickness_mm))*7.85e-6;
 return {steel,pedestal:p.pedestal_m.reduce((x,y)=>x*y,1),plate:p.thickness_mm,leg:p.weld_mm,
  ribs:ribs.length,height:ribs[0]?.height,rib:ribs[0]?.thickness,governing:p.review.governing};
}
function variants(ctx,a,base,ref){
 const {model,plan,job,reportHash}=ctx;
 const p=base.preliminary,initial=quantities(p);
 const choices=[{a,input:base,q:initial}],errors=new Set();
 if(!p.family||!a.castInHead||a.concreteAnchorage||!a.baseSeries)return {choices,errors:[],tested:0};
 const assignments=[a];
 if(ref.compact&&a.family==='BP8R'&&a.baseSeries==='E')
  assignments.push({...a,family:'BP4R',baseSeries:'C',...reinforcedGeometry('BP4R','C').pedestal});
 let tested=0;
 for(const alt of assignments){
  const g=reinforcedGeometry(alt.family,alt.baseSeries);
  const candidate={...model,basePlates:model.basePlates.map(b=>b===a?alt:b)};
  const options=[];
  for(const plate of (ref.compact?[19,22,25]:[55,60]).filter(t=>t<=p.thickness_mm))
   for(const rib of ref.compact?[12,14,16]:[16])
    for(const height of ref.compact?[g.ribHeight-75,g.ribHeight-50,g.ribHeight]:[g.ribHeight]){
     tested++;
     try{
      const trial={plate,rib,height,firstLeg:ref.compact?8:12};
      const input={...buildBaseExport(candidate,plan,job.report,a.member,trial),reportHash};
      const q=quantities(input.preliminary);
      if(!Number.isFinite(q.governing.ratio)||q.governing.ratio>.90||q.steel>initial.steel||q.leg>initial.leg)
       throw Error('Fuera de la reserva interna o del consumo inicial.');
      reinforcedProject(input);
      options.push({a:alt,input,q});
     }catch(e){errors.add(e.message)}
    }
  options.sort((x,y)=>x.q.steel-y.q.steel||x.q.leg-y.q.leg);
  if(options.length)choices.push(options[0]);
 }
 return {choices,errors:[...errors],tested};
}
function foundationCheck(ctx,set){
 const {model,plan,job,foundation}=ctx;
 if(foundation.sourceHash!==plan.sourceHash||!foundation.soil?.design)throw Error('Faltan parámetros del ensayo de cimentación.');
 const transfer=buildTransfer(plan,job);
 transfer.supports=supportGeometry({...model,basePlates:set.map(x=>x.a)},plan,job.report);
 for(const {input} of set){
  const detail=transfer.supports.find(s=>s.base===input.node.id).detail,p=input.preliminary;
  detail.plate.thickness=p.thickness_mm/1000;
  if(p.family)detail.stiffeners=p.stiffeners_mm;
 }
 const f=chooseThickness(transfer,foundation.soil,30,true);
 if(f.layout.some(l=>l.review))throw Error('Interferencia o armado pendiente.');
 const {steel,concrete,cm}=f.optimization.selected;
 return {steel,concrete,cm,layout:f.layout.map(l=>({base:l.base,side:l.side,clearance:l.cage.ties.clearance}))};
}
async function optimizeConnections(tools,contexts,folder,preview){
 const exports=new Map(),root=path.join(tools.root,'results-local','idea-exports');
 for(const id of await fs.readdir(root)){
  if(!/^[0-9a-f-]{36}$/.test(id))continue;
  const dir=path.join(root,id);
  try{exports.set((await read(path.join(dir,'resultado.json'))).archivoSha256,dir)}
  catch(e){if(e.code!=='ENOENT')throw e}
 }
 const trials=[],projects=[];
 for(const ctx of contexts){
  const {model,plan,job,reportHash}=ctx,rows=[];
  for(const a of model.basePlates){
   const base={...buildBaseExport(model,plan,job.report,a.member),reportHash};
   const ref=await referenceData(tools,folder,base,exports);
   const row=variants(ctx,a,base,ref);
   rows.push({...row,ref,member:a.member});
  }
  const baseline=rows.map(r=>r.choices[0]),start=foundationCheck(ctx,baseline);
  const mass=set=>set.reduce((v,x)=>v+x.q.steel,0);
  const sets=rows.reduce((sets,r)=>{
   if(sets.length*r.choices.length>128)throw Error('Demasiadas alternativas para el ensayo.');
   return sets.flatMap(s=>r.choices.map(x=>s.concat(x)));
  },[[]]);
  const checks=[],cache=new Map();
  let best=baseline,final=start;
  for(const set of sets.sort((a,b)=>mass(a)-mass(b))){
   const key=JSON.stringify(set.map(x=>[x.a,x.q.plate,x.q.rib,x.q.height]));
   const check={series:set.map(x=>x.a.family||'BP1'),kg:mass(set)};
   checks.push(check);
   try{
    if(!cache.has(key))cache.set(key,foundationCheck(ctx,set));
    const f=cache.get(key);
    if(f.concrete>start.concrete+1e-8||f.steel+mass(set)>start.steel+mass(baseline)+1e-8)throw Error('Aumenta el consumo conjunto.');
    best=set;final=f;break;
   }catch(e){check.reason=e.message}
  }
  const summary=best.map(({a,input,q},i)=>{
   if(!Number.isFinite(q.governing.ratio)||q.governing.ratio>1)throw Error('Revisar '+a.member);
   trials.push(input.preliminary.family?reinforcedProject(input):input);
   const {member,ref,choices,tested,errors}=rows[i];
   return {member,ref,tested,errors,assignment:a,control:input.preliminary.review,before:choices[0].q,after:q};
  });
  projects.push({summary,start,final,checks});
 }
 const result=await trialBatch(tools,trials,preview);
 await fs.writeFile(path.join(result.folder,'optimizacion.json'),JSON.stringify({projects,status:'Propuesta sin recalcular en IDEA ni SAFE'},null,2),{flag:'wx'});
 return result;
}
module.exports={optimizeConnections,limits};
