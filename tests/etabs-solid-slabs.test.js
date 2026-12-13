'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const {createStaticPlan}=require('../connectors/etabs/static-plan');

const pilot=()=>JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/portico-maciza-0.19.estruct'),'utf8'));

test('maciza: compila el tamaño objetivo sin alterar la geometría ni aceptar refinamientos excesivos',()=>{
 const model=JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/losas-mixtas-0.20.estruct'),'utf8'));
 const automatic=createStaticPlan(model);
 model.floorSystem.meshSize=.125;
 const refined=createStaticPlan(model);
 assert.equal(refined.version,'0.11');
 assert.equal(refined.floorSystem.meshSize,.125);
 assert.deepEqual(refined.floorSystem.panels,automatic.floorSystem.panels);
 assert.deepEqual(refined.static,automatic.static);
 assert.notEqual(refined.sourceHash,automatic.sourceHash);
 model.floorSystem.meshSize=.0625;
 assert.throws(()=>createStaticPlan(model),/1\.500 elementos/);
});

test('maciza: compila los bordes, la sobrecarga y el peso propio de las dos placas',()=>{
 const plan=createStaticPlan(pilot());
 assert.equal(plan.version,'0.9');
 assert.equal(plan.floorSystem.sections[0].equivalentThickness,.12);
 assert.equal(plan.floorSystem.sections[0].weightPerArea,2.88);
 assert.deepEqual(plan.floorSystem.panels[0].edgeFrames,['B1_0','B1_1','B1_2','B1_3']);
 const gravity=plan.static.cases.find(c=>c.id==='G');
 assert(Math.abs(gravity.expectedForce[2]+288)<1e-8);
 assert.deepEqual(plan.static.cases.find(c=>c.id==='L').expectedForce,[0,0,-160]);
});

test('maciza: rechaza diafragmas semirrígidos y distingue paños de distinto adaptador',()=>{
 const semirigid=pilot();
 semirigid.floorSystem.diaphragms[0].rigid=false;
 assert.throws(()=>createStaticPlan(semirigid),/diafragmas rígidos/);
 const mixed=pilot();
 const deck=require('../scripts/build-house-pilot').build();
 mixed.materials.push(deck.materials[0]);
 mixed.floorSystem.sections.push(deck.floorSystem.sections[0]);
 mixed.floorSystem.panels[0].section='DECK110';
 const plan=createStaticPlan(mixed);
 assert.equal(plan.floorSystem.panels[0].edgeFrames,undefined);
 assert.equal(plan.floorSystem.panels[1].edgeFrames.length,4);
});

test('losa unidireccional: conserva espesor, giro, peso y presión al mezclar con deck y ShellThin',()=>{
 const model=JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/losas-mixtas-0.20.estruct'),'utf8'));
 const plan=createStaticPlan(model);
 const section=plan.floorSystem.sections.find(s=>s.type==='solid_one_way');
 assert.equal(section.weightPerArea,2.88);
 assert.equal(plan.floorSystem.panels.find(p=>p.section===section.id).angle,90);
 for(const id of ['U','REF'])assert.deepEqual(plan.static.cases.find(request=>request.id===id).expectedForce,[0,0,-80]);
});
