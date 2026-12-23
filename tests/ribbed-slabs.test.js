'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const R=require('../ribbed-slabs'),F=require('../slabs'),M=require('../model');
const model=(id='nervada')=>JSON.parse(fs.readFileSync('examples/losa-'+id+'.estruct'));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' ≠ '+b);
const manual=m=>R.design(m,'P1',{auto:false});
test('Nervada simple y rotada, solución de viga y cortante continuo',()=>{
 for(const axis of ['X','Y']){
  const m=model();m.floorSystem.panels[0].spanAxis=axis;
  const a=R.design(m,'P1');
  close(a.weight,3.0624);close(a.h,.25);
  close(a.solution.axes[axis].moment,11.67488);
  close(a.ribs[0].vu,11.67488);
  assert.equal(a.mesh.step,240);assert.equal(a.designReady,false);
 }
});
test('Casetones, simetría y volumen sin solapar cruces',()=>{
 const a=manual(model('casetonada'));
 close(a.weight,3.884928);close(a.solution.axes.X.moment,7.715194606);
 close(a.solution.axes.Y.moment,a.solution.axes.X.moment);
 assert.ok(a.ribs[0].top.d>a.ribs[1].top.d);
});
test('Aligerante permanente en G y sección distinta por eje',()=>{
 const a=manual(model('aligerada'));
 close(a.governing.q,1.2*(4.5944832+.45)+8);
 assert.equal(a.governing.id,'R2');
 assert.deepEqual(a.ribs.map(r=>r.bottom.dia),[12,14]);
 for(const r of a.ribs){
  assert.ok(r.vc>=r.vu);
  for(const b of [r.top,r.bottom])assert.ok(b.As>=b.min&&b.capacity>=r.mu);
 }
});
test('Bloquea geometría incompatible, sobrecarga y ausencia de apoyo',()=>{
 for(const change of [{ribWidth:.099},{ribSpacing:1},{ribSpacing:.45},{topping:.04},{ribDepth:.5}]){
  const m=model();Object.assign(m.floorSystem.sections[0].parameters,change);
  assert.throws(()=>manual(m));
 }
 const m=model();m.floorSystem.panels[0].loads[0].value=-1000;
 assert.throws(()=>manual(m),/Sin solución/);
 m.elements=m.elements.filter(e=>!e.id.startsWith('B'));
 assert.throws(()=>manual(m),/viga de borde/);
});
test('Rechaza presión ascendente, presión omitida y falta de peso propio',()=>{
 const m=model();m.floorSystem.panels[0].loads[0].value=3;
 assert.throws(()=>manual(m),/descendentes/);
 m.floorSystem.panels[0].loads[0].value=-3;
 m.loadSetup.combinations.pop();
 assert.throws(()=>manual(m),/sin combinar/);
 m.loadSetup.selfWeight='none';
 assert.throws(()=>manual(m),/peso propio/);
});
test('Propuesta guardada y reabierta conserva geometría y armado reproducible',()=>{
 for(const id of ['nervada','casetonada','aligerada']){
  const m=model(id);M.assertModel(m);
  const a=R.design(m,'P1');
  const saved=F.edit(m,{panelId:'P1',definition:{parameters:a.params}});
  const reopened=JSON.parse(JSON.stringify(saved));M.assertModel(reopened);
  const b=manual(reopened);assert.deepEqual(b.params,a.params);
  assert.deepEqual(b.ribs,a.ribs);
 }
});
test('Formulario simulado, vista previa sin mutación y rechazo de revisión obsoleta',()=>{
 const controls={},$=id=>controls[id]??={value:'',querySelector:k=>$(k)};
 const m=model(),before=JSON.stringify(m);
 const ctx={model:m,$,NexoSlabs:F,NexoRibs:R,esc:String,FormData:class{get(k){return {spanAxis:'Y',pressure_0:-5}[k]}}};
 vm.runInNewContext(fs.readFileSync('slabs-ui.js','utf8'),ctx);
 $('#slabPanel').value='P1';$('#slabSection').value='NERV';$('#slabType').value='ribbed';$('#slabMaterial').value='CONC';
 vm.runInNewContext('slabSnapshot=JSON.stringify(model)',ctx);
 $('#ribAuto').onclick();
 assert.match($('#ribResult').innerHTML||$('#ribResult').textContent,/2 Ø12/);
 assert.equal(JSON.stringify(m),before);
 m.floorSystem.panels[0].spanAxis='X';$('#ribCheck').onclick();
 assert.match($('#ribResult').textContent,/cambió/);
});
