'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {compareService,resize}=require('../connectors/safe/analysis');
const {sizeFootings}=require('../connectors/safe/footings');
function table(fields,rows){
 return {fields:fields.split(' '),values:rows.flat().map(String),count:rows.length};
}
function example(){
 const input={supports:[{base:'A',x:0,y:0,z:0}],
  combinations:[{purpose:'service',pattern:'NX_1',id:'S',supports:[{node:'A',action:[0,0,-100,0,0,0]}]}]};
 const soil={modulus:20000,allowable:150,gamma:24,thickness:.5,source:'Prueba',settlementLimit:5,
  fallback:{width:.5,depth:.5,height:.5}};
 sizeFootings(input,soil);
 const nodes=['A','1','2','3','4'];
 const geometry=[{base:'A',center:{name:'A'},outlines:[{property:'NX_ZAPATA',name:'Z',vertices:nodes.slice(1).map(name=>({name}))}]}];
 const t={
  mesh:table('MaxMeshSize',[[input.soil.mesh]]),messages:table('Type',[['Information']]),
  pressure:table('OutputCase CaseType UniqueName Joint SoilPressure',nodes.map((id,i)=>['NX_1','LinStatic','Z',id,i?-138:-144])),
  displacement:table('OutputCase CaseType UniqueName Uz',nodes.map((id,i)=>['NX_1','LinStatic',id,i?-6.9:-7.2])),
  balance:table('OutputCase CaseType FZ MX MY X Y Z',[['NX_1','LinStatic',112.72,0,0,0,0,0]])
 };
 return {input,t,geometry};
}
test('Contrasta ambas tablas de servicio y amplía sin acumular pesos ni momentos',()=>{
 const {input,t,geometry}=example();
 const rows=compareService(input,t,geometry);
 assert.equal(rows[0].min,138);
 assert.equal(rows[0].max,144);
 assert.equal(rows[0].center,7.2);
 assert.equal(rows[0].settlement,7.2);
 assert.equal(rows[0].ok,false);
 assert.ok(rows[0].deltaSettlement>0);
 resize(input,rows);
 assert.equal(input.supports[0].footing.side,1.15);
 assert.equal(input.combinations[0].supports[0].action[2],-103);
 assert.equal(input.supports[0].footing.assumed,true);
 assert.equal(input.soil.settlementLimit,5);
});
test('Rechaza malla sin centro, desequilibrio, datos incoherentes y avisos del solver',()=>{
 for(const mutate of [t=>t.pressure.values[3]='otro',t=>t.balance.values[2]='0',
  t=>t.displacement.values[3]='7.2',t=>t.messages.values[0]='Warning',
  t=>t.displacement.values[3]='',t=>t.mesh.values[0]='1.25']){
  const {input,t,geometry}=example();
  mutate(t);
  assert.throws(()=>compareService(input,t,geometry));
 }
});
test('Exige contacto completo, presión y asiento aceptables simultáneamente',()=>{
 const {input,t,geometry}=example();
 input.soil.settlementLimit=8;
 assert.ok(compareService(input,t,geometry)[0].ok);
 input.soil.allowable=140;
 assert.equal(compareService(input,t,geometry)[0].ok,false);
 input.soil.allowable=150;
 t.pressure.values[4]='10';t.displacement.values[3]='0.5';
 assert.equal(compareService(input,t,geometry)[0].ok,false);
});
