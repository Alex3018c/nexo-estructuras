'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),M=require('../model'),S=require('../session');
test('importación: muestra versión real y niveles declarados sin contar subdivisiones de las barras',async()=>{
 const controls=new Map(),control=selector=>{if(!controls.has(selector))controls.set(selector,{value:'',files:[],classList:{add(){},remove(){},toggle(){}},querySelectorAll(){return []},addEventListener(){},getContext(){return {}},getBoundingClientRect(){return {width:0,height:0}}});return controls.get(selector)};
 const storage=new Map(),context={NexoModel:M,NexoSession:S,document:{querySelector:control,querySelectorAll(){return []}},window:{localStorage:{setItem(k,v){storage.set(k,v)}},addEventListener(){},confirm(){return true}},ResizeObserver:class{observe(){}},setTimeout(){return 0},clearTimeout(){}};vm.createContext(context);vm.runInContext(fs.readFileSync('app.js','utf8'),context);
 let closed=false;control('#openProjectDialog').close=()=>{closed=true};
 const raw='\uFEFF'+fs.readFileSync('examples/porticos-p-delta-0.9.estruct','utf8');control('#file').files=[{size:Buffer.byteLength(raw),text:async()=>raw}];await control('#file').onchange();
 assert.equal(control('#statElements').textContent,'120');assert.equal(control('#statLevels').textContent,'02');assert.equal(control('#statMaterials').textContent,'02');assert(control('#toast').textContent.includes('Formato 0.5'));assert.equal(control('#file').value,'');
 assert.equal(closed,true);
});

test('vivienda: el acceso directo importa el caso y cuenta barras y losas sin perder el formato',async()=>{
 const controls=new Map(),control=selector=>{if(!controls.has(selector))controls.set(selector,{value:'',files:[],classList:{add(){},remove(){},toggle(){}},querySelectorAll(){return []},addEventListener(){},getContext(){return {}},getBoundingClientRect(){return {width:0,height:0}}});return controls.get(selector)};
 const input=require('../scripts/build-house-pilot').build(),context={NexoModel:M,NexoSession:S,NexoSlabs:require('../slabs'),fetch:async()=>({ok:true,json:async()=>input}),document:{querySelector:control,querySelectorAll(){return []}},window:{localStorage:{setItem(){}},addEventListener(){},confirm(){return true}},ResizeObserver:class{observe(){}},setTimeout(){return 0},clearTimeout(){}};
 vm.createContext(context);vm.runInContext(fs.readFileSync('app.js','utf8'),context);await control('#houseDemo').onclick();assert.equal(control('#statElements').textContent,'78');assert.equal(control('#statMaterials').textContent,'02');assert.match(control('#elements').innerHTML,/F_1_0_0/);assert.match(control('#toast').textContent,/62 barras y 16 losas/);assert.equal(vm.runInContext('model.version',context),'0.7');
});
