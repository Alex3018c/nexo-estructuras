'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {curve,section}=require('../connectors/etabs/rc-curvature');
const {propose}=require('../connectors/etabs/rc-resize');
const beam={w:300,h:450,fc:28,fy:420,Es:200000,bars:[{area:800,z:50},{area:800,z:400}]};
test('Curvatura positiva y negativa simétricas. Equilibrio y solución analítica a εc = 0,003',()=>{
 const a=curve(beam,false),b=curve(beam,true);
 assert.ok(a.yield);assert.ok(a.points.every((p,i)=>Math.abs(p.m-b.points[i].m)<1e-8&&Math.abs(p.k-b.points[i].k)<1e-10));
 for(const r of a.points)assert.ok(Math.abs(r.residual)<1e-5);
 // Área de la parábola más meseta = 7c/9. Centroide a 17c/42.
 const {c,m}=a.points.at(-1),concrete=.85*28*300*c*7/9;
 const compression=800*200000*.003*(1-50/c);
 const e=.003*(1-50/c);
 const net=compression-800*.85*28*(1-(1-e/.002)**2);
 assert.ok(Math.abs(concrete+net-800*420)<.01);
 assert.ok(Math.abs(m-(concrete*(400-17*c/42)+net*350)/1e6)<1e-5);
 assert.ok(curve(beam,true,1.25).peak.m>a.peak.m);
 assert.throws(()=>curve({...beam,bars:[]},true));
});
test('Franja por borde, sin duplicar alma ni atribuir acero al deck. Barras laterales incluidas',()=>{
 const plan={rcBeams:{...beam,sections:[{id:'B',fc:28,material:'H'}]},floorSystem:{
  panels:[{id:'P',nodes:['a','b','c','d'],area:16,section:'A'},{id:'Q',nodes:['b','a','e','f'],area:16,section:'D'}],
  sections:[{id:'A',type:'solid_one_way',material:'H',parameters:{thickness:.12}},{id:'D',type:'filled_deck'}]}};
 const b={start:'a',end:'b',length:4,section:'B'},d={w:300,h:450,lines:[{dia:20,positions:[[0,50],[0,400],[0,225]]}]};
 const opts={width:300,top:400,bottom:200,center:25};
 const a=section(plan,b,d),s=section(plan,b,d,opts);
 assert.equal(a.notes.length,2);assert.equal(s.notes.length,1);assert.equal(s.flanges.length,1);
 assert.equal(s.bars.length,5);assert.equal(s.bars[3].area,120);
 assert.ok(s.faces[0].probable.peak.m>a.faces[0].probable.peak.m);
 assert.throws(()=>section(plan,b,d,{...opts,width:2100}));
 assert.throws(()=>section(plan,b,d,{width:300}));
});
test('Redimensionamiento acotado por familia. No altera el modelo analizado ni aprueba demanda antigua',()=>{
 const plan={sections:[{id:'C',width:.4,depth:.4}],elements:[{section:'C',type:'column'}]};
 const cols=[{id:'x',available:true,valid:false,section:'C',critical:{ratio:4}}];
 const run=opts=>propose(plan,cols,{stable:true},opts);
 assert.equal(run().changes[0].width,.5);
 assert.equal(run({limit:450}).changes[0].depth,.45);
 assert.equal(plan.sections[0].width,.4);
 assert.equal(run({limit:400}).pending.length,1);
 assert.equal(propose(plan,cols,{stable:false}).changes.length,0);
 assert.throws(()=>run({step:0}));
 plan.elements.push({section:'C',type:'beam'});assert.equal(run().changes.length,0);
});
test('Contraste de 42 barras de 25 mm con redondeo individual de CSI y rechazo de otra área',()=>{
 const {compare}=require('../connectors/etabs/rc-columns');
 const c={id:'C',available:true,g:{dia:25,n:42,nx:11,ny:12,as:42*Math.PI*25**2/4},checks:[{station:0,combo:'U',original:.2,ratio:.25}]};
 const data={version:'23',sourceHash:'h',code:'ACI 318-14',cages:{C:{dia:25,nx:11,ny:12}},rows:[
  {column:'C',frame:'NX_C',mode:1,station:0,combo:'NX_B_U',area:20617.799743652344,ratio:.2,av2:0,av3:0}]};
 const read=()=>compare(data,{sourceHash:'h'},{etabsFileVersion:'23',elementMap:{C:'NX_C'}},[c]);
 assert.equal(read().rows,1);
 data.rows[0].area+=.1;assert.throws(read,/incompatible/);
});
