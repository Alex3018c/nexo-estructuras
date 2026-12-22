'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {settings,development,splice,detail}=require('../connectors/etabs/rc-detail');

test('Detalle · anclaje, recubrimiento, barra superior y traslape B',()=>{
 const top=development(16,160,392,50,420,28),bot=development(16,160,58,50,420,28);
 assert.equal(top.hook,240);assert.equal(top.radius,56);assert.equal(top.tail,192);
 assert.equal(top.lap,790);assert.equal(bot.lap,605);
 assert.ok(development(16,26,392,50,420,28).ld>top.ld);
 assert.throws(()=>settings({stock:0}));assert.throws(()=>settings({hinges:[1]}));
 assert.throws(()=>settings({hinges:[NaN]},'A'));
});
test('Detalle · alternancia, longitud disponible y bloqueo de rótulas',()=>{
 const line={n:5,dia:12,left:{cut:400},right:{cut:400},dev:{lap:500}};
 const run=(stock,hinges=[])=>splice(line,7000,450,stock,hinges);
 assert.equal(run(12000)[0].pieces[0],7800);
 const g=run(6000);
 assert.deepEqual(g.map(x=>x.count),[2,2,1]);
 for(const [i,x] of g.entries()){
  assert.ok(x.start>=900&&x.end<=6100&&x.pieces.every(l=>l<=6000));
  assert.equal(x.pieces[0]+x.pieces[1],8300);
  if(i)assert.ok(x.start-g[i-1].end>360);
 }
 assert.equal(run(6000,[3500]),null);
 line.n=1;assert.equal(run(6000),null);
});
function trial(stock=12,hinges=[],width=400){
 const b={id:'V',start:'I',end:'J',length:4.6+width/1000};
 const plan={nodes:[{id:'I',x:0,y:0},{id:'J',x:b.length,y:0}],rcBeams:{bars:[b],fy:420,cover:40,tie:10}};
 const selection={dia:16,n:2,clear:168};
 const v={available:true,span:4.6,offsets:[width/2000,width/2000],d:392,
  torsion:{alRequired:0,perHorizontal:0},end:{spacing:95},middle:{spacing:195},withinSpacingAndStrength:true};
 return detail(plan,b,{w:300,h:450,fc:28},{top:{selection},bottom:{selection}},v,{aggregate:19,sizes:[12,16]},{stock,hinges});
}
test('Detalle · cortes de eje, anclajes escalonados, estribos y avisos',()=>{
 const d=trial(),[a,b]=d.lines;
 assert.equal(d.readyForFabrication,false);
 assert.equal(a.left.type,'gancho');assert.equal(a.left.ok,true);
 assert.ok(a.left.reach-b.left.reach>40);
 assert.equal(d.stations[0],50);assert.equal(d.stations.at(-1),4550);
 assert.equal(d.closures[0],'izquierda');assert.equal(d.closures[1],'derecha');
 assert.ok(trial(12,[],250).lines.some(l=>l.left.ok===false));
 const short=trial(4);assert.ok(short.lines.every(l=>l.groups.length===2));
 assert.ok(short.stations.slice(1).every((x,i)=>x-short.stations[i]<=95));
 assert.equal(trial(4,[2.3]).lines[0].groups,null);
 assert.throws(()=>trial(12,[6]),/Rótula/);
});
