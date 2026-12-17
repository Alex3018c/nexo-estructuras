'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {pressure,sizeFootings}=require('../connectors/safe/footings');
const soil={allowable:150,modulus:20000,gamma:24,thickness:.5,source:'Ficticia',fallback:{width:.5,depth:.5,height:.5}};
function data(){
 return {supports:[{base:'A',x:0,y:0,z:0}],combinations:['service','strength'].map((purpose,i)=>({
  id:'C'+i,purpose,supports:[{node:'A',action:[0,0,i?-1000:-100,0,0,0]}]
 }))};
}
test('Presiones biaxiales con peso bruto y traslado por el brazo de las fuerzas horizontales',()=>{
 const q=pressure([2,-4,-100,3,4,20],2,.5,soil.fallback,24);
 assert.deepEqual(q,{xMoment:7,yMoment:6,pedestalWeight:3,min:28,max:47.5});
});
test('La serie cuadrada usa solo servicio, redondea hacia arriba y respeta el pedestal asignado',()=>{
 const input=sizeFootings(data(),soil);
 assert.equal(input.supports[0].footing.side,.9);
 assert.equal(input.soil.uniform,12);
 assert.equal(input.combinations[0].supports[0].action[2],-103);
 assert.equal(input.combinations[1].supports[0].action[2],-1000);
 assert.equal(sizeFootings(data(),{...soil,allowable:40}).supports[0].footing.side,1.95);
 const a=data();
 a.supports[0].detail={pedestal:{width:1.2,depth:.7,height:.65}};
 const f=sizeFootings(a,soil).supports[0].footing;
 assert.equal(f.side,1.5);
 assert.equal(f.assumed,false);
});
test('Traslada los seis esfuerzos de cada combinación sin alterar la entrada original',()=>{
 const input=data();
 const original=[2,-4,-100,3,4,20];
 input.combinations[0].supports[0].action=original;
 const row=sizeFootings(input,soil).combinations[0].supports[0];
 assert.deepEqual(row.action,[2,-4,-103,7,6,20]);
 assert.deepEqual(original,[2,-4,-100,3,4,20]);
});
test('Bloquea entradas incompletas, pérdida de contacto, solapes y cotas incompatibles',()=>{
 for(const key of ['source','fallback','allowable','gamma','modulus','thickness']){
  assert.throws(()=>sizeFootings(data(),{...soil,[key]:null}));
 }
 const a=data();a.combinations.shift();
 assert.throws(()=>sizeFootings(a,soil),/servicio/);
 const b=data();b.supports[0].z=1;
 assert.throws(()=>sizeFootings(b,soil),/plano/);
 const c=data();c.combinations[0].supports[0].action[2]=2000;
 assert.throws(()=>sizeFootings(c,soil),/contacto/);
 const d=data();d.supports.push({base:'B',x:.8,y:0,z:0});
 for(const comb of d.combinations)comb.supports.push({...comb.supports[0],node:'B'});
 assert.throws(()=>sizeFootings(d,soil),/superpuestas/);
});
test('El panel de suelo envía el supuesto explícito, muestra el lado y caduca al editar',async()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
 const html=read('index.html'),js=read('workspace-ui.js');
 const elements={};
 function $(key){
  assert.ok(html.includes('id="'+key.slice(1)+'"'),key);
  const rows=[];
  const body={replaceChildren(){rows.length=0},insertRow(){
   const cells=[];rows.push(cells);
   return {insertCell(){const cell={};cells.push(cell);return cell}};
  }};
  return elements[key]??={dataset:{},rows,tBodies:[body],...body};
 }
 const requests=[];
 const context={session:{generation:0},model:{nodes:[],elements:[]},$,requestEtabs:async(route,payload)=>{
  requests.push(payload);
  const {supports}=sizeFootings(data(),payload.soil);
  supports[0].columns=[];
  return {supports,combinations:2};
 }};
 vm.runInNewContext(js.slice(js.indexOf('function showSafeSupports'),js.indexOf("for(const id of ['import'")),context);
 $('#sizeFootings').checked=true;
 $('#soilExample').onclick();
 assert.equal($('#safeRun').disabled,true);
 await context.previewSafe();
 assert.equal(requests[0].soil.modulus,20000);
 assert.equal(requests[0].soil.settlementLimit,1.4);
 context.showAnalysis({design:[{base:'A'}],soil:requests[0].soil,iterations:[{rows:[{base:'A',side:1.8}]},{rows:[]}],
  analysis:[{base:'A',id:'S2',side:2.1,min:1,rigidMax:25,max:24,estimate:1.25,settlement:1.2}]});
 assert.equal($('#safeComparison').hidden,false);
 assert.equal($('#safeDesignResults').hidden,true);
 assert.match($('#safeLegacyNotice').textContent,/Informe anterior/);
 assert.deepEqual($('#safeComparisonRows').rows[0].map(cell=>cell.textContent),
  ['A','S2','1.8 → 2.1','1.000','25.000','24.000','1.250','1.200']);
 assert.equal($('#soilResults').hidden,false);
 assert.match($('#soilResults').rows[0][2].textContent,/0.95 × 0.95 × 0.45/);
 $('#soil_allowable').value='50';
 $('#safeSoil').oninput();
 assert.equal($('#safeComparison').hidden,true);
 assert.equal($('#safeRun').disabled,true);
 assert.equal($('#soilResults').hidden,true);
});

test('Galpón · dos mallas centradas y al menos 16 divisiones iniciales en el lado menor',()=>{
 const input=data();
 input.supports.push({...input.supports[0],base:'B',x:6});
 for(const c of input.combinations){
  c.terms=[];
  c.supports.push({node:'B',action:[...c.supports[0].action]});
 }
 sizeFootings(input,{...soil,allowable:500,settlementLimit:10,design:{weightFactor:1}},new Map([['A',2.1],['B',2.3]]));
 const fine=require('../connectors/safe/design').refineMesh(input);
 assert.equal(input.soil.mesh,.119);
 assert.equal(fine,.083);
 for(const f of input.supports)for(const mesh of [input.soil.mesh,fine]){
  const n=Math.ceil(f.footing.side/mesh-1e-8);
  assert(n>=16&&n%2===0);
 }
});
