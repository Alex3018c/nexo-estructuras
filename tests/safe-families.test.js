'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {alternative,cutting,catalog,recheck}=require('../connectors/safe/families');
const {designPedestal}=require('../connectors/safe/pedestal');
const {detailFooting}=require('../connectors/safe/detailing');
const {quantities}=require('../connectors/safe/optimization');
function sample(side,bars){
 const axis={bars,diameter:16,minimum:1096.5,spacing:(1000*side-176)/(bars-1)};
 const d={side,cover:80,aggregate:19,fc:27.57,fy:413.68,thickness:.6,
  X:{...axis,depth:512},Y:{...axis,depth:496},pedestal:{width:.95,depth:.95,height:.95},
  anchors:[-305,305].flatMap(x=>[-305,305].map(y=>({x,y,diameter:31.75,embedment:300,headDiameter:44,headThickness:20,reserve:8}))),
  demands:[{id:'U1',top:[3,1,-31,2,6,0],base:[3,1,-60,3,8,0]}]};
 d.detail=detailFooting(d);
 d.cage=designPedestal(d,d.detail);
 d.materials=quantities(d,d.detail,d.cage);
 d.steelComparison=d.detail.layers.map(l=>({axis:l.axis,face:l.face,provided:l.provided/side,required:1080,ok:true}));
 return d;
}
test('Familias · jaula común con menos acero sin cambiar la geometría o los esfuerzos',()=>{
 const a=sample(2.80,16),b=sample(2.55,14),copy=structuredClone(a);
 const result=alternative(a,b.cage);
 assert.deepEqual(a,copy);
 assert.equal(result.cage.count,32);
 assert.equal(result.cage.diameter,20);
 assert.equal(result.materials.concrete,a.materials.concrete);
 assert.ok(result.materials.steel<a.materials.steel);
 assert.deepEqual(result.demands,a.demands);
 assert.deepEqual(result.cage.legs,b.cage.legs);
 assert.ok(result.cage.ties.ok&&result.cage.bolts.ok&&result.cage.gridClear>=result.detail.clearMin);
 assert.equal(alternative(b,a.cage),null);
});
test('Familias · rechaza interferencias, desarrollo o acero insuficiente y esfuerzos fuera de rango',()=>{
 const a=sample(2.8,16),b=sample(2.55,14);
 for(const change of [
  d=>d.anchors[0].headDiameter=300,
  d=>d.steelComparison[0].required=3000,
  d=>d.demands[0].base[3]=1e6
 ]){
  const row=structuredClone(a);change(row);
  assert.equal(alternative(row,b.cage),null);
 }
 a.detail.layers[0].ends[0].available=1;
 assert.equal(recheck(a,a.detail,a.cage),false);
});
test('Familias · las placas con distinta posición de anclaje no comparten marca',()=>{
 const s={base:'A',section:{shape:'I'},plate:{anchorGrade:'grado'},r4:{control:{},family:'BP4R',
  anchors:[{x:305}],safe:{design:sample(2.8,16)}}};
 const b=structuredClone(s);b.base='B';
 assert.equal(catalog([s,b]).counts.B,1);
 b.r4.anchors[0].x++;
 assert.equal(catalog([s,b]).counts.B,2);
 assert.equal(catalog([s,b]).counts.J,1);
});
test('Familias · corte conjunto conserva cada pieza y separa diámetros y grados',()=>{
 const sample=(cut,fy)=>({r4:{safe:{design:{fy,detail:{layers:[{diameter:16,cut,bars:2}]},cage:{diameter:20,hook:{cut:1000},count:1}}}}});
 const rows=cutting([sample(7000,420),sample(4900,420),sample(4900,400)]);
 assert.equal(rows.length,4);
 const r=rows.find(x=>x.diameter===16&&x.fy===420);
 assert.equal(r.separate,3);assert.equal(r.bars,2);assert.equal(r.offcut,200);
 assert.deepEqual(r.patterns,[{cuts:[7000,4900],count:2,free:100}]);
 assert.throws(()=>cutting([sample(13000,420)]),/suministro/);
});