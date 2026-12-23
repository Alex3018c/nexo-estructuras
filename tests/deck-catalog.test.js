'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const C=require('../deck-catalog'),D=require('../deck-design'),F=require('../slabs'),M=require('../model');
const {createStaticPlan}=require('../connectors/etabs/static-plan'),{Session}=require('../session');
const sample=()=>JSON.parse(fs.readFileSync('examples/losas-mixtas-0.20.estruct')),id='DECK_E';
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' frente a '+y);
test('EC · perfiles, unidades y orden de luces',()=>{
 assert.equal(C.products.length,4);
 for(const p of C.products){
  assert.deepEqual(p.rows.map(r=>r[0]),[50,60,80,100,120,140,160]);
  for(const row of p.rows){
   assert.equal(row.length,17);
   for(let i=5;i<row.length;i++)assert.ok(row[i]<=row[i-1]&&row[i]>0);
  }
 }
 const r=C.products[3].rows[3];close(r[2],2.622*9.80665);close(r[3],2.237);close(r[16],5.6094);
});
test('EC · dos prioridades reproducibles sin cambiar el original',()=>{
 const m=sample(),saved=JSON.stringify(m),a=C.select(m,id),b=C.select(m,id,{priority:'weight'});
 assert.equal(a.candidates.length,28);assert.deepEqual(a.errors,[]);
 assert.equal(a.candidates.filter(x=>x.fit).length,12);
 assert.deepEqual([a.best.code,a.best.h,a.best.lines],['NL76-100',100,1]);
 assert.deepEqual([b.best.code,b.best.h,b.best.lines],['NL76-76',100,2]);
 close(a.best.weight,3.301731155);close(a.review.ultimate.M,23.924154772);
 close(a.review.form.selected.service.delta,3.000090096);
 assert.equal(JSON.stringify(m),saved);
 assert.deepEqual(a.applied.floorSystem.panels.slice(0,2),m.floorSystem.panels.slice(0,2));
 assert.deepEqual(a.applied.materials.slice(0,m.materials.length),m.materials);
 assert.equal(a.review.designReady,false);
});
test('EC · filtros manuales, carga excesiva y apuntalamiento imposible',()=>{
 const m=sample();
 const a=C.select(m,id,{code:'NL55-100',h:120});
 assert.equal(a.best.lines,2);assert.equal(a.best.total,175);
 assert.equal(C.select(m,id,{lines:0}).best,null);
 m.floorSystem.panels[2].deckDesign={lines:0};
 assert.equal(C.select(m,id).best,null);
 delete m.floorSystem.panels[2].deckDesign;m.floorSystem.panels[2].loads[0].value=-12;
 assert.equal(C.select(m,id).best,null);
});
test('EC · revisión vigente, relectura del proyecto y trazabilidad de materiales',()=>{
 const m=sample(),z=C.select(m,id),r=M.assertModel(JSON.parse(JSON.stringify(z.applied)));
 assert.deepEqual(D.review(r,id).catalog,z.best);
 const old=createStaticPlan(m),updated=createStaticPlan(r);
 assert.notEqual(old.sourceHash,updated.sourceHash);
 const gravity=p=>p.static.cases.find(x=>x.id==='G').expectedForce[2];
 close(gravity(old)-gravity(updated),16*(z.best.weight-2.14));
 r.materials.find(v=>v.id==='NLFY255').fy=250;
 assert.throws(()=>D.review(r,id),/difiere/);
});
test('EC · la luz sube al siguiente escalón y se bloquea fuera de rango',()=>{
 const m=sample();
 for(const n of m.nodes)if(n.x===8)n.x=7.81;
 assert.equal(C.select(m,id).best.spanColumn,4);
 for(const n of m.nodes)if(n.x===7.81)n.x=8.1;
 assert.throws(()=>C.select(m,id),/fuera de la tabla/);
});
test('EC · interfaz simulada, descarte, aplicación e historial',()=>{
 const session=new Session(sample()),controls={},$=k=>controls[k]??={value:'',showModal(){},close(){}};
 const ctx={model:session.current,$,esc:String,NexoSlabs:F,NexoDeckEC:C,NexoDeck:D,selected:id,
  FormData:class{get(k){return {spanAxis:'X',pressure_0:-5}[k]??null}},
  applyChange(label,fn){const ok=session.change(label,fn);ctx.model=session.current;return ok}};
 vm.runInNewContext(fs.readFileSync('slabs-ui.js','utf8'),ctx);
 $('#deckECPriority').value='props';ctx.openSlabs(id);$('#deckSelectEC').onclick();
 assert.match($('#deckResults').innerHTML,/Novalosa 76/);
 $('#slabForm').oninput();assert.equal($('#deckUseEC').disabled,true);
 $('#deckSelectEC').onclick();$('#deckUseEC').onclick();
 assert.equal(D.review(session.current,id).catalog.code,'NL76-100');
 session.undo();assert.equal(D.review(session.current,id).catalog,undefined);
});
