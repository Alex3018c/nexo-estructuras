'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),M=require('../model'),S=require('../session'),V=require('../viewer-results');
function setup({withCanvas=false}={}){const controls=new Map(),control=id=>{if(!controls.has(id))controls.set(id,{value:'',dataset:{},files:[],classList:{add(){},remove(){},toggle(){}},querySelectorAll(){return []},addEventListener(){},getContext(){return new Proxy({},{get:(_,key)=>key==='measureText'?()=>({width:20}):()=>{}})},getBoundingClientRect(){return {left:100,top:200,width:withCanvas?700:0,height:withCanvas?500:0}},setPointerCapture(){},focus(){},setAttribute(){}});return controls.get(id)},opened=[],menus=[],context={NexoModel:M,NexoSession:S,NexoViewerResults:V,NexoSlabs:require('../slabs'),document:{querySelector:control,querySelectorAll(){return []}},window:{localStorage:{setItem(){}},addEventListener(){}},ResizeObserver:class{observe(){}},requestAnimationFrame(){return 1},setTimeout(){},clearTimeout(){},openElementDetails:tab=>opened.push(tab),showElementMenu:(x,y)=>menus.push([x,y]),hideElementMenu(){}};vm.createContext(context);vm.runInContext(fs.readFileSync('app.js','utf8'),context);vm.runInContext("segments=[{id:'V1',a:[10,10],b:[100,10]}]",context);return {control,context,opened,menus,canvas:control('#canvas')};}

test('selección de barras: Ctrl/clic alterna sin perder el grupo; clic derecho conserva la selección',()=>{
 const f=setup();vm.runInContext("select('C1');select('V1',{additive:true})",f.context);assert.equal(vm.runInContext('barSelection.size',f.context),2);f.canvas.oncontextmenu({clientX:150,clientY:211,preventDefault(){}});assert.equal(vm.runInContext('barSelection.size',f.context),2);vm.runInContext("select('V1',{additive:true})",f.context);assert.equal(vm.runInContext('barSelection.size',f.context),1);assert.equal(vm.runInContext('selected',f.context),'C1');
});
test('selección de barras: arrastre de captura no orbita, selecciona trazos y cancelación retira el rectángulo',()=>{
 const f=setup();f.context.NexoBarProperties=require('../bar-properties');f.control('#barSelectionBox').style={};vm.runInContext('barSelectionMode=true',f.context);const yaw=vm.runInContext('yaw',f.context),a={button:0,pointerId:1,clientX:105,clientY:205},b={...a,clientX:205,clientY:220};f.canvas.onpointerdown(a);f.canvas.onpointermove(b);f.canvas.onpointerup(b);assert.equal(vm.runInContext('yaw',f.context),yaw);assert(vm.runInContext("barSelection.has('V1')",f.context));assert.equal(f.control('#barSelectionBox').hidden,true);f.canvas.onpointerdown(a);f.canvas.onpointermove(b);f.canvas.onpointercancel(a);assert.equal(f.control('#barSelectionBox').hidden,true);assert.equal(vm.runInContext('drag',f.context),null);
});
test('selección de barras: clic derecho en modo grupo abre edición sin consultar resultados',()=>{
 const f=setup();let edits=0;f.context.openBarEditor=()=>edits++;vm.runInContext('barSelectionMode=true',f.context);f.canvas.oncontextmenu({clientX:500,clientY:500,preventDefault(){}});assert.equal(edits,1);assert.equal(f.opened.length,0);assert.equal(f.menus.length,0);
});
test('selección de barras: deshacer conserva el grupo y cambiar de proyecto reinicia su selección',()=>{const f=setup();vm.runInContext("select('V1');select('V2',{additive:true});applyChange('Prueba',m=>m.project.name='Prueba');session.undo();syncSession()",f.context);assert.equal(vm.runInContext("barSelection.has('V1')&&barSelection.has('V2')",f.context),true);vm.runInContext('session.reset(NexoModel.demo());syncSession()',f.context);assert.equal(vm.runInContext('barSelection.size',f.context),1);});
test('visor: clic usa coordenadas CSS relativas al lienzo; doble clic abre resultados solo si toca un elemento',()=>{
 const f=setup(),event={button:0,pointerId:1,clientX:150,clientY:211,preventDefault(){}};f.canvas.onpointerdown(event);f.canvas.onpointerup(event);assert.equal(vm.runInContext('selected',f.context),'V1');f.canvas.ondblclick(event);assert.deepEqual(f.opened,['results']);f.canvas.ondblclick({...event,clientY:500});assert.equal(f.opened.length,1);
});
test('visor: clic derecho selecciona y abre menú sin iniciar giro ni abrir resultados',()=>{
 const f=setup(),event={button:2,pointerId:1,clientX:150,clientY:211,preventDefault(){}};f.canvas.onpointerdown(event);assert.equal(vm.runInContext('drag',f.context),null);f.canvas.oncontextmenu(event);assert.equal(vm.runInContext('selected',f.context),'V1');assert.deepEqual(f.menus,[[150,211]]);assert.equal(f.opened.length,0);
});
test('lista: seleccionar conserva el nodo pulsado para no cancelar el doble clic posterior',()=>{
 const f=setup(),list=f.control('#elements');let writes=0,value=list.innerHTML;Object.defineProperty(list,'innerHTML',{get:()=>value,set:v=>{writes++;value=v}});list.onclick({target:{closest:()=>({dataset:{id:'V1'}})}});assert.equal(vm.runInContext('selected',f.context),'V1');assert.equal(writes,0);
});
test('visor: arrastrar gira la cámara y no selecciona como si fuera clic; cancelar limpia la interacción',()=>{
 const f=setup(),event={button:0,pointerId:1,clientX:150,clientY:211,preventDefault(){}},before=vm.runInContext('yaw',f.context);f.canvas.onpointerdown(event);f.canvas.onpointermove({...event,clientX:170});f.canvas.onpointerup({...event,clientX:170});assert.notEqual(vm.runInContext('yaw',f.context),before);assert.equal(vm.runInContext('selected',f.context),'C1');f.canvas.onpointerdown(event);f.canvas.onpointercancel(event);assert.equal(vm.runInContext('drag',f.context),null);
});
test('visor: al cambiar de cota se rehacen los destinos de selección de barras y losas visibles',()=>{
 const f=setup({withCanvas:true});f.context.house=require('../scripts/build-house-pilot').build();vm.runInContext('session.reset(house);syncSession();level=3;draw()',f.context);assert.equal(vm.runInContext('screenPanels.length',f.context),8);assert.equal(vm.runInContext("segments.every(s=>{const e=model.elements.find(e=>e.id===s.id);return model.nodes.find(n=>n.id===e.start).z===3&&model.nodes.find(n=>n.id===e.end).z===3})",f.context),true);vm.runInContext('level=15;draw()',f.context);assert.equal(vm.runInContext('screenPanels.length+segments.length',f.context),0);
});

test('visor: desplazamiento, órbita y zoom conservan la selección y el punto bajo el cursor',()=>{
 const f=setup(),start={button:1,pointerId:1,clientX:150,clientY:211,preventDefault(){}};
 const yaw=vm.runInContext('yaw',f.context);
 f.canvas.onpointerdown(start);
 f.canvas.onpointermove({...start,clientX:185,clientY:196});
 f.canvas.onpointerup({...start,clientX:185,clientY:196});
 assert.equal(vm.runInContext('yaw',f.context),yaw);
 assert.deepEqual(Array.from(vm.runInContext('[panX,panY]',f.context)),[35,-15]);
 assert.equal(vm.runInContext('selected',f.context),'C1');
 vm.runInContext('zoomViewer(2,80,40)',f.context);
 assert.deepEqual(Array.from(vm.runInContext('[zoom,2*(80-35)+panX,2*(40+15)+panY]',f.context)),[2,80,40]);
 f.control('#fit').onclick();
 assert.deepEqual(Array.from(vm.runInContext('[panX,panY,zoom]',f.context)),[0,0,1]);
});
