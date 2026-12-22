'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {section,block}=require('../connectors/safe/interaction');
const {designPedestal}=require('../connectors/safe/pedestal');
const {detailFooting}=require('../connectors/safe/detailing');
const {reinforce}=require('../connectors/safe/design');
const {chooseThickness}=require('../connectors/safe/transfer');
const p={width:.65,depth:.65,height:.6},fc=27.57,fy=413.68;
const near=(a,b,tol=1e-6)=>assert(Math.abs(a-b)<tol,a+' frente a '+b);
test('Whitney · recorte diagonal y momento uniaxial de sección rectangular por equilibrio directo',()=>{
 const b=block([{x:-1,y:-1},{x:1,y:-1},{x:1,y:1},{x:-1,y:1}],1,1,0);
 near(b.area,2);near(b.x,2/3);near(b.y,2/3);
 const bars=[-250,250].flatMap(x=>[-200,200].map(y=>({x,y,diameter:16})));
 const sec=section({pedestal:{depth:.65,width:.55},fc,fy},bars);
 // c=200, a=170. Compresión elástica a 375 MPa y tracción en fluencia.
 const A=2*Math.PI*8**2,C=.85*fc*550*170;
 const N=.65*(C+(375-fy-.85*fc)*A)/1000;
 const M=.65*(C*(325-85)+A*(375+fy-.85*fc)*250)/1e6;
 near(sec.check(N,0,M).bending,1,.0001);
 near(sec.check(N,0,-M).bending,1,.0001);
 assert(!sec.check(N,M,M).ok);
 assert(!sec.check(sec.maxP+1,0,0).ok);
 assert(!sec.check(sec.minP-1,0,0).ok);
 assert.throws(()=>sec.check(N,NaN,0));
});
test('BP8R E · P0BR y P1BR conservan la reserva al replantear la parrilla de 60 cm',()=>{
 for(const side of [2.85,2.80]){
  const s=make(.60,side);
  s.pedestal={width:1,depth:1,height:1};
  s.anchors=[];
  for(const i of [-1,1])for(const j of [-1,1])for(const [x,y] of [[375,275],[275,375]])
   s.anchors.push({x:x*i,y:y*j,diameter:31.75,embedment:300,headDiameter:44,headThickness:20,reserve:8});
  const d=detailFooting(s),c=designPedestal(s,d);
  assert.ok(c.ok&&d.ok);
  assert.equal(c.count,40);
  assert.equal(c.diameter,18);
  assert.equal(c.ties.reserve,8);
  // Rama a 212,5 del centro, cabeza de 44 y estribo de 13.
  const nominal=275-212.5-44/2-13/2;
  near(c.ties.clearance,nominal-2-6);
  near(c.bolts.minimum,4*19/3);
  near(c.bolts.closest.clear,side===2.85?30.35416354:28.89698079);
  assert.ok(c.bolts.closest.clear>c.ties.clearance);
  near(c.ties.clearance-c.bolts.minimum,2/3);
  for(const layer of d.layers){
   assert.equal(layer.positions.length,16);
   assert.ok(layer.minStep>=100&&layer.maxStep<=layer.maxAllowed);
  }
 }
});
function make(h=.55,side=2.25){
 const demands=[{id:'U1',top:[10,5,-80,15,25,0],base:[10,5,-86,12,31,0]}];
 return {side,thickness:h,aggregate:19,cover:80,fc,fy,pedestal:p,demands,
  anchors:[-150,150].flatMap(x=>[-150,150].map(y=>({x,y,diameter:19.05,embedment:190.5}))),
  X:reinforce(side,h,h*1000-88,10,1),Y:reinforce(side,h,h*1000-104,10,1)};
}
test('Pedestal continuo · comprueba las dos secciones, las dos parrillas y el confinamiento de cabeza',()=>{
 const s=make(),detail=detailFooting(s),c=designPedestal(s,detail);
 assert(c.ok);assert.equal(c.count,24);assert(c.provided>=4225);
 assert.deepEqual([c.hook.straight,c.hook.ldc],[348,303]);
 assert(c.hook.available>=c.hook.ldh&&c.bendClear>=detail.clearMin);
 assert.equal(c.ties.diameter,13);assert(c.ties.pitch<=150);
 assert.equal(c.ties.levels.filter(z=>z>=475).length,2);
 assert(c.ties.clearance>=detail.clearMin);
 assert.equal(c.interaction.checks.length,2);
 for(const l of detail.layers.filter(l=>l.face==='top')){
  for(const v of l.positions)for(const bar of c.legs)
   assert(Math.abs(v-s.side*500-(l.axis==='X'?bar.y:bar.x))>=16+detail.clearMin);
  assert(l.minStep>=100&&l.maxStep<=250);
 }
 const thin=make(.45,2.3);
 assert(!designPedestal(thin,detailFooting(thin)).ok);
 s.demands[0].base[4]=1e5;
 assert(!designPedestal(s,detailFooting(s)).feasible);
});
test('El cortante reduce el paso y la falta de acciones o pernos no produce aprobación',()=>{
 const s=make(),check=()=>designPedestal(s,detailFooting(s));
 const low=check();
 s.demands[0].top[0]=350;
 const high=check();
 assert(high.ties.ok&&high.ties.pitch<low.ties.pitch&&high.ties.capacity>=355);
 delete s.anchors;
 assert(!check().ok);
 s.demands=[];
 assert(!check().feasible);
});
test('El predimensionado amplía un pedestal auxiliar estrecho, conserva el original y recalcula peso y momentos',()=>{
 const fallback={width:.30,depth:.30,height:.6};
 const input={supports:[{base:'A',x:0,y:0,z:0}],combinations:[
  {id:'S',purpose:'service',supports:[{node:'A',action:[0,0,-20,0,0,0]}]},
  {id:'U',purpose:'strength',terms:[],supports:[{node:'A',action:[2,3,-80,4,5,0]}]}
 ]};
 const soil={fallback,settlementLimit:5,allowable:150,modulus:20000,gamma:24,source:'Ensayo',design:{weightFactor:1}};
 const t=chooseThickness(input,soil),f=t.supports[0].footing;
 assert(f.pedestal.width>.30);
 assert.equal(fallback.width,.30);
 const r=t.combinations[1].supports[0];
 near(r.action[2],-80-24*f.pedestal.width*f.pedestal.depth*.6);
 near(r.action[3],4-3*(.6+f.thickness));
 near(r.action[4],5+2*(.6+f.thickness));
});

test('Dos columnas · el pedestal grande admite esperas con gancho y el de control conserva esperas rectas',()=>{
 const supports=[1.65,.65].map((width,i)=>{
  const r=i?150:525;
  return {base:'B'+i,x:5*i,y:0,z:0,detail:{pedestal:{width,depth:width,height:i ? .60 : 1.25},
   anchors:[-r,r].flatMap(x=>[-r,r].map(y=>({x,y,diameter:19.05,embedment:190.5})))}};
 });
 const actions=[
  [[12,-7,-35,21,36,0],[-4,3,-18,-9,-12,0]],
  [[-42,20,-100,-60,-126,0],[0,0,0,0,0,0]],
  [[-4.5,1.5,-42.5,-4.5,-13.5,0],[-2,1.5,-9,-4.5,-6,0]],
  [[13.8,-7.6,-18,22.8,41.4,0],[-3.2,2.4,-14.4,-7.2,-9.6,0]]
 ];
 const combinations=actions.map((pair,i)=>({id:'C'+i,purpose:i<2?'strength':'service',terms:[],
  supports:pair.map((action,k)=>({node:'B'+k,action}))}));
 const soil={source:'Ficticio',settlementLimit:1.4,allowable:150,modulus:20000,gamma:24,design:{weightFactor:1,aggregate:19}};
 const trial=chooseThickness({supports,combinations},soil,30,true);
 assert.equal(trial.soil.thickness,.70);
 assert.deepEqual(trial.layout.map(l=>l.cage.legs[0].diameter),[22,14]);
 assert.deepEqual(trial.layout.map(l=>l.cage.hook.angle),[90,0]);
 assert(trial.layout.every(l=>!l.review));
});
