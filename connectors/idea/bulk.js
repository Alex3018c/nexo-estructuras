'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
// CalculationBulkTool 1.0.0.0 descargado desde el artículo oficial. No se redistribuye.
const binaryHash='b617d2aa3e46a330fdcd7c8dc00dcf8399877aa7b220c3609c4eeb0de5a21545';
async function localFile(file,max=256*1024*1024){
 const stat=await fs.lstat(file);
 if(!stat.isFile()||stat.isSymbolicLink()||stat.size>max)throw Error('Archivo de lote no válido.');
 return fs.readFile(file);
}
function matchProjects(table,projects){
 const indexes=table.head.map((v,i)=>/^(project( file)?( name| path)?|file( name| path)?|path|proyecto|archivo)$/i.test(v.trim().replace(/([a-z])([A-Z])/g,'$1 $2'))?i:-1).filter(i=>i>=0);
 return table.rows.map(row=>{
  const hits=new Set();
  for(const i of indexes){
   const name=path.win32.basename(row[i].trim()).replace(/\.ideaCon$/i,'').toLowerCase();
   for(const p of projects)if(p.name.toLowerCase()===name)hits.add(p.member);
  }
  return hits.size===1?[...hits][0]:null;
 });
}
async function launch(root){
 const config=JSON.parse(await fs.readFile(path.join(root,'results-local','idea-bulk.json'),'utf8'));
 const exe=path.resolve(root,config.executable);
 if(path.basename(exe)!=='CalculationBulkTool.exe'||hash(await localFile(exe))!==binaryHash)
  throw Error('El ejecutable de CalculationBulkTool no coincide con la versión comprobada.');
 await new Promise((resolve,reject)=>{
  const app=spawn(exe,[],{cwd:path.dirname(exe),stdio:'ignore',windowsHide:false});
  app.once('error',reject);app.once('spawn',()=>{app.unref();resolve()});
 });
}
async function bulk(tools,{folder,rows,key,entries},action){
 const root=path.join(tools.root,'results-local','idea-runs',key);
 const projects=rows.map((row,i)=>({member:row.member,name:row.name,sha:row.sha,
  family:entries[i].family,sourceHash:entries[i].sourceHash,reportHash:entries[i].reportHash,
  pending:entries[i].family!=='BP1'&&!row.changed}));
 const included=projects.filter(x=>!x.pending),excluded=projects.filter(x=>x.pending).map(x=>x.member);
 if(!included.length)return {excluded,projects:[],status:'empty'};
 const signature=hash(JSON.stringify(projects));
 if(action==='bulk'||action==='bulkPrepare'){
  await fs.mkdir(root,{recursive:true});
  const dir=await fs.mkdtemp(path.join(root,Date.now()+'-'));
  for(const p of included){
   const file=p.name+'.ideaCon',data=await localFile(path.join(folder,p.name,file));
   if(hash(data)!==p.sha)throw Error('Cambió la copia editable de '+p.member);
   await fs.writeFile(path.join(dir,file),data,{flag:'wx'});
  }
  await fs.writeFile(path.join(dir,'nexo.json'),JSON.stringify({signature,projects,binaryHash},null,2),{flag:'wx'});
  if(action==='bulk')await (tools.launchBulk||launch)(tools.root,dir);
  await fs.writeFile(path.join(dir,'iniciado.txt'),new Date().toISOString(),{flag:'wx'});
 }
 const names=await fs.readdir(root).catch(e=>{if(e.code==='ENOENT')return [];throw e});
 const id=names.filter(n=>/^\d{13}-[a-zA-Z0-9]{6}$/.test(n)).sort().at(-1);
 if(!id)return {excluded,status:'none'};
 const dir=path.join(root,id);
 if((await fs.lstat(dir)).isSymbolicLink())throw Error('Directorio de lote incompatible.');
 try{await localFile(path.join(dir,'iniciado.txt'),128)}catch(error){
  if(error.code==='ENOENT')return {excluded,status:'notStarted'};
  throw error;
 }
 const manifest=JSON.parse(await localFile(path.join(dir,'nexo.json'),1024*1024));
 if(manifest.signature!==signature||manifest.binaryHash!==binaryHash)return {excluded,status:'stale'};
 for(const p of included){
  if(hash(await localFile(path.join(dir,p.name+'.ideaCon')))!==p.sha)return {excluded,status:'stale'};
 }
 const files=await fs.readdir(dir);
 const csv=files.filter(n=>/\.csv$/i.test(n)),errors=files.filter(n=>/^FailedProjects.*\.txt$/i.test(n));
 if(csv.length+errors.length>32)throw Error('Exceso de archivos de salida del lote.');
 const failed=[];
 for(const file of errors)failed.push((await localFile(path.join(dir,file),1024*1024)).toString('utf8'));
 const tables=[];
 for(const file of csv){
  const data=await localFile(path.join(dir,file),8*1024*1024);
  const raw=data.toString(data[0]===255&&data[1]===254?'utf16le':'utf8');
  const table=require('./workspace').parseCsv(raw);
  table.members=matchProjects(table,included);
  tables.push({file,sha256:hash(data),...table});
 }
 return {dir,excluded,projects:included,failed,tables,status:failed.length?'failed':tables.length?'received':'waiting'};
}
module.exports={bulk,matchProjects};
