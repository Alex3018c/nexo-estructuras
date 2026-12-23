'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),{execFile}=require('node:child_process');
const net=require('node:net');
const {createPlan}=require('./plan'),{createStaticPlan}=require('./static-plan'),{renderReport}=require('./report'),{buildReview}=require('./static-review');
const {createImport}=require('./import-model');
const {fixture,replayFixture}=require('./native-static');
const {compileExchange,compileRebuildSettings,compileSteelRebuild,sha}=require('./rebuild-project');
const {compareReconstruction,tagGeneratedPoints}=require('./rebuild-compare');
const {compareDynamic}=require('./dynamic-compare');
const {compareSemirigid}=require('./semirigid-compare');
const {mapModeShapes}=require('./mode-shapes');
const {prepareSpectrum}=require('./nec-spectrum');
const {prepareNecDesign}=require('./nec-design');
const {prepareEdificioFinalCracking}=require('./nec-cracking');
const {isDeepStrictEqual}=require('node:util');
const {jobRoot,jobRoots}=require('./job-storage');
const {MODEL,VALIDATION_VERSION,SEALED_VALIDATION,validateCalculation,verifiedModel,verifyBridgeResult,sealedPlan,sealStaticReport,verifyStaticSeal}=require('./result-validation');
const {buildBaseExport,exportBase,exportBaseBatch,readBaseExport,outputName}=require('../idea/export-base');
const applicationVersion=require('../../package.json').version;
const {assertSafePlan,transferSafe,prepareSafe}=require('../safe/transfer');
function buildingOutput(job){
 const s=job.report?.reopenedSpectrum,cfg=job.plan?.buildingSpectrum;
 if(!s||!cfg?.review)return s;
 const {details,...summary}=s;
 const resolved=cfg.auto?require('./building-regularity').resolve(cfg,job.report.buildingSpectrum,s):{cfg};
 if(job.plan.floorMechanics)require('./floor-mechanics').attach(job.plan,job.report,resolved.classification);
 return {...summary,review:require('./building-review').reviewBuilding(resolved.cfg,details),classification:resolved.classification};
}
const run=(exe,args,{timeout=900000}={})=>new Promise((resolve,reject)=>execFile(exe,args,{windowsHide:true,timeout,maxBuffer:2097152},(e,out,err)=>e?reject(new Error((err||e.message).slice(-3000))):resolve(out.replace(/^\uFEFF/,''))));

/** El mismo puerto de exclusión se comparte entre los servidores locales de Nexo. */
function createService({root,port,execute=run,powershell=process.env.NEXO_POWERSHELL||'pwsh.exe',etabsPath=process.env.NEXO_ETABS_PATH||'C:\\Program Files\\Computers and Structures\\ETABS 23\\ETABS.exe'}){
 const token=crypto.randomBytes(32).toString('hex'),tickets=new Map(),jobs=new Map();let busy=false;
 let exportingBase=false,exportingSafe=false;
 const origins=new Set([`http://127.0.0.1:${port}`,`http://localhost:${port}`]);
 const send=(res,n,v)=>{res.writeHead(n,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(v))};
 const command=async args=>{
  try{return JSON.parse(await execute(powershell,['-NoProfile','-NonInteractive','-File',path.join(root,'connectors/etabs/bridge.ps1'),...args]))}
  catch(error){
   const counts=args.includes('Import')&&/NEXO_IMPORT_LIMIT: (\d+) puntos, (\d+) barras y (\d+) areas\./.exec(error.message);
   if(counts)throw Error(`El modelo tiene ${counts[1]} puntos, ${counts[2]} barras y ${counts[3]} áreas. Nexo admite hasta 2000 puntos, 2000 barras y 1000 áreas por importación.`);
   throw error;
  }
 };
 const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 const validId=id=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id);
 const rootTrials=path.resolve(root,'results-local','etabs','native-tests');
 const readTrialJson=async(file)=>JSON.parse((await fs.readFile(file,'utf8')).replace(/^\uFEFF/,''));
 async function semirigidSource(file){
  if(typeof file!=='string'||!path.isAbsolute(file))return null;
  const parsed=path.parse(file),edb=path.join(parsed.dir,parsed.name+'.edb');
  const relative=path.relative(rootTrials,edb);
  if(!/^semi-import-[a-z0-9-]+[\\/]origen\.edb$/i.test(relative))return null;
  try{
   const absolute=await fs.realpath(edb);
   const info=await fs.stat(absolute);
   if(absolute.toLowerCase()!==edb.toLowerCase()||!info.isFile()||info.size>96*1024*1024)return null;
   return {file:absolute,hash:crypto.createHash('sha256').update(await fs.readFile(absolute)).digest('hex')};
  }catch(error){if(error.code==='ENOENT')return null;throw error}
 }
 async function preparedProject(id){
  if(!validId(id))return null;
  const directory=path.join(rootTrials,id);
  try{
   if((await fs.realpath(directory)).toLowerCase()!==directory.toLowerCase())return null;
   const manifest=await readTrialJson(path.join(directory,'manifest.json'));
   if(!['nexo-native-static-fixture','nexo-semirigid-fixture'].includes(manifest.format)||manifest.version!==1||typeof manifest.name!=='string'||! /^[^\\/:]+\.edb$/i.test(manifest.name))return null;
   const name=manifest.name.replace(/\.edb$/i,'.estruct'),file=path.join(directory,name);
   const seal=await readTrialJson(path.join(directory,'rebuild-seal.json'));
   if(seal.id!==id||!/^[a-f0-9]{64}$/.test(seal.seal))return null;
   const info=await fs.lstat(file);
   if(!info.isFile()||info.size>10485760)return null;
   await fs.access(path.join(directory,'baseline.json'));
   return {id,name,file,seal:seal.seal,modified:info.mtimeMs};
  }catch(error){if(error.code==='ENOENT'||error instanceof SyntaxError)return null;throw error}
 }
 function requireIdle(){if(busy)throw Error('Hay una transferencia o lectura de ETABS en curso.')}
 async function reserveEtabs(){
  requireIdle();busy=true;
  const lock=net.createServer(socket=>socket.destroy());
  try{
   await new Promise((resolve,reject)=>{
    lock.once('error',reject);
    lock.listen({host:'127.0.0.1',port:4172,exclusive:true},resolve);
   });
   lock.unref();
  }catch(error){
   busy=false;
   if(error.code==='EADDRINUSE')throw Error('Hay otra operación de Nexo con ETABS en curso o el puerto local de coordinación 4172 está ocupado.');
   throw error;
  }
  return ()=>{lock.close();busy=false};
 }
 async function instances(){const v=JSON.parse(await execute(powershell,['-NoProfile','-NonInteractive','-Command',"ConvertTo-Json -InputObject @(Get-Process ETABS -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{id=$_.Id;path=$_.Path;title=$_.MainWindowTitle;startedAt=$_.StartTime.ToUniversalTime().ToString('o')} })"]));return Array.isArray(v)?v:v?[v]:[]}
 async function find(pid){if(!Number.isSafeInteger(pid)||pid<1)throw Error('Selecciona una instancia.');const p=(await instances()).find(p=>p.id===pid);if(!p?.path)throw Error('La instancia ya no está disponible.');return p}
 async function installation({pilotCompatibility=false}={}){
  const p=await command(['-Action','Installation','-EtabsPath',etabsPath]);
  const allowed=pilotCompatibility&&/^\d+\.\d+\.\d+\.\d+$/.test(p.fileVersion)&&p.fileVersion===process.env.NEXO_ETABS_COMPATIBILITY;
  if(!p.identity||p.fileVersion!=='23.3.2.4670'&&!allowed)throw Error('La versión validada de ETABS es 23.3.2.4670. Para ensayar otra compilación, configura su versión exacta en ETABS-compatibilidad.txt y reinicia Nexo.');
  return p;
 }
 async function progress(job){if(job.status!=='running')return undefined;try{const p=JSON.parse(await fs.readFile(path.join(job.folder,'progress.json'),'utf8'));if(['starting_etabs','waiting_notice','preparing_model','backing_up_etabs','transferring'].includes(p.phase))return {phase:p.phase,processId:p.processId}}catch{}return {phase:job.target==='new'?'starting_etabs':'transferring'}}
 async function body(req){if(!String(req.headers['content-type']).startsWith('application/json'))throw Error('Se requiere JSON.');let size=0,parts=[];for await(const part of req){size+=part.length;if(size>10485760)throw Error('Máximo: 10 MB.');parts.push(part)}return JSON.parse(Buffer.concat(parts).toString('utf8'))}
 async function writeReport(folder,report){
  const target=path.join(folder,'report.json'),temporary=path.join(folder,'.report-'+crypto.randomUUID()+'.tmp');
  try{await fs.writeFile(temporary,JSON.stringify(report,null,2)+'\n',{flag:'wx'});await fs.rename(temporary,target)}finally{await fs.unlink(temporary).catch(()=>{})}
 }
 async function readBridgeReport(job){
  let raw;try{raw=await fs.readFile(path.join(job.folder,'report.json'),'utf8')}catch(e){if(e.code!=='ENOENT')throw e;raw=await fs.readFile(path.join(job.folder,'respaldo.json'),'utf8')}
  try{await fs.writeFile(path.join(job.folder,'bridge-report.json'),raw,{flag:'wx'})}catch(e){if(e.code!=='EEXIST')throw e}
  const report=JSON.parse(raw.replace(/^\uFEFF/,''));if(!record(report))throw Error('Informe del puente inválido.');job.bridgeReport=report;return report;
 }
 async function failJob(job,error){
  if(job.failurePersistence)return job.failurePersistence;
  // Cambiar primero el estado visible impide que otro lector ofrezca una aprobación durante la escritura.
  const previous=record(job.report)?job.report:record(job.bridgeReport)?job.bridgeReport:{};
  job.error=error.message||String(error);job.status='failed';
  job.report={...previous,project:previous.project||job.plan.project,sourceHash:job.sourceHash,sourceRevision:job.revision,bridgeStatus:previous.bridgeStatus||previous.status||'unknown',status:'failed',error:job.error,serviceValidation:{version:sealedPlan(job.plan)?SEALED_VALIDATION:VALIDATION_VERSION,applicationVersion,status:'failed',failedAt:new Date().toISOString()}};
  if(job.readOnly)return;
  job.failurePersistence=(async()=>{try{await writeReport(job.folder,job.report)}catch{job.report.persistenceError='No se pudo guardar el estado fallido; el resultado no está aprobado.'}})();
  return job.failurePersistence;
 }
 async function finishJob(job){
  const report=await readBridgeReport(job),review=await verifyBridgeResult(job.folder,report,job.plan);
  if(review)report.review=review;
  const sealed=sealedPlan(job.plan);
  const final={...report,bridgeStatus:report.status,status:'passed',serviceValidation:{version:sealed?SEALED_VALIDATION:VALIDATION_VERSION,applicationVersion,status:'passed',approvedAt:new Date().toISOString()}};
  if(sealed)await sealStaticReport(job.folder,final,job.plan);
  await writeReport(job.folder,final);job.report=final;job.status='passed';
 }
 async function restore(id,roots){
  if(jobs.has(id)){const cached=jobs.get(id);if(cached.failurePersistence)await cached.failurePersistence;return cached}
  if(!validId(id))return null;
  try{
   let folder,readOnly;
   for(const dir of roots||await jobRoots(root)){
    try{
     const base=await fs.realpath(dir);
     folder=await fs.realpath(path.join(base,'ui-'+id));
     if(path.dirname(folder)!==base)return null;
     readOnly=dir!==jobRoot(root);
     break;
    }catch(e){if(e.code!=='ENOENT')throw e}
   }
   if(!folder)return null;
   let report=JSON.parse((await fs.readFile(path.join(folder,'report.json'),'utf8')).replace(/^\uFEFF/,''));const plan=JSON.parse(await fs.readFile(folder+'.plan.json','utf8'));
   if(!record(report)||!['passed','failed'].includes(report.status)||report.sourceHash!==plan.sourceHash||!/^[a-f0-9]{64}$/.test(report.sourceHash))return null;
   if(report.status==='passed')validateCalculation(report,plan);
   const stat=await fs.stat(folder);
   // Informes antiguos no se sellan a posteriori: el archivo podría haber cambiado desde su cálculo.
   const sealed=sealedPlan(plan)||report.serviceValidation?.version===SEALED_VALIDATION;
   if(report.status==='passed'&&!sealed&&!report.serviceValidation){report={...report,bridgeStatus:report.bridgeStatus||report.status,status:'unverified',error:'Resultado anterior sin validación definitiva ni huella comprobada del EDB. Se conserva como diagnóstico; requiere un nuevo cálculo para aprobar una descarga.',serviceValidation:{version:VALIDATION_VERSION,applicationVersion,status:'unverified'}}}
   else if(report.status==='passed'&&!sealed&&(report.serviceValidation.version!==VALIDATION_VERSION||report.serviceValidation.status!=='passed')){report={...report,status:'failed',error:'El estado definitivo de la validación es incompatible.',serviceValidation:{...report.serviceValidation,status:'failed'}}}
   if(jobs.has(id))return jobs.get(id);
   const job={id,status:report.status,folder,readOnly,sourceHash:report.sourceHash,revision:report.sourceRevision,createdAt:Date.parse(report.createdAt)||stat.birthtimeMs,plan,report,error:report.error};jobs.set(id,job);
   if(job.status==='passed'&&plan.static&&!sealed){try{job.report.review=buildReview(job.report,plan)}catch(e){await failJob(job,e)}}
   return job;
  }catch{return null}
 }
 async function refreshIntegrity(job){
  if(job.failurePersistence)await job.failurePersistence;
  if(job.status!=='passed')return null;
  try{
   await verifyStaticSeal(job.folder,job.report,job.plan);
   return await verifiedModel(job.folder,job.report);
  }catch(e){await failJob(job,e);return null}
 }
 async function staticJobs(hash){
  await latest();
  return [...jobs.values()].filter(j=>j.sourceHash===hash&&j.plan.static)
   .sort((a,b)=>b.createdAt-a.createdAt);
 }
 async function verifiedJob(matches,requireSeal){
  for(const job of matches){
   if(job.status==='passed'&&(!requireSeal||sealedPlan(job.plan))&&await refreshIntegrity(job))return job;
  }
 }
 async function exportJob(plan,destination){
  const matches=await staticJobs(plan.sourceHash);
  return await verifiedJob(matches,true)||missingJob(matches,destination);
 }
 function missingJob(matches,destination){
  const action=destination!=='IDEA'
   ?'En Cálculo, ejecuta el análisis estático de estas entradas en ETABS desde Nexo.'
   :'Calcula U1 en ETABS desde Nexo para las entradas actuales del proyecto.';
  if(matches.some(j=>j.status==='running'))throw Error('El análisis estático sigue en curso. Espera a que termine y vuelve a abrir '+destination+'.');
  if(matches.some(j=>j.status==='passed'&&!sealedPlan(j.plan)))
   throw Error('La estática guardada carece del sello de integridad exigido para exportar a '+destination+'. '+action);
  if(matches.length)throw Error('No hay un resultado aprobado para '+destination+'. Revisa el informe de ETABS y la integridad de los archivos del cálculo. '+action);
  throw Error('No se encontró una estática que coincida con las entradas actuales para '+destination+'. '+action);
 }
 async function projectStatus(model){
  const plan=createStaticPlan(model);
  const matches=await staticJobs(plan.sourceHash);
  const viewer=await verifiedJob(matches,false);
  const source=viewer&&sealedPlan(viewer.plan)?viewer:await verifiedJob(matches,true);
  const check=(job,validate)=>{
   try{
    const detail=validate();
    return {available:true,jobId:job.id,detail};
   }catch(error){return {available:false,detail:error.message}}
  };
  const members=model.basePlates||[];
  return {
   revision:plan.sourceRevision,sourceHash:plan.sourceHash,
   running:matches.some(j=>j.status==='running'),
   static:viewer?{available:true,jobId:viewer.id,sealed:sealedPlan(viewer.plan),
    detail:sealedPlan(viewer.plan)?'Informe verificado con sello de integridad.':'Informe anterior sin sello. Solo consulta en el visor.'}
    :check(viewer,()=>missingJob(matches,'ETABS')),
   idea:check(source,()=>{
    if(!members.length)throw Error('Asigna una placa base a cada columna que quieras exportar.');
    if(!source)missingJob(matches,'IDEA');
    for(const {member} of members){
     try{buildBaseExport(model,plan,source.report,member)}
     catch(error){throw Error(member+' · '+error.message)}
    }
    return members.length+' placas asignadas con datos de U1 para el lote.';
   }),
   safe:check(source,()=>{
    assertSafePlan(plan);
    if(!source)missingJob(matches,'SAFE');
    const input=prepareSafe(model,plan,source);
    return input.supports.length+' apoyos · '+input.combinations.length+' combinaciones de servicio y resistencia.';
   })
  };
 }
 async function latest(){
  const roots=await jobRoots(root);
  for(const dir of roots){
   const names=await fs.readdir(dir).catch(e=>{if(e.code==='ENOENT')return [];throw e});
   for(const name of names)if(name.startsWith('ui-')&&validId(name.slice(3)))await restore(name.slice(3),roots);
  }
  const job=[...jobs.values()].sort((a,b)=>b.createdAt-a.createdAt)[0]||null;if(job)await refreshIntegrity(job);return job;
 }
 async function originalInputs(id,sha256){
  const job=await restore(id);
  if(!job?.plan.static||![job.report?.modelArtifact,job.report?.workingCopy?.artifact].some(seal=>seal?.sha256===sha256)||!await refreshIntegrity(job))return null;
  try{
   const model=JSON.parse(await fs.readFile(job.folder+'.input.json','utf8'));
   if(createStaticPlan(model).sourceHash!==job.sourceHash)return null;
   return {jobId:id,savedModelSha256:sha256,model};
  }catch{return null}
 }
 async function matchSavedModel(source){
  if(typeof source?.file!=='string')return null;
  const file=source.file.replace(/\.\$et$/i,'.edb');
  if(!path.isAbsolute(file)||path.extname(file).toLowerCase()!=='.edb')return null;
  try{
   const size=(await fs.stat(file)).size;
   await latest();
   const candidates=[...jobs.values()].filter(job=>job.status==='passed'&&job.plan.static&&
    [job.report.modelArtifact,job.report.workingCopy?.artifact].some(seal=>seal?.size===size));
   if(!candidates.length)return null;
   const bytes=await fs.readFile(file);if(bytes.length!==size)return null;
   const sha256=crypto.createHash('sha256').update(bytes).digest('hex');
   for(const job of candidates){const original=await originalInputs(job.id,sha256);if(original)return original}
  }catch{}
  return null;
 }
 async function ideaInputs(model,members){
  const plan=createStaticPlan(model);
  if(!members?.length)throw Error('Asigna una placa base a cada columna que quieras exportar.');
  const job=await exportJob(plan,'IDEA');
  const reportHash=crypto.createHash('sha256').update(await fs.readFile(path.join(job.folder,'report.json'))).digest('hex');
  return members.map(id=>{
   try{return {...buildBaseExport(model,plan,job.report,id),reportHash}}
   catch(error){throw Error(id+' · '+error.message)}
  });
 }
 async function connectionCatalog(model){
  const inputs=await ideaInputs(model,model.basePlates?.map(a=>a.member));
  return {revision:model.metadata.revision,entries:inputs.map(require('../idea/catalog').catalogEntry).map(c=>({...c,weldScreen:require('../idea/saved').screen(c)}))};
 }
 const handle=async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');if(!url.pathname.startsWith('/api/'))return false;
  if(!origins.has('http://'+req.headers.host)||req.headers.origin&&!origins.has(req.headers.origin)||req.headers['sec-fetch-site']==='cross-site'){send(res,403,{error:'Origen no autorizado.'});return true}
  if(req.method==='GET'&&url.pathname==='/api/session'){send(res,200,{token});return true}
  if(req.headers.authorization!=='Bearer '+token){send(res,403,{error:'Sesión local inválida. Recarga Nexo.'});return true}
  try{
   if(req.method==='POST'&&['/api/project/rib-building','/api/project/deck-strips'].includes(url.pathname)){
    const {model,id}=await body(req);
    const release=await reserveEtabs();
    try{
     if(exportingSafe)throw Error('Hay una transferencia a SAFE en curso.');
     exportingSafe=true;
     try{
      const adapter=url.pathname.endsWith('deck-strips')?require('../../scripts/compare-deck'):require('../../rib-building');
      const report=await adapter.transfer({root,execute,powershell,etabsPath},model,id);
      send(res,200,report);return true;
     }finally{exportingSafe=false}
    }finally{release()}
   }
   if(req.method==='POST'&&['/api/project/rc-slabs','/api/project/rc-slabs/preview','/api/project/rc-slabs/safe'].includes(url.pathname)){
    const {model,options}=await body(req),plan=createStaticPlan(model);
    const job=url.pathname.endsWith('/preview')?null:await exportJob(plan,'las losas macizas');
    const review=require('./rc-slabs').review(model,plan,job,options);
    if(job&&plan.floorSystem?.meshSize&&review.panels.some(p=>p.cases?.[0]?.strips)){
     const previous=[...jobs.values()].filter(j=>j.status==='passed'&&j.plan.floorSystem?.meshSize>plan.floorSystem.meshSize&&
      j.report?.etabsFileVersion===job.report.etabsFileVersion&&sealedPlan(j.plan))
      .sort((a,b)=>a.plan.floorSystem.meshSize-b.plan.floorSystem.meshSize);
     for(const old of previous){
      const size=old.plan.floorSystem.meshSize;
      const candidate={...model,floorSystem:{...model.floorSystem,meshSize:size}};
      let other;
      try{
       const input=JSON.parse(await fs.readFile(old.folder+'.input.json','utf8'));
       candidate.metadata=input.metadata;
       other=createStaticPlan(candidate);
      }catch{continue}
      if(other.sourceHash!==old.sourceHash||!old.report.staticResults?.combinations?.some(c=>c.shellPanels?.[0]?.moments)||
       !(await refreshIntegrity(old)))continue;
      const coarse=require('./rc-slabs').review(candidate,other,old,options);
      for(const p of review.panels.filter(p=>p.cases?.[0]?.strips)){
       const before=coarse.panels.find(t=>t.id===p.id);
       const count=j=>j.report.shellMesh.find(t=>t.panel===p.id).elements;
       if(!before?.cases?.[0]?.strips||count(old)>=count(job))continue;
       p.contrast={old:old.id,hash:old.sourceHash,size,current:plan.floorSystem.meshSize,
        ...require('./slab-strips').convergence(before,p)};
       if(!p.contrast.converged)p.notes.push('Variación entre mallas de ETABS por encima de la tolerancia del proyecto.');
      }
      if(review.panels.some(p=>p.contrast))break;
     }
    }
    if(!url.pathname.endsWith('/safe')){send(res,200,review);return true}
    if(exportingSafe)throw Error('Hay una transferencia a SAFE en curso.');
    exportingSafe=true;
    try{
     const result=await require('../safe/slabs').transfer({root,execute,powershell},model,plan,review);
     send(res,200,result);return true;
    }finally{exportingSafe=false}
   }
   if(req.method==='POST'&&url.pathname==='/api/project/rc-beams/preview'){
    const {model}=await body(req);
    send(res,200,require('./rc-beams').compile(model));return true;
   }
   if(req.method==='POST'&&url.pathname==='/api/project/rc-beams'){
    const {model,options}=await body(req),plan=createStaticPlan(model);
    if(!plan.rcBeams)throw Error('Configura las vigas y recalcula el proyecto.');
    const job=await exportJob(plan,'las vigas de hormigón');
    send(res,200,require('./rc-beams').review(plan,job,options,model.site?.seismic?.structure));return true;
   }
   if(req.method==='POST'&&url.pathname==='/api/project/steel-sizing'){
    const {model,options}=await body(req);
    const plan=createStaticPlan(model),job=await exportJob(plan,'el dimensionamiento de acero');
    send(res,200,require('./steel-sizing').size(model,plan,job,options));
    return true;
   }
   if(req.method==='POST'&&['/api/project/supports','/api/project/memo','/api/project/drawings'].includes(url.pathname)){
    const {model,format,standardize}=await body(req);
    const plan=createStaticPlan(model);
    const job=await exportJob(plan,'la revisión por apoyo');
    let review=require('./support-review').supportReview(model,plan,job);
    await require('./optimized-review').attach(root,model,review);
    if(standardize===true)review=require('../safe/families').standardize(review,plan);
    if(url.pathname==='/api/project/drawings'){
     const drawing=require('./drawings').generate(review,plan,format);
     send(res,200,{drawing,digest:review.standard?.digest,sourceHash:review.sourceHash,jobId:review.jobId,reportSha256:review.reportSha256});
    }else if(url.pathname==='/api/project/memo'){
     const html=require('./project-memo').generate(review,plan);
     send(res,200,{html,digest:review.standard?.digest,sourceHash:review.sourceHash,jobId:review.jobId,reportSha256:review.reportSha256});
    }else send(res,200,review);
    return true;
   }
   if(req.method==='POST'&&url.pathname==='/api/project/status'){
    const {model}=await body(req);
    send(res,200,await projectStatus(model));return true;
   }
   if(req.method==='POST'&&['/api/safe/reactions','/api/safe/preview','/api/safe/optimize-bases'].includes(url.pathname)){
    const {model,soil,compareFamilies}=await body(req);
    if(exportingSafe)throw Error('Hay una transferencia a SAFE en curso.');
    exportingSafe=true;
    try{
     const plan=createStaticPlan(model);
     assertSafePlan(plan);
     const job=await exportJob(plan,'SAFE');
     if(url.pathname==='/api/safe/optimize-bases'){
      send(res,200,require('../safe/optimize-bases').optimizeBases(model,plan,job,soil,compareFamilies===true));
      return true;
     }
     const input=prepareSafe(model,plan,job,soil,url.pathname==='/api/safe/preview');
     const families=data=>require('../safe/families').projectFamilies(model,plan,data,job.report);
     if(url.pathname==='/api/safe/preview')send(res,200,{families:families(input),jobId:input.jobId,sourceHash:input.sourceHash,reportSha256:input.reportSha256,supports:input.supports,combinations:input.combinations.length,optimization:input.optimization,layout:input.layout});
     else {
      const result=await transferSafe({root,execute,powershell},model,input);
      send(res,200,{...result,families:families(result)});
     }
     return true;
    }finally{exportingSafe=false}
   }
   if(req.method==='POST'&&['/api/idea/base-u1','/api/idea/base-u1/batch','/api/idea/catalog','/api/idea/catalog/project','/api/idea/workspace'].includes(url.pathname)){
    const catalog=url.pathname==='/api/idea/catalog',starter=url.pathname==='/api/idea/catalog/project';
    const work=url.pathname==='/api/idea/workspace',batch=catalog||work||url.pathname.endsWith('/batch');
    const {model,member,action}=await body(req);
    if(!batch&&typeof member!=='string')throw Error('Selecciona la columna que quieres exportar.');
    if(work&&action==='saved'){
     const inputs=await ideaInputs(model,model.basePlates?.map(item=>item.member));
     send(res,200,await require('../idea/workspace').workspace({root,execute,powershell},inputs,action));return true;
    }
    if(exportingBase)throw Error('Nexo ya está generando un archivo de IDEA.');
    exportingBase=true;
    try{
     if(catalog){send(res,200,await connectionCatalog(model));return true}
     const inputs=await ideaInputs(model,batch?model.basePlates?.map(item=>item.member):[member]);
     const tools={root,execute,powershell};
     if(work){
      if(!['prepare','read','sheet','open','bulk','bulkPrepare','bulkRead'].includes(action))throw Error('Acción de carpeta desconocida.');
      const openDirectory=dir=>new Promise((resolve,reject)=>{
       const child=require('node:child_process').spawn(path.join(process.env.SystemRoot,'explorer.exe'),[dir],{stdio:'ignore',windowsHide:true});
       child.once('error',reject);child.once('spawn',()=>{child.unref();resolve()});
      });
      send(res,200,await require('../idea/workspace').workspace({...tools,openDirectory},inputs,action,member));return true;
     }
     if(starter){
      const result=await exportBase(tools,require('../idea/catalog').columnProject(inputs[0]));
      if(result.manual)throw Error('Sin plaza local de IDEA. El catálogo sigue disponible.');
      send(res,200,result);return true;
     }
     const result=batch?{exports:await exportBaseBatch(tools,inputs)}:await exportBase(tools,inputs[0]);
     send(res,200,result);return true;
    }finally{exportingBase=false}
   }
   const ideaMatch=url.pathname.match(/^\/api\/idea\/base-u1\/([a-f0-9-]+)$/);
   if(req.method==='GET'&&ideaMatch&&validId(ideaMatch[1])){
    const data=await readBaseExport(root,ideaMatch[1]);
    res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename="Nexo-Connection.ideaCon"`,'Cache-Control':'no-store'});
    res.end(data);return true;
   }
   if(req.method==='GET'&&url.pathname==='/api/etabs/rebuild-projects'){
    const entries=await fs.readdir(rootTrials,{withFileTypes:true}).catch(error=>{if(error.code==='ENOENT')return [];throw error});
    const projects=(await Promise.all(entries.filter(entry=>entry.isDirectory()).map(entry=>preparedProject(entry.name)))).filter(Boolean);
    const latest=new Map();
    for(const {id,name,modified} of projects.sort((a,b)=>b.modified-a.modified))if(!latest.has(name.toLowerCase()))latest.set(name.toLowerCase(),{id,name});
    send(res,200,{projects:[...latest.values()].sort((a,b)=>a.name.localeCompare(b.name,'es'))});return true;
   }
   const preparedMatch=url.pathname.match(/^\/api\/etabs\/rebuild-projects\/([a-f0-9-]+)$/);
   if(req.method==='GET'&&preparedMatch){
    const project=await preparedProject(preparedMatch[1]);
    if(!project){send(res,404,{error:'Este proyecto de ensayo no está disponible.'});return true}
    const model=await readTrialJson(project.file);
    if(model.analysis?.etabsRebuild?.referenceId!==project.id)throw Error('El .estruct pertenece a otra referencia de ensayo.');
    compileExchange(model,project.seal);
    send(res,200,{model});return true;
   }
   if(req.method==='GET'&&url.pathname==='/api/etabs/latest'){const j=await latest();send(res,200,{job:j?{id:j.id,status:j.status,revision:j.revision}:null});return true}
   if(req.method==='GET'&&url.pathname==='/api/etabs/results'){
    const hash=url.searchParams.get('sourceHash');if(!/^[a-f0-9]{64}$/.test(hash||''))throw Error('Falta la identidad del modelo para consultar resultados.');
    const j=await verifiedJob(await staticJobs(hash),false);
    if(j){
     const mechanics=j.report.sectionProperties?{version:'0.1',units:j.plan.units,materials:j.plan.materials,sections:j.report.sectionProperties,elements:j.plan.elements,modifiers:j.report.stiffnessModifiers?.elements||[],configuration:j.report.frameConfiguration||[]}:null;
     send(res,200,{id:j.id,status:j.status,sourceHash:j.sourceHash,revision:j.revision,analysis:j.report.staticResults,mechanics,reportIntegrity:sealedPlan(j.plan)?'sealed':'legacy'});return true}
    send(res,200,{status:'unavailable',sourceHash:hash,message:'No hay resultados estáticos aprobados para las entradas actuales. Calcula este modelo o carga el archivo exacto que se calculó.'});return true;
   }
   if(req.method==='GET'&&url.pathname==='/api/etabs/instances'){send(res,200,{instances:(await instances()).map(({id,title})=>({id,title}))});return true}
   if(req.method==='POST'&&url.pathname==='/api/etabs/semirigid-trial'){
    requireIdle();
    const input=await body(req);requireIdle();
    if(!record(input)||Object.keys(input).length)throw Error('El piloto semirrígido usa una configuración fija.');
    const release=await reserveEtabs();
    try{
     const installed=await installation(),running=await instances();
     if(running.length!==1||running[0].path?.toLowerCase()!==etabsPath.toLowerCase())throw Error('Abre una única instancia de ETABS con una copia de ensayo.');
     const id=crypto.randomUUID(),out=path.join(rootTrials,'semi-'+id);
     await fs.mkdir(out,{recursive:true});
     const spectrum=prepareSpectrum({family:'NEC',region:'sierra',zone:5,profile:'D'});
     await fs.writeFile(path.join(out,'spectrum.json'),JSON.stringify(spectrum,null,2),{flag:'wx'});
     await execute(powershell,['-NoProfile','-NonInteractive','-File',path.join(root,'connectors','etabs','semirigid-trial.ps1'),
      '-ProcessId',String(running[0].id),'-EtabsPath',running[0].path,'-TrialRoot',rootTrials,'-TrialDir',out]);
     const results=await readTrialJson(path.join(out,'verification.json'));
     const report={id,applicationVersion,etabsVersion:installed.fileVersion,configuration:{spectrum},...results};
     await fs.writeFile(path.join(out,'comparison.json'),JSON.stringify(report,null,2),{flag:'wx'});
     send(res,200,report);return true;
    }finally{release()}
   }
   if(req.method==='POST'&&url.pathname==='/api/etabs/import'){
    requireIdle();const input=await body(req);requireIdle();if(!record(input)||Object.keys(input).some(k=>k!=='pid')||input.pid!==undefined&&(!Number.isSafeInteger(input.pid)||input.pid<1))throw Error('Solicitud de importación inválida.');
    const release=await reserveEtabs();
    try{
     const installed=await installation(),running=await instances();if(running.length!==1)throw Error('Abre el modelo en una única sesión de ETABS para importarlo.');
     const instance=await find(input.pid===undefined?running[0].id:input.pid);if(instance.path.toLowerCase()!==etabsPath.toLowerCase())throw Error('La sesión no corresponde a la instalación configurada.');
     const id=crypto.randomUUID(),folder=path.join(root,'results-local','etabs','import-'+id);await fs.mkdir(path.dirname(folder),{recursive:true});
     const result=await command(['-Action','Import','-ProcessId',String(instance.id),'-EtabsPath',instance.path,'-ExpectedInstallationIdentity',installed.identity,'-OutputDirectory',folder]);
     if(result.status!=='read'||result.snapshotFile!=='snapshot.json'||result.unitsRestored!==true||result.processId!==instance.id)throw Error('La lectura de ETABS no se completó.');
     const current=await find(instance.id);if(current.path!==instance.path||current.startedAt!==instance.startedAt)throw Error('La sesión cambió durante la lectura.');
     const data=await fs.readFile(path.join(folder,'snapshot.json'));if(data.length>10485760)throw Error('La captura supera los 10 MB.');
     const snapshot=JSON.parse(data.toString('utf8').replace(/^\uFEFF/,''));if(snapshot.source?.processId!==instance.id||snapshot.source?.startedAt!==instance.startedAt)throw Error('La captura pertenece a otra sesión.');
     const verificationFolder=path.join(folder,'verification'),verified=await command(['-Action','Import','-ProcessId',String(instance.id),'-EtabsPath',instance.path,'-ExpectedInstallationIdentity',installed.identity,'-OutputDirectory',verificationFolder]);
     if(verified.status!=='read'||verified.unitsRestored!==true||verified.processId!==instance.id)throw Error('No se pudo repetir la lectura para comprobar su estabilidad.');
     const secondData=await fs.readFile(path.join(verificationFolder,'snapshot.json'));if(secondData.length>10485760)throw Error('La segunda captura supera los 10 MB.');
     const second=JSON.parse(secondData.toString('utf8').replace(/^\uFEFF/,'')),stable=v=>({...v,capturedAt:null});
     if(!isDeepStrictEqual(stable(snapshot),stable(second)))throw Error('Los datos de ETABS cambiaron entre lecturas. Repite sin editar el modelo.');
     const finalInstance=await find(instance.id);if(finalInstance.path!==instance.path||finalInstance.startedAt!==instance.startedAt)throw Error('La sesión cambió durante la comprobación.');
     const converted=createImport(snapshot),seal={file:'snapshot.json',size:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')};
     const recovered=await matchSavedModel(snapshot.source);
     const original=recovered?{jobId:recovered.jobId,savedModelSha256:recovered.savedModelSha256}:null;
     const semi=converted.model&&await semirigidSource(snapshot.source.file);
     await fs.writeFile(path.join(folder,'import.json'),JSON.stringify({id,applicationVersion,createdAt:new Date().toISOString(),snapshotArtifact:seal,original,semirigidSourceHash:semi?.hash,stableRead:{reads:2,matched:true,secondSha256:crypto.createHash('sha256').update(secondData).digest('hex')}},null,2),{flag:'wx'});
     const nativeTest=!!await fixture(root,snapshot.source.file);
     send(res,200,{id,source:snapshot.source,...converted,recovered,nativeTest,semirigidTest:!!semi});return true;
    }finally{release()}
   }
   const nativeMatch=url.pathname.match(/^\/api\/etabs\/imports\/([a-f0-9-]+)\/(native-static|semirigid)$/);
   if(req.method==='POST'&&url.pathname==='/api/etabs/steel-static-review'){
    const {model,connections,flexibleBase,solidBase}=await body(req);
    const direct=model?.project?.name==='Galpón de dos pórticos · hastiales y viento completo';
    const solid=solidBase===true||solidBase==='refined';
    if((flexibleBase===true||solid)&&(!direct||connections!==true))throw Error('La placa flexible se comprueba en la revisión de conexiones del galpón.');
    if(connections===true&&!direct)throw Error('La revisión de uniones está disponible para el galpón de hastiales y viento completo.');
    if((!direct&&model?.project?.name!=='Galpón metálico de dos pórticos con secundarios')||model.project.purpose!=='demonstration'||
       model.materials?.length!==1||model.materials[0].id!=='AC'||model.materials[0].type!=='steel'||model.materials[0].fy!==345||
       !model.loadSetup?.windPanels?.length||!model.loadSetup.combinations?.some(c=>c.id===(direct?'V_S_GRAV':'S_GRAV')&&c.purpose==='service')){
     throw Error('Abre el galpón ficticio de dos pórticos con sus cargas y acero de ensayo.');
    }
    const plan=createStaticPlan(model);
    await latest();
    const candidates=[...jobs.values()].filter(j=>!j.readOnly&&j.plan.static&&j.sourceHash===plan.sourceHash&&j.status==='passed'&&j.report?.reopenedWindPanelObjects)
     .sort((a,b)=>b.createdAt-a.createdAt);
    const job=candidates[0];
    if(!job||!await refreshIntegrity(job))throw Error('Ejecuta y verifica primero el cálculo estático de esta revisión del galpón.');
    async function readCheck(id){
     if(!validId(id))throw Error('Identificador de revisión incompatible.');
     const folder=path.join(job.folder,'steel-review-'+id),report=await readTrialJson(path.join(folder,'galpon-diseno.json'));
     const {validateSteelStaticReview}=require('./steel-static-review');
     const comparison=validateSteelStaticReview(job,report,direct);
     const artifact=await fs.readFile(path.join(folder,'galpon-diseno.edb'));
     if(report.artifact.size!==artifact.length||report.artifact.sha256!==crypto.createHash('sha256').update(artifact).digest('hex'))throw Error('El EDB de revisión cambió.');
     if(connections===true){
      const {reviewGalponConnections}=require('./galpon-connections');
      const reviewed=reviewGalponConnections(job,report);
      const metadata={id,staticJob:job.id,sourceHash:report.sourceHash,etabsVersion:report.etabsVersion,artifact:report.artifact};
      if(flexibleBase===true||solid){
       const base=reviewed.bases.find(b=>b.node==='P0BL');
       if(!base)throw Error('Falta el apoyo P0BL para el cotejo de placa flexible.');
       const section=plan.sections.find(s=>s.id===base.section),plateThickness=base.variant.thickness;
       const run=solid?require('./base-solid').runSolidBase:require('./flexible-base').runFlexibleBase;
       const model={...reviewed.details,plateThickness,anchorStretchLength:reviewed.details.anchorStretchLength+plateThickness-reviewed.details.plateThickness};
       const refined=solidBase==='refined',reference=[];
       if(refined){
        const bytes=await fs.readFile(path.join(folder,'placa-P0BL-3D.json')).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
        if(bytes&&crypto.createHash('sha256').update(bytes).digest('hex')==='3351afcc3ad29f7e11d7dba7681d73e2192457fcbb8b622067fe1daa401c350f'){
         const saved=JSON.parse(bytes);
         const critical=base.variant.localFlexure;
         if(saved.id===id&&saved.sourceHash===report.sourceHash&&saved.artifact.sha256===report.artifact.sha256&&saved.case===critical.case&&
            saved.vector.every((v,i)=>v===critical.vector[i]))reference.push(...saved.meshes);
        }
       }
       return {...metadata,node:base.node,plateThickness,...await run(section,model,base.variant.localFlexure,{refined,reference})};
      }
      return {...metadata,...reviewed};
     }
     return {...report,comparison,id,scope:direct?'galpon_direct_wind':'galpon_first_order_wind',windPanels:job.report.windPanels};
    }
    const marker=path.join(job.folder,connections===true?'steel-galpon-connections-v3.json':direct?'steel-direct-wind-review.json':'steel-static-review.json');
    async function savedId(){
     try{return (await readTrialJson(marker)).id;}catch(error){if(error.code==='ENOENT')return null;throw error}
    }
    let id=await savedId();
    if(id){send(res,200,await readCheck(id));return true;}
    const release=await reserveEtabs();
    try{
     id=await savedId();
     if(id){send(res,200,await readCheck(id));return true;}
     const installed=await installation();
     if(installed.fileVersion!==job.report.etabsFileVersion)throw Error('El ETABS actual difiere del cálculo estático.');
     id=crypto.randomUUID();
     await execute(powershell,['-NoProfile','-NonInteractive','-File',path.join(root,'connectors','etabs','steel-static-review.ps1'),
      '-EtabsPath',etabsPath,'-JobId',job.id,'-ServiceRun',id,...(direct?['-Direct']:[])]);
     const report=await readCheck(id);
     await fs.writeFile(marker,JSON.stringify({id}),{flag:'wx'});
     send(res,200,report);return true;
    }finally{release();}
   }
   if(req.method==='POST'&&url.pathname==='/api/etabs/direct-seismic-report'){
    const {model}=await body(req),referenceId=model?.analysis?.etabsRebuild?.referenceId;
    if(referenceId!=='398f8860-6fd5-479d-b4df-145176cc45d5')throw Error('Abre el piloto semirrígido de tres pisos.');
    const prepared=await preparedProject(referenceId);
    if(!prepared)throw Error('Falta el proyecto de referencia local.');
    const fingerprint=sha(model),directory=path.dirname(prepared.file),prefix='steel-seismic-direct-';
    let latest=null;
    for(const entry of await fs.readdir(directory,{withFileTypes:true})){
     if(!entry.isDirectory()||!entry.name.startsWith(prefix)||!validId(entry.name.slice(prefix.length)))continue;
     const file=path.join(directory,entry.name,'comparison.json');
     try{
      const time=(await fs.stat(file)).mtimeMs;
      if(latest&&latest.time>=time)continue;
      const report=await readTrialJson(file);
      if(report.id!==entry.name.slice(prefix.length)||report.referenceId!==referenceId||
       report.applicationVersion!==applicationVersion||report.scope!=='three_component_direct_stability_bare_steel'||
       report.inputSha256!==fingerprint)continue;
      latest={time,report};
     }catch(error){if(error.code!=='ENOENT'&&!(error instanceof SyntaxError))throw error}
    }
    if(!latest)throw Error('No hay un cálculo directo sísmico guardado para esta revisión exacta del piloto.');
    send(res,200,latest.report);return true;
   }
   if(req.method==='POST'&&url.pathname==='/api/etabs/rebuild-semirigid'){
    requireIdle();
    const {model,nec=false,steel=false}=await body(req);requireIdle();
    const directSteel=steel==='direct-stability';
    const seismicDirect=steel==='direct-seismic';
    const verticalSteel=seismicDirect||steel==='three-component-seismic';
    const seismicSteel=verticalSteel||steel==='horizontal-seismic';
    const context=model?.analysis?.etabsRebuild,referenceId=context?.referenceId;
    if(!validId(referenceId)||context.kind!=='semirigid'||typeof nec!=='boolean'||(!directSteel&&!seismicSteel&&typeof steel!=='boolean')||nec&&steel)throw Error('Abre el .estruct del ensayo semirrígido.');
    if((nec||steel)&&referenceId!=='398f8860-6fd5-479d-b4df-145176cc45d5')throw Error('La configuración NEC está preparada para el ensayo semirrígido de tres pisos.');
    const release=await reserveEtabs();
    try{
     const project=await preparedProject(referenceId);
     if(!project)throw Error('Falta el proyecto de referencia local.');
     const steelInput=steel?compileSteelRebuild(model,await readTrialJson(project.file),project.seal):null;
     const exchange=steelInput?.exchange??compileExchange(model,project.seal);
     const directory=path.dirname(project.file);
     const manifest=await readTrialJson(path.join(directory,'manifest.json'));
     if(manifest.format!=='nexo-semirigid-fixture')throw Error('Referencia de ensayo incompatible.');
     const baseline=await fs.readFile(path.join(directory,'baseline.json'));
     const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
     const portable=typeof manifest.portableSource==='string'&&/^semi-import-[a-z0-9-]+\/origen\.edb$/i.test(manifest.portableSource)
      ?path.join(rootTrials,manifest.portableSource):null;
     const source=await semirigidSource(model.analysis.etabsImport.sourceFile)||await semirigidSource(portable);
     if(!source||source.hash!==manifest.sourceSha256||digest(baseline)!==manifest.baselineSha256)throw Error('Cambió el EDB original o el resultado de referencia.');
     const installed=await installation({pilotCompatibility:true}),running=await instances();
     if(running.length!==1||running[0].path.toLowerCase()!==etabsPath.toLowerCase())throw Error('Abre una única instancia de ETABS con una copia de ensayo.');
     const compatibility=installed.fileVersion!==manifest.etabsVersion
      ?{status:'experimental',referenceVersion:manifest.etabsVersion,executedVersion:installed.fileVersion}:undefined;
     if(compatibility&&installed.fileVersion!==process.env.NEXO_ETABS_COMPATIBILITY)throw Error('La referencia se calculó en otra versión de ETABS.');
     const id=crypto.randomUUID(),out=path.join(directory,(seismicDirect?'steel-seismic-direct-':directSteel?'steel-direct-':verticalSteel?'steel-seismic-vertical-':seismicSteel?'steel-seismic-':steel?'steel-':'ax-')+id);
     await fs.mkdir(out);
     const assignments=steelInput?.assignments??compileRebuildSettings(model).frameAssignments;
     await fs.writeFile(path.join(out,'input.estruct'),JSON.stringify(model),{flag:'wx'});
     await fs.writeFile(path.join(out,'modelo.e2k'),exchange,{flag:'wx'});
     await fs.writeFile(path.join(out,'frames.json'),JSON.stringify(assignments),{flag:'wx'});
     if(steel===true||directSteel){
      await execute(powershell,['-NoProfile','-NonInteractive','-File',path.join(root,'connectors','etabs','steel-gravity.ps1'),
       '-ProcessId',String(running[0].id),'-EtabsPath',running[0].path,'-TrialRoot',rootTrials,'-ExchangePath',path.join(out,'modelo.e2k'),...(directSteel?['-DirectStability']:[])]);
      const results=await readTrialJson(path.join(out,'steel-results.json'));
      const report={id,referenceId,applicationVersion,etabsVersion:installed.fileVersion,inputSha256:sha(model),
       scope:directSteel?'gravity_direct_stability_bare_steel':'gravity_strength_bare_steel',designReady:false,compatibility,...results};
      await fs.writeFile(path.join(out,'comparison.json'),JSON.stringify(report,null,2),{flag:'wx'});
      send(res,200,report);return true;
     }
     await fs.writeFile(path.join(out,'spectrum.json'),JSON.stringify(manifest.spectrum),{flag:'wx'});
     let design=null;
     if(nec||seismicSteel){
      const ta=.072*Math.pow(11.1,.8);
      design=prepareNecDesign({occupancy:'general',regularity:'irregular',dead:['Dead'],live:[],pDeltaLive:['Live'],r:8,phiP:.9,phiE:1,taX:ta,taY:ta,applyAx:true,driftClass:'framed'},
       [{id:'Dead',type:'Dead',selfWeight:1},{id:'Live',type:'Live',selfWeight:0}]);
      await fs.writeFile(path.join(out,'nec-design.json'),JSON.stringify(design),{flag:'wx'});
     }
     const configuration={source:'pilot_reference',usesProjectDynamicSetup:false,spectrum:manifest.spectrum,design};
     await execute(powershell,['-NoProfile','-NonInteractive','-File',path.join(root,'connectors','etabs','semirigid-import.ps1'),
      '-ProcessId',String(running[0].id),'-EtabsPath',running[0].path,'-TrialRoot',rootTrials,'-TrialDir',out,'-SourcePath',source.file,'-SourceHash',source.hash,'-Editable',...(nec||seismicSteel?['-Nec']:[]),...(seismicSteel?['-Steel']:[]),...(verticalSteel?['-Vertical']:[]),...(seismicDirect?['-DirectStability']:[])],
      seismicDirect?{timeout:1800000}:undefined);
     const frameAssignments=await readTrialJson(path.join(out,'frame-readback.json'));
     if(!Array.isArray(frameAssignments)||frameAssignments.length!==assignments.length)throw Error('Lectura de asignaciones de barra incompleta.');
     if(seismicSteel){
      const results=await readTrialJson(path.join(out,'steel-results.json'));
      const report={id,referenceId,applicationVersion,etabsVersion:installed.fileVersion,sourceSha256:source.hash,inputSha256:sha(model),
       scope:seismicDirect?'three_component_direct_stability_bare_steel':verticalSteel?'three_component_seismic_strength_bare_steel':'horizontal_seismic_strength_bare_steel',
       designReady:false,design,spectrum:manifest.spectrum,frameAssignments,...results,configuration,compatibility};
      await fs.writeFile(path.join(out,'comparison.json'),JSON.stringify(report,null,2),{flag:'wx'});
      send(res,200,report);return true;
     }
     const rebuilt=await readTrialJson(path.join(out,'rebuilt-results.json'));
     const native=nec?await readTrialJson(path.join(out,'native-results.json')):JSON.parse(baseline.toString('utf8').replace(/^\uFEFF/,''));
     const report={id,referenceId,applicationVersion,etabsVersion:installed.fileVersion,sourceSha256:source.hash,
      baselineSha256:nec?digest(await fs.readFile(path.join(out,'native-results.json'))):manifest.baselineSha256,inputSha256:sha(model),frameAssignments,
      ...(design?{design,spectrum:manifest.spectrum}:{}),...compareSemirigid(native,rebuilt,design),configuration,compatibility};
     await fs.writeFile(path.join(out,'comparison.json'),JSON.stringify(report,null,2),{flag:'wx'});
     send(res,200,report);return true;
    }finally{release()}
   }
   if(req.method==='POST'&&['/api/etabs/rebuild-static','/api/etabs/rebuild-dynamic'].includes(url.pathname)){
    const dynamic=url.pathname.endsWith('-dynamic');
    requireIdle();
    const input=await body(req);requireIdle();
    const model=input?.model,context=model?.analysis?.etabsRebuild,referenceId=context?.referenceId;
    if(!validId(referenceId))throw Error('Abre un .estruct preparado para el ensayo de reconstrucción.');
    if(dynamic&&(!Number.isInteger(input.modes)||input.modes<1||input.modes>200))throw Error('Solicita entre 1 y 200 modos.');
    const site=dynamic&&model.project?.site?.seismic?require('./nec-spectrum').checkSite(model.project,input.spectrum,input.necDesign):null;
    const spectrum=dynamic&&input.spectrum!=null?prepareSpectrum(input.spectrum):null;
    const stabilityOnly=dynamic&&input.stabilityOnly===true;
    let necDesign=null;
    const release=await reserveEtabs();
    try{
     const fixtureDir=path.join(rootTrials,referenceId);
     const readJson=async(file)=>{
      if((await fs.stat(file)).size>96*1024*1024)throw Error('El archivo de ensayo supera 96 MB.');
      return JSON.parse((await fs.readFile(file,'utf8')).replace(/^\uFEFF/,''));
     };
     const trust=await readJson(path.join(fixtureDir,'rebuild-seal.json'));
     if(trust.id!==referenceId||!/^[a-f0-9]{64}$/.test(trust.seal))throw Error('Sello de reconstrucción inválido.');
     const exchange=compileExchange(model,trust.seal);
     if(dynamic&&input.necDesign!=null){
      if(spectrum&&spectrum.family!=='NEC')throw Error('El ajuste NEC requiere un espectro ecuatoriano.');
      const rows=context.tables.find(table=>table.name==='LOAD PATTERNS')?.records||[];
      const patterns=rows.map(row=>row.tokens).filter(row=>row[0]==='LOADPATTERN').map(row=>({
       id:JSON.parse(row[1]),type:JSON.parse(row[row.indexOf('TYPE')+1]),selfWeight:Number(row[row.indexOf('SELFWEIGHT')+1]??0)
      }));
      necDesign=prepareNecDesign(input.necDesign,patterns,site?.importance);
      if(input.necDesign.cracked===true){
       if(!necDesign.applyAx||necDesign.driftClass!=='masonry')throw Error('El ensayo con los muros de ladrillo requiere Ax y el límite de mampostería.');
       necDesign.cracking=prepareEdificioFinalCracking(model);
      }
     }
     if(stabilityOnly&&(spectrum?.family!=='NEC'||!necDesign?.gravity))throw Error('Qi requiere espectro NEC y patrones gravitatorios sin mayorar.');
     const manifest=await readJson(path.join(fixtureDir,'manifest.json')),reference=await readJson(path.join(fixtureDir,'baseline.json'));
     let dynamicReference,referenceSha256;
     if(dynamic){
      const pin=await readJson(path.join(fixtureDir,'dynamic-reference.json')).catch(error=>{
       if(error.code==='ENOENT')throw Error('Este .estruct todavía no tiene un EDB de referencia preparado para dinámica.');
       throw error;
      });
      if(pin.referenceId!==referenceId||pin.staticSourceSha256!==manifest.sourceSha256)throw Error('Referencia dinámica ajena al ensayo estático.');
      dynamicReference=await fs.readFile(path.join(fixtureDir,'dynamic-reference.edb'));
      if(crypto.createHash('sha256').update(dynamicReference).digest('hex')!==pin.sha256)throw Error('El EDB de referencia dinámica cambió.');
      referenceSha256=pin.sha256;
     }
     const installed=await installation(),running=await instances();
     if(running.length!==1||running[0].path.toLowerCase()!==etabsPath.toLowerCase())throw Error('Abre una única instancia de ETABS con una copia de ensayo.');
     if(reference.sourceSha256!==manifest.sourceSha256||reference.fileVersion!==installed.fileVersion||reference.units!=='kN_m_C')throw Error('Referencia incompatible.');
     const id=crypto.randomUUID(),out=path.join(fixtureDir,(dynamic?'dynamic-':'rebuild-')+id);
     await fs.mkdir(out);
     const exchangePath=path.join(out,'modelo.e2k');
     await fs.writeFile(path.join(out,'input.estruct'),JSON.stringify(model),{flag:'wx'});
     await fs.writeFile(exchangePath,exchange,{flag:'wx'});
     await fs.writeFile(path.join(out,'assignments.json'),JSON.stringify(compileRebuildSettings(model)),{flag:'wx'});
     const spectrumPath=path.join(out,'spectrum.json');
     if(spectrum)await fs.writeFile(spectrumPath,JSON.stringify(spectrum,null,2),{flag:'wx'});
     const designPath=path.join(out,'nec-design.json');
     if(necDesign)await fs.writeFile(designPath,JSON.stringify(necDesign,null,2),{flag:'wx'});
     const bridge=['-ProcessId',String(running[0].id),'-EtabsPath',running[0].path,'-TrialRoot',rootTrials];
     const script=(file,args)=>execute(powershell,['-NoProfile','-NonInteractive','-File',path.join(root,'connectors','etabs',file),...bridge,...args]);
     await script('rebuild-run.ps1',['-ExchangePath',exchangePath,...(dynamic?['-SaveOnly']:[])]);
     if(dynamic){
      const copy=path.join(out,'referencia.edb');
      await fs.writeFile(copy,dynamicReference,{flag:'wx'});
      const calc=async(model,file,shapeArguments=[])=>{
       const output=path.join(out,file);
       await script('dynamic-run.ps1',['-ModelPath',model,'-Modes',String(input.modes),'-OutputPath',output,...(spectrum?['-SpectrumPlan',spectrumPath]:[]),...(necDesign?['-NecDesignPlan',designPath]:[]),...(stabilityOnly?['-StabilityOnly']:[]),...shapeArguments]);
       return readJson(output);
      };
      const original=await calc(copy,'reference-dynamic.json');
      const rebuilt=await calc(path.join(out,'reconstruido.edb'),'rebuilt-dynamic.json',['-CaptureShapes']);
      const result=compareDynamic(original,rebuilt,!!spectrum&&!stabilityOnly,necDesign,stabilityOnly);
      const report={id,referenceId,applicationVersion,referenceSha256,inputSha256:sha(model),configuration:{modes:input.modes,spectrum,necDesign,stabilityOnly},...result};
      await fs.writeFile(path.join(out,'comparison.json'),JSON.stringify(report,null,2),{flag:'wx'});
      send(res,200,{...report,modalShapes:mapModeShapes(model,rebuilt.shapes,rebuilt.modes)});return true;
     }
     const actual=await readJson(path.join(out,'results.json')),labels=await readJson(path.join(out,'labels.json'));
     const referenceLabels=reference.labels?tagGeneratedPoints(reference.labels,context.tables):context.labels;
     const result=compareReconstruction(reference,actual,referenceLabels,actual.labels||labels);
     const report={id,referenceId,inputSha256:sha(model),applicationVersion,...result};
     await fs.writeFile(path.join(out,'comparison.json'),JSON.stringify(report,null,2),{flag:'wx'});
     send(res,200,report);return true;
    }finally{release()}
   }
   if(req.method==='POST'&&nativeMatch){
    requireIdle();
    const input=await body(req);requireIdle();
    if(!validId(nativeMatch[1])||!record(input)||Object.keys(input).length)throw Error('Solicitud de ensayo inválida.');
    const release=await reserveEtabs();
    try{
     const folder=path.join(root,'results-local','etabs','import-'+nativeMatch[1]);
     const manifest=JSON.parse(await fs.readFile(path.join(folder,'import.json'),'utf8'));
     const bytes=await fs.readFile(path.join(folder,'snapshot.json'));
     if(manifest.id!==nativeMatch[1]||manifest.stableRead?.matched!==true||manifest.snapshotArtifact?.size!==bytes.length||manifest.snapshotArtifact.sha256!==crypto.createHash('sha256').update(bytes).digest('hex'))throw Error('Vuelve a leer ETABS para preparar el ensayo.');
     const {source}=JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
     if(nativeMatch[2]==='semirigid'){
      const candidate=await semirigidSource(source.file);
      if(!candidate||candidate.hash!==manifest.semirigidSourceHash)throw Error('Se necesita releer el EDB semirrígido guardado.');
      const installed=await installation(),running=await instances();
      if(running.length!==1||running[0].id!==source.processId||running[0].startedAt!==source.startedAt||running[0].path.toLowerCase()!==etabsPath.toLowerCase())throw Error('La sesión de la copia cambió. Vuelve a leer ETABS.');
      const id=crypto.randomUUID(),out=path.join(rootTrials,'cotejo-semi-'+id);
      const spectrum=prepareSpectrum({family:'NEC',region:'sierra',zone:5,profile:'D'});
      await fs.mkdir(out,{recursive:true});
      await fs.writeFile(path.join(out,'spectrum.json'),JSON.stringify(spectrum,null,2),{flag:'wx'});
      await execute(powershell,['-NoProfile','-NonInteractive','-File',path.join(root,'connectors','etabs','semirigid-import.ps1'),
       '-ProcessId',String(running[0].id),'-EtabsPath',running[0].path,'-TrialRoot',rootTrials,'-TrialDir',out,'-SourcePath',candidate.file,'-SourceHash',candidate.hash]);
      const native=await readTrialJson(path.join(out,'native-results.json')),rebuilt=await readTrialJson(path.join(out,'rebuilt-results.json'));
      const result={id,applicationVersion,etabsVersion:installed.fileVersion,sourceSha256:candidate.hash,spectrum,...compareSemirigid(native,rebuilt)};
      await fs.writeFile(path.join(out,'comparison.json'),JSON.stringify(result,null,2),{flag:'wx'});
      send(res,200,result);return true;
     }
     const test=await fixture(root,source.file);
     if(!test)throw Error('La captura no corresponde a una copia de ensayo con referencia de ETABS.');
     const installed=await installation(),running=await instances();
     if(running.length!==1||running[0].id!==source.processId||running[0].startedAt!==source.startedAt||running[0].path.toLowerCase()!==etabsPath.toLowerCase())throw Error('La sesión de la copia cambió. Vuelve a leer ETABS.');
     const result=await replayFixture(test,{execute,powershell,runner:path.join(root,'connectors','etabs','native-static.ps1'),instance:running[0],outputVersion:installed.fileVersion});
     send(res,200,result);return true;
    }finally{release()}
   }
   const imported=url.pathname.match(/^\/api\/etabs\/imports\/([a-f0-9-]+)(?:\/(snapshot|model))?$/);
   if(req.method==='GET'&&imported){
    if(!validId(imported[1]))throw Error('Importación desconocida.');
    const folder=path.join(root,'results-local','etabs','import-'+imported[1]),info=JSON.parse(await fs.readFile(path.join(folder,'import.json'),'utf8')),seal=info.snapshotArtifact;
    if(info.id!==imported[1]||seal?.file!=='snapshot.json'||!/^[a-f0-9]{64}$/.test(seal.sha256))throw Error('Registro de importación inválido.');
    const data=await fs.readFile(path.join(folder,'snapshot.json'));if(data.length>10485760||data.length!==seal.size||crypto.createHash('sha256').update(data).digest('hex')!==seal.sha256)throw Error('La captura de importación cambió; vuelve a leer ETABS.');
    const snapshot=JSON.parse(data.toString('utf8').replace(/^\uFEFF/,'')),converted=createImport(snapshot);
    if(imported[2]==='snapshot'){res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="captura-etabs.json"','Cache-Control':'no-store'});res.end(data);return true}
    if(imported[2]==='model'){if(!converted.model)throw Error('Esta captura no tiene una conversión compatible.');res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="importado-etabs.estruct"','Cache-Control':'no-store'});res.end(JSON.stringify(converted.model,null,2));return true}
    const recovered=info.original?await originalInputs(info.original.jobId,info.original.savedModelSha256):null;
    send(res,200,{id:info.id,source:snapshot.source,...converted,recovered});return true;
   }
   if(req.method==='POST'&&url.pathname==='/api/etabs/prepare'){
    requireIdle();const input=await body(req);requireIdle();
    if(input.mode!==undefined&&!['geometry','static'].includes(input.mode))throw Error('Modo de transferencia no admitido.');
    const target=input.target===undefined?(input.pid===undefined?'new':'existing'):input.target;
    if(!['new','existing'].includes(target)||target==='new'&&input.pid!==undefined||input.etabsPath!==undefined)throw Error('Destino de ETABS no válido.');
    const plan=(input.mode==='static'?createStaticPlan(input.model):createPlan(input.model));let instance,installed,backupRequired=false;
    const release=await reserveEtabs();
    try{
    if(target==='new'){installed=await installation();const running=await instances();if(running.length>1)throw Error('Hay varias instancias de ETABS. Deja una sola para continuar.');if(running.length===1){instance=await find(running[0].id);if(instance.path.toLowerCase()!==etabsPath.toLowerCase())throw Error('La instancia abierta no corresponde a la instalación configurada.');const probe=await command(['-Action','Probe','-ProcessId',String(instance.id),'-EtabsPath',instance.path]);if(probe.fileVersion!=='23.3.2.4670')throw Error('Versión de instancia no compatible.');backupRequired=!probe.canTransferEmpty;}}else{
     instance=await find(input.pid);const probe=await command(['-Action','Probe','-ProcessId',String(instance.id),'-EtabsPath',instance.path]);
     if(probe.fileVersion!=='23.3.2.4670')throw Error('Solo se ha probado ETABS 23.3.2.4670.');
     if(!probe.canTransferEmpty)throw Error('ETABS contiene un modelo con nombre u objetos. Guarda tu trabajo y abre un modelo vacío.');
    }
    for(const [k,t] of tickets)if(t.expires<Date.now())tickets.delete(k);if(tickets.size>=20)throw Error('Demasiadas revisiones. Espera cinco minutos.');
    const ticket=crypto.randomUUID();tickets.set(ticket,{target,instance,installed,backupRequired,plan,model:input.model,expires:Date.now()+300000});send(res,200,{ticket,target,reusesInstance:!!instance&&target==='new'&&!backupRequired,restartsInstance:backupRequired,revision:plan.sourceRevision,nodes:plan.nodes.length,elements:plan.elements.length,warnings:plan.warnings});return true;
    }finally{release()}
   }
   if(req.method==='POST'&&url.pathname==='/api/etabs/transfer'){
    requireIdle();const input=await body(req);
    // La lectura del cuerpo cede ejecución: volver a comprobar y reservar sin ningún await entre ambos pasos.
    requireIdle();const t=tickets.get(input.ticket);if(input.confirm!==true||!t||t.expires<Date.now())throw Error('Revisa y confirma la transferencia de nuevo.');
    const release=await reserveEtabs();tickets.delete(input.ticket);
    try{
     let destination;
     if(t.target==='new'){const installed=await installation();if(installed.identity!==t.installed.identity)throw Error('La instalación de ETABS cambió desde la revisión.');if(t.instance){const current=await find(t.instance.id);if(current.path!==t.instance.path||current.startedAt!==t.instance.startedAt)throw Error('La instancia cambió desde la revisión.');destination=['-UseExistingInstance','-ProcessId',String(current.id),'-EtabsPath',current.path]}else destination=['-EtabsPath',etabsPath,'-ExpectedInstallationIdentity',installed.identity]}
     else{const current=await find(t.instance.id);if(current.path!==t.instance.path||current.startedAt!==t.instance.startedAt)throw Error('La instancia cambió desde la revisión.');destination=['-UseEmptyInstance','-ProcessId',String(current.id),'-EtabsPath',current.path]}
     t.plan.execution={singleInstance:true,backupRequired:t.backupRequired};
     if(t.plan.static)t.plan.execution.reportIntegrity=SEALED_VALIDATION;
     if(t.plan.static&&t.plan.floorSystem)t.plan.execution.floorReactions=true;
     const id=crypto.randomUUID(),folder=path.join(jobRoot(root),'ui-'+id),planPath=folder+'.plan.json';await fs.mkdir(path.dirname(folder),{recursive:true});await fs.writeFile(planPath,JSON.stringify(t.plan,null,2),{flag:'wx'});
     if(t.plan.static)await fs.writeFile(folder+'.input.json',JSON.stringify(t.model),{flag:'wx'});
     const job={id,status:'running',target:t.target,folder,sourceHash:t.plan.sourceHash,revision:t.plan.sourceRevision,createdAt:Date.now(),plan:t.plan};jobs.set(id,job);
     command(['-Action','Transfer',...destination,...(t.plan.buildingSpectrum?.auto?['-NodePath',process.execPath]:[]),'-PlanPath',planPath,'-OutputDirectory',folder])
      .then(()=>finishJob(job)).catch(async e=>{if(!job.bridgeReport){try{await readBridgeReport(job)}catch{}}const failure=job.bridgeReport?.status==='failed'&&typeof job.bridgeReport.error==='string'?new Error(job.bridgeReport.error):e;await failJob(job,failure)}).finally(release);
     send(res,202,{id,status:'running'});return true;
    }catch(e){release();throw e}
   }
   const match=url.pathname.match(/^\/api\/etabs\/jobs\/([a-f0-9-]+)(?:\/(report|model|html|previous-model))?$/);
   if(req.method==='GET'&&match){
    const j=await restore(match[1]);if(!j){send(res,404,{error:'Transferencia desconocida.'});return true}
    const modelData=await refreshIntegrity(j);
    if(match[2]==='previous-model'){const seal=j.report?.previousModelBackup;if(!seal||seal.file!=='modelo-anterior.edb'||!/^[a-f0-9]{64}$/.test(seal.sha256))throw Error('No hay respaldo anterior disponible.');const data=await fs.readFile(path.join(j.folder,'modelo-anterior.edb'));if(data.length!==seal.size||crypto.createHash('sha256').update(data).digest('hex')!==seal.sha256)throw Error('El respaldo anterior cambió; no se ofrecerá como copia verificada.');res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="modelo-anterior.edb"','Cache-Control':'no-store'});res.end(data);return true}
    if(match[2]==='html'){if(!j.report)throw Error('Informe aún no disponible.');res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Disposition':'attachment; filename="informe-estatico.html"','Cache-Control':'no-store'});res.end(renderReport(j.report));return true}
    if(match[2]==='report'){send(res,200,j.report||{status:j.status,error:j.error});return true}
    if(match[2]==='model'){if(j.status!=='passed'||!modelData)throw Error(j.error||'No hay modelo aprobado con integridad comprobada.');res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="nexo-geometria.edb"','Cache-Control':'no-store'});res.end(modelData);return true}
    send(res,200,{id:j.id,status:j.status,progress:await progress(j),hasPreviousModel:!!j.report?.previousModelBackup,sourceHash:j.sourceHash,revision:j.revision,error:j.error,checks:j.report?.comparisons?.length,analysis:j.report?.staticResults,buildingSpectrum:j.status==='passed'?buildingOutput(j):undefined,review:j.report?.review});return true;
   }
   send(res,404,{error:'Operación no disponible.'});
  }catch(e){send(res,400,{error:e.message})}return true;
 };
 async function trialConnections(models,preview=false){
  const trials=[];
  for(const model of models){
   const inputs=await ideaInputs(model,model.basePlates?.map(a=>a.member));
   for(const input of inputs){
    const candidate=input.preliminary?.family?require('../idea/catalog').reinforcedProject(input):input;
    trials.push(candidate);
   }
  }
  return require('../idea/trial').trialBatch({root,execute,powershell},trials,preview);
 }
 async function optimizeConnections(models,reference,preview=true){
  const contexts=[];
  for(const {model,foundation} of models){
   const plan=createStaticPlan(model), job=await exportJob(plan,'IDEA');
   const reportHash=crypto.createHash('sha256').update(await fs.readFile(path.join(job.folder,'report.json'))).digest('hex');
   contexts.push({model,foundation,plan,job,reportHash});
  }
  return require('../idea/optimize-trial').optimizeConnections({root,execute,powershell},contexts,reference,preview);
 }
 async function integrateR4(model,options){
  const plan=createStaticPlan(model),job=await exportJob(plan,'R4');
  return require('./optimized-review').integrate({root,execute,powershell},model,plan,job,options);
 }
 return Object.assign(handle,{connectionCatalog,trialConnections,optimizeConnections,integrateR4});
}
module.exports={createService};
