'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {plane,planesAt,project,chord}=require('../connectors/etabs/rc-plane');
const {section}=require('../connectors/etabs/rc-curvature');
const {settings}=require('../connectors/etabs/rc-detail');
const {verify}=require('../connectors/etabs/rc-hinges');
test('Pórtico oblicuo independiente del sentido de digitalización',()=>{
 const a={id:'a',x:0,y:0},b={id:'b',x:4,y:3},c={id:'c',x:-4,y:-3},d={id:'d',x:4,y:-3};
 const t=plane(a,b);
 assert.equal(t.key,plane(b,a).key);
 assert.equal(chord(400,400,t),500);
 const p=project([0,8,6,0,-3,-4],t);
 assert.ok(Math.abs(p.normal)+Math.abs(p.transverse)<1e-10);
 assert.equal(p.v,10);assert.equal(p.m,-5);
 const groups=planesAt({nodes:[a,b,c,d]},a,[b,c,d].map(x=>({start:'a',end:x.id})));
 assert.equal(groups.length,2);
 assert.deepEqual(groups[0].beams.map(x=>x.sign),[1,-1]);
});
test('Chapa paralela a tracción y transferencia en inversión',()=>{
 const panel={id:'P',nodes:['a','b','c','d'],area:16,section:'D',spanAxis:'X'};
 const plan={nodes:[{id:'a',x:0,y:0},{id:'b',x:4,y:0}],materials:[{type:'steel',id:'S',E:2e8}],
 rcBeams:{fy:420,Es:200000,sections:[{id:'B',fc:28,material:'H'}]},floorSystem:{panels:[panel],
 sections:[{id:'D',type:'filled_deck',material:'H',deckMaterial:'S',parameters:{topping:.06,ribDepth:.05}}]}};
 const deck={width:200,top:251,center:25,area:800,depth:85,fy:230,expected:280,bond:60,transfer:400};
 const run=()=>section(plan,{start:'a',end:'b',id:'AB',length:4,section:'B'},
 {w:300,h:450,lines:[{dia:20,positions:[[0,50],[0,400]]}]},{deck});
 const r=run();
 assert.ok(r.composite.sheet>0&&r.composite.sheet<=44.80001);
 assert.ok(r.faces.every(f=>f.probable.points.every(p=>p.sheetForce>=0&&Math.abs(p.residual)<1e-5)));
 deck.bond=1;assert.throws(run,/Transferencia insuficiente/);
 panel.spanAxis='Y';assert.equal(run().composite.sheet,0);
 deck.transfer=1;assert.throws(run,/Transferencia insuficiente/);
 delete deck.area;assert.throws(run,/incompletos/);
});
test('Rótula desplazada sin reserva de resistencia en cara',()=>{
 assert.throws(()=>settings({shiftI:.2}),/viga/);
 assert.throws(()=>settings({shiftJ:-1},'A'),/viga/);
 const d={stations:Array.from({length:40},(_,i)=>50+100*i),tight:100,h:400,span:4000,lines:[{groups:[]}]};
 const v={offsets:[.2,.25],withinSpacingAndStrength:true,probable:{vu:100,moments:[150,120]}};
 const r=verify(d,v,[.25,0]);
 assert.deepEqual(r.ends[0].axis,[195,165]);assert.equal(r.ends[0].confined,true);
 assert.equal(r.ends[1].ok,true);assert.equal(r.ok,false);
 d.lines[0].groups.push({start:900,end:1200});
 d.stations.splice(8,1);
 const e=verify(d,v,[.25,0]).ends[0];
 assert.ok(!e.lapsClear&&!e.confined);
});