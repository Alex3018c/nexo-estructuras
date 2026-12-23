'use strict';
// Genera entradas independientes y coteja los resultados de compare-ribs.ps1.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {design}=require('../ribbed-slabs'),{assertModel}=require('../model');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const tol=1e-4;
const rows=['nervada','casetonada','aligerada'].map(id=>{
 const raw=fs.readFileSync(path.join(__dirname,'../examples/losa-'+id+'.estruct'),'utf8').replaceAll('\r\n','\n');
 const model=JSON.parse(raw);
 assertModel(model);
 const a=design(model,'P1',{auto:id!=='aligerada'});
 return {...a,plan:{...a.plan,id,sha256:hash(raw),combo:a.governing.id}};
});
const data=JSON.stringify(rows.map(a=>a.plan),null,2);
const dir=path.resolve(process.argv[2]||'results-local/nervios-'+Date.now());
if(!fs.existsSync(dir)){
 fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,'input.json'),data,{flag:'wx'});
 console.log(dir);
}else{
 if(fs.readFileSync(path.join(dir,'input.json'),'utf8')!==data)throw Error('Las entradas cambiaron. Inicia un ensayo nuevo.');
 const checks=[];
 for(const [i,a] of rows.entries())for(const engine of ['ETABS','SAFE']){
  const file=engine+'-'+(i+1)+(engine==='SAFE'?'.fdb':'.edb');
  const r=JSON.parse(fs.readFileSync(path.join(dir,file+'.json'),'utf8'));
  if(r.id!==a.plan.id||r.engine!==engine||r.input!==hash(data).toUpperCase()||!r.version)throw Error('Identidad incompatible');
  for(const {axis} of a.ribs)for(const key of ['moment','shear']){
   const expected=a.solution.axes[axis][key],actual=r.axes[axis][key];
   const delta=Math.abs(expected-actual);
   checks.push({engine,version:r.version,id:r.id,axis,key,expected,actual,delta,pass:Number.isFinite(actual)&&actual>0&&delta<=tol});
  }
 }
 fs.writeFileSync(path.join(dir,'contraste.json'),JSON.stringify({sha256:hash(data),tol,checks,rows},null,2));
 console.table(checks);
 if(checks.some(c=>!c.pass))process.exitCode=1;
}
