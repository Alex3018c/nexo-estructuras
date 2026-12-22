'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {settings,review,select}=require('../connectors/etabs/rc-slabs');
const {createStaticPlan}=require('../connectors/etabs/static-plan');
function setup(include=true){
 const m=JSON.parse(require('node:fs').readFileSync(require.resolve('../examples/losas-mixtas-0.20.estruct')));
 if(include)m.loadSetup.combinations.find(c=>c.id==='R2').terms.push({case:'U',factor:1.6});
 for(const s of m.floorSystem.sections){
  if(s.type==='solid_two_way')s.parameters.thickness=.14;
  if(s.type==='solid_one_way')s.parameters.thickness=.20;
 }
 const plan=createStaticPlan(m);
 const range=(min,max)=>({min:{value:min},max:{value:max}});
 const combinations=plan.static.combinations.map(c=>({case:c.id,shellPanels:[{panel:'P1',
  extrema:{M11:range(-5,10),M22:range(-7,9),M12:c.id==='R1'?range(-2,1):range(-1,1)}}]}));
 const job={report:{status:'passed',sourceHash:plan.sourceHash,staticResults:{combinations}}};
 return {m,plan,job,run:options=>review(m,plan,job,options).panels};
}
test('Espesores de macizas y exclusión del deck sin alterar el modelo',()=>{
 const {m,plan}=setup(),before=JSON.stringify(m);
 assert.deepEqual(review(m,plan).panels.map(p=>[p.id,p.proposed]),[['P1',140],['P2',200]]);
 assert.equal(JSON.stringify(m),before);
});
test('Franja de membrana. Peso propio, carga fuera de combinación y momentos externos',()=>{
 assert.match(setup(false).run()[1].reason,/cobertura.*U/);
 const {run}=setup(),p=run({external:'P2 Y INF 28.89 | P2 Y SUP 2'})[1];
 assert.ok(Math.abs(p.bars[0].internal-27.52)<1e-8);
 assert.equal(p.bars[0].mu,28.89);assert.equal(p.bars[2].mu,p.bars[0].internal);
 assert.ok(p.bars[1].provided>=360);
 assert.throws(()=>run({external:'P2 Y INF 10 | P2 Y INF 5'}));
 assert.throws(()=>run({external:'X Y SUP 8'}));
});
test('Flexión biaxial por metro. Cota con torsión dentro de la combinación y capas',()=>{
 const {run,plan}=setup(),p=run()[0];
 assert.deepEqual(p.bars.map(b=>b.mu),[12,11,7,9]);
 assert.ok(p.bars[1].d<p.bars[0].d);
 for(const b of p.bars){
  const t=b.provided*420;
  assert.ok(Math.abs(b.capacity-.9*t*(b.d-t/(2*.85*28*1000))/1e6)<1e-9);
  assert.ok(b.capacity>=b.mu&&b.provided>=252&&b.step<=280&&b.strain>=.005);
 }
 plan.floorSystem.panels[0].angle=90;
 assert.deepEqual(run()[0].bars.map(b=>b.mu),[11,12,9,7]);
});
test('No reutiliza resultados obsoletos ni propone armado imposible',()=>{
 const {run,job}=setup();
 assert.match(run({sizes:[10],spacing:400})[0].reason,/viable/);
 assert.throws(()=>settings({cover:15}));assert.throws(()=>settings({fy:500}));
 assert.equal(select(1000,120,28,settings(),0,240),undefined);
 job.report.sourceHash='otro';assert.throws(()=>run(),/incompatible/);
});
