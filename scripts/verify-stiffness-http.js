/** Ensayo real: node scripts/verify-stiffness-http.js PID [puerto]. Requiere ventana vacía autorizada. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{verify}=require('./verify-stiffness-modifiers');
(async()=>{
 const pid=Number(process.argv[2]),port=Number(process.argv[3]||4173);
 if(!Number.isSafeInteger(pid)||pid<1||!Number.isSafeInteger(port)||port<1||port>65535)throw Error('Indica PID y puerto válido');
 const base='http://127.0.0.1:'+port,model=JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/rigideces-estaticas-0.10.estruct'),'utf8'));
 const token=(await (await fetch(base+'/api/session')).json()).token,headers={Authorization:'Bearer '+token,Origin:base,'Content-Type':'application/json'};
 async function call(route,body){const r=await fetch(base+route,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined}),value=await r.json();if(!r.ok)throw Error(JSON.stringify(value));return value}
 const prepared=await call('/api/etabs/prepare',{pid,mode:'static',model}),job=await call('/api/etabs/transfer',{ticket:prepared.ticket,confirm:true});console.log('Trabajo real: '+job.id);
 let result;const limit=Date.now()+175000;
 do{await new Promise(r=>setTimeout(r,1500));result=await call('/api/etabs/jobs/'+job.id)}while(result.status==='running'&&Date.now()<limit);
 assert.equal(result.status,'passed',JSON.stringify(result));
 const report=await call('/api/etabs/jobs/'+job.id+'/report');assert.equal(report.serviceValidation.status,'passed');const reference=verify(report),folder=path.join(require('../connectors/etabs/job-storage').jobRoot(path.join(__dirname,'..')),'ui-'+job.id);
 const download=await fetch(base+'/api/etabs/jobs/'+job.id+'/model',{headers});assert.equal(download.status,200);const bytes=Buffer.from(await download.arrayBuffer());assert.deepEqual(bytes,fs.readFileSync(path.join(folder,'nexo-geometria.edb')));assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),report.modelArtifact.sha256);
 const response=await fetch(base+'/api/etabs/jobs/'+job.id+'/html',{headers}),html=await response.text();assert.equal(response.status,200);assert(html.includes('Rigideces declaradas por barra'));assert(html.includes('CÁLCULO EXPERIMENTAL COMPROBADO'));
 fs.writeFileSync(path.join(folder,'informe-estatico.html'),html,{flag:'wx'});fs.writeFileSync(path.join(folder,'entrada.estruct'),JSON.stringify(model,null,2)+'\n',{flag:'wx'});fs.writeFileSync(path.join(folder,'referencia-independiente.json'),JSON.stringify(reference,null,2)+'\n',{flag:'wx'});
 const {checks,...summary}=reference,evidence={...summary,job:job.id,transport:'HTTP local real',modelArtifact:report.modelArtifact,serviceStatus:report.serviceValidation.status,htmlDownloaded:true,modelDownloadedAndIdentical:true,stabilityScreen:report.stabilityScreen,stiffnessReadback:true,reopenedModifiers:true};
 fs.writeFileSync(path.join(folder,'evidencia-http.json'),JSON.stringify(evidence,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(evidence));
})().catch(e=>{console.error(e);process.exitCode=1});
