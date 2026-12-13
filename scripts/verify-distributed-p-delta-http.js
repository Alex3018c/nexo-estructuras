/** Ensayo real explícito. node scripts/verify-distributed-p-delta-http.js PID [--adverse]
 * Requiere la ventana vacía autorizada; genera un ejemplo nuevo y conserva sus salidas.
 */
'use strict';
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),crypto=require('crypto'),{verify}=require('./verify-distributed-p-delta');
const root=path.join(__dirname,'..'),base='http://127.0.0.1:4173';
(async()=>{
 const pid=Number(process.argv[2]),adverse=process.argv[3]==='--adverse';if(!Number.isSafeInteger(pid)||pid<1||process.argv[3]&&!adverse)throw Error('Indica PID y, opcionalmente, --adverse');
 const model=JSON.parse(fs.readFileSync(path.join(root,'examples/porticos-p-delta-0.9.estruct'),'utf8'));
 if(adverse){model.project.name='Ensayo adverso ficticio de rigidez P-Delta';model.project.notes='Sobrecarga deliberada para verificar rechazo; no diseño ni estado admisible.';const terms=model.loadSetup.cases.find(c=>c.id==='LIN_POS').terms.map(t=>({...t,factor:t.pattern==='P'?50:t.factor}));model.loadSetup.cases=[{id:'LIN_BAD',type:'linear_static',terms,source:'Referencia de ensayo deliberadamente sobrecargado'},{id:'PD_BAD',type:'p_delta_static',terms,referenceCase:'LIN_BAD',solution:{maxSteps:30,maxIterations:20,tolerance:1e-8},source:'Ensayo de rechazo; carga P multiplicada por 50'}]}
 const token=(await (await fetch(base+'/api/session')).json()).token,headers={Authorization:'Bearer '+token,Origin:base,'Content-Type':'application/json'};
 async function call(route,body){const r=await fetch(base+route,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined}),v=await r.json();if(!r.ok)throw Error(JSON.stringify(v));return v}
 const prepared=await call('/api/etabs/prepare',{pid,mode:'static',model}),job=await call('/api/etabs/transfer',{ticket:prepared.ticket,confirm:true});console.log('Trabajo '+(adverse?'adverso':'positivo')+': '+job.id);
 let result;const until=Date.now()+175000;do{await new Promise(r=>setTimeout(r,1500));result=await call('/api/etabs/jobs/'+job.id)}while(result.status==='running'&&Date.now()<until);
 const report=await call('/api/etabs/jobs/'+job.id+'/report'),folder=path.join(require('../connectors/etabs/job-storage').jobRoot(root),'ui-'+job.id),response=await fetch(base+'/api/etabs/jobs/'+job.id+'/html',{headers}),html=await response.text();assert.equal(response.status,200);
 fs.writeFileSync(path.join(folder,'entrada.estruct'),JSON.stringify(model,null,2)+'\n',{flag:'wx'});fs.writeFileSync(path.join(folder,'informe-estatico.html'),html);
 const download=await fetch(base+'/api/etabs/jobs/'+job.id+'/model',{headers});
 let evidence;
 if(adverse){assert.equal(result.status,'failed');assert.match(result.error,/rigidez|sin terminar/i);assert.equal(report.status,'failed');assert.equal(report.serviceValidation.status,'failed');assert(!html.includes('CÁLCULO EXPERIMENTAL COMPROBADO'));assert.equal(download.status,400);evidence={application:'0.9.0',test:'adverse',status:'rejected_as_expected',job:job.id,sourceHash:result.sourceHash,error:result.error,reportStatus:report.status,serviceStatus:report.serviceValidation.status,stabilityScreen:report.stabilityScreen,modelDownload:download.status,approvedHtml:false};
 }else{assert.equal(result.status,'passed',JSON.stringify(result));assert.equal(report.serviceValidation.status,'passed');assert(html.includes('CÁLCULO EXPERIMENTAL COMPROBADO'));assert(html.includes('control interno de ensamblaje'));assert.equal(download.status,200);const bytes=Buffer.from(await download.arrayBuffer());assert.deepEqual(bytes,fs.readFileSync(path.join(folder,'nexo-geometria.edb')));assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),report.modelArtifact.sha256);const reference=verify(report);fs.writeFileSync(path.join(folder,'referencia-independiente.json'),JSON.stringify(reference,null,2)+'\n',{flag:'wx'});const {checks,...summary}=reference;evidence={...summary,test:'positive',transport:'HTTP local real',job:job.id,modelArtifact:report.modelArtifact,htmlDownloaded:true,modelDownloadedAndIdentical:true,serviceStatus:report.serviceValidation.status,stabilityScreen:report.stabilityScreen,driftChecks:report.review.drifts.length};}
 fs.writeFileSync(path.join(folder,'evidencia-http.json'),JSON.stringify(evidence,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(evidence));
})().catch(e=>{console.error(e);process.exitCode=1});
