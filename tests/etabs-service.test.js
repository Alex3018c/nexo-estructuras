'use strict';
const crypto=require('node:crypto'),test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{createServer}=require('../server'),M=require('../model');
const {jobRoot,legacyRoot}=require('../connectors/etabs/job-storage');
const {supportNodes}=require('../connectors/etabs/result-validation'),{cross}=require('../connectors/etabs/static-plan');
let nextPort=19450;
async function setup(t,existingRoot){
 let port,server;
 const root=existingRoot||await fs.mkdtemp(path.join(os.tmpdir(),'nexo-service-')),state={empty:true,start:'original',calls:[],hold:null};
 const execute=async(exe,args)=>{state.calls.push(args);if(args.includes('Installation'))return JSON.stringify({fileVersion:state.fileVersion||'23.3.2.4670',identity:state.identity||'instalacion-original'});if(args.includes('-Command'))return JSON.stringify(state.instances??[{id:123,path:'E:\\ETABS.exe',title:'Prueba',startedAt:state.start}]);if(args.includes('Probe'))return JSON.stringify({fileVersion:'23.3.2.4670',canTransferEmpty:state.empty});if(args.includes('Transfer')){
  state.active=(state.active||0)+1;state.maximum=Math.max(state.maximum||0,state.active);
  try{if(state.hold)await state.hold;const folder=args[args.indexOf('-OutputDirectory')+1],plan=JSON.parse(await fs.readFile(args[args.indexOf('-PlanPath')+1],'utf8'));await fs.mkdir(folder);const bytes=Buffer.from('EDB-TEST');await fs.writeFile(path.join(folder,'nexo-geometria.edb'),bytes);
   const output=(c,kind)=>{
    const force=c.expectedForce.map(v=>-v),moment=c.expectedMoment.map(v=>-v),type=c.type||'linear_static';
    const result={case:c.id,kind,status:'finished',analysisType:type,reaction:force,reactionMoment:moment,reference:[0,0,0],
     appliedForce:c.expectedForce,displacements:plan.nodes.map(n=>({node:n.id,u:[0,0,0],rotation:[0,0,0]})),frameForces:[]};
    const supports=supportNodes(plan);
    if(type==='linear_static'&&supports.length)result.supportReactions=supports.map((n,i)=>({
     node:n.id,force:i?[0,0,0]:[...force],
     moment:i?[0,0,0]:cross([n.x,n.y,n.z],force).map((v,k)=>moment[k]-v)
    }));
    return result;
   };
   let report={status:'passed',sourceHash:plan.sourceHash,sourceRevision:plan.sourceRevision,comparisons:[{pass:true}],modelArtifact:{file:'nexo-geometria.edb',sha256:crypto.createHash('sha256').update(bytes).digest('hex'),size:bytes.length},...(plan.static?{staticResults:{status:'passed',cases:plan.static.cases.map(c=>output(c,'case')),combinations:plan.static.outputRequests.filter(c=>c.kind==='combination').map(c=>output(c,'combination'))}}:{})};
   if(plan.static&&['0.6','0.7'].includes(plan.version)){const read={massAndWeightFixed:true,sections:plan.sections.map(s=>({section:s.id,factors:Array(8).fill(1)})),elements:plan.elements.map(e=>({frame:e.id,factors:require('../connectors/etabs/modifier-review').expectedFactors(e),source:e.modifiers?.source||'Sin reducción declarada: factores uno'}))};report.stiffnessModifiers=structuredClone(read);report.reopenedModifiers=structuredClone(read)}
   if(args.includes('-UseExistingInstance')&&!state.empty&&!state.backupMissing){const backup=Buffer.from('PREVIOUS-MODEL');await fs.writeFile(path.join(folder,'modelo-anterior.edb'),backup);report.previousModelBackup={file:'modelo-anterior.edb',size:backup.length,sha256:crypto.createHash('sha256').update(backup).digest('hex')};report.reusedProcessId=123;}
   if(plan.floorSystem){report.auxiliaryPoints=[];report.reopenCheck={nodes:plan.nodes.length,objectNodes:plan.nodes.length,elements:plan.elements.length};const f=plan.floorSystem,read={loadsIncluded:true,sections:f.sections.map(s=>({id:s.id,type:s.type,material:s.material,fc:s.fc,deckMaterial:s.deckMaterial,thickness:s.parameters.topping,parameters:s.parameters,modifiers:Array(10).fill(1)})),panels:f.panels.map(p=>({id:p.id,nodes:p.nodes,section:p.section,angle:p.angle,diaphragm:p.diaphragm,modifiers:Array(10).fill(1),loads:p.loads.map(l=>({pattern:l.pattern,value:l.value}))})),diaphragms:f.diaphragms.map(d=>({id:d.id,rigid:d.rigid,nodes:d.nodes}))};report.floorReadback=structuredClone(read);report.reopenedFloors=structuredClone(read);}
   if(state.reportFactory)report=state.reportFactory(report,plan);await fs.writeFile(path.join(folder,'report.json'),JSON.stringify(report));if(state.afterBridge)await state.afterBridge(folder);if(state.failAfterBridge)throw Error('Fallo simulado después del puente');return '{}';
  }finally{state.active--}
 }if(args.includes('Import')){if(state.importHold)await state.importHold;state.importReads=(state.importReads||0)+1;const folder=args[args.indexOf('-OutputDirectory')+1],snapshot=require('./reference/etabs-import').snapshot();snapshot.source.startedAt=state.start;if(state.importFactory)state.importFactory(snapshot,state.importReads);await fs.mkdir(folder);await fs.writeFile(path.join(folder,'snapshot.json'),JSON.stringify(snapshot));return JSON.stringify({status:'read',snapshotFile:'snapshot.json',processId:123,unitsRestored:true})}throw new Error('Operación inesperada');};
 // Windows puede haber asignado este puerto a otra conexión local.
 for(let attempt=0;;attempt++){
  port=nextPort++;
  server=createServer({port,root,execute});
  try{
   await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(port,'127.0.0.1',()=>{server.off('error',reject);resolve()});
   });
   break;
  }catch(error){
   if(!['EADDRINUSE','EACCES'].includes(error.code)||attempt>=20)throw error;
  }
 }
 const base='http://127.0.0.1:'+server.address().port;
 t.after(async()=>{await new Promise(r=>server.close(r));await fs.rm(root,{recursive:true,force:true})});
 let token='';async function req(route,body,headers={}){return new Promise((resolve,reject)=>{const r=require('node:http').request(base+route,{agent:false,method:body?'POST':'GET',headers:{Host:'127.0.0.1:'+port,Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{}),...headers}},res=>{let data='';res.on('data',p=>data+=p);res.on('end',()=>resolve({status:res.statusCode,data:res.headers['content-type']?.includes('json')?JSON.parse(data):data}))});r.on('error',reject);if(body)r.write(JSON.stringify(body));r.end()})}
 token=(await req('/api/session')).data.token;
 return {root,state,req,server,base,getToken:()=>token,prepare:()=>req('/api/etabs/prepare',{pid:123,model:M.demo()}),wait:async id=>{for(let i=0;i<100;i++){const r=await req('/api/etabs/jobs/'+id);if(r.data.status!=='running')return r.data;await new Promise(r=>setTimeout(r,5))}throw new Error('El trabajo no terminó')}};
}
test('servicio: exige origen local y credencial; no ejecuta comandos arbitrarios',async t=>{const f=await setup(t);assert.equal((await f.req('/api/etabs/instances',null,{Authorization:''})).status,403);assert.equal((await f.req('/api/session',null,{Origin:'https://otro.example'})).status,403);assert.equal((await f.req('/api/session',null,{Host:'otro.example'})).status,403);assert.equal((await f.req('/api/session',null,{'Sec-Fetch-Site':'cross-site'})).status,403);assert.equal(f.state.calls.length,0);assert.equal((await f.req('/.git/config')).status,404)});
test('servicio: abre el .estruct preparado desde la biblioteca local y verifica su sello',async t=>{
 const f=await setup(t),id=crypto.randomUUID(),route='/api/etabs/rebuild-projects';
 const directory=path.join(f.root,'results-local','etabs','native-tests',id);
 const raw=require('./reference/etabs-import').snapshot();
 const labels={nodes:raw.nodes.map(n=>({id:n.id,label:n.id,story:'Base'})),frames:[],areas:[]};
 const exchange=['$ CONTROLS','  UNITS "KN" "M" "C"','$ POINT COORDINATES',
  ...raw.nodes.map(n=>`  POINT "${n.id}" ${n.x} ${n.y}`),'$ END OF MODEL FILE'].join('\n');
 const {model,seal}=require('../connectors/etabs/rebuild-project').prepareRebuildProject(raw,labels,exchange,id);
 await fs.mkdir(directory,{recursive:true});
 await fs.writeFile(path.join(directory,'manifest.json'),JSON.stringify({format:'nexo-native-static-fixture',version:1,name:'Modelo.edb'}));
 await fs.writeFile(path.join(directory,'baseline.json'),'{}');
 await fs.writeFile(path.join(directory,'rebuild-seal.json'),JSON.stringify({id,seal}));
 const file=path.join(directory,'Modelo.estruct');
 await fs.writeFile(file,JSON.stringify(model));
 assert.equal((await f.req(route,null,{Authorization:''})).status,403);
 assert.deepEqual((await f.req(route)).data.projects,[{id,name:'Modelo.estruct'}]);
 assert.deepEqual((await f.req(route+'/'+id)).data.model,model);
 model.nodes[2].z+=1;
 await fs.writeFile(file,JSON.stringify(model));
 assert.equal((await f.req(route+'/'+id)).status,400);
 assert.equal(f.state.calls.length,0);
});
test('servicio: recupera el análisis directo guardado solo para la misma revisión',async t=>{
 const f=await setup(t),referenceId='398f8860-6fd5-479d-b4df-145176cc45d5',id=crypto.randomUUID();
 const {sha}=require('../connectors/etabs/rebuild-project'),model={analysis:{etabsRebuild:{referenceId}},metadata:{revision:1}};
 const directory=path.join(f.root,'results-local','etabs','native-tests',referenceId);
 const run=path.join(directory,'steel-seismic-direct-'+id);
 await fs.mkdir(run,{recursive:true});
 const report={id,referenceId,applicationVersion:require('../package.json').version,
  scope:'three_component_direct_stability_bare_steel',inputSha256:sha(model)};
 await Promise.all(Object.entries({
  'manifest.json':{format:'nexo-semirigid-fixture',version:1,name:'Piloto.edb'},
  'baseline.json':{},'rebuild-seal.json':{id:referenceId,seal:'a'.repeat(64)},'Piloto.estruct':model,
  ['steel-seismic-direct-'+id+'/comparison.json']:report
 }).map(([file,data])=>fs.writeFile(path.join(directory,file),JSON.stringify(data))));
 const route='/api/etabs/direct-seismic-report';
 const restored=await f.req(route,{model});
 assert.equal(restored.status,200);
 assert.deepEqual(restored.data,report);
 model.metadata.revision++;
 assert.equal((await f.req(route,{model})).status,400);
 assert.equal(f.state.calls.length,0);
});

test('servicio: detecta y bloquea una instancia ocupada sin transferir',async t=>{const f=await setup(t);const list=await f.req('/api/etabs/instances');assert.equal(list.data.instances[0].id,123);assert(!list.data.instances[0].path);f.state.empty=false;const p=await f.prepare();assert.equal(p.status,400);assert.match(p.data.error,/modelo con nombre/);assert(!f.state.calls.some(a=>a.includes('Transfer')))});
test('servicio: pide confirmación y usa cada revisión una sola vez',async t=>{const f=await setup(t),p=(await f.prepare()).data;assert.equal(p.nodes,18);assert.equal((await f.req('/api/etabs/transfer',{ticket:p.ticket,confirm:false})).status,400);const transfer=await f.req('/api/etabs/transfer',{ticket:p.ticket,confirm:true});assert.equal(transfer.status,202);assert.equal((await f.wait(transfer.data.id)).status,'passed');assert.equal((await f.req('/api/etabs/transfer',{ticket:p.ticket,confirm:true})).status,400);assert.equal((await f.req('/api/etabs/jobs/'+transfer.data.id+'/model')).data,'EDB-TEST');assert.equal((await f.req('/api/etabs/jobs/'+transfer.data.id+'/report')).data.status,'passed')});
test('servicio: un PID reutilizado invalida la revisión',async t=>{const f=await setup(t),p=(await f.prepare()).data;f.state.start='otra instancia';const r=await f.req('/api/etabs/transfer',{ticket:p.ticket,confirm:true});assert.equal(r.status,400);assert.match(r.data.error,/instancia cambió/);assert(!f.state.calls.some(a=>a.includes('Transfer')))});
test('servicio: bloquea transferencias simultáneas y mantiene trabajos consultables',async t=>{const f=await setup(t),a=(await f.prepare()).data,b=(await f.prepare()).data;let release;f.state.hold=new Promise(r=>release=r);const first=await f.req('/api/etabs/transfer',{ticket:a.ticket,confirm:true});const second=await f.req('/api/etabs/transfer',{ticket:b.ticket,confirm:true});assert.equal(second.status,400);assert.match(second.data.error,/curso/);assert.equal((await f.req('/api/etabs/jobs/'+first.data.id)).data.status,'running');release();assert.equal((await f.wait(first.data.id)).status,'passed')});
test('servicio: dos servidores reservan la misma sesión y conservan el ticket rechazado',async t=>{
 const first=await setup(t),second=await setup(t);
 const a=(await first.prepare()).data,b=(await second.prepare()).data;
 let finish;first.state.hold=new Promise(resolve=>finish=resolve);
 const job=await first.req('/api/etabs/transfer',{ticket:a.ticket,confirm:true});
 try{
  assert.equal(job.status,202);
  const rejected=await second.req('/api/etabs/transfer',{ticket:b.ticket,confirm:true});
  assert.equal(rejected.status,400);
  assert.match(rejected.data.error,/otra operación/);
  assert(!second.state.calls.some(args=>args.includes('Transfer')));
 }finally{finish()}
 assert.equal((await first.wait(job.data.id)).status,'passed');
 const accepted=await second.req('/api/etabs/transfer',{ticket:b.ticket,confirm:true});
 assert.equal(accepted.status,202);
 assert.equal((await second.wait(accepted.data.id)).status,'passed');
});
test('servicio: rechaza datos fuera del alcance antes de escritura',async t=>{const f=await setup(t),m=M.demo();m.loads.push({node:'N000'});assert.equal((await f.req('/api/etabs/prepare',{pid:123,model:m})).status,400);assert(!f.state.calls.some(a=>a.includes('Transfer')));assert.equal((await f.req('/api/etabs/jobs/abc')).status,404)});
test('servicio: recupera el último informe y modelo tras reiniciar',async t=>{const a=await setup(t),p=(await a.prepare()).data,transfer=await a.req('/api/etabs/transfer',{ticket:p.ticket,confirm:true});await a.wait(transfer.data.id);const b=await setup(t,a.root),latest=await b.req('/api/etabs/latest');assert.equal(latest.data.job.id,transfer.data.id);assert.equal(latest.data.job.revision,0);assert.equal((await b.req('/api/etabs/jobs/'+transfer.data.id+'/model')).data,'EDB-TEST');assert.equal(b.state.calls.length,0)});

test('archivo por versión: un resultado antiguo con el mismo ID no cambia el informe protegido',async t=>{
 const a=await setup(t),p=(await a.prepare()).data,j=await a.req('/api/etabs/transfer',{ticket:p.ticket,confirm:true}),id=j.data.id;
 assert.equal((await a.wait(id)).status,'passed');
 const current=path.join(jobRoot(a.root),'ui-'+id),legacy=path.join(legacyRoot(a.root),'ui-'+id);
 const currentFile=path.join(current,'report.json'),original=await fs.readFile(currentFile,'utf8');
 await fs.mkdir(legacy);
 await fs.copyFile(current+'.plan.json',legacy+'.plan.json');
 await fs.writeFile(path.join(legacy,'report.json'),JSON.stringify({...JSON.parse(original),status:'failed',error:'Fallo de un validador anterior'}));
 const b=await setup(t,a.root);
 assert.equal((await b.req('/api/etabs/latest')).data.job.status,'passed');
 assert.equal((await b.req('/api/etabs/jobs/'+id+'/model')).data,'EDB-TEST');
 assert.equal(await fs.readFile(currentFile,'utf8'),original);
});

test('archivo por versión: consulta anteriores en solo lectura y excluye versiones futuras',async t=>{
 const a=await setup(t),p=(await a.prepare()).data,j=await a.req('/api/etabs/transfer',{ticket:p.ticket,confirm:true}),id=j.data.id;
 assert.equal((await a.wait(id)).status,'passed');
 const current=path.join(jobRoot(a.root),'ui-'+id),archives=path.dirname(jobRoot(a.root));
 const previous=path.join(archives,'0.20.0','ui-'+id),futureId='01234567-0123-0123-0123-0123456789ab';
 const future=path.join(archives,'999.0.0','ui-'+futureId);
 for(const folder of [previous,future]){
  await fs.mkdir(folder,{recursive:true});
  await fs.copyFile(current+'.plan.json',folder+'.plan.json');
  await fs.copyFile(path.join(current,'report.json'),path.join(folder,'report.json'));
 }
 const b=await setup(t,a.root);
 assert.equal((await b.req('/api/etabs/jobs/'+futureId)).status,404);
 const previousFile=path.join(previous,'report.json'),original=await fs.readFile(previousFile,'utf8');
 const previousOnly=path.join(archives,'0.20.0','ui-12345678-0123-0123-0123-0123456789ab');
 await fs.rename(previous,previousOnly);
 await fs.rename(previous+'.plan.json',previousOnly+'.plan.json');
 const result=await b.req('/api/etabs/jobs/12345678-0123-0123-0123-0123456789ab');
 assert.equal(result.data.status,'failed');
 assert.equal(await fs.readFile(path.join(previousOnly,'report.json'),'utf8'),original);
});
test('servicio: no recupera informes que no corresponden al plan guardado',async t=>{const a=await setup(t),p=(await a.prepare()).data,transfer=await a.req('/api/etabs/transfer',{ticket:p.ticket,confirm:true});await a.wait(transfer.data.id);const file=path.join(jobRoot(a.root),'ui-'+transfer.data.id,'report.json'),report=JSON.parse(await fs.readFile(file,'utf8'));report.sourceHash='0'.repeat(64);await fs.writeFile(file,JSON.stringify(report));const b=await setup(t,a.root);assert.equal((await b.req('/api/etabs/latest')).data.job,null);assert.equal((await b.req('/api/etabs/jobs/'+transfer.data.id)).status,404)});
test('servicio: el modo estático devuelve resultados de análisis sin mezclarlos con geometría',async t=>{const f=await setup(t),m=JSON.parse(await fs.readFile(path.join(__dirname,'../examples/voladizo-estatico-0.5.estruct'),'utf8')),p=await f.req('/api/etabs/prepare',{pid:123,mode:'static',model:m});assert.equal(p.status,200);const transfer=await f.req('/api/etabs/transfer',{ticket:p.data.ticket,confirm:true}),result=await f.wait(transfer.data.id);assert.equal(result.analysis.status,'passed');assert.equal((await f.req('/api/etabs/prepare',{pid:123,mode:'arbitrary',model:m})).status,400)});
test('servicio: permite descargar el informe HTML sin exponer rutas arbitrarias',async t=>{const f=await setup(t),p=(await f.prepare()).data,transfer=await f.req('/api/etabs/transfer',{ticket:p.ticket,confirm:true});await f.wait(transfer.data.id);const r=await f.req('/api/etabs/jobs/'+transfer.data.id+'/html');assert.equal(r.status,200);assert(r.data.includes('<!doctype html>'));assert(r.data.includes('No constituye diseño'));assert.equal((await f.req('/api/etabs/jobs/../../html')).status,404)});

test('integridad: dos solicitudes con cuerpos solapados solo permiten un escritor y mantienen el otro ticket',async t=>{
 const f=await setup(t),a=(await f.prepare()).data,b=(await f.prepare()).data;let release,arrived;f.state.hold=new Promise(r=>release=r);const bothArrived=new Promise(r=>arrived=r);let count=0;f.server.on('request',req=>{if(req.method==='POST'&&req.url==='/api/etabs/transfer'&&++count===2)arrived()});
 function partial(ticket){let end;const done=new Promise((resolve,reject)=>{const req=require('node:http').request(f.base+'/api/etabs/transfer',{method:'POST',headers:{Authorization:'Bearer '+f.getToken(),'Content-Type':'application/json'}},res=>{let data='';res.on('data',b=>data+=b);res.on('end',()=>resolve({status:res.statusCode,data:JSON.parse(data)}))});req.on('error',reject);req.write('{');end=()=>req.end(JSON.stringify({ticket,confirm:true}).slice(1))});return {done,end}}
 const x=partial(a.ticket),y=partial(b.ticket);await bothArrived;let first,second;try{x.end();first=await x.done;y.end();second=await y.done;assert.equal(first.status,202);assert.equal(second.status,400);assert.match(second.data.error,/curso/);assert.equal(f.state.maximum,1)}finally{release();if(first?.data.id)await f.wait(first.data.id);if(second?.data.id)await f.wait(second.data.id)}
 const retry=await f.req('/api/etabs/transfer',{ticket:b.ticket,confirm:true});assert.equal(retry.status,202);assert.equal((await f.wait(retry.data.id)).status,'passed');assert.equal(f.state.maximum,1);
});

test('integridad: revisión fallida se conserva como fallida en estado, JSON, HTML y reinicio',async t=>{
 const a=await setup(t);a.state.reportFactory=r=>{r.staticResults.cases=[];return r};const model=JSON.parse(await fs.readFile(path.join(__dirname,'../examples/p-delta-0.8.estruct'),'utf8')),p=await a.req('/api/etabs/prepare',{pid:123,mode:'static',model}),transfer=await a.req('/api/etabs/transfer',{ticket:p.data.ticket,confirm:true}),id=transfer.data.id;
 assert.equal((await a.wait(id)).status,'failed');const report=(await a.req('/api/etabs/jobs/'+id+'/report')).data;assert.equal(report.status,'failed');assert.equal(report.bridgeStatus,'passed');assert.equal(report.serviceValidation.status,'failed');assert(!(await a.req('/api/etabs/jobs/'+id+'/html')).data.includes('CÁLCULO EXPERIMENTAL COMPROBADO'));assert.equal((await a.req('/api/etabs/jobs/'+id+'/model')).status,400);
 const b=await setup(t,a.root);assert.equal((await b.req('/api/etabs/jobs/'+id)).data.status,'failed');assert.equal((await b.req('/api/etabs/jobs/'+id+'/report')).data.status,'failed');const raw=JSON.parse(await fs.readFile(path.join(jobRoot(a.root),'ui-'+id,'bridge-report.json'),'utf8'));assert.equal(raw.status,'passed');
});

test('integridad: error del proceso no convierte un informe previo en aprobación',async t=>{const f=await setup(t);f.state.failAfterBridge=true;const p=(await f.prepare()).data,j=await f.req('/api/etabs/transfer',{ticket:p.ticket,confirm:true}),id=j.data.id;assert.equal((await f.wait(id)).status,'failed');assert.equal((await f.req('/api/etabs/jobs/'+id+'/report')).data.status,'failed');assert(!(await f.req('/api/etabs/jobs/'+id+'/html')).data.includes('CÁLCULO EXPERIMENTAL COMPROBADO'))});

test('integridad: controles no coincidentes impiden la aprobación inicial',async t=>{const f=await setup(t);f.state.reportFactory=r=>({...r,comparisons:[{pass:false}]});const p=(await f.prepare()).data,j=await f.req('/api/etabs/transfer',{ticket:p.ticket,confirm:true});assert.equal((await f.wait(j.data.id)).status,'failed')});

test('integridad: cambiar el EDB después de aprobar invalida todas las salidas y persiste tras reinicio',async t=>{
 const a=await setup(t),p=(await a.prepare()).data,j=await a.req('/api/etabs/transfer',{ticket:p.ticket,confirm:true}),id=j.data.id;assert.equal((await a.wait(id)).status,'passed');await fs.writeFile(path.join(jobRoot(a.root),'ui-'+id,'nexo-geometria.edb'),'MODIFICADO');
 assert.equal((await a.req('/api/etabs/jobs/'+id+'/model')).status,400);assert.equal((await a.req('/api/etabs/jobs/'+id)).data.status,'failed');assert.equal((await a.req('/api/etabs/jobs/'+id+'/report')).data.status,'failed');assert(!(await a.req('/api/etabs/jobs/'+id+'/html')).data.includes('CÁLCULO EXPERIMENTAL COMPROBADO'));
 const b=await setup(t,a.root);assert.equal((await b.req('/api/etabs/jobs/'+id)).data.status,'failed');assert.equal((await b.req('/api/etabs/jobs/'+id+'/model')).status,400);
});

test('integridad: verifica el EDB al recuperarlo sin confiar en el estado aprobado del disco',async t=>{const a=await setup(t),p=(await a.prepare()).data,j=await a.req('/api/etabs/transfer',{ticket:p.ticket,confirm:true}),id=j.data.id;await a.wait(id);await fs.writeFile(path.join(jobRoot(a.root),'ui-'+id,'nexo-geometria.edb'),'OTRO EDB');const b=await setup(t,a.root);assert.equal((await b.req('/api/etabs/jobs/'+id)).data.status,'failed');assert.equal((await b.req('/api/etabs/jobs/'+id+'/model')).status,400)});

test('integridad: rechaza alteración del EDB entre el sello del puente y la aprobación del servicio',async t=>{const f=await setup(t);f.state.afterBridge=folder=>fs.writeFile(path.join(folder,'nexo-geometria.edb'),'CAMBIO ANTES DE FINALIZAR');const p=(await f.prepare()).data,j=await f.req('/api/etabs/transfer',{ticket:p.ticket,confirm:true});assert.equal((await f.wait(j.data.id)).status,'failed')});

test('integridad: eliminar el EDB invalida la aprobación y conserva el diagnóstico',async t=>{const f=await setup(t),p=(await f.prepare()).data,j=await f.req('/api/etabs/transfer',{ticket:p.ticket,confirm:true}),id=j.data.id;await f.wait(id);await fs.unlink(path.join(jobRoot(f.root),'ui-'+id,'nexo-geometria.edb'));assert.equal((await f.req('/api/etabs/jobs/'+id)).data.status,'failed');assert.equal((await f.req('/api/etabs/jobs/'+id+'/report')).data.status,'failed')});

test('integridad: informes anteriores sin sello quedan sin verificar y no se reescriben',async t=>{
 const a=await setup(t),p=(await a.prepare()).data,j=await a.req('/api/etabs/transfer',{ticket:p.ticket,confirm:true}),id=j.data.id;await a.wait(id);const file=path.join(jobRoot(a.root),'ui-'+id,'report.json'),old=JSON.parse(await fs.readFile(file,'utf8'));delete old.serviceValidation;delete old.modelArtifact;const original=JSON.stringify(old);await fs.writeFile(file,original);
 const b=await setup(t,a.root);assert.equal((await b.req('/api/etabs/jobs/'+id)).data.status,'unverified');assert.equal((await b.req('/api/etabs/jobs/'+id+'/report')).data.status,'unverified');assert.equal((await b.req('/api/etabs/jobs/'+id+'/model')).status,400);assert(!(await b.req('/api/etabs/jobs/'+id+'/html')).data.includes('CÁLCULO EXPERIMENTAL COMPROBADO'));assert.equal(await fs.readFile(file,'utf8'),original);
});

test('integridad: exige sello nativo y devuelve los mismos bytes que verifica',async t=>{const f=await setup(t),p=(await f.prepare()).data,j=await f.req('/api/etabs/transfer',{ticket:p.ticket,confirm:true}),id=j.data.id;assert.equal((await f.wait(id)).status,'passed');const r=(await f.req('/api/etabs/jobs/'+id+'/report')).data;assert.equal(r.serviceValidation.status,'passed');assert.equal(r.modelArtifact.sha256,crypto.createHash('sha256').update('EDB-TEST').digest('hex'));assert.equal((await f.req('/api/etabs/jobs/'+id+'/model')).data,'EDB-TEST');f.state.reportFactory=r=>{delete r.modelArtifact;return r};const next=(await f.prepare()).data,bad=await f.req('/api/etabs/transfer',{ticket:next.ticket,confirm:true});assert.equal((await f.wait(bad.data.id)).status,'failed')});

test('integridad: detectar contenido alterado no depende de que cambie el tamaño del EDB',async t=>{const f=await setup(t),p=(await f.prepare()).data,j=await f.req('/api/etabs/transfer',{ticket:p.ticket,confirm:true}),id=j.data.id;await f.wait(id);await fs.writeFile(path.join(jobRoot(f.root),'ui-'+id,'nexo-geometria.edb'),'EDB-OTRO');assert.equal((await f.req('/api/etabs/jobs/'+id+'/report')).data.status,'failed');assert.equal((await f.req('/api/etabs/jobs/'+id+'/model')).status,400)});

test('integridad estática: el informe sellado rechaza cambios en apoyos, entradas o plan incluso con el EDB intacto',async t=>{
 const app=await setup(t),model=JSON.parse(await fs.readFile(path.join(__dirname,'../examples/galpon-viento-nec.estruct'),'utf8'));
 const mutations=[
  ['report',r=>{r.staticResults.combinations[0].supportReactions[0].force[2]=-999},/informe estático cambió/],
  ['input',m=>{m.loadSetup.windSite.speed++},/entradas o el plan/],
  ['plan',p=>{p.nodes[0].z++},/plan verificado cambió/]
 ];
 for(const [file,mutate,message] of mutations){
  const prepared=await app.req('/api/etabs/prepare',{pid:123,mode:'static',model});
  const {id}=(await app.req('/api/etabs/transfer',{ticket:prepared.data.ticket,confirm:true})).data;
  assert.equal((await app.wait(id)).status,'passed');
  const api='/api/etabs/jobs/'+id,folder=path.join(jobRoot(app.root),'ui-'+id);
  const clean=(await app.req(api+'/report')).data;
  assert.match(clean.serviceValidation.reportSha256,/^[a-f0-9]{64}$/);
  assert.match(clean.serviceValidation.planSha256,/^[a-f0-9]{64}$/);
  const target=file==='report'?path.join(folder,'report.json'):folder+'.'+file+'.json';
  const data=JSON.parse(await fs.readFile(target,'utf8'));
  mutate(data);
  await fs.writeFile(target,JSON.stringify(data,null,2));
  const reader=file==='report'?app:await setup(t,app.root);
  const result=(await reader.req(api+'/report')).data;
  assert.equal(result.status,'failed');
  assert.match(result.error,message);
  assert.equal((await reader.req(api+'/model')).status,400);
 }
});

test('integridad estática: faltantes, duplicados y desequilibrio se rechazan antes del sello',async t=>{
 const app=await setup(t),model=JSON.parse(await fs.readFile(path.join(__dirname,'../examples/galpon-viento-nec.estruct'),'utf8'));
 const mutations=[
  r=>r.staticResults.combinations.pop(),
  r=>{const rows=r.staticResults.combinations[0].supportReactions;rows[1]=rows[0]},
  r=>{r.staticResults.combinations[0].supportReactions[0].force[2]=-999}
 ];
 for(const mutate of mutations){
  app.state.reportFactory=r=>{mutate(r);return r};
  const prepared=await app.req('/api/etabs/prepare',{pid:123,mode:'static',model});
  const {id}=(await app.req('/api/etabs/transfer',{ticket:prepared.data.ticket,confirm:true})).data;
  const result=await app.wait(id);
  assert.equal(result.status,'failed');
  assert.match(result.error,/reacciones/i);
  assert.equal((await app.req('/api/etabs/jobs/'+id+'/report')).data.serviceValidation.reportSha256,undefined);
 }
});

test('integridad: al recuperar P-Delta repite la revisión y nunca presenta un informe incompleto como aprobado',async t=>{const a=await setup(t),model=JSON.parse(await fs.readFile(path.join(__dirname,'../examples/p-delta-0.8.estruct'),'utf8')),p=await a.req('/api/etabs/prepare',{pid:123,mode:'static',model}),j=await a.req('/api/etabs/transfer',{ticket:p.data.ticket,confirm:true}),id=j.data.id;assert.equal((await a.wait(id)).status,'passed');const file=path.join(jobRoot(a.root),'ui-'+id,'report.json'),r=JSON.parse(await fs.readFile(file,'utf8'));r.staticResults.cases=[];await fs.writeFile(file,JSON.stringify(r));const b=await setup(t,a.root);assert.equal((await b.req('/api/etabs/jobs/'+id)).data.status,'failed');assert.equal((await b.req('/api/etabs/jobs/'+id+'/report')).data.status,'failed');assert(!(await b.req('/api/etabs/jobs/'+id+'/html')).data.includes('CÁLCULO EXPERIMENTAL COMPROBADO'))});

test('servicio: conserva el diagnóstico estructurado del puente en español frente al error externo del proceso',async t=>{const f=await setup(t);f.state.reportFactory=r=>({...r,status:'failed',error:'ETABS detectó rigidez tangente negativa.'});f.state.failAfterBridge=true;const p=(await f.prepare()).data,j=await f.req('/api/etabs/transfer',{ticket:p.ticket,confirm:true}),id=j.data.id;assert.equal((await f.wait(id)).status,'failed');assert.equal((await f.req('/api/etabs/jobs/'+id+'/report')).data.error,'ETABS detectó rigidez tangente negativa.')});

test('rigideces HTTP: lectura ausente o peso alterado impide aprobar el EDB',async t=>{for(const alter of [r=>delete r.reopenedModifiers,r=>r.reopenedModifiers.elements[0].factors[7]=.5]){const f=await setup(t),model=JSON.parse(await fs.readFile(path.join(__dirname,'../examples/rigideces-estaticas-0.10.estruct'),'utf8'));f.state.reportFactory=r=>{alter(r);return r};const p=await f.req('/api/etabs/prepare',{pid:123,mode:'static',model}),j=await f.req('/api/etabs/transfer',{ticket:p.data.ticket,confirm:true}),id=j.data.id;assert.equal((await f.wait(id)).status,'failed');assert.equal((await f.req('/api/etabs/jobs/'+id+'/model')).status,400);assert(!(await f.req('/api/etabs/jobs/'+id+'/html')).data.includes('CÁLCULO EXPERIMENTAL COMPROBADO'))}});

test('rigideces HTTP: al reiniciar rechaza una lectura de sección alterada y conserva el fallo',async t=>{const a=await setup(t),model=JSON.parse(await fs.readFile(path.join(__dirname,'../examples/rigideces-estaticas-0.10.estruct'),'utf8')),p=await a.req('/api/etabs/prepare',{pid:123,mode:'static',model}),j=await a.req('/api/etabs/transfer',{ticket:p.data.ticket,confirm:true}),id=j.data.id;assert.equal((await a.wait(id)).status,'passed');const file=path.join(jobRoot(a.root),'ui-'+id,'report.json'),r=JSON.parse(await fs.readFile(file,'utf8'));r.reopenedModifiers.sections[0].factors[5]=.3;await fs.writeFile(file,JSON.stringify(r));const b=await setup(t,a.root);assert.equal((await b.req('/api/etabs/jobs/'+id)).data.status,'failed');assert.equal((await b.req('/api/etabs/jobs/'+id+'/model')).status,400);assert.equal(JSON.parse(await fs.readFile(file,'utf8')).serviceValidation.status,'failed')});

test('arranque: prepara sin buscar ventanas y transfiere sin PID ni reutilización',async t=>{
 const f=await setup(t);f.state.empty=false;f.state.instances=[];
 const p=await f.req('/api/etabs/prepare',{model:M.demo()});assert.equal(p.status,200);assert.equal(p.data.target,'new');assert(!f.state.calls.some(a=>a.includes('Probe')||a.includes('Transfer')));
 const j=await f.req('/api/etabs/transfer',{ticket:p.data.ticket,confirm:true});assert.equal((await f.wait(j.data.id)).status,'passed');
 const command=f.state.calls.find(a=>a.includes('Transfer'));assert(!command.includes('-ProcessId'));assert(!command.includes('-UseEmptyInstance'));assert(command.includes('-ExpectedInstallationIdentity'));assert.equal(command[command.indexOf('-EtabsPath')+1],'C:\\Program Files\\Computers and Structures\\ETABS 23\\ETABS.exe');
 assert(!f.state.calls.some(a=>a.includes('Probe')));assert.equal((await f.req('/api/etabs/transfer',{ticket:p.data.ticket,confirm:true})).status,400);
});
test('arranque: rechaza destino ambiguo, ruta del cliente y versión no probada antes de abrir',async t=>{
 const f=await setup(t);for(const input of [{target:'otro'},{target:'new',pid:123},{target:'new',etabsPath:'C:\\otro.exe'}])assert.equal((await f.req('/api/etabs/prepare',{...input,model:M.demo()})).status,400);
 assert.equal(f.state.calls.length,0);f.state.fileVersion='24.0';assert.equal((await f.req('/api/etabs/prepare',{target:'new',model:M.demo()})).status,400);assert(!f.state.calls.some(a=>a.includes('Transfer')));
});
test('arranque: una instalación cambiada invalida el ticket sin abrir ETABS',async t=>{
 const f=await setup(t);f.state.instances=[];const p=await f.req('/api/etabs/prepare',{target:'new',model:M.demo()});f.state.identity='otra';const j=await f.req('/api/etabs/transfer',{ticket:p.data.ticket,confirm:true});assert.equal(j.status,400);assert.match(j.data.error,/instalación.*cambió/);assert(!f.state.calls.some(a=>a.includes('Transfer')));
});
test('arranque: el aviso mantiene el trabajo en curso y solo se ejecuta una transferencia',async t=>{
 const f=await setup(t);f.state.instances=[];const p=await f.req('/api/etabs/prepare',{target:'new',model:M.demo()});let release;f.state.hold=new Promise(r=>release=r);
 const j=await f.req('/api/etabs/transfer',{ticket:p.data.ticket,confirm:true}),folder=path.join(jobRoot(f.root),'ui-'+j.data.id);await fs.mkdir(folder);await fs.writeFile(path.join(folder,'progress.json'),JSON.stringify({phase:'waiting_notice',processId:456}));
 try{const state=(await f.req('/api/etabs/jobs/'+j.data.id)).data;assert.equal(state.status,'running');assert.deepEqual(state.progress,{phase:'waiting_notice',processId:456});assert.equal((await f.req('/api/etabs/jobs/'+j.data.id+'/model')).status,400);assert.equal((await f.req('/api/etabs/prepare',{target:'new',model:M.demo()})).status,400)}finally{await fs.rm(folder,{recursive:true});release()}
 // El proceso simulado puede finalizar; la espera no reinicia ni duplica la transferencia.
 assert.equal((await f.wait(j.data.id)).status,'passed');assert.equal(f.state.calls.filter(a=>a.includes('Transfer')).length,1);
});

test('sesión única: reutiliza una instancia ocupada y conserva un respaldo descargable aun si falla el cálculo',async t=>{
 const f=await setup(t);f.state.instances=[{id:123,path:'C:\\Program Files\\Computers and Structures\\ETABS 23\\ETABS.exe',title:'Modelo anterior',startedAt:'original'}];f.state.empty=false;
 const p=await f.req('/api/etabs/prepare',{target:'new',model:M.demo()});assert.equal(p.status,200);assert.equal(p.data.reusesInstance,false);assert.equal(p.data.restartsInstance,true);
 const j=await f.req('/api/etabs/transfer',{ticket:p.data.ticket,confirm:true});assert.equal((await f.wait(j.data.id)).status,'passed');assert(f.state.calls.find(a=>a.includes('Transfer')).includes('-UseExistingInstance'));assert.equal((await f.req('/api/etabs/jobs/'+j.data.id+'/previous-model')).data,'PREVIOUS-MODEL');
 f.state.failAfterBridge=true;const next=await f.req('/api/etabs/prepare',{target:'new',model:M.demo()}),failed=await f.req('/api/etabs/transfer',{ticket:next.data.ticket,confirm:true});assert.equal((await f.wait(failed.data.id)).status,'failed');assert.equal((await f.req('/api/etabs/jobs/'+failed.data.id+'/previous-model')).data,'PREVIOUS-MODEL');
});
test('sesión única: varias instancias y respaldo ausente bloquean la operación o su aprobación',async t=>{
 const f=await setup(t);f.state.instances=[{id:123,path:'C:\\Program Files\\Computers and Structures\\ETABS 23\\ETABS.exe',startedAt:'original'},{id:456,path:'C:\\Program Files\\Computers and Structures\\ETABS 23\\ETABS.exe',startedAt:'otro'}];assert.equal((await f.req('/api/etabs/prepare',{target:'new',model:M.demo()})).status,400);assert(!f.state.calls.some(a=>a.includes('Transfer')));
 f.state.instances.pop();f.state.empty=false;f.state.backupMissing=true;const p=await f.req('/api/etabs/prepare',{target:'new',model:M.demo()}),j=await f.req('/api/etabs/transfer',{ticket:p.data.ticket,confirm:true});assert.equal((await f.wait(j.data.id)).status,'failed');assert.equal((await f.req('/api/etabs/jobs/'+j.data.id+'/model')).status,400);
});
test('vivienda HTTP: lecturas de losa faltantes o alteradas impiden aprobar, descargar y recuperar como correcto',async t=>{
 for(const alter of [r=>delete r.reopenedFloors,r=>r.floorReadback.sections[0].deckMaterial='OTRO',r=>r.reopenedFloors.panels[0].loads[0].value=-99]){
  const f=await setup(t);f.state.instances=[];f.state.reportFactory=r=>{alter(r);return r};const model=require('../scripts/build-house-pilot').build(),p=await f.req('/api/etabs/prepare',{target:'new',mode:'static',model});assert.equal(p.status,200);const j=await f.req('/api/etabs/transfer',{ticket:p.data.ticket,confirm:true});assert.equal((await f.wait(j.data.id)).status,'failed');assert.equal((await f.req('/api/etabs/jobs/'+j.data.id+'/model')).status,400);
 }
});
test('respaldo: recupera la copia tras una interrupción antes del informe y rechaza su alteración',async t=>{
 const f=await setup(t);f.state.instances=[{id:123,path:'C:\\Program Files\\Computers and Structures\\ETABS 23\\ETABS.exe',title:'Modelo anterior',startedAt:'original'}];f.state.empty=false;f.state.afterBridge=async folder=>{const file=path.join(folder,'report.json'),r=JSON.parse(await fs.readFile(file,'utf8'));r.status='started';await fs.writeFile(path.join(folder,'respaldo.json'),JSON.stringify(r));await fs.unlink(file);throw Error('Interrupción antes del informe final')};
 const p=await f.req('/api/etabs/prepare',{target:'new',model:M.demo()}),j=await f.req('/api/etabs/transfer',{ticket:p.data.ticket,confirm:true});assert.equal((await f.wait(j.data.id)).status,'failed');assert.equal((await f.req('/api/etabs/jobs/'+j.data.id+'/previous-model')).data,'PREVIOUS-MODEL');await fs.writeFile(path.join(jobRoot(f.root),'ui-'+j.data.id,'modelo-anterior.edb'),'ALTERADO');assert.equal((await f.req('/api/etabs/jobs/'+j.data.id+'/previous-model')).status,400);
});

test('importación HTTP: lectura doble sin transferencia, captura íntegra y recuperación tras reinicio',async t=>{
 const f=await setup(t);f.state.instances=[{id:123,path:'C:\\Program Files\\Computers and Structures\\ETABS 23\\ETABS.exe',startedAt:f.state.start}];
 const r=await f.req('/api/etabs/import',{});assert.equal(r.status,200);assert.equal(r.data.review.status,'draft_available');assert.equal(f.state.importReads,2);assert(!f.state.calls.some(c=>c.includes('Transfer')));const id=r.data.id;
 assert.equal((await f.req('/api/etabs/imports/'+id+'/model')).data.analysis.etabsImport.status,'review_required');assert.equal((await f.req('/api/etabs/imports/'+id+'/snapshot')).data.format,'nexo-etabs-snapshot');
 const b=await setup(t,f.root),restored=await b.req('/api/etabs/imports/'+id);assert.equal(restored.status,200);assert.equal(restored.data.review.snapshotHash,r.data.review.snapshotHash);assert.equal(b.state.calls.length,0);
 const file=path.join(f.root,'results-local','etabs','import-'+id,'snapshot.json');await fs.appendFile(file,' ');assert.equal((await f.req('/api/etabs/imports/'+id+'/model')).status,400);assert.equal((await f.req('/api/etabs/imports/'+id+'/snapshot')).status,400);
});
test('importación HTTP: habilita las entradas originales solo si el EDB guardado coincide por huella',async t=>{
 const f=await setup(t),model=JSON.parse(await fs.readFile(path.join(__dirname,'../examples/voladizo-estatico-0.5.estruct'),'utf8'));
 f.state.instances=[{id:123,path:'C:\\Program Files\\Computers and Structures\\ETABS 23\\ETABS.exe',startedAt:f.state.start}];
 const prepared=await f.req('/api/etabs/prepare',{pid:123,mode:'static',model});
 const transfer=await f.req('/api/etabs/transfer',{ticket:prepared.data.ticket,confirm:true});
 assert.equal((await f.wait(transfer.data.id)).status,'passed');
 const copy=path.join(f.root,'copia-abierta.edb');
 await fs.copyFile(path.join(jobRoot(f.root),'ui-'+transfer.data.id,'nexo-geometria.edb'),copy);
 f.state.importFactory=s=>{s.source.file=copy};
 const verified=await f.req('/api/etabs/import',{});
 assert.equal(verified.status,200);assert.equal(verified.data.recovered.jobId,transfer.data.id);assert.deepEqual(verified.data.recovered.model,model);
 assert.equal(verified.data.model.analysis.etabsImport.status,'review_required');
 await fs.writeFile(copy,'EDB-OTRO');
 const unrelated=await f.req('/api/etabs/import',{});
 assert.equal(unrelated.status,200);assert.equal(unrelated.data.recovered,null);
});

test('importación HTTP: requiere una sesión compatible y no permite rutas o comandos del cliente',async t=>{
 const f=await setup(t);for(const body of [{pid:-1},{pid:'123'},{etabsPath:'otra'},{path:'modelo.edb'},{command:'x'}])assert.equal((await f.req('/api/etabs/import',body)).status,400);assert.equal(f.state.calls.length,0);
 for(const instances of [[],[{id:1},{id:2}],[{id:123,path:'E:\\Otro.exe',startedAt:f.state.start}]]){f.state.instances=instances;assert.equal((await f.req('/api/etabs/import',{})).status,400)}assert(!f.state.calls.some(c=>c.includes('Import')));
});

test('importación HTTP: rechaza cambios entre lecturas y mantiene disponible el servicio',async t=>{
 const f=await setup(t);f.state.instances=[{id:123,path:'C:\\Program Files\\Computers and Structures\\ETABS 23\\ETABS.exe',startedAt:f.state.start}];f.state.importFactory=(s,n)=>{if(n===2)s.nodes[1].z=4};const r=await f.req('/api/etabs/import',{});assert.equal(r.status,400);assert.match(r.data.error,/cambiaron entre lecturas/);f.state.importFactory=null;assert.equal((await f.req('/api/etabs/import',{})).status,200);
});

test('importación HTTP: reserva la sesión durante la lectura y bloquea operaciones simultáneas',async t=>{
 const f=await setup(t);f.state.instances=[{id:123,path:'C:\\Program Files\\Computers and Structures\\ETABS 23\\ETABS.exe',startedAt:f.state.start}];let release;f.state.importHold=new Promise(r=>release=r);const pending=f.req('/api/etabs/import',{});for(let i=0;i<30&&!f.state.calls.some(c=>c.includes('Import'));i++)await new Promise(r=>setTimeout(r,2));assert.equal((await f.req('/api/etabs/import',{})).status,400);assert.equal((await f.prepare()).status,400);release();assert.equal((await pending).status,200);
});
test('importación HTTP: orden de propiedades distinto y hora de captura no simulan un cambio físico',async t=>{
 const f=await setup(t);f.state.instances=[{id:123,path:'C:\\Program Files\\Computers and Structures\\ETABS 23\\ETABS.exe',startedAt:f.state.start}];f.state.importFactory=(s,n)=>{s.capturedAt=new Date(1000000000000+n*1000).toISOString();if(n===2){const release=s.frames[0].releases;s.frames[0].releases={j:release.j,springJ:release.springJ,i:release.i,springI:release.springI}}};const r=await f.req('/api/etabs/import',{});assert.equal(r.status,200);assert(r.data.model);
});
test('visor HTTP: recupera un análisis anterior del mismo hash aunque el último trabajo pertenezca a otro modelo',async t=>{
 const f=await setup(t),m=JSON.parse(await fs.readFile(path.join(__dirname,'../examples/voladizo-estatico-0.5.estruct'),'utf8')),p=await f.req('/api/etabs/prepare',{pid:123,mode:'static',model:m}),j=await f.req('/api/etabs/transfer',{ticket:p.data.ticket,confirm:true});await f.wait(j.data.id);const geometry=(await f.prepare()).data,next=await f.req('/api/etabs/transfer',{ticket:geometry.ticket,confirm:true});await f.wait(next.data.id);const report=(await f.req('/api/etabs/jobs/'+j.data.id+'/report')).data,r=await f.req('/api/etabs/results?sourceHash='+report.sourceHash);assert.equal(r.status,200);assert.equal(r.data.id,j.data.id);assert.equal(r.data.sourceHash,report.sourceHash);assert.equal(r.data.analysis.status,'passed');assert(!('comparisons' in r.data));
});

test('visor HTTP: no devuelve resultados de otra entrada ni resultados cuyo EDB haya cambiado',async t=>{
 const f=await setup(t);assert.equal((await f.req('/api/etabs/results?sourceHash=mal')).status,400);assert.equal((await f.req('/api/etabs/results?sourceHash='+'0'.repeat(64))).data.status,'unavailable');const m=JSON.parse(await fs.readFile(path.join(__dirname,'../examples/voladizo-estatico-0.5.estruct'),'utf8')),p=await f.req('/api/etabs/prepare',{pid:123,mode:'static',model:m}),j=await f.req('/api/etabs/transfer',{ticket:p.data.ticket,confirm:true});await f.wait(j.data.id);const report=(await f.req('/api/etabs/jobs/'+j.data.id+'/report')).data;await fs.writeFile(path.join(jobRoot(f.root),'ui-'+j.data.id,'nexo-geometria.edb'),'EDB ALTERADO');assert.equal((await f.req('/api/etabs/results?sourceHash='+report.sourceHash)).data.status,'unavailable');assert.equal((await f.req('/api/etabs/jobs/'+j.data.id)).data.status,'failed');
});

test('IDEA BP1/U1 rechaza un vector de un informe estático anterior sin sello de resultados', async t => {
 const f = await setup(t);
 const model = JSON.parse(await fs.readFile(path.join(__dirname, '../examples/voladizo-estatico-0.5.estruct'), 'utf8'));
 Object.assign(model.sections[0], {shape: 'I', depth: .33, width: .23, flangeThickness: .017, webThickness: .011});
 model.materials[0].fy = 345;
 model.loadSetup.combinations[0].id = 'U1';
 f.state.reportFactory = report => {
  report.staticResults.units = 'kN_m_C';
  report.staticResults.combinations[0].frameForces = [
   {frame: 'COL', station: 0, elementStation: 0, localAxesAngle: 0, force: [-10, 2, 3, 4, 5, 6]}
  ];
  return report;
 };
 const prepared = await f.req('/api/etabs/prepare', {pid: 123, mode: 'static', model});
 const transfer = await f.req('/api/etabs/transfer', {ticket: prepared.data.ticket, confirm: true});
 const {id} = transfer.data;
 assert.equal((await f.wait(id)).status, 'passed');
 const diagnostic=(await f.req('/api/project/status',{model})).data;
 assert.equal(diagnostic.static.jobId,id);
 assert.equal(diagnostic.static.sealed,true);
 assert.equal(diagnostic.revision,model.metadata.revision);
 assert.match(diagnostic.idea.detail,/Asigna/);
 const approved = await f.req('/api/idea/base-u1', {model, member: 'COL'});
 assert.equal(approved.status, 400);
 assert.match(approved.data.error, /Falta la configuración local de IDEA/);

 const folder = path.join(jobRoot(f.root), 'ui-' + id);
 const reportFile = path.join(folder, 'report.json');
 const plan = JSON.parse(await fs.readFile(folder + '.plan.json', 'utf8'));
 const report = JSON.parse(await fs.readFile(reportFile, 'utf8'));
 delete plan.execution.reportIntegrity;
 report.serviceValidation = {version: '0.1', status: 'passed'};
 report.staticResults.combinations[0].frameForces[0].force[0] = -999;
 await fs.writeFile(folder + '.plan.json', JSON.stringify(plan, null, 2));
 await fs.writeFile(reportFile, JSON.stringify(report));

 const restored = await setup(t, f.root);
 assert.equal((await restored.req('/api/etabs/jobs/' + id)).data.status, 'passed');
 const exportResult = await restored.req('/api/idea/base-u1', {model, member: 'COL'});
 assert.equal(exportResult.status, 400);
 assert.match(exportResult.data.error, /Calcula U1 en ETABS.*entradas actuales/);
 assert.match(exportResult.data.error,/sello de integridad/);
 const center=await restored.req('/api/project/supports',{model});
 assert.equal(center.status,400);
 assert.match(center.data.error,/sello de integridad/);
 const safe=await restored.req('/api/safe/preview',{model});
 assert.equal(safe.status,400);
 assert.match(safe.data.error,/sello de integridad.*SAFE/);
 const prior=(await restored.req('/api/project/status',{model})).data;
 assert.equal(prior.static.available,true);
 assert.equal(prior.static.sealed,false);
 assert.equal(prior.safe.available,false);
 assert.equal(prior.safe.detail,safe.data.error);
});
test('SAFE diferencia losas sin resistencia de modelos que requieren una estática vigente',async t=>{
 const f=await setup(t);
 const example=async name=>JSON.parse(await fs.readFile(path.join(__dirname,'../examples',name+'.estruct'),'utf8'));
 const slabs=await example('losas-mixtas-0.20');
 const absent=await f.req('/api/safe/preview',{model:slabs});
 assert.equal(absent.status,400);
 assert.match(absent.data.error,/estática|estático/);
 slabs.loadSetup.combinations=slabs.loadSetup.combinations.filter(c=>c.purpose==='service');
 const status=(await f.req('/api/project/status',{model:slabs})).data;
 assert.equal(status.static.available,false);
 assert.match(status.static.detail,/entradas actuales/);
 assert.match(status.safe.detail,/losas.*reacciones individuales/);
 for(const route of ['preview','reactions']){
  const r=await f.req('/api/safe/'+route,{model:slabs});
  assert.equal(r.status,400);
  assert.match(r.data.error,/losas.*reacciones individuales/);
  assert.doesNotMatch(r.data.error,/Calcula la estática/);
 }
 const missing=await f.req('/api/safe/preview',{model:await example('galpon-viento-nec')});
 assert.equal(missing.status,400);
 assert.match(missing.data.error,/No se encontró.*entradas actuales.*Cálculo/);
});
