'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const cache=new Map();

const weldScreen=require('../../weld-screen');
function screen(c){
 const parts=[['Ala',c.section.flangeThickness*1000],['Alma',c.section.webThickness*1000]];
 for(const t of new Set(c.ribs.map(r=>r.thickness)))parts.push(['Rigidizador',t]);
 return parts.map(([part,thickness])=>{
  const line=weldScreen({thickness,fy:345,fexx:490,sides:2,leg:c.plate.weld});
  if(c.ribs.length&&part!=='Rigidizador'){
   for(const k of ['leg','ratio','capacity'])line[k]=null;
  }
  return {part,...line};
 });
}
function assess(c,r){
 const expected=c.family==='BP1'?c.effects.filter(e=>e.name==='U1'):c.effects;
 if(r.node!==c.node.id||r.member!==c.member||!expected.length||r.effects.length!==expected.length||
   new Set(r.effects.map(e=>e.id)).size!==expected.length)throw Error('Nudo, columna o efectos incompatibles.');
 for(const e of expected){
  const matches=r.effects.filter(x=>x.name===e.name);
  if(matches.length!==1||['N','Vy','Vz','Mx','My','Mz'].some(k=>{
   const v=matches[0].forces[k];
   return !Number.isFinite(v)||!Number.isFinite(e.forces[k])||Math.abs(v-e.forces[k])>.005;
  }))throw Error('Vector incompatible con '+e.name);
 }
 if(!r.checks.length)return {state:'missing'};
 if(!r.operations.length||!r.details.length||!r.checks.some(x=>x.skipped==='false'))throw Error('Resumen sin detalle o conexión sin operaciones.');
 const loads=new Map(r.effects.map(x=>[x.id,x.name]));
 for(const row of [...r.details,...r.checks]){
  if(!['true','false'].includes(row.status)||!(row.load==='0'||loads.has(row.load)))throw Error('Estado o efecto desconocido.');
  row.effect=loads.get(row.load)||'Global';
 }
 if(r.checks.some(x=>!x.name||!['true','false'].includes(x.skipped)))throw Error('Resumen incompleto.');
 const changes=r.welds.map(w=>{
  const old=r.originalWelds.find(x=>x.operation===w.operation&&x.property===w.property);
  return {...w,before:old?.mm,changed:!old||old.mm!==w.mm||old.type!==w.type};
 });
 const comparison=[];
 if(c.anchors){
  const anchorNames=new Set(r.details.filter(x=>x.group==='CheckResAnchor'&&x.name).map(x=>x.name));
  comparison.push(['Anclajes identificados',c.anchors.length,anchorNames.size||null]);
  if(c.family==='BP1'){
   const x=(c.plate.depth-c.section.depth*1000)/2,y=(c.plate.width-c.section.width*1000)/2;
   comparison.push(['Espesor (mm)',c.plate.thickness,r.base?.thickness??null]);
   for(const id of [3,4,9,10])comparison.push(['Vuelo '+id+' (mm)',id<=4?x:y,r.base?.[id]??null]);
   comparison.push(['Campo 103 (mm)',c.plate.weld,r.base?.[103]??null]);
  }
 }
 const failed=r.checks.some(x=>x.skipped==='false'&&x.status==='false')||r.details.some(x=>x.status==='false');
 return {...r,comparison,changes,state:failed?'failed':'review',modified:changes.some(x=>x.changed)||r.originalWelds.length!==changes.length};
}
async function extract(tools,original,saved){
 const config=JSON.parse((await fs.readFile(path.join(tools.root,'results-local','idea-local.json'),'utf8')).replace(/^\uFEFF/,''));
 if(typeof config.installation!=='string'||!path.isAbsolute(config.installation))throw Error('Configura la instalación local de IDEA.');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'nexo-idea-read-'));
 try{
  await fs.writeFile(path.join(dir,'origen.ideaCon'),original,{flag:'wx'});
  await fs.writeFile(path.join(dir,'guardado.ideaCon'),saved,{flag:'wx'});
  return JSON.parse(await tools.execute(tools.powershell,['-NoProfile','-NonInteractive','-File',path.join(__dirname,'read-saved.ps1'),'-IdeaDir',config.installation,'-Carpeta',dir],{timeout:45000}));
 }finally{await fs.rm(dir,{recursive:true,force:true})}
}
async function recover(tools,c,original,bytes){
 const key=sha(original)+sha(bytes);
 let r=cache.get(key);
 if(!r){
  r=await extract(tools,original,bytes);
  if(cache.size>=64)cache.delete(cache.keys().next().value);
  cache.set(key,r);
 }
 return assess(c,structuredClone(r));
}
module.exports={recover,assess,screen,weldScreen,extract};