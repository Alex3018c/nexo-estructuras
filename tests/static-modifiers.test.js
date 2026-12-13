'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),M=require('../model'),S=require('../session'),C=require('../contract'),{createStaticPlan}=require('../connectors/etabs/static-plan'),{expectedFactors,verifyModifiers}=require('../connectors/etabs/modifier-review'),{renderReport}=require('../connectors/etabs/report');
const fixture=()=>JSON.parse(fs.readFileSync('examples/rigideces-estaticas-0.10.estruct','utf8'));
function readback(plan){return {massAndWeightFixed:true,sections:plan.sections.map(s=>({section:s.id,factors:Array(8).fill(1)})),elements:plan.elements.map(e=>({frame:e.id,factors:expectedFactors(e),source:e.modifiers?.source||'Sin reducción declarada: factores uno'}))}}
test('rigideces: contrato 0.6 conserva factores locales, peso propio y entradas originales',()=>{
 const m=fixture(),before=JSON.stringify(m),p=createStaticPlan(m);assert.equal(p.version,'0.6');assert.deepEqual(p.elements.find(e=>e.id==='S1_E0').modifiers,m.elements.find(e=>e.id==='S1_E0').modifiers);assert.deepEqual(expectedFactors(p.elements.find(e=>e.id==='S1_E0')),[.8,.6,.7,.5,.4,.35,1,1]);assert(Math.abs(p.static.selfWeight.reduce((s,e)=>s+e.weight,0)-45)<1e-10);assert.equal(JSON.stringify(m),before);assert.deepEqual(S.migrate(m),m);
});
test('rigideces: lectores anteriores y factores incompletos, inválidos o de masa/peso se rechazan',()=>{
 for(const version of ['0.1','0.2','0.3','0.4','0.5']){const m=fixture();m.version=version;assert.throws(()=>M.assertModel(m),/0.6/);if(version!=='0.1')assert.throws(()=>C.validate(m))}
 for(const mutate of [v=>v.i2=0,v=>v.i3=-.1,v=>v.area=1.01,v=>v.shear2=Infinity,v=>v.torsion='0.5',v=>delete v.shear3,v=>v.source=' ',v=>v.weight=.5]){const m=fixture(),v=m.elements.find(e=>e.modifiers).modifiers;mutate(v);assert.throws(()=>M.assertModel(m),/Modificadores/);assert.throws(()=>C.validate(m))}
});
test('rigideces: historial, guardado y recuperación conservan contrato e invalidan resultados',()=>{
 const s=new S.Session(fixture()),element=s.current.elements.find(e=>e.modifiers).id;s.change('Rigidez',m=>m.elements.find(e=>e.id===element).modifiers.i3=.25);assert.equal(s.current.version,'0.6');s.undo();assert.equal(s.current.elements.find(e=>e.id===element).modifiers.i3,.35);s.redo();assert.equal(s.current.metadata.resultsValid,false);let raw;const storage={setItem(k,v){raw=v},getItem(){return raw}};S.persist(storage,s.current,true);assert.deepEqual(S.recover(storage).model,s.current);assert.deepEqual(S.migrate(JSON.parse(JSON.stringify(s.current))),s.current);
});
test('rigideces: se exige lectura completa y persistida, sin multiplicación de sección ni reducción de peso',()=>{
 const p=createStaticPlan(fixture()),r={stiffnessModifiers:readback(p),reopenedModifiers:readback(p)};verifyModifiers(r,p);
 for(const mutate of [v=>delete v.reopenedModifiers,v=>v.stiffnessModifiers.sections[0].factors[0]=.8,v=>v.reopenedModifiers.elements[0].factors[7]=.5,v=>v.reopenedModifiers.elements.pop(),v=>v.reopenedModifiers.elements[1]=v.reopenedModifiers.elements[0],v=>v.stiffnessModifiers.elements.find(e=>e.frame==='S1_E0').source='Otra']){const bad=structuredClone(r);mutate(bad);assert.throws(()=>verifyModifiers(bad,p),/modificadores|Modificadores|rigidez/)}
});
test('rigideces: el HTML presenta factores y fuentes sin ejecutar contenido externo',()=>{
 const p=createStaticPlan(fixture()),r={status:'failed',stiffnessModifiers:readback(p),reopenedModifiers:readback(p)};r.stiffnessModifiers.elements[0].source='<img src=x onerror=alert(1)>';const html=renderReport(r);assert(html.includes('Rigideces declaradas por barra'));assert(html.includes('Persistencia tras reabrir: comprobada'));assert(html.includes('&lt;img'));assert(!html.includes('<img'));
});
module.exports={readback};
