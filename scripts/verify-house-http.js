'use strict';
const fs=require('node:fs'),path=require('node:path');
async function main(){
 const base='http://127.0.0.1:'+Number(process.argv[2]||4176),input=process.argv[3]||path.join(__dirname,'../examples/vivienda-deck-0.13.estruct'),model=JSON.parse(fs.readFileSync(input,'utf8'));
 const token=(await (await fetch(base+'/api/session')).json()).token;
 async function req(route,body){const r=await fetch(base+route,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined}),d=await r.json();if(!r.ok)throw Error(JSON.stringify(d));return d}
 const prepared=await req('/api/etabs/prepare',{target:'new',mode:'static',model}),job=await req('/api/etabs/transfer',{ticket:prepared.ticket,confirm:true});
 const folder=path.join(__dirname,'../results-local/house-0.13');fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(path.join(folder,'current-job.json'),JSON.stringify(job));console.log(JSON.stringify({...job,reusesInstance:prepared.reusesInstance}));
 let previous='';for(let i=0;i<600;i++){const r=await req('/api/etabs/jobs/'+job.id),state=r.status+':'+r.progress?.phase;if(state!==previous){console.log(JSON.stringify({id:r.id,status:r.status,progress:r.progress,error:r.error,checks:r.checks}));previous=state}if(r.status!=='running'){fs.writeFileSync(path.join(folder,'state-'+job.id+'.json'),JSON.stringify(r,null,2));if(r.status!=='passed')process.exitCode=1;return}await new Promise(r=>setTimeout(r,1500))}throw Error('El ensayo no terminó dentro del plazo.');
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
