'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {build}=require('../foundation-view');
const {detailFooting}=require('../connectors/safe/detailing');
const {designPedestal}=require('../connectors/safe/pedestal');
const {reinforce}=require('../connectors/safe/design');
const {chooseThickness}=require('../connectors/safe/transfer');
const near=(x,y)=>assert(Math.abs(x-y)<1e-8,x+' frente a '+y);
const pedestal={width:.65,depth:.75,height:.6};
const fixture={base:'BASE2',x:5,y:-2,z:3,columns:['CONTROL'],detail:{member:'CONTROL',pedestal,
 plate:{depth:.50,width:.40,thickness:.028},anchors:[{x:-165,y:150,diameter:19.05,embedment:190.5}]}};
test('Cimentación 3D · BP1 sobre la cota del pedestal, profundidad en X y ancho en Y',()=>{
 const s=build(fixture);
 assert.equal(s.member,'CONTROL');
 const [ped,plate]=s.boxes;
 near(ped.corners[0].x,4.625);near(ped.corners[0].y,-2.325);
 near(ped.corners[0].z,2.4);near(plate.corners[0].z,3);
 near(plate.corners[6].x,5.25);near(plate.corners[6].y,-1.8);near(plate.corners[6].z,3.028);
 const [bolt]=s.bars;
 near(bolt.points[0].x,4.835);near(bolt.points[0].y,-1.85);near(bolt.points[0].z,2.8095);
 near(bolt.diameter,.01905);
 assert.equal(build({base:'A'}),null);
});
test('Cimentación 3D · cuatro capas, dobleces y estribos desde la junta en milímetros',()=>{
 const side=2.25,thickness=.55;
 const f={side,thickness,pedestal:{...pedestal,depth:.65},assumed:true};
 const s={...f,base:'BASE2',aggregate:19,cover:80,fc:27.57,fy:413.68,
  demands:[{id:'U1',top:[10,5,-80,15,25,0],base:[10,5,-86,12,31,0]}],
  X:reinforce(side,thickness,462,10,1),Y:reinforce(side,thickness,446,10,1)};
 const detail=detailFooting(s),cage=designPedestal(s,detail),design={...s,detail,cage};
 const support={...fixture,detail:null,footing:f};
 const m=build(support,design);
 assert.equal(m.boxes.length,2);
 assert(m.auxiliary&&m.mesh);
 assert(!m.bars.some(r=>r.kind==='anchor'));
 for(const layer of detail.layers){
  const rods=m.bars.filter(b=>b.kind===layer.axis&&b.face===layer.face);
  assert.equal(rods.length,layer.positions.length);
  const a=rods[0].points[0];
  near(a.z,1.85+layer.z/1000);
  near(layer.axis==='X'?a.y+2:a.x-5,layer.positions[0]/1000-side/2);
 }
 const vertical=m.bars.filter(r=>r.kind==='vertical');
 assert.equal(vertical.length,cage.count);
 near(vertical[0].points.at(-1).z,m.bottom+cage.hook.z/1000);
 const ties=m.bars.filter(r=>r.kind==='tie');
 assert.equal(ties.length,cage.ties.schedule.length);
 near(ties[0].points[0].z,2.4+cage.ties.schedule[0].z/1000);
 delete cage.ties.schedule;
 assert(build(support,design).partial);
 assert(!build(support,design).bars.some(b=>b.kind==='tie'));
 assert(!build(support,{...design,base:'OTRO'}).mesh);
 assert(!build(support,{...design,side:4}).mesh);
});
test('La vista previa corresponde a la alternativa elegida y no altera el plan nativo',()=>{
 const input={supports:[{base:'A',x:0,y:0,z:0}],combinations:[
  {id:'S',purpose:'service',supports:[{node:'A',action:[0,0,-20,0,0,0]}]},
  {id:'U',purpose:'strength',terms:[],supports:[{node:'A',action:[2,3,-80,4,5,0]}]}
 ]};
 const soil={fallback:{width:.65,depth:.65,height:.6},settlementLimit:5,allowable:150,modulus:20000,gamma:24,source:'Ensayo',design:{weightFactor:1}};
 const {layout,...plan}=chooseThickness(input,soil,30,true);
 assert.deepEqual(plan,chooseThickness(input,soil));
 assert.equal(layout[0].detail.layers.length,4);
 assert.equal(layout[0].cage.legs.length,plan.optimization.selected.rows[0].count);
 near(layout[0].thickness,plan.optimization.selected.cm/100);
 assert(build(plan.supports[0],layout[0]).mesh);
});

test('Planta · una diagonal sobre la zapata no impide escoger la columna del apoyo',()=>{
 const {pick}=require('../viewer-results');
 const diagonal=[{id:'CUBIERTA',a:[0,0],b:[80,80]}];
 const area={id:'P0BLML',points:[[0,0],[30,0],[30,30],[0,30]],foundation:true};
 assert.equal(pick([15,15],diagonal,[area]),'P0BLML');
 assert.equal(pick([55,55],diagonal,[area]),'CUBIERTA');
 assert.equal(pick([15,15],diagonal,[{...area,foundation:false}]),'CUBIERTA');
});
