'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {build,compare,hash}=require('../rib-building');
const models=['nervada','casetonada','aligerada'];
const plans=models.map(id=>build(JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/continua-'+id+'.estruct'),'utf8'))));
const folder=path.resolve(process.argv[2]||'results-local/continuas-'+Date.now());
const raw=JSON.stringify(plans),input=path.join(folder,'input.json');
if(!fs.existsSync(folder)){
 fs.mkdirSync(folder,{recursive:true});
 fs.writeFileSync(input,raw,{flag:'wx'});console.log(folder);
}else{
 const read=f=>fs.readFileSync(path.join(folder,f));
 const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
 if(fs.readFileSync(input,'utf8')!==raw)throw Error('Entradas modificadas');
 const reports=plans.map((p,i)=>{
  const files=['ETABS-'+(i+1)+'.edb','SAFE-'+(i+1)+'.fdb'];
  const results=files.map(f=>JSON.parse(read(f+'.json')));
  if(results.some(x=>x.input!==digest(raw).toUpperCase()))throw Error('Hash incompatible');
  const report=compare(p,...results);
  const summary=['etabs','safe'].map(engine=>{
   const rows=report.checks.map(c=>c[engine]);
   const fields=['positive','negative','joint','shear','torsion','top','bottom','gross','immediate','live','longTerm'];
   return {engine,ribs:rows.length,consistent:report.checks.filter(c=>c.forcesOK).length,
    review:rows.filter(x=>!x.capacity||!x.areaOK||x.live>x.liveLimit).length,
    ...Object.fromEntries(fields.map(k=>[k,+Math.max(...rows.map(x=>x[k])).toFixed(4)]))};
  });
  console.log(models[i],summary);
  return {name:models[i],planHash:hash(p),files:files.map(f=>({name:f,sha256:digest(read(f)),resultsSha256:digest(read(f+'.json'))})),summary,...report};
 });
 fs.writeFileSync(path.join(folder,'contraste.json'),JSON.stringify(reports,null,2));
 if(reports.some(r=>r.summary.some(s=>s.review||s.ribs!==s.consistent)))process.exitCode=1;
}
