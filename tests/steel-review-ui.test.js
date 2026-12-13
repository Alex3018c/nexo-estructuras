'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function loadReview(){
 const context=vm.createContext({
  $:()=>({}),
  document:{body:{dataset:{workspaceStage:'review'}}},
  model:{}
 });
 vm.runInContext(fs.readFileSync('steel-review-ui.js','utf8'),context);
 return context;
}

test('revisión NEC: un D/C bajo conserva los incumplimientos de detallado que identifica ETABS',()=>{
 const {steelBarOutcome:outcome}=loadReview();
 const base={interaction:.3,shearMajor:.12,shearMinor:.2,status:'No Message'};
 assert.equal(outcome(base),'pass');
 assert.equal(outcome({...base,interaction:1.01}),'fail');
 assert.equal(outcome({...base,status:'Lb/ry > 0.086*E/Fy (ANSI/AISC 341-10 E3.4b, D1.2b)'}),'fail');
 assert.equal(outcome({...base,status:'Section is not seismically compact for highly ductile members'}),'fail');
 assert.equal(outcome({...base,status:'Review design information'}),'review');
 assert.equal(outcome({...base,shearMajor:-1}),'missing');
 assert.equal(outcome(undefined),'missing');
});

test('revisión NEC: el mapa vuelve al entrar en Revisión y se retira al cambiar el modelo',()=>{
 const context=loadReview();
 vm.runInContext("steelReview={enabled:true,input:model}",context);
 assert.ok(context.activeSteelReview());
 context.document.body.dataset.workspaceStage='model';
 assert.equal(context.activeSteelReview(),null);
 context.document.body.dataset.workspaceStage='review';
 assert.ok(context.activeSteelReview());
 context.model={};
 assert.equal(context.activeSteelReview(),null);
});

test('revisión NEC: una barra roja explica qué esfuerzo supera su resistencia',()=>{
 const {steelBarOutcome,steelBarReasons}=loadReview();
 const bar={interaction:1.22,axialAtInteraction:1.12,shearMajor:.8,shearMinor:1.09,status:'No Message'};
 assert.equal(steelBarOutcome(bar),'fail');
 const reasons=Array.from(steelBarReasons(bar));
 assert.match(reasons[0],/demanda axial/);
 assert.match(reasons[1],/cortante en el eje menor/);
 assert.equal(reasons.length,2);
 const blocked={...bar,interaction:0,shearMinor:.9,interactionFromNativeTable:1.085,status:'Section is not seismically compact'};
 assert.equal(steelBarOutcome(blocked),'fail');
 assert.match(steelBarReasons(blocked).join(' '),/tabla nativa también supera 1.*compactación sísmica/);
});

test('optimización: conserva tubo cuadrado y material y descarta una pared más esbelta',()=>{
 const {proposeCompatibleSteelSection}=loadReview();
 const start={id:'T100',shape:'RHS',depth:.10,width:.10,thickness:.005,material:'A500'};
 const variants=[
  {...start,id:'Rectangular',depth:.12,width:.14,thickness:.010},
  {...start,id:'Esbelto',depth:.12,width:.12},
  {...start,id:'Otro acero',depth:.12,width:.12,thickness:.010,material:'Otro'},
  {...start,id:'Cuadrado reforzado',depth:.12,width:.12,thickness:.008},
  {...start,id:'Cuadrado pesado',depth:.14,width:.14,thickness:.010}
 ];
 const failure={interaction:0,shearMajor:0,shearMinor:0,status:'Section is not seismically compact'};
 assert.equal(proposeCompatibleSteelSection(variants,start,failure).id,'Cuadrado reforzado');
 assert.equal(proposeCompatibleSteelSection(variants.slice(0,3),start,failure),null);
});
