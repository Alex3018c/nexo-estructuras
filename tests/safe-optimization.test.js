'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {rank,differential,quantities}=require('../connectors/safe/optimization');
const {sizeFootings}=require('../connectors/safe/footings');
const {designPedestal}=require('../connectors/safe/pedestal');
const {detailFooting}=require('../connectors/safe/detailing');
const {reinforce}=require('../connectors/safe/design');
test('No intercambia mayor consumo de un material por ahorro del otro',()=>{
 const base={cm:55,concrete:10,steel:1000},chosen={cm:46,concrete:8,steel:850};
 assert.equal(rank([base,{cm:45,concrete:6,steel:1001},{cm:44,concrete:10.1,steel:500},
  {cm:48,concrete:9,steel:820},chosen],base),chosen);
});
test('NEC-SE-GC tabla 7 compara centros simultáneos, rechaza faltantes y verifica el límite',()=>{
 const input={soil:{design:{}},supports:[{base:'A',x:0,y:0},{base:'B',x:3,y:4}],
  combinations:['S1','S2'].map(id=>({id,purpose:'service'}))};
 const rows=[{base:'A',id:'S1',center:1},{base:'B',id:'S1',center:6},
  {base:'A',id:'S2',center:20},{base:'B',id:'S2',center:19}];
 assert.equal(differential(input,rows).worst.ratio,1);
 rows[0].center=.9;
 assert(!differential(input,rows).ok);
 input.soil.design.divisor=500;
 assert(differential(input,rows).ok);
 assert.throws(()=>differential(input,rows.slice(1)),/centro/);
 input.soil.design.divisor=20;
 assert.throws(()=>differential(input,rows),/Categoría/);
});
test('NEC-SE-GC 7.2.1 · límite bruto sin relajar el admisible del estudio',()=>{
 function run(bearing){
  const input={supports:[{base:'A',x:0,y:0,z:0}],combinations:['service','strength'].map(purpose=>({
   id:purpose,purpose,terms:[],supports:[{node:'A',action:[0,0,-60,0,0,0]}]}))};
  return sizeFootings(input,{allowable:120,modulus:20000,thickness:.5,gamma:24,settlementLimit:6,
   source:'Prueba',fallback:{width:.65,depth:.65,height:.6},design:{weightFactor:1,bearing}}).soil.allowable;
 }
 assert.equal(run({ultimate:240,removed:10}),90);
 assert.equal(run({ultimate:360,removed:20}),120);
 assert.equal(run(undefined),120);
 assert.throws(()=>run({ultimate:300,removed:null}),/retirado/);
});
test('46 cm · desarrollo recto completo, estribos y metrado de las cuatro capas',()=>{
 const s={straight:true,side:2.25,thickness:.46,pedestal:{depth:.65,width:.65,height:.6},
  cover:80,fc:27.57,fy:413.68,aggregate:19,demands:[{id:'U',top:[2,3,-80,4,5,0],base:[2,3,-86,2.2,6.2,0]}],
  X:reinforce(2.25,.46,372,5,5),Y:reinforce(2.25,.46,356,5,5)};
 const detail=detailFooting(s),c=designPedestal(s,detail);
 assert(c.feasible&&!c.ok);
 const {checkMaterials}=require('../connectors/safe/optimization');
 assert(checkMaterials(s,detail,c));
 assert(!checkMaterials({...s,fc:20},detail,c));
 assert(!checkMaterials(s,detail,{...c,ties:{schedule:[{diameter:8}]}}));
 assert.deepEqual([c.count,c.diameter,c.hook.cut,c.hook.straight,c.hook.ldc,c.hook.ldh],[28,14,930,380,265,375]);
 assert.deepEqual(c.ties.schedule.map(v=>v.diameter),[10,10,10,14,14]);
 const q=quantities(s,detail,c);
 assert(Math.abs(q.mats-40*2.09*7850*Math.PI*.008**2)<1e-6);
 assert.equal(q.concrete,2.25**2*.46+.65**2*.6);
 for(const l of detail.layers){
  assert(l.minStep>=100&&l.maxStep<=250);
  for(const pos of l.positions)for(const v of c.legs)
   assert(Math.abs(pos-1125-(l.axis==='X'?v.y:v.x))-15>=detail.clearMin);
 }
 assert(!designPedestal({...s,thickness:.4},detail).feasible);
});

test('SAFE · reserva tiempo para los nueve perímetros solo en la malla que los calcula',async t=>{
 const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
 const {transferSafe}=require('../connectors/safe/transfer');
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'nexo-safe-plazo-'));
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 for(const [checkPerimeters,minutes] of [[false,15],[true,45]]){
  let timeout;
  const execute=async(exe,args,options)=>{timeout=options.timeout;throw Error('Fin simulado')};
  await assert.rejects(transferSafe({root,execute},{},{soil:{checkPerimeters}}),/Fin simulado/);
  assert.equal(timeout,minutes*60000);
 }
});
