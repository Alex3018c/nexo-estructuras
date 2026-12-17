'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');

test('dinámica: destaca el exceso de deriva y exporta el informe completo del cotejo',()=>{
 function element(){
  return {
   children:[],open:false,
   setAttribute(name,value){this[name]=value},
   addEventListener(){},
   append(...children){this.children.push(...children)},
   prepend(child){this.children.unshift(child)},
   replaceChildren(...children){this.children=children},
   createTHead(){return this.insertRow()},
   createTBody(){return this.insertRow()},
   insertRow(){const row=element();this.append(row);return row},
   insertCell(){return this.insertRow()}
  };
 }
 const controls=new Map(),downloaded=[];
 const context={
  $(id){if(!controls.has(id))controls.set(id,element());return controls.get(id)},
  NexoModalViewer:{createViewer(){return {}}},
  document:{createElement:element},
  download(...args){downloaded.push(args)}
 };
 vm.createContext(context);
 vm.runInContext(fs.readFileSync('dynamic-ui.js','utf8'),context);
 const report={
  id:'ensayo',referenceSha256:'referencia',inputSha256:'modelo',modes:[],spectrum:[],checks:2917,mismatchCount:0,
  modalShapes:{vectors:[]},configuration:{modes:30},
  driftLimit:{limit:.01,withinLimit:false,rows:[{story:'STORY3',axis:'Y',inelasticDrift:.01908375,ratio:1.908375,withinLimit:false}]}
 };
 context.showDynamicReport(report);
 const [button,,details]=controls.get('#dynamicResults').children;
 assert.match(button.textContent,/Descargar informe dinámico/);
 assert.equal(details.open,true);
 const [heading,region]=details.children;
 assert.equal(region.tabIndex,0);
 assert.equal(region.role,'region');
 assert.equal(region['aria-label'],heading.textContent);
 assert.equal(region.children.length,1);
 assert.match(details.children[0].textContent,/Excede el límite.*1,9084 %/);
 button.onclick();
 const [name,contents,type]=downloaded[0];
 assert.equal(name,'nexo-dinamica-ensayo.json');
 assert.equal(type,'application/json');
 const {modalShapes,...expected}=report;
 assert.deepEqual(JSON.parse(contents),expected);
});
