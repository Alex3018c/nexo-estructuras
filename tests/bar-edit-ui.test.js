'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),M=require('../model'),S=require('../session'),B=require('../bar-properties');
test('Biblioteca · importar una ficha permite revisar antes de crear y deshacer',async()=>{
 const f=setup(),m=f.session.current,section=m.sections[0],mat=m.materials.find(a=>a.id===section.material);
 vm.runInContext('openBarEditor({library:true})',f.context);
 const card=B.profileCard(section,{...mat,fy:248,fu:400,poisson:.27,thermal:.000011},77,'Ensayo de intercambio');
 const file={size:1000,text:async()=>JSON.stringify(card)};
 await f.control('#profileFile').onchange({target:{files:[file]}});
 assert.equal(f.session.past.length,0);
 for(const k of ['barNewE','barNewStrength','barNewGamma','barPoisson','barThermal','barFu']){
  const element=f.control('#'+k);element.value=String(element.value);
 }
 f.control('#barEditForm').oninput();
 assert.equal(f.control('#barEditError').textContent,'');
 assert.match(f.control('#profileReview').textContent,/Fu 400/);
 f.control('#barEditForm').onsubmit({preventDefault(){}});
 assert.equal(f.session.current.materials.at(-1).thermal,.000011);
 assert.equal(f.session.current.sections.at(-1).material,f.session.current.materials.at(-1).id);
 assert.equal(f.session.past.length,1);
 f.session.undo();assert.equal(f.session.current.sections.length,m.sections.length);
});
function setup(){
 const controls=new Map(),control=id=>{if(!controls.has(id))controls.set(id,{value:'',textContent:'',innerHTML:'',hidden:false,disabled:false,open:false,attrs:{},setAttribute(k,v){this.attrs[k]=v},addEventListener(){},showModal(){this.open=true},close(){this.open=false},focus(){}});return controls.get(id);},session=new S.Session(M.demo());
 const context={$:control,NexoBarProperties:B,M,model:session.current,selected:'C1',barSelection:new Set(['C1','C2']),barSelectionMode:false,esc:String,canvas:control('#canvas'),renderList(){},renderProperties(){},draw(){},nodesMap:()=>new Map(context.model.nodes.map(n=>[n.id,n])),visible:()=>true,toast(){},applyChange(label,fn){const applied=session.change(label,fn);context.model=session.current;return applied;}};vm.createContext(context);vm.runInContext(fs.readFileSync('bar-edit-ui.js','utf8'),context);vm.runInContext('openBarEditor()',context);return {context,control,session};
}
test('editor de barras: duplicar perfil interpreta mm, previsualiza el grupo y aplica una sola revisión',()=>{
 const f=setup(),before=S.clone(f.context.model);assert(f.control('#barApply').disabled);f.control('#barDuplicateProfile').onclick();f.control('#barDepth').value='450';f.control('#barWidth').value='200';f.control('#barEditForm').oninput();assert.match(f.control('#barChangeSummary').textContent,/2 de 2 barras/);assert.match(f.control('#barSectionPreview').innerHTML,/450 mm y ancho 200 mm/);f.control('#barEditForm').onsubmit({preventDefault(){}});assert.equal(f.session.past.length,1);assert.equal(f.session.current.metadata.revision,1);assert.equal(f.control('#barEditDialog').open,false);const section=f.session.current.sections.at(-1);assert.equal(section.depth,.45);assert.equal(section.width,.2);assert.deepEqual(f.session.current.sections.slice(0,before.sections.length),before.sections);assert.equal(f.session.current.elements[0].section,section.id);assert.equal(f.session.current.elements[1].section,section.id);assert.equal(f.session.current.elements[2].section,'COL-01');
});
test('editor de barras: cancelar o datos inválidos/tardíos no aplican una edición de grupo',()=>{
 const f=setup(),original=JSON.stringify(f.session.current);f.control('#barDuplicateProfile').onclick();f.control('#barDepth').value='-300';f.control('#barEditForm').oninput();assert(f.control('#barApply').disabled);f.control('#barEditForm').onsubmit({preventDefault(){}});assert.equal(JSON.stringify(f.session.current),original);assert.equal(f.session.past.length,0);f.control('#barCancel').onclick();assert.equal(f.control('#barEditDialog').open,false);vm.runInContext('openBarEditor()',f.context);f.context.model.project.name='Editado durante el formulario';f.control('#barEditForm').oninput();assert(f.control('#barApply').disabled);assert.match(f.control('#barEditError').textContent,/proyecto cambió/);f.control('#barEditForm').onsubmit({preventDefault(){}});assert.equal(f.session.past.length,0);
});

test('editor de geometría: biblioteca crea un perfil sin asignarlo a la selección anterior',()=>{const f=setup(),elements=S.clone(f.session.current.elements);vm.runInContext('openBarEditor({library:true})',f.context);assert.match(f.control('#barEditCount').textContent,/Biblioteca/);assert.equal(f.control('#barSectionMode').value,'new');f.control('#barEditForm').onsubmit({preventDefault(){}});assert.equal(f.session.past.length,1);assert.deepEqual(f.session.current.elements,elements);assert.equal(f.session.current.sections.at(-1).id,'COL-01-copia');});
for(const [file,version] of [['vivienda-deck-0.13.estruct','0.7'],['galpon-viento-nec.estruct','0.6']]){
 test('editor general: conserva las cargas al guardar la rigidez en '+file,()=>{
 const controls=new Map(),values=new Map(),control=id=>{if(!controls.has(id))controls.set(id,{value:'',innerHTML:'',textContent:'',hidden:false,open:false,showModal(){this.open=true},close(){this.open=false}});return controls.get(id);},model=JSON.parse(fs.readFileSync('examples/'+file,'utf8')),before=S.clone(model.loadSetup),session=new S.Session(model),id=model.elements[0].id;
 const context={$:control,model:session.current,NexoSession:S,NexoLoading:require('../loading'),M,esc:String,session,window:{localStorage:{getItem(){return null}},confirm(){return true}},document:{querySelector:control,addEventListener(){}},FormData:class{get(k){return values.get(k)??null}},applyChange(label,fn){const applied=session.change(label,fn);context.model=session.current;return applied;}};vm.createContext(context);vm.runInContext(fs.readFileSync('editor-ui.js','utf8'),context);vm.runInContext(`openEditor('elements','${id}')`,context);const e=model.elements[0];for(const [k,v]of Object.entries({type:e.type,start:e.start,end:e.end,section:e.section,mod_enabled:'yes',mod_area:1,mod_shear2:1,mod_shear3:1,mod_torsion:1,mod_i2:.7,mod_i3:.8,mod_source:'Ensayo de interfaz',status:'pending'}))values.set(k,String(v));control('#editForm').onsubmit({preventDefault(){},target:{}});
 assert.equal(control('#editorError').textContent,'');assert.equal(context.model.version,version);
 assert.deepEqual(context.model.loadSetup,before);assert.deepEqual(context.model.floorSystem,model.floorSystem);
 assert.equal(context.model.elements[0].modifiers.i3,.8);assert.equal(session.past.length,1);
 const saved=S.migrate(JSON.parse(JSON.stringify(context.model)));
 assert.deepEqual(saved.loadSetup,before);assert.equal(saved.metadata.resultsValid,false);
 assert.ok(session.undo());assert.deepEqual(session.current.elements[0].modifiers,model.elements[0].modifiers);
 });
}
