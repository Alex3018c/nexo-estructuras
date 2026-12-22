'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {settings,design,block,surface,confine,arrangements,compare}=require('../connectors/etabs/rc-columns');
const s={h:400,w:400,length:3000,fc:28,fy:420,Es:200000};
const cfg={cover:40,tie:10,min:40},o=settings({},cfg),inputs={sizes:[12,16,18,20],aggregate:19,columns:o};
const g=arrangements(s,o,inputs)[0],model=surface({...s,...g});
test('Columnas · bloque recortado, compresión y tracción puras',()=>{
 assert.deepEqual(block(400,400,1,0,0),{A:80000,X:8000000,Y:0});
 assert.ok(Math.abs(block(400,400,Math.SQRT1_2,Math.SQRT1_2,0).A-80000)<1e-6);
 assert.equal(g.n,8);assert.equal(g.dia,16);
 assert.ok(Math.abs(model.cap-.8*.65*(.85*28*(160000-g.as)+420*g.as)/1000)<1e-8);
 assert.equal(model.check(model.cap,0,0).ratio,1);
 assert.equal(model.check(-model.tension,0,0).ratio,1);
 assert.ok(model.check(model.cap*1.1,0,0).ratio>1);
});
test('Columnas · simultaneidad biaxial y equilibrio en los cuatro cuadrantes',()=>{
 const p=model.check(400,30,50);
 assert.ok(p.ratio>model.check(400,0,50).ratio);
 assert.ok(p.error<.0001&&Math.abs(p.m2/p.m3-30/50)<1e-5);
 for(const a of [-1,1])for(const b of [-1,1])assert.ok(Math.abs(p.ratio-model.check(400,a*50,b*30).ratio)<1e-5);
 assert.ok(Math.abs(model.check(800,60,100).ratio-2*p.ratio)<1e-6);
 assert.ok(model.check(0,500,0).ratio>1);
});
test('Columnas · cuantía, confinamiento y límites manuales',()=>{
 const rows=[{force:[-500,40,30,0,0,0]}];
 const t=confine(s,g,o,rows);
 assert.equal(t.lo,500);assert.equal(t.step,65);assert.equal(t.x.legs,3);assert.equal(t.stations.length,47);
 assert.ok(t.ok&&t.pitch<=65&&t.stations[0]<=50);
 assert.equal(confine(s,g,{...o,spacing:80},rows).ok,false);
 assert.ok(confine(s,g,{...o,short:true},rows).step<=64);
 assert.equal(arrangements(s,{...o,count:4,dia:16},inputs).length,0);
 assert.throws(()=>settings({cover:30},cfg));assert.throws(()=>settings({k:0},cfg));
});
test('Columnas · se conservan vectores, se excluye servicio y se bloquean extremos faltantes',()=>{
 const plan={rcBeams:{...cfg,fy:420,Es:200000,sections:[{material:'H',fc:28,E:25000}]},
  elements:[{id:'C',start:'I',end:'J',section:'R',type:'column'}],
  materials:[{id:'H',type:'concrete'}],sections:[{id:'R',shape:'RECT',depth:.4,width:.4,material:'H'}],
  nodes:[{id:'I',x:0,y:0,z:0},{id:'J',x:0,y:0,z:3}],
  static:{combinations:[{id:'U',purpose:'strength'},{id:'S',purpose:'service'}]}};
 const rows=[0,3].map(station=>({frame:'C',station,localAxesAngle:0,force:[-100,1,2,0,station?10:0,station?0:12]}));
 const run=()=>design(plan,{combinations:[{case:'U',frameForces:rows}]},[],inputs).columns[0];
 const c=run();assert.ok(c.valid);
 const beam=(id,end)=>({id,start:'J',end,section:'R',detail:{available:true,h:450,w:300,tie:10,cover:40,
  lines:[18,16].map(dia=>({n:2,dia,left:{type:'pasante'}}))}});
 const beams=[beam('V1','A'),beam('V2','B')];
 plan.rcBeams.sections[0].id='R';
 plan.nodes.push({id:'A',x:-5,y:0,z:3},{id:'B',x:5,y:0,z:3});
 plan.elements.push(...beams.map(b=>({...b,type:'beam'})));
 const joined=design(plan,{combinations:[{case:'U',frameForces:rows}]},beams,inputs);
 assert.ok(joined.initialJoints[0].directions[0].ratio>1);
 assert.ok(joined.columns[0].g.as>c.g.as);
 assert.ok(joined.joints[0].directions[0].ratio<=1);
 assert.equal(joined.joints[0].directions[0].factor,1.2);
 assert.ok(joined.joints[0].hoops>0);
 const j=joined.joints[0].directions[0];
 assert.ok(j.referenceShear>0&&j.referenceShear<j.shearRatio);
 assert.equal(j.demands[0].vc,0);
 assert.ok(joined.columns[0].ties.x.ash>=joined.columns[0].ties.x.required);
 plan.elements[1].releases={i:{m3:true}};plan.elements[2].releases={i:{m3:true}};
 const pinned=design(plan,{combinations:[{case:'U',frameForces:rows}]},beams,inputs);
 assert.equal(pinned.joints[0].directions.length,0);
 assert.equal(c.checks.length,2);assert.equal(c.critical.force[4],0);
 const data={version:'23',sourceHash:'h',code:'ACI 318-14',db:{dia:16},rows:rows.map(r=>({column:'C',station:r.station,frame:'NX_C',mode:1,combo:'NX_B_U',area:1608.8,ratio:.1,av2:0,av3:0}))};
 const read=()=>compare(data,{sourceHash:'h'},{etabsFileVersion:'23',elementMap:{C:'NX_C'}},[c]);
 assert.equal(read().rows,2);
 data.cages={C:{dia:16,nx:c.g.nx,ny:c.g.ny}};
 assert.equal(read().rows,2);
 data.cages.C.ny++;assert.throws(read,/Distribución/);delete data.cages;
 data.sourceHash='otro';assert.throws(read);data.sourceHash='h';
 data.rows.pop();assert.throws(read);rows.pop();assert.equal(run().available,false);
});
