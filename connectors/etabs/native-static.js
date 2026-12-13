'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');

async function fixture(root,file){
 if(typeof file!=='string'||!path.isAbsolute(file))return null;
 const base=path.resolve(root,'results-local','etabs','native-tests');
 const model=path.resolve(file.replace(/\.\$et$/i,'.edb'));
 const [id,subdir,name,...rest]=path.relative(base,model).split(path.sep);
 if(rest.length||subdir!=='nexo'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)||!/\.edb$/i.test(name))return null;
 const directory=path.join(base,id);
 try{
  const real=await fs.realpath(model);
  if(real.toLowerCase()!==model.toLowerCase())return null;
  const manifest=JSON.parse((await fs.readFile(path.join(directory,'manifest.json'),'utf8')).replace(/^\uFEFF/,''));
  if(manifest.format!=='nexo-native-static-fixture'||manifest.version!==1||name.toLowerCase()!==manifest.name?.toLowerCase()||!/^[a-f0-9]{64}$/.test(manifest.sourceSha256))return null;
  await fs.access(path.join(directory,'baseline.json'));
  return {model,directory,hash:manifest.sourceSha256};
 }catch(e){if(e.code==='ENOENT')return null;throw e}
}

async function readRun(file,hash,version){
 if((await fs.stat(file)).size>96*1024*1024)throw Error('La evidencia de recálculo supera 96 MB.');
 const run=JSON.parse(await fs.readFile(file,'utf8'));
 if(run.format!=='nexo-native-static-run'||run.version!==1||run.sourceSha256!==hash||run.fileVersion!==version||run.units!=='kN_m_C'||!Array.isArray(run.outputs)||!run.outputs.length)throw Error('Referencia de ETABS incompatible con la copia de ensayo.');
 return run;
}

function compareRuns(baseline,replay){
 const tables=['base','joints','frames','shells'];
 const maxDifference=Object.fromEntries(tables.map(key=>[key,0]));
 const checks=Object.fromEntries(tables.map(key=>[key,0]));
 const unavailable=[],mismatches=[];
 const outputIds=run=>run.outputs.map(row=>[row.kind,row.name]);
 if(!isDeepStrictEqual(outputIds(baseline),outputIds(replay))||!isDeepStrictEqual(baseline.skippedCases,replay.skippedCases)||!isDeepStrictEqual(baseline.skippedCombinations,replay.skippedCombinations)){
  throw Error('Las ejecuciones tienen casos o combinaciones diferentes.');
 }
 for(const [i,a] of baseline.outputs.entries()){
  const b=replay.outputs[i];
  const groups=rows=>{
   const map=new Map();
   for(const row of rows){
    const key=JSON.stringify(row.key);
    if(!map.has(key))map.set(key,[]);
    map.get(key).push(row.values);
   }
   return map;
  };
  for(const table of tables){
   if(a.unavailable[table]||b.unavailable[table]){
    unavailable.push({name:a.name,kind:a.kind,table,reference:a.unavailable[table]??null,replay:b.unavailable[table]??null});
    continue;
   }
   if(!a[table]&&!b[table]&&table==='shells')continue;
   const first=groups(a[table]||[]),second=groups(b[table]||[]);
   if(!a[table]?.length||a[table].length!==b[table]?.length||first.size!==second.size)throw Error('Faltan filas en '+a.name+' · '+table+'.');
   for(const [id,rows] of first){
    const found=second.get(id);
    if(rows.length!==found?.length)throw Error('Las estaciones u objetos de ETABS difieren en '+a.name+' · '+table+'.');
    for(const [j,values] of rows.entries()){
     const other=found[j];
     if(values.length!==other.length||![...values,...other].every(Number.isFinite))throw Error('Resultado inválido en '+table+'.');
     for(const [k,value] of values.entries()){
      const delta=Math.abs(value-other[k]);
      maxDifference[table]=Math.max(maxDifference[table],delta);checks[table]++;
      if(delta>1e-8+1e-8*Math.abs(value)&&mismatches.length<20)mismatches.push({output:a.name,table,id,component:k,value,replay:other[k]});
     }
    }
   }
  }
 }
 const warnings=[...new Set([...baseline.warnings,...replay.warnings])];
 const comparison=Object.values(checks).some(Boolean)&&!mismatches.length?(unavailable.length?'partial':'matched'):'different';
 return {comparison,checks,maxDifference,unavailable,mismatches,warnings,solverReviewRequired:warnings.length>0,outputs:outputIds(baseline),skippedCases:baseline.skippedCases,skippedCombinations:baseline.skippedCombinations,designReady:false};
}

async function replayFixture(test,{execute,powershell,runner,instance,outputVersion}){
 const reference=await readRun(path.join(test.directory,'baseline.json'),test.hash,outputVersion);
 const id=crypto.randomUUID(),replay=path.join(test.directory,'replay-'+id+'.json');
 await execute(powershell,['-NoProfile','-NonInteractive','-File',runner,'-ProcessId',String(instance.id),'-EtabsPath',instance.path,'-ModelPath',test.model,'-InputHash',test.hash,'-OutputPath',replay]);
 const result=compareRuns(reference,await readRun(replay,test.hash,outputVersion));
 await fs.writeFile(path.join(test.directory,'comparison-'+id+'.json'),JSON.stringify({id,sourceSha256:test.hash,...result},null,2),{flag:'wx'});
 return {id,...result};
}

module.exports={fixture,replayFixture,compareRuns};
