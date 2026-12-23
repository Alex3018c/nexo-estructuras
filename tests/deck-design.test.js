'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const D=require('../deck-design'),F=require('../slabs'),M=require('../model'),{createStaticPlan}=require('../connectors/etabs/static-plan');
const id='DECK_E',sample=()=>JSON.parse(fs.readFileSync('examples/losas-mixtas-0.20.estruct','utf8'));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' frente a '+b);
const options={reference:'Ficticio solo para prueba',thickness:.8,effectiveI:400000,formM:4,formV:10,bearing:20,compositeM:25,compositeV:30,bondM:12};
function newSlab(m,mm){
 const s=m.floorSystem.sections.find(s=>s.id===m.floorSystem.panels[2].section);
 return F.edit(m,{panelId:id,definition:{parameters:{...s.parameters,topping:mm/1000}}});
}
test('Mixta, peso sin duplicar, tres hipótesis de obra y flexión de servicio',()=>{
 const m=sample(),a=D.review(m,id);
 close(a.geo.y,25);close(a.weight,2.14);close(a.L,4);close(a.clear,3.7);
 close(a.form.free.rows[0].q,1.6*2.04+1.2*.1+1.4*.96);
 close(a.form.free.rows[1].M,9.834);close(a.form.free.rows[2].q,3.48);
 assert.equal(a.form.free.fit,false);assert.equal(a.form.proposal,1);
 close(a.form.free.service.delta,72.82586346);
 assert.equal(a.ultimate.source,'R2');close(a.ultimate.M,21.136);
 assert.ok(a.composite.ideal<a.ultimate.M);assert.equal(a.composite.fit,null);
 assert.equal(a.form.documented,false);assert.equal(a.designReady,false);
});
test('Propuesta independiente de adherencia, revisión global y conservación de otros paños',()=>{
 const m=sample(),copy=JSON.stringify(m),z=D.propose(m,id);
 assert.equal(JSON.stringify(m),copy);assert.equal(z.mm,90);
 const a=z.review;close(a.weight,2.86);assert.equal(a.backup.dia,18);
 close(a.backup.liveDelta,10.20324557);assert.equal(a.mesh.step,270);
 assert.equal(a.composite.fit,null);assert.equal(a.form.selected.lines,1);
 const edited=newSlab(m,z.mm);
 assert.deepEqual(edited.floorSystem.panels.slice(0,2),m.floorSystem.panels.slice(0,2));
 const old=createStaticPlan(m),updated=createStaticPlan(edited);
 assert.notEqual(old.sourceHash,updated.sourceHash);
 const G=p=>p.static.cases.find(c=>c.id==='G').expectedForce[2];close(G(old)-G(updated),11.52);
});
test('Ficha por paño, guardado, límite por adherencia e invalidación',()=>{
 const m=F.edit(newSlab(sample(),90),{panelId:id,deckDesign:options});
 const saved=M.assertModel(JSON.parse(JSON.stringify(m)));
 assert.deepEqual(saved.floorSystem.panels[2].deckDesign,options);
 const a=D.review(saved,id);assert.equal(a.composite.resistance,12);assert.equal(a.composite.fit,false);
 assert.equal(a.form.documented,true);
 assert.equal(D.review(newSlab(saved,100),id).composite.fit,null);
 assert.equal(D.review(F.edit(saved,{panelId:id,spanAxis:'Y'}),id).form.documented,false);
 saved.floorSystem.panels[2].deckDesign.bondM=24;
 assert.equal(D.review(saved,id).composite.fit,true);
});
test('Las propiedades de los conectores no acreditan acción compuesta',()=>{
 const m=sample();m.floorSystem.sections[1].parameters.studFu=550;
 const a=D.review(m,id);assert.equal(a.composite.fit,null);close(a.composite.ideal,19.124290615);
});
test('Rechaza ficha incompleta, obra subestimada, presiones sin combinar y paño macizo',()=>{
 for(const deckDesign of [{lines:-1},{work:.4},{bare:1},{point:1},{lines:1.5},{formM:5},{thickness:0}]){
  assert.throws(()=>F.edit(sample(),{panelId:id,deckDesign}));
 }
 const m=sample();assert.throws(()=>D.review(m,'P1'));
 m.loadSetup.combinations[0].terms.pop();assert.throws(()=>D.review(m,id),/servicio/);
});
test('Sin apuntalamiento manual no se inventan apoyos para aprobar la chapa',()=>{
 const m=F.edit(sample(),{panelId:id,deckDesign:{lines:0}});
 assert.equal(D.review(m,id).form.selected.fit,false);assert.equal(D.propose(m,id),null);
});
test('Interfaz simulada, cálculo y propuesta sin modificar el original',()=>{
 const model=sample(),controls={},$=k=>controls[k]??={value:'',querySelector:key=>$(key)};
 const form={...model.floorSystem.sections[1].parameters,spanAxis:'X',pressure_0:-5};
 const ctx={model,$,esc:String,NexoSlabs:F,NexoDeck:D,FormData:class{get(k){return form[k]??null}}};
 vm.runInNewContext(fs.readFileSync('slabs-ui.js','utf8'),ctx);
 vm.runInNewContext('slabSnapshot=JSON.stringify(model)',ctx);
 for(const [k,v] of Object.entries({Panel:id,Type:'filled_deck',Material:'CONC',DeckMaterial:'STEEL',Section:'DECK110'}))$('#slab'+k).value=v;
 $('#deckCheck').onclick();assert.match($('#deckResults').innerHTML,/21.14/);
 $('#deckAuto').onclick();assert.match($('#deckResults').innerHTML,/90 mm sobre cresta/);
 assert.equal($('[name="topping"]').value,.09);assert.equal(model.floorSystem.sections[1].parameters.topping,.06);
});
