'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {size,properties}=require('../connectors/etabs/steel-sizing');
const {commercial}=require('../bar-properties');
function fixture(shape='Z'){
 const s={...commercial.find(v=>v.shape===shape),id:'S',material:'AC'};
 const model={sections:[s],materials:[{id:'AC',type:'steel',fy:248,E:200000}]};
 const sourceHash='revision',units='kN_m_C',status='passed';
 const plan={sourceHash,units,nodes:[{id:'a',x:0,y:0,z:0},{id:'b',x:0,y:0,z:1}],
  elements:[{id:'B',section:'S',start:'a',end:'b'}],
  static:{combinations:['R','S'].map((id,i)=>({id,purpose:i?'service':'strength'}))}};
 const rows=[0,1].map(station=>({station,frame:'B',force:[0,0,0,0,0,station?0:4.5]}));
 const report={status,sourceHash,staticResults:{status,units,combinations:[{case:'R',status:'finished',frameForces:rows},
  {case:'S',status:'finished',frameForces:[{...rows[0],force:[1e9,0,0,0,0,0]}]}]}};
 const item={member:'B',section:'S',material:'AC',length:1,k:1,cold:true,reference:'Ficha ficticia',
  Pt:100,Pc:50,M2p:10,M2n:5,M3p:10,M3n:5,M2t:10,M3t:10,M2o:10,M3o:10,V2:10,V3:10};
 const cards={sourceHash,items:[item]};
 return {model,rows,report,plan,cards,item,run:opt=>size(model,plan,{report},opt).members[0]};
}
function portal(){
 const f=fixture();Object.assign(f.model.sections[0],{shape:'I',depth:.3,width:.25,webThickness:.01,flangeThickness:.016});
 f.model.materials[0].fy=345;
 f.rows[0].force=[-150,10,0,0,3,20];
 return f;
}
test('3.3.1 · ejes independientes, pandeo torsional y tres regiones F2',()=>{
 const {run}=portal();
 const calc=x=>run({stability:true,restraints:{B:x}}).actual.stability;
 const a=calc({}),b=calc({L2:6,k2:2,Lb:5}),c=calc({L3:30,Lb:40}),d=calc({Lt:100});
 assert.equal(a.ltb.region,'fluencia');assert.equal(b.ltb.region,'inelástico');assert.equal(c.ltb.region,'elástico');
 assert.equal(b.mode,'E2');assert.equal(c.mode,'E3');assert.equal(d.mode,'torsion');
 assert.ok(b.capacity.Pc<a.capacity.Pc&&b.capacity.M3<a.capacity.M3&&c.capacity.M3<b.capacity.M3);
 assert.equal(a.capacity.M2,c.capacity.M2);
 assert.ok(Math.abs(a.capacity.M3-.9*345*(250*16*284+10*268**2/4)/1e6)<1e-9);
 assert.ok(Math.abs(b.lambda2-12000/Math.sqrt((2*16*250**3+268*10**3)/(12*10680)))<1e-9);
});
test('3.3.1 · alcance, alma esbelta, torsión y vínculos erróneos',()=>{
 const {model,rows,run}=portal(),opt={stability:true};
 assert.equal(run(opt).pick,'S');
 assert.throws(()=>run({...opt,restraints:{A:{}}}),/desconocida/);
 for(const x of [{k2:0},{Lt:-1},{Lb:NaN},{K3:2}])assert.throws(()=>run({...opt,restraints:{B:x}}),/estabilidad/);
 rows[0].force[3]=1;assert.equal(run(opt).pick,null);rows[0].force[3]=0;
 model.sections[0].webThickness=.006;
 const a=run(opt).actual.stability;assert.ok(a.Q<1&&a.local[1].slender&&a.capacity);
 model.sections[0].flangeThickness=.006;assert.equal(run(opt).pick,null);
 assert.equal(fixture().run(opt).pick,null);
});
test('3.3.1 · RHS en ambos ejes y exclusión por pared esbelta',()=>{
 const {model,run}=portal(),s=model.sections[0];
 Object.assign(s,{shape:'RHS',width:.18,depth:.18,thickness:.006});
 const a=run({stability:true}).actual.stability;
 assert.equal(a.capacity.M3,a.capacity.M2);assert.equal(a.local[0].flexure,'no compacto');
 s.thickness=.003;assert.equal(run({stability:true}).pick,null);
});
test('3.3.1 · CHS, fluencia, flexión no compacta y trazabilidad',()=>{
 const {model,run}=portal();
 const s=model.sections[0];
 Object.assign(s,{shape:'CHS',depth:.2,width:.2,thickness:.005});
 const a=run({stability:true}).actual;
 assert.equal(a.stability.local[0].flexure,'compacto');
 assert.equal(a.critical['Axial y flexión · H1'].combination,'R');
 s.thickness=.004;
 const b=run({stability:true}).actual;
 assert.equal(b.stability.local[0].flexure,'no compacto');
 assert.ok(b.stability.capacity.M2<a.stability.capacity.M2);
 s.thickness=.002;assert.equal(run({stability:true}).pick,null);
});
test('3.3.1 · B401 y B421 conservan U2 y aplican alternancia solo en diseño',()=>{
 for(const id of ['B401','B421']){
  const {model,rows,plan,report,run}=portal();
  Object.assign(model.sections[0],{depth:.42,width:.20,webThickness:.008,flangeThickness:.014});
  Object.assign(plan.nodes[1],{x:5,z:0});
  Object.assign(plan.elements[0],{id,type:'beam'});
  for(const r of rows){r.frame=id;r.station*=5;r.force=[-18.31723,0,0,0,0,-32.11]}
  const mid={frame:id,station:2.5,force:[-18.31723,0,0,0,0,37.96107459]};
  rows.push(mid);
  Object.assign(plan.static,{patterns:[{id:'D',category:'dead'},{id:'L',category:'live',selfWeightMultiplier:0}],
   cases:['D','L'].map(pattern=>({id:pattern,type:'linear_static',terms:[{pattern,factor:1}]})),
   loads:[{type:'uniform',target:id,pattern:'L',value:-6,direction:'Z'}],
   combinations:[{id:'U2',purpose:'strength',terms:[{case:'D',factor:1.2},{case:'L',factor:1.6}]}]});
  report.staticResults.combinations[0].case='U2';
  report.staticResults.cases=[{case:'D',status:'finished',frameForces:[{...mid,localAxesAngle:0,force:[0,0,0,0,0,18.09056702]}]}];
  const a=run({stability:true,patternFactor:.75}).actual;
  assert.ok(Math.abs(a.governing.designM3-44.20868)<1e-5);
  assert.equal(mid.force[5],37.96107459);
  assert.ok(Math.abs(a.checks['Axial y flexión · H1']-.14391928)<.01);
  assert.equal(run({stability:true,patternFactor:0}).actual.governing.designM3,undefined);
  assert.throws(()=>run({patternFactor:1.1}),/alternancia/);
 }
});
test('3.3.1 · probetas RHS de ETABS, H1 y H3-6 por encima de 20 %',()=>{
 const {model,rows,plan,run}=portal();
 Object.assign(model.sections[0],{shape:'RHS',width:.18,depth:.18,thickness:.006});
 plan.nodes[1].z=rows[1].station=2.5;
 for(const [T,expected] of [[9.6,.33433546],[38.4,.72356316],[-38.4,.72356316]]){
  rows[0].force=[-80.96070564,9.6,0,T,0,24];
  const a=run({stability:true}).actual;
  assert.ok(Math.abs(a.governing.ratio-expected)<.01);
  assert.equal(!!a.checks['Interacción · H3-6'],Math.abs(T)>10);
  assert.ok(Math.abs(a.torsional.Tc-67.529582)<1e-5);
 }
 rows[0].force[3]=70;assert.equal(run({stability:true}).pick,null);
});
test('3.3.1 · bimomento de I por diferencias finitas y bloqueo de par variable',()=>{
 const {rows,run}=portal();
 for(const row of rows)row.force=[0,0,0,.1,0,0];
 const opt={stability:true,confirmWarp:true},a=run(opt).actual;
 // -E Cw u″ + G J u = 1, u(0)=0, u′(L)=0. Eliminación tridiagonal.
 const E=200000,G=E/2.6,Cw=(2*16*250**3+268*10**3)/12*284**2/4,J=(2*250*16**3+268*10**3)/3;
 const n=1000,k=E*Cw/(1000/n)**2,diag=2*k+G*J;
 let d=diag,y=1,values=[];
 for(let i=1;i<=n;i++){
  values.push([d,y]);const f=(i===n-1?2:1)*k/d;d=diag-k*f;y=1+y*f;
 }
 let u=0,u2;
 for(const [dd,yy] of values.reverse()){u2=u;u=(yy+k*u)/dd}
 const arm=E*Cw*(4*u-u2)/(2*1000/n);
 assert.ok(Math.abs(arm/a.torsional.arm-1)<1e-5);
 assert.ok(a.checks['Cortante · H3-8']>0);
 assert.equal(run({stability:true}).pick,null);
 assert.equal(run(opt).pick,'S');
 rows[1].force[3]=-.1;assert.equal(run(opt).pick,null);
});
test('3.3.1 · CHS H3-6 combina resultantes y conserva el signo del par',()=>{
 const {model,rows,run}=portal();
 Object.assign(model.sections[0],{shape:'CHS',width:.2,depth:.2,thickness:.005});
 rows[0].force=[0,3,4,-30,6,8];
 const a=run({stability:true}).actual,c=a.stability.capacity;
 assert.ok(Math.abs(a.checks['Interacción · H3-6']-(10/c.M3+(5/c.V2+30/a.torsional.Tc)**2))<1e-9);
 assert.equal(a.critical['Torsión · H3'].force[3],-30);
});
test('Inercias y área de familias comerciales, tubo redondeado y sección rectangular',()=>{
 for(const s of [...commercial,{shape:'RHS',depth:.15,width:.1,thickness:.005}]){
  const g=properties(s);assert.ok(g.S2>0&&g.S3>0&&g.r2>0);
 }
 const g=properties({shape:'RECT',depth:.2,width:.1});
 assert.ok(Math.abs(g.S3-100*200**2/6)<1e-7);
 assert.ok(Math.abs(g.S2-200*100**2/6)<1e-7);
});
test('Z selecciona el área menor con el momento resistente real y excluye servicio',()=>{
 const {run}=fixture(),x=run();
 assert.equal(x.pick,'EC-Z-9');assert.equal(x.actual.governing.combination,'R');
 assert.equal(x.actual.governing.station,0);assert.ok(x.actual.governing.ratio>1);
 assert.equal(run({target:.3}).pick,null);
});
test('Frío conserva cortes simultáneos, capacidad por signo y control local de flexión y cortante',()=>{
 const {rows,run,cards}=fixture();
 rows[0].force=[-30,0,0,0,0,0];rows[1].force=[0,6,0,0,0,-4];
 const x=run({cards});assert.equal(x.pick,'S');assert.equal(x.actual.governing.ratio,.8);
 assert.equal(x.actual.governing.station,1);
 rows[1].force=[0,8,0,0,0,8];
 assert.equal(run({cards}).pick,null);
 rows[1].force=[60,0,0,0,0,5];assert.equal(run({cards}).pick,null);
});
test('La torsión requiere capacidad explícita y la ficha debe corresponder a las entradas',()=>{
 const {rows,run,item,cards}=fixture();rows[0].force[3]=1;
 assert.equal(run().pick,null);assert.equal(run({cards}).pick,null);
 item.T=10;assert.equal(run({cards}).pick,'S');
 item.length=2;assert.throws(()=>run({cards}),/incompatible/);
 cards.sourceHash='otro';assert.throws(()=>run({cards}),/revisión/);
});
test('Rechaza revisiones, unidades, estaciones, K y combinaciones ambiguas',()=>{
 const {report,run,rows}=fixture();
 assert.throws(()=>run({k:0}),/objetivo/);
 report.sourceHash='old';assert.throws(()=>run(),/incompatible/);report.sourceHash='revision';
 report.staticResults.units='N';assert.throws(()=>run(),/unidades/);report.staticResults.units='kN_m_C';
 rows[1].station=.9;assert.throws(()=>run(),/incompletos/);rows[1].station=1;
 report.staticResults.combinations.push(report.staticResults.combinations[0]);assert.throws(()=>run(),/ambigua/);
});
test('Compresión reduce la capacidad con la longitud efectiva y activa H1 en sección circular',()=>{
 const {rows,run}=fixture('ROUND');rows[0].force=[-1,0,0,0,0,.001];
 const a=run(),b=run({k:2});
 assert.ok(a.actual.gross.Pc>b.actual.gross.Pc);assert.ok(b.actual.checks['Axial y flexión · H1']>a.actual.checks['Axial y flexión · H1']);
});

test('DSM de C y Z limita resistencia por pandeo local y distorsional sin inventar cargas críticas',()=>{
 const {item,run,cards}=fixture();
 const b={My:10,Mne:8,Mcrl:8,Mcrd:2.5};
 item.dsm={unperforated:true,Pne:40,Pcrl:40,Pcrd:1000,M2p:b,M2n:b,M3p:b,M3n:b};
 item.Pc=null;item.M3p=null;
 const {actual,pick}=run({cards});
 assert.ok(Math.abs(actual.card.Pc-.85*.85*40)<1e-8);
 assert.ok(Math.abs(actual.card.M3p-.9*(1-.22*.5)*.5*10)<1e-8);
 assert.equal(pick,null);
 b.Mcrd=null;assert.throws(()=>run({cards}),/DSM/);
});
