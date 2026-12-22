'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {exportBaseBatch,readBaseExport}=require('./export-base');

// Ensayos en carpetas nuevas. No reemplazar proyectos editados ni asociar
// resúmenes a una revisión basándose únicamente en el nombre del archivo.
async function trialBatch(tools,trials,preview){
 if(!trials.length)throw Error('No hay columnas asignadas.');
 const dest=path.join(tools.root,'results-local','idea-trials');
 await fs.mkdir(dest,{recursive:true});
 const folder=await fs.mkdtemp(path.join(dest,'ensayo-'));
 const rows=trials.map(({member,section,sourceHash,reportHash,reinforcement,effects,forces,etabsVersion},i)=>({
  member,section,sourceHash,reportHash,etabsVersion,detail:reinforcement,
  file:(i+1)+'-'+member.replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,50)+'-'+(reinforcement?.family||'BP1')+'.ideaCon',
  effects:effects||[{name:'U1',forces}],state:'pendiente'
 }));
 const write=(name,data)=>fs.writeFile(path.join(folder,name),data,{flag:'wx'});
 await write('plan.json',JSON.stringify(rows,null,2));
 if(!preview){
  const exports=await exportBaseBatch(tools,trials);
  if(exports.some(e=>e.manual))throw Error('IDEA no reservó plaza. Solo se preparó el plan en '+folder);
  for(const [i,project] of exports.entries()){
   const row=rows[i];
   await write(row.file,await readBaseExport(tools.root,project.id));
   row.evidence=project.evidence;
   row.state='relectura_del_archivo_pendiente_de_regeneracion_en_idea';
  }
  await write('relectura.json',JSON.stringify(rows,null,2));
 }
 return {folder,columns:rows.length,effects:rows.reduce((n,r)=>n+r.effects.length,0),preview};
}
module.exports={trialBatch};