'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const {buildBaseExport}=require('../idea/export-base');
const {catalogEntry,reinforcedProject,verifyColumn}=require('../idea/catalog');
const {recover}=require('../idea/saved');
const {buildTransfer,supportGeometry,chooseThickness,transferSafe}=require('../safe/transfer');
const {supportReview}=require('./support-review');
const {linkSupportSafe}=require('../../support-link');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
async function fingerprint(file){
 const hash=crypto.createHash('sha256');
 for await(const block of require('node:fs').createReadStream(file,{highWaterMark:1024*1024}))hash.update(block);
 return hash.digest('hex');
}
const plain=x=>JSON.parse(JSON.stringify(x));
const read=async f=>JSON.parse((await fs.readFile(f,'utf8')).replace(/^\uFEFF/,''));
const folder=(root,review)=>path.join(root,'results-local','revision-r4',sha(review.sourceHash));
const key=(model,r)=>sha(JSON.stringify([r.sourceHash,r.jobId,r.reportSha256,model.basePlates]));
function unique(items,test,label){
 const hits=items.filter(test);
 if(hits.length!==1)throw Error('Registro ausente o ambiguo · '+label);
 return hits[0];
}
function summary(result,anchorCount){
 if(!result.originalDataMatch||result.modified||!['review','failed'].includes(result.state))
  throw Error('IDEA sin cálculo compatible o con operaciones modificadas.');
 if(anchorCount&&new Set(result.details.filter(d=>d.group==='CheckResAnchor'&&d.name).map(d=>d.name)).size!==anchorCount)
  throw Error('El cálculo no identifica todos los anclajes.');
 const critical=['CheckResAnchor','CheckResWeld','CheckResConcreteBlock'].map(group=>{
  const rows=result.details.filter(d=>d.group===group);
  if(!rows.length||rows.some(r=>r.unity==null||r.unity===''||!Number.isFinite(+r.unity)||+r.unity<0))
   throw Error('Falta utilización de '+group);
  const {name,effect,unity}=rows.reduce((a,b)=>+a.unity>=+b.unity?a:b);
  return {group,name,effect,percent:+unity};
 });
 return {state:result.state,checks:result.checks,critical,effects:result.effects};
}
async function integrate(tools,model,plan,job,{trial,calculated,foundation,replay}){
 const review=supportReview(model,plan,job),files=[];
 async function track(file){
  const data=await fs.readFile(file);
  files.push({file:path.resolve(file),digest:sha(data)});
  return data;
 }
 const reportHash=sha(await track(path.join(job.folder,'report.json')));
 const rows=JSON.parse(await track(path.join(trial,'relectura.json')));
 const {projects}=JSON.parse(await track(path.join(trial,'optimizacion.json')));
 const {summary:list}=unique(projects,p=>p.summary.length===model.basePlates.length&&
  model.basePlates.every(a=>p.summary.some(d=>d.member===a.member)),'proyecto R4');
 const candidate={...model,basePlates:list.map(d=>d.assignment)};
 // La propuesta cambia el hash del .estruct. Solo se admiten cambios sin efecto
 // en ningún campo del plan mecánico. SAFE conserva el proyecto ETABS de origen.
 const originalPlan={...plan};
 delete originalPlan.sourceHash;
 const {sourceHash:candidateHash,...proposedPlan}=require('./static-plan').createStaticPlan(candidate);
 if(!equal(originalPlan,proposedPlan))throw Error('R4 exige un nuevo análisis ETABS.');
 const previous=JSON.parse(await track(foundation));
 if(previous.sourceHash!==plan.sourceHash||previous.reportSha256!==review.reportSha256||
    previous.jobId!==job.id||!previous.soil?.design)throw Error('Cimentación de otra revisión o sin parámetros.');
 const reference=JSON.parse(await track(previous.proof));
 if(!reference.meshChecked||reference.sha256!==sha(await track(reference.file))||
    !equal(previous.soil,reference.soil)||previous.sha256!==reference.sha256)
  throw Error('Referencia SAFE sin mallas o con datos modificados.');
 const transfer=buildTransfer(plan,job);
 transfer.supports=supportGeometry(candidate,plan,job.report);
 const proposals=[];
 for(const {member,assignment,after:q,control,before} of list){
  const row=unique(rows,r=>r.member===member&&r.sourceHash===plan.sourceHash,member);
  const base=model.basePlates.find(a=>a.member===member);
  const expected=base.family==='BP8R'&&base.baseSeries==='E'&&assignment.family==='BP4R'?
   {...base,family:'BP4R',baseSeries:'C',...require('../../idea-pedestal').reinforcedGeometry('BP4R','C').pedestal}:base;
  if(!equal(assignment,expected))throw Error('Asignación de origen incompatible · '+member);
  const initial=catalogEntry(buildBaseExport(model,plan,job.report,member));
  const options=assignment.family?{plate:q.plate,rib:q.rib,height:q.height,firstLeg:control.weldDesign.trials[0].leg_mm}:undefined;
  const input={...buildBaseExport(candidate,plan,job.report,member,options),reportHash};
  const c=catalogEntry(input),full=assignment.family?reinforcedProject(input):input;
  if(assignment.member!==member||row.reportHash!==reportHash||!equal(plain(input.section),row.section)||
     !equal(plain(full.reinforcement||null),row.detail||null)||!equal(plain(input.preliminary.review),control)||
     initial.plate.thickness!==before.plate||initial.ribs.length!==before.ribs||
     !equal(plain(full.effects||[{name:'U1',forces:input.forces}]),row.effects)||
     path.basename(row.file)!==row.file)throw Error('Detalle o efectos incompatibles · '+member);
  if(!full.reinforcement&&['depth_mm','width_mm','thickness_mm','weld_mm','anchorPitch_mm','anchorEmbedment_mm','pedestal_m']
    .some(k=>!equal(input.preliminary[k],row.evidence.predimensionamiento[k])))throw Error('BP1 distinta del original.');
  if(full.reinforcement)verifyColumn(full,row.evidence);
  else if(c.effects.slice(1).some(e=>Object.values(e.forces).some(v=>v!==0)))throw Error('BP1 sin cobertura completa.');
  const original=await track(path.join(trial,row.file));
  if(sha(original).toUpperCase()!==row.evidence.archivoSha256)throw Error('Original sustituido · '+member);
  const name=unique(await fs.readdir(calculated),f=>/^\d+-/.test(f)&&f.endsWith('-'+member+'-'+c.family+'-R4.ideaCon'),member);
  const saved=await track(path.join(calculated,name));
  const idea=summary(await recover(tools,c,original,saved),c.anchors.length);
  const {detail}=unique(transfer.supports,s=>s.base===c.node.id,member);
  detail.plate.thickness=c.plate.thickness/1000;
  if(c.ribs.length)detail.stiffeners=c.ribs;
  proposals.push({candidateHash,base:c.node.id,member,previous:initial.family,family:c.family,plate:c.plate,ribs:c.ribs,
   anchors:c.anchors,pedestal:c.pedestal,governing:c.governing,idea,original:sha(original),saved:sha(saved)});
 }
 const input=chooseThickness(transfer,previous.soil,30,true);
 if(input.layout.some(l=>l.review))throw Error('Interferencia en la propuesta.');
 delete input.layout;
 const archive=replay&&(await read(replay)).iterations;
 if(replay&&!archive?.length)throw Error('Faltan mallas en el informe SAFE R4.');
 const data=await transferSafe(tools,model,input,archive);
 if(!data.meshChecked||!data.integral||archive&&archive.length!==data.iterations.length)
  throw Error('Secuencia de mallas incompleta.');
 for(const step of data.iterations){
  for(const name of ['Cimentaciones.fdb','tablas.json','transferencia.json','cotejo.json']){
   const file=path.resolve(path.dirname(step.file),name);
   const digest=await fingerprint(file);
   files.push({file,digest});
   if(name==='Cimentaciones.fdb'&&digest!==step.sha256||name==='tablas.json'&&digest!==step.tableHash)
    throw Error('Cambió la evidencia SAFE.');
  }
 }
 for(const s of review.supports){
  const p=unique(proposals,p=>p.base===s.base&&p.member===s.member,s.base);
  const safe=linkSupportSafe({data,key:'R4',native:true},review,s,'R4');
  if(!safe.design||!safe.analysis?.length||!safe.integral)throw Error('SAFE incompatible · '+s.base);
  const prior=linkSupportSafe({data:reference,key:'prev',native:true},review,s,'prev');
  if(!prior.analysis?.length||!prior.design)throw Error('Referencia SAFE incompatible · '+s.base);
  p.reference={sha256:prior.sha256,analysis:prior.analysis,side:prior.footing.side,
   thickness:prior.footing.thickness,punch:prior.design.punch.ratio};
  p.safe={...safe,note:'Ensayo R4 archivado con suelo propio.',soil:data.soil};
 }
 const target=folder(tools.root,review);
 await fs.mkdir(target,{recursive:true});
 const bytes=JSON.stringify({key:key(model,review),files,proposals});
 const file=path.join(target,sha(bytes)+'.json');
 await fs.writeFile(file,bytes);
 await fs.writeFile(path.join(target,'actual'),sha(bytes));
 return {file,components:data.count,converged:data.converged,pending:data.integral.pending};
}
async function attach(root,model,review){
 const dir=folder(root,review);
 try{
  const id=await fs.readFile(path.join(dir,'actual'),'utf8').catch(e=>{if(e.code!=='ENOENT')throw e});
  if(id===undefined)return;
  if(!/^[a-f0-9]{64}$/.test(id))throw Error();
  const bytes=await fs.readFile(path.join(dir,id+'.json'));
  if(sha(bytes)!==id)throw Error();
  const record=JSON.parse(bytes);
  if(record.key!==key(model,review))throw Error();
  for(const {file,digest} of record.files)if(await fingerprint(file)!==digest)throw Error();
  const linked=review.supports.map(s=>unique(record.proposals,p=>p.base===s.base&&p.member===s.member,s.base));
  // Recuperar el cálculo de la propuesta desde la misma evidencia sellada.
  // La placa del proyecto puede tener otra familia y otra combinación crítica.
  const manifest=unique(record.files,f=>path.basename(f.file)==='optimizacion.json','optimización');
  const source=await fs.readFile(manifest.file);
  if(sha(source)!==manifest.digest)throw Error();
  const items=JSON.parse(source).projects.flatMap(p=>p.summary);
  for(const p of linked){
   const {control,assignment}=unique(items,x=>x.member===p.member&&equal(x.control.governing,p.governing),p.member);
   if((assignment.family||'BP1')!==p.family)throw Error();
   p.control=control;
  }
  review.supports.forEach((s,i)=>s.r4=linked[i]);
 }catch{review.r4Issue='R4 sin vínculo vigente. Revisa asignaciones, informe y archivos de ensayo.'}
}
module.exports={integrate,attach,summary,key};
