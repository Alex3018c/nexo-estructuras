'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {starters,checkBolts}=require('../connectors/safe/starters');
const {detailFooting}=require('../connectors/safe/detailing');
const {reinforce}=require('../connectors/safe/design');
const anchors=[150,-150].flatMap(x=>[150,-150].map(y=>({x,y,diameter:19.05,embedment:190.5})));
function sample(h=350,height=.6,bolts=anchors){
 const s={side:2.4,thickness:h/1000,cover:80,fc:27.57,fy:413.68,anchors:bolts,
  pedestal:{width:.65,depth:.65,height},X:reinforce(2.4,h/1000,h-88,10,5),Y:reinforce(2.4,h/1000,h-104,10,5)};
 return starters(s,detailFooting(s));
}
test('Interfaz mínima, doblez y empalme de cada espera con su vertical',()=>{
 const c=sample(),g=c.hook;
 assert.equal(c.count,20);
 assert.equal(c.minimum,2112.5);
 assert(c.provided>=c.minimum);
 assert.deepEqual([g.inside,g.tail,g.z,g.ldh,g.available,g.straight,g.ldc],[72,144,144,150,212,164,227]);
 assert.deepEqual(c.lap,{tension:358,compression:353,required:358,available:550,ok:true});
 for(let i=0;i<c.legs.length;i+=2){
  const a=c.legs[i],b=c.legs[i+1];
  assert.equal(Math.hypot(a.x-b.x,a.y-b.y),12);
  assert.equal(a.end-b.start,c.lap.required);
 }
 assert.equal(c.bolts.pairs.length,160);
 assert(c.bolts.ok);
 assert.equal(c.ok,false);
 assert.match(c.warnings.join(' '),/compresión/);
 assert(sample(450).ok);
 assert.equal(sample(450,.3).lap.ok,false);
 assert.equal(sample(450,.6,null).ok,false);
 assert.match(sample(270).warnings.join(' '),/sin desarrollo/);
});
test('La proyección de un perno solo choca si alcanza la barra en altura',()=>{
 const bar={id:'E1',x:150,y:150,start:-100,end:350,diameter:12};
 const check=end=>checkBolts(anchors,[{...bar,end}],600,26);
 assert(check(350).ok);
 assert(!check(400).ok);
 assert(!check(400).closest.collision);
 assert(check(410).closest.collision);
 assert(!checkBolts(anchors.slice(1),[bar],600,26).verified);
 assert(!checkBolts(anchors.map(a=>({...a,embedment:700})),[bar],600,26).verified);
});
