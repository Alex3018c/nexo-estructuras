'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {catalogEntry,columnProject}=require('./catalog');
const {exportBaseBatch,readBaseExport}=require('./export-base');
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const fields=['Columna','Efecto','Placa %','Pernos %','Soldadura %','Anclajes %','Hormigón %','Proyecto SHA256'];
const text=s=>String(s).replace(/[\t\r\n]/g,' ').replace(/^[=+@-]/,"'$&");
const folderName=(e,i)=>String(i+1).padStart(2,'0')+'-'+e.member.replace(/[^a-z0-9_-]/gi,'_').slice(0,50)+'-'+e.family;
const names=e=>e.family==='BP1'?['U1']:e.effects.map(r=>r.name);
function sheet(e,sha){
 return '\uFEFF'+[fields,...names(e).map(id=>[text(e.member),text(id),'','','','','',sha])].map(r=>r.join('\t')).join('\r\n')+'\r\n';
}
function parseSheet(raw,e,sha){
 const [header,...lines]=raw.replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/);
 if(header!==fields.join('\t')||lines.length!==names(e).length)throw Error('Encabezado o número de efectos incorrecto.');
 const seen=new Set(),results=[];
 for(const line of lines){
  const row=line.split('\t'),name=names(e).find(n=>text(n)===row[1]);
  if(row.length!==8||row[0]!==text(e.member)||!name||seen.has(name)||row[7]!==sha)
   throw Error('Datos obsoletos o ajenos a esta columna, efecto o archivo.');
  seen.add(name);
  const values=row.slice(2,7).map(item=>{
   if(!item.trim())return null;
   const s=item.trim().replace(',','.');
   if(!/^\d+(\.\d+)?$/.test(s)||!Number.isFinite(Number(s)))throw Error('Introduce porcentajes numéricos sin el signo %.');
   return Number(s);
  });
  if(values.some(n=>n!==null))results.push({name,values});
 }
 return results;
}
async function ensureDirectory(folder){
 const info=await fs.lstat(folder);
 if(info.isSymbolicLink()||!info.isDirectory())throw Error('Carpeta de conexiones no válida.');
}
async function readLocal(file,max){
 const info=await fs.lstat(file);
 if(info.isSymbolicLink()||!info.isFile()||!info.size||info.size>max)throw Error('Archivo de trabajo no válido.');
 return fs.readFile(file);
}
// Los encabezados del CSV externo se conservan. No inferir combinaciones ni unidades.
function parseCsv(raw){
 const s=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trimEnd();
 const first=s.split('\n',1)[0].replace(/"([^"]|"")*"/g,'');
 const delimiter=[';',',','\t'].sort((a,b)=>first.split(b).length-first.split(a).length)[0];
 const rows=[];
 let quoted=false,value='',row=[];
 for(let i=0;i<=s.length;i++){
  const c=i===s.length?'\n':s[i];
  if(c==='"'){
   if(quoted&&s[i+1]==='"'){value+='"';i++}else quoted=!quoted;
  }else if(!quoted&&(c===delimiter||c==='\n')){
   row.push(value);value='';
   if(row.length>256)throw Error('CSV con demasiadas columnas.');
   if(c==='\n'){if(row.some(Boolean))rows.push(row);row=[]}
  }else value+=c;
 }
 const head=rows.shift();
 if(quoted||!head||head.length<2||!rows.length||rows.some(r=>r.length!==head.length))throw Error('CSV incompatible. Comprueba el separador y los encabezados.');
 return {head,rows};
}
async function csvFiles(dir){
 const files=(await fs.readdir(dir)).filter(name=>/\.csv$/i.test(name));
 if(files.length>8)throw Error('Conserva hasta ocho CSV por carpeta de revisión.');
 const results=[];
 for(const name of files){
  const data=await readLocal(path.join(dir,name),2*1024*1024);
  const table=parseCsv(data.toString(data[0]===255&&data[1]===254?'utf16le':'utf8'));
  results.push({name,sha256:hash(data),head:table.head,total:table.rows.length,rows:table.rows.slice(0,200)});
 }
 return results;
}
async function workspace(tools,inputs,action,member){
 const entries=inputs.map(catalogEntry);
 const key=hash(JSON.stringify(entries)).slice(0,24);
 const root=path.join(tools.root,'results-local','idea-workspaces');
 await fs.mkdir(root,{recursive:true});await ensureDirectory(root);
 const folder=path.join(root,key);
 let present=true;
 try{await ensureDirectory(folder)}catch(error){if(error.code!=='ENOENT')throw error;present=false}
 if(!present&&action==='prepare'){
  const projects=await exportBaseBatch(tools,inputs.map((input,i)=>entries[i].family==='BP1'?input:columnProject(input)));
  if(projects.some(p=>p.manual))throw Error('IDEA no reservó plaza. Mantén el catálogo local y reintenta más tarde.');
  const temp=await fs.mkdtemp(path.join(root,'preparando-'));
  for(const [i,e] of entries.entries()){
   const name=folderName(e,i),dir=path.join(temp,name);
   await fs.mkdir(dir);
   const save=(file,bytes)=>fs.writeFile(path.join(dir,file),bytes,{flag:'wx'});
   const project=projects[i];
   await save(name+'.ideaCon',await readBaseExport(tools.root,project.id));
   await save('origen.json',JSON.stringify({id:project.id,original:project.evidence.archivoSha256.toLowerCase(),key,member:e.member},null,2));
   await save('catalogo.json',JSON.stringify(e,null,2));
   for(const item of e.files)await save(item.name,item.data);
   await save('LEEME.txt',[
    e.member+' · '+e.family+' '+(e.series||''),
    e.family==='BP1'?'Plantilla BP1 con U1. Revisar anclajes y cabeza.':'INICIO SIN PLACA. Modelar placa, pernos, cabezas, rigidizadores y soldaduras según catalogo.json.',
    'Comprobar ejes, perfil, materiales y efectos. Calcular y guardar en este mismo archivo.',
    'Nexo lee el resumen guardado al abrir el catálogo. Como alternativa, preparar la tabla manual. Completar en porcentajes (85 significa 85 %). Dejar vacíos los datos no disponibles.',
    'Las tablas de retorno son transcripciones manuales. No acreditan un cálculo verificado.'
   ].join('\r\n'));
  }
  await fs.rename(temp,folder);
  present=true;
 }
 if(!present)return {ready:false};
 const rows=[];
 for(const [i,e] of entries.entries()){
  const name=folderName(e,i),dir=path.join(folder,name);
  await ensureDirectory(dir);
  const origin=JSON.parse(await readLocal(path.join(dir,'origen.json'),4096));
  if(!/^[a-f0-9-]{36}$/.test(origin.id))throw Error('Identificador de origen incorrecto.');
  const original=await readBaseExport(tools.root,origin.id);
  if(origin.key!==key||origin.member!==e.member||
    hash(original)!==origin.original)throw Error('Origen de Connection incompatible.');
  if(action==='saved'){
   const {screen,recover}=require('./saved');
   const row={member:e.member,screen:screen(e),sourceHash:e.sourceHash,reportHash:e.reportHash,original:origin.original};
   rows.push(row);
   try{
    const max=256*1024*1024;
    const editable=path.join(dir,name+'.ideaCon');
    let file=editable,bytes=await readLocal(file,max);
    if(hash(bytes)===origin.original){
     const extra=path.join(dir,'calculado.ideaCon');
     try{bytes=await readLocal(extra,max);file=extra}
     catch(err){if(err.code!=='ENOENT')throw err}
    }
    row.sha=hash(bytes);row.file=path.basename(file);
    const result=row.sha===origin.original?{state:e.family==='BP1'?'missing':'starter'}:await recover(tools,e,original,bytes);
    if(hash(await readLocal(file,max))!==row.sha||file!==editable&&hash(await readLocal(editable,max))!==origin.original)throw Error('Archivo en escritura.');
    row.saved=result;
   }catch(error){row.saved={state:'error',message:error.message.slice(0,350)}}
   continue;
  }
  const sha=hash(await readLocal(path.join(dir,name+'.ideaCon'),256*1024*1024));
  const changed=sha!==origin.original;
  const file='retorno-'+sha.slice(0,12)+'.tsv';
  const row={member:e.member,changed,sha,name,results:[],file};
  if(action==='sheet'&&e.member===member){
   if(!changed)throw Error('Primero modela, calcula y guarda la copia editable en Connection.');
   try{await fs.writeFile(path.join(dir,file),sheet(e,sha),{flag:'wx'})}catch(error){if(error.code!=='EEXIST')throw error}
  }
  try{
   row.results=parseSheet((await readLocal(path.join(dir,file),1024*1024)).toString('utf8'),e,sha);
   row.sheet=true;
  }catch(error){if(error.code!=='ENOENT')row.error=error.message}
  rows.push(row);
 }
 const selected=rows.find(r=>r.member===member);
 if(member!==undefined&&!selected)throw Error('Columna no asignada.');
 if(action==='open'){
  await tools.openDirectory(selected?path.join(folder,selected.name):folder);
 }
 if(action==='bulk'||action==='bulkPrepare'||action==='bulkRead'){
  const bulk=await require('./bulk').bulk(tools,{folder,rows,key,entries},action);
  return {ready:true,bulk};
 }
 const csv=action==='read'?[...await csvFiles(folder),...(selected?await csvFiles(path.join(folder,selected.name)):[])]:[];
 return {ready:true,folder,fields,rows,csv};
}
module.exports={parseCsv,workspace,parseSheet,sheet};
