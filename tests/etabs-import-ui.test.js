'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),S=require('../session'),M=require('../model'),{createImport}=require('../connectors/etabs/import-model'),{snapshot}=require('./reference/etabs-import');
function setup(){
 const controls=new Map(),ctx=new Proxy({},{get:()=>()=>{}}),control=id=>{if(!controls.has(id))controls.set(id,{value:'',textContent:'',disabled:false,hidden:false,width:720,height:340,getContext:()=>ctx,showModal(){},close(){},replaceChildren(...v){this.children=v}});return controls.get(id)},session=new S.Session(M.demo()),converted=createImport(snapshot({deck:true}));
 const data={id:'import-id',source:snapshot().source,...converted},context={$:control,NexoSession:S,model:session.current,document:{createElement:tag=>({tag,textContent:'',children:[],append(...items){this.children.push(...items)}})},requestEtabs:async()=>data,applyChange(label,fn){const result=session.change(label,fn);context.model=session.current;return result},syncSession(){context.model=session.current},download(){}};
 Object.assign(context,{selected:null,level:null,zoom:1});vm.createContext(context);vm.runInContext(fs.readFileSync('etabs-import-ui.js','utf8'),context);return {control,context,session,data};
}
test('importación UI: lectura solo prepara vista previa; aplicar es deshacible y deja resultados inválidos',async()=>{
 const f=setup(),before=JSON.stringify(f.session.current);await f.control('#etabsImportRead').onclick();assert.equal(JSON.stringify(f.session.current),before);assert.equal(f.control('#etabsImportApply').disabled,false);assert.match(f.control('#etabsImportSummary').textContent,/5 nodos · 5 barras · 1 paños/);assert.match(f.control('#etabsImportIssues').children[0].textContent,/bloqueados/);f.control('#etabsImportApply').onclick();assert.equal(f.session.current.project.purpose,'imported_draft');assert.equal(f.session.current.metadata.resultsValid,false);assert(f.session.dirty);f.session.undo();assert.equal(f.session.current.project.purpose,'demonstration');
});
test('importación UI: cambios posteriores en Nexo invalidan la sustitución preparada',async()=>{
 const f=setup();await f.control('#etabsImportRead').onclick();f.session.change('editar',m=>m.project.name='Trabajo posterior');f.context.model=f.session.current;f.control('#etabsImportApply').onclick();assert.equal(f.session.current.project.name,'Trabajo posterior');assert.equal(f.control('#etabsImportApply').disabled,true);assert.match(f.control('#etabsImportStatus').textContent,/Nexo cambió/);
});
test('importación UI: agrupa avisos repetidos y conserva los elementos y la prioridad de los bloqueos',async()=>{
 const f=setup();
 const message='Sección sin equivalencia.';
 f.data.review.issues=[
  {severity:'pending',entity:'B3',message},
  {severity:'blocking',entity:'B1',message},
  {severity:'blocking',entity:'B2',message},
  {severity:'blocking',entity:'B1',message}
 ];
 await f.control('#etabsImportRead').onclick();
 const [blocking,pending]=f.control('#etabsImportIssues').children;
 const [details]=blocking.children;
 assert.equal(f.control('#etabsIssueCount').textContent,'1 motivo de bloqueo · 1 motivo pendiente (4 avisos)');
 assert.equal(details.open,true);
 assert.match(details.children[0].textContent,/Bloqueo.*3 avisos/);
 assert.equal(details.children[1].textContent,'Elementos: B1 (×2), B2');
 assert.match(pending.textContent,/Pendiente.*B3/);
});
test('importación UI: lectura fallida o geometría incompatible conserva el proyecto y bloquea aplicar',async()=>{
 const f=setup(),before=JSON.stringify(f.session.current);f.context.requestEtabs=async()=>{throw Error('ETABS no disponible')};await f.control('#etabsImportRead').onclick();assert.equal(JSON.stringify(f.session.current),before);assert.equal(f.control('#etabsImportApply').disabled,true);assert.equal(f.control('#etabsImportRead').disabled,false);assert.match(f.control('#etabsImportStatus').textContent,/ETABS no disponible/);f.data.model=null;f.context.requestEtabs=async()=>f.data;await f.control('#etabsImportRead').onclick();assert.equal(f.control('#etabsImportApply').disabled,true);assert.equal(f.control('#etabsImportDownloadModel').disabled,true);assert.equal(f.control('#etabsImportCanvas').hidden,true);
});
