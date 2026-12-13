'use strict';
// Ensayo real solicitado: abre una instancia nueva; nunca toma una ventana existente.
const fs=require('node:fs/promises'),path=require('node:path');
async function main(){
 const base='http://127.0.0.1:'+Number(process.argv[2]||4175),model=JSON.parse(await fs.readFile(path.join(__dirname,'../examples/voladizo-estatico-0.5.estruct'),'utf8'));
 const token=(await (await fetch(base+'/api/session')).json()).token;
 async function request(route,body){const r=await fetch(base+route,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});const data=await r.json();if(!r.ok)throw Error(JSON.stringify(data));return data}
 const prepared=await request('/api/etabs/prepare',{target:'new',mode:'static',model});
 const job=await request('/api/etabs/transfer',{ticket:prepared.ticket,confirm:true});console.log(JSON.stringify({stage:'submitted',...job}));
 const start=Date.now();let previous='';
 while(Date.now()-start<920000){
  const state=await request('/api/etabs/jobs/'+job.id),phase=state.status+':'+(state.progress?.phase||'');
  if(phase!==previous){console.log(JSON.stringify(state));previous=phase}
  if(state.status!=='running'){
   const report=await request('/api/etabs/jobs/'+job.id+'/report');
   const evidence={date:new Date().toISOString(),job:job.id,status:state.status,error:state.error,createdProcessId:report.createdProcessId,originalProcessIds:report.originalProcessIds,phase:report.phase,startupSeconds:report.startupSeconds,checks:report.comparisons?.length,modelArtifact:report.modelArtifact,serviceValidation:report.serviceValidation};
   const evidenceFolder=path.join(__dirname,'../results-local/automatic-start-0.12');await fs.mkdir(evidenceFolder,{recursive:true});await fs.writeFile(path.join(evidenceFolder,'http-result.json'),JSON.stringify(evidence,null,2)+'\n');console.log(JSON.stringify(evidence));if(state.status!=='passed')process.exitCode=1;return;
  }
  await new Promise(r=>setTimeout(r,1500));
 }
 throw Error('El ensayo no terminó en el plazo previsto.');
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
