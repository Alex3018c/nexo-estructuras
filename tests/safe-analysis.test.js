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
 const balances=[];
 const rows=compareService(input,t,geometry,'service',balances);
 assert.deepEqual(balances,[{id:'S',purpose:'service',FZ:0,MX:0,MY:0}]);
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
test('Validación integral · coteja contornos, estados de servicio y refinamiento',()=>{
 const {integralReview}=require('../connectors/safe/integral-review');
 const pedestal={depth:1,width:.8,height:.6},plate={depth:.6,width:.4,thickness:.03};
 const footing={side:2,thickness:.5,pedestal},soil={modulus:20000,thickness:.5};
 const center={x:1,y:2,z:0},base='A';
 const rect=(name,x,y)=>({name,property:'None',vertices:[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>({x:1+i*x/2,y:2+j*y/2,z:0}))});
 const geometry=[{base,center,outlines:[
  {...rect('NX_Z_1',2,2),property:'NX_ZAPATA',section:{...soil,spring:'NX_KZ'}},
  rect('NX_1_PED_H600',1,.8),rect('NX_1_BP1_T30',.6,.4)]}];
 const balances=['S1','S2'].map(id=>({id,purpose:'service'}));
 const rows=balances.map(({id})=>({id,base,side:2,max:20,settlement:1}));
 const native={X:{top:400,bottom:800},Y:{top:300,bottom:700}};
 const a={mesh:.15,geometry,balances,rows,safeVersion:'23',design:[{base,native}]},b=structuredClone(a);
 b.mesh=.1;
 const layers=['X','Y'].flatMap(axis=>['bottom','top'].map(face=>({axis,face,provided:900})));
 const design=[{base,...footing,detail:{layers},ok:true,warnings:[]}];
 const run=()=>integralReview({soil,supports:[{base,...center,footing,detail:{plate,pedestal}}],design,iterations:[a,b]});
 b.rows.reverse();
 b.rows[0].max=21;
 assert.equal(run().serviceStable,true);
 assert.equal(design[0].steelComparison[0].required,400);
 native.Y.top=950;
 run();
 assert.equal(design[0].steelComparison[3].ok,false);
 assert.equal(design[0].ok,false);
 native.Y.top=300;
 design[0].ok=true;
 design[0].warnings=[];
 b.rows[0].settlement=1.06;
 const report=run();
 assert.equal(report.serviceStable,false);
 assert.equal(report.pending[0].base,base);
 assert.equal(design[0].ok,false);
 assert.match(design[0].warnings[0],/S2/);
 b.rows[0].id='S1';
 assert.throws(run,/ambiguo/);
 b.rows[0].id='S2';
 b.geometry[0].outlines[2].vertices[0].x+=.001;
 assert.throws(run,/Geometría/);
 b.geometry=geometry;
 a.mesh=.1;
 assert.throws(run,/Mallas/);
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

test('SAFE · el refinamiento exige la asignación y los nudos efectivos sin restricciones añadidas',()=>{
 const {input,t,geometry}=example();
 input.soil.localMesh=[{base:'A',initial:2,divisions:4}];
 const run=()=>compareService(input,t,geometry);
 t.localMesh=table('UniqueName MeshOption N1 N2 Restraints',[['Z','Mesh N1 x N2',4,4,'Yes']]);
 assert.throws(run,/Asignación/);
 t.localMesh.values[4]='No';
 assert.throws(run,/Nudos de malla/);
 t.localMesh.values[3]='6';
 assert.throws(run,/Asignación/);
});
test('SAFE · coteja los nueve modos forzados por nombre, incluso con filas desordenadas',()=>{
 const {perimeterChanges}=require('../connectors/safe/integral-review');
 const a=['Interior','Edge 1','Edge 2','Edge 3','Edge 4','Corner 1','Corner 2','Corner 3','Corner 4']
  .map((mode,i)=>({mode,id:'U1',ratio:(i+1)/100}));
 const b=structuredClone(a).reverse();
 b[0].ratio=.1;
 const rows=perimeterChanges(a,b);
 assert.equal(rows.length,9);
 assert.deepEqual(rows.filter(r=>r.change>.05).map(r=>r.mode),['Corner 4']);
 b[0].ratio=null;
 assert.equal(perimeterChanges(a,b).at(-1).change,null);
 b[0].mode='Interior';
 assert.throws(()=>perimeterChanges(a,b),/repetido/);
});
