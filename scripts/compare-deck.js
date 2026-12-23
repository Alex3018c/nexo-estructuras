'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const deck=require('../deck-design'),F=require('../slabs'),M=require('../model');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function processStrips(dir,model,id){
 M.assertModel(model);
 const original=deck.review(model,id),proposal=deck.propose(model,id);
const rows=[];
for(const [key,a] of [['original',original],['propuesta',proposal?.review]]){
 if(!a)continue;
 for(const v of a.reference)rows.push({...v,id:key+'-'+v.id});
 if(a.backup)rows.push(deck.strip(key+'-armada',a.L,a.service.q,0,a.service.E,a.backup.inertia));
}
const data=JSON.stringify({model:sha(JSON.stringify(model)),id,rows},null,2);
if(!fs.existsSync(dir)){
 fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,'input.json'),data);
 if(proposal){
  const s=model.floorSystem.sections.find(x=>x.id===model.floorSystem.panels.find(p=>p.id===id).section);
  const updated=F.edit(model,{panelId:id,definition:{name:'Propuesta de ensayo '+proposal.mm+' mm sobre cresta',source:'Recalcular cargas y validar la ficha del producto',parameters:{...s.parameters,topping:proposal.mm/1000}}});
  fs.writeFileSync(path.join(dir,'propuesta.estruct'),JSON.stringify(updated,null,2));
 }
 return {dir,count:rows.length};
}else{
 if(fs.readFileSync(path.join(dir,'input.json'),'utf8')!==data)throw Error('Entradas obsoletas');
 const checks=[],tol=.0001;
 for(const engine of ['ETABS','SAFE']){
  const f=engine+'-deck.'+(engine==='SAFE'?'fdb':'edb');
  const x=JSON.parse(fs.readFileSync(path.join(dir,f+'.json'),'utf8'));
  if(x.engine!==engine||!x.version||x.input!==sha(data).toUpperCase())throw Error('Identidad incompatible');
  const artifact=sha(fs.readFileSync(path.join(dir,f)));
  for(const v of rows)for(const key of ['M','V','delta']){
   const actual=x.rows[v.id][key],expected=v[key],error=Math.abs(actual-expected);
   checks.push({engine,version:x.version,artifact,id:v.id,key,actual,expected,error,pass:Number.isFinite(actual)&&actual>0&&error<=tol});
  }
 }
 fs.writeFileSync(path.join(dir,'contraste.json'),JSON.stringify({input:sha(data),tol,original,proposal,checks},null,2));
 return {input:sha(data),tol,original,proposal,checks};
 }
}
async function transfer({root,execute,powershell,etabsPath},model,id){
 const job=crypto.randomUUID(),folder=path.join(root,'results-local','deck-strips',job);
 const paths={ETABS:etabsPath,SAFE:process.env.NEXO_SAFE_PATH};
 processStrips(folder,model,id);
 for(const engine of ['ETABS','SAFE']){
  const exe=[paths[engine],path.join('C:/Program Files/Computers and Structures',engine+' 23',engine+'.exe')].find(x=>x&&path.basename(x).toLowerCase()===engine.toLowerCase()+'.exe'&&fs.existsSync(x));
  if(!exe)throw Error('Configura NEXO_'+engine+'_PATH.');
  await execute(powershell,['-NoProfile','-NonInteractive','-File',path.join(root,'scripts/deck-strips.ps1'),'-InputPath',path.join(folder,'input.json'),'-Exe',exe,'-Engine',engine],{timeout:900000});
 }
 return {job,...processStrips(folder,model,id)};
}
module.exports={processStrips,transfer};
if(require.main===module){
const dir=path.resolve(process.argv[2]||'results-local/deck-'+Date.now());
const file=path.resolve(process.argv[3]||'examples/losas-mixtas-0.20.estruct');
const model=M.assertModel(JSON.parse(fs.readFileSync(file,'utf8'))),id=process.argv[4]||'DECK_E';

 const report=processStrips(dir,model,id);
 if(!report.checks)console.log(report);
 else{
 const {checks}=report;
 console.log(checks.length,'comparaciones',checks.filter(x=>x.pass).length,'dentro de tolerancia');
 if(checks.some(x=>!x.pass)){console.log(checks.filter(x=>!x.pass).slice(0,3));process.exitCode=1}
}

}
