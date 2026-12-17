'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {detailFooting,development,aggregateSize}=require('../connectors/safe/detailing');
const {reinforce}=require('../connectors/safe/design');
function footing(side=2.05,thickness=.3,width=.65,depth=.65){
 const design={side,thickness,cover:80,fc:27.57,fy:413.68,pedestal:{width,depth}};
 for(const axis of ['X','Y'])design[axis]=reinforce(side,thickness,thickness*1000-(axis==='X'?88:104),12,15);
 return design;
}
test('Desarrollo métrico a fy completo · límite de confinamiento, mínimo, área y posición de colado',()=>{
 const data={fy:413.68,fc:27.57,diameter:16,cb:88,z:300};
 const r=development(data);
 assert.equal(r.confinement,2.5);
 assert.equal(r.required,367);
 assert.equal(development({...data,z:301}).required,477);
 assert.equal(development({...data,fc:60}).required,300);
 assert.equal(development({...data,cb:20}).required,734);
 assert.throws(()=>development({...data,diameter:25}),/alcance/);
 assert.throws(()=>aggregateSize(0),/árido/);
 assert.throws(()=>aggregateSize(NaN),/árido/);
});
test('Dos columnas y galpón · barras continuas con recubrimiento en cada extremo y capas alineadas',()=>{
 for(const [side,h,count,available,gap] of [[4.95,.35,21,2070,126],[2.4,.35,10,795,126],[2.5,.30,11,845,76],[2.05,.30,9,620,76]]){
  const r=detailFooting(footing(side,h));
  assert.ok(r.ok);assert.equal(r.gap,gap);assert.equal(r.layers.length,4);
  for(const l of r.layers){
   assert.equal(l.bars,count);
   assert.equal(l.positions[0],88);
   assert.equal(l.positions.at(-1),side*1000-88);
   assert.ok(l.maxStep-l.minStep<=1);
   assert.equal(l.cut,side*1000-160);
   assert.equal(l.clear,l.minStep-16);
   assert.ok(l.ends.every(e=>e.ok&&Math.abs(e.available-available)<1e-8));
   assert.ok(l.areaOK&&l.anchored&&l.ok);
  }
  for(const k of ['X','Y']){
   const [b,t]=r.layers.filter(l=>l.axis===k);
   assert.deepEqual(b.positions,t.positions);
   assert.equal(t.z+b.z,h*1000);
  }
 }
});
test('Pedestal rectangular · diferencia X e Y, sin acreditar ganchos ante una longitud insuficiente',()=>{
 const s=footing(2,.35,.6,1.2),r=detailFooting(s);
 assert.equal(r.ok,false);
 for(const l of r.layers){
  assert.equal(l.anchored,l.axis==='Y');
  assert.equal(l.ends[0].available,l.axis==='Y'?620:320);
 }
 assert.match(r.warnings.join(' '),/47 mm de anclaje/);
 const tall=detailFooting(footing(2,.4,.65,1));
 assert.ok(tall.layers.find(l=>l.axis==='X'&&l.face==='bottom').ok);
 assert.equal(tall.layers.find(l=>l.axis==='X'&&l.face==='top').ld.psiT,1.3);
 assert.equal(tall.layers.find(l=>l.axis==='Y'&&l.face==='top').ld.psiT,1);
 assert.equal(tall.ok,false);
});
test('Falla con árido incompatible, recubrimiento escaso, colisión de parrillas o menor acero que el requerido',()=>{
 const s=footing();
 assert.equal(detailFooting({...s,aggregate:60}).ok,false);
 assert.equal(detailFooting({...s,cover:65}).ok,false);
 assert.equal(detailFooting({...s,thickness:.22}).ok,false);
 assert.equal(detailFooting({...s,X:{...s.X,minimum:5000}}).ok,false);
 assert.equal(detailFooting({...s,X:{...s.X,spacing:200}}).ok,false);
 assert.throws(()=>detailFooting({...s,pedestal:null}),/Geometría/);
});
