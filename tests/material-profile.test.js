'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const B=require('../bar-properties'),M=require('../model'),S=require('../session');
const {createStaticPlan}=require('../connectors/etabs/static-plan');
const project=()=>S.migrate(M.demo());
const steel={type:'steel',id:'AC-01',name:'A36',fy:248,fu:400,E:200000,poisson:.28,thermal:.0000115};
const section={id:'COL-01',name:'I 300',material:steel.id,shape:'I',depth:.30,width:.16,webThickness:.008,flangeThickness:.012};
const card=()=>B.profileCard(section,steel,77,'Ensayo de biblioteca');

test('Ficha · IDs libres, peso propio explícito, asignación, guardado y deshacer',()=>{
 const session=new S.Session(project()),before=JSON.stringify(session.current);
 const {material,section:s}=B.readCard(session.current,JSON.parse(JSON.stringify(card())));
 assert.notEqual(material.id,steel.id);assert.notEqual(s.id,section.id);
 const r=B.prepare(session.current,['C1'],{materialDraft:material,sectionDraft:s});
 assert.equal(JSON.stringify(session.current),before);
 session.change('Ficha',m=>Object.assign(m,r.next));
 const m=JSON.parse(JSON.stringify(session.current));
 M.assertModel(m);
 assert.equal(m.materials.at(-1).fu,400);assert.equal(m.sections.at(-1).material,material.id);
 assert.equal(m.loadSetup.densities.at(-1).gamma,77);
 assert.equal(m.loadSetup.selfWeight,'pending');
 session.undo();assert.equal(session.current.materials.length,project().materials.length);
});
test('Ficha · unidades y propiedades incompatibles no producen altas parciales',()=>{
 const m=project(),initial=JSON.stringify(m);
 for(const change of [c=>c.units='mm',c=>c.material.poisson=.5,c=>c.material.fu=100,c=>c.material.thermal=12,
   c=>c.material.gamma=-2,c=>c.section.flangeThickness=.2,c=>c.material.extra=123,c=>c.section.thickness=.04]){
  const c=card();change(c);assert.throws(()=>B.readCard(m,c));
 }
 assert.equal(JSON.stringify(m),initial);
});
test('Biblioteca · hormigón normal y área coherente en perfiles',()=>{
 const m=project(),concrete={type:'concrete',name:'Hormigón',id:'HA',E:21000,fc:18};
 assert.throws(()=>B.prepare(m,[],{materialDraft:concrete,sectionDraft:{...section,id:"OTRA"}}),/rectangular/);
 assert.match(B.describe({shape:'RECT',depth:.4,width:.3},concrete,24),/2.8800 kN.*21 MPa/);
 assert.match(B.describe(section,steel,77),/IDEA/);
 assert.match(B.describe({shape:'RHS',depth:.2,width:.1,thickness:.005},steel,77),/2t/);
});
test('Ficha · propiedades elásticas llegan al plan estático de un proyecto con cargas',()=>{
 const m=JSON.parse(require('node:fs').readFileSync('examples/vivienda-deck-0.13.estruct','utf8'));
 const c=B.readCard(m,card());
 const next=B.prepare(m,[m.elements[0].id],{sectionDraft:c.section,materialDraft:c.material}).next;
 const p=createStaticPlan(next),a=p.materials.find(v=>v.id===c.material.id);
 assert.equal(a.fy,248000);assert.equal(a.fu,400000);
 assert.equal(a.poisson,steel.poisson);assert.equal(a.thermal,steel.thermal);assert.equal(a.E,200000000);
 assert.equal(p.elements[0].section,c.section.id);
});
test('Perfiles · catálogo y armado asimétrico conservan área, ficha y croquis',()=>{
 const {sectionArea}=require('../connectors/etabs/section-area');
 const m=project(),mat=m.materials[0];
 const profiles=[...B.commercial,{id:'ARM',shape:'BUILT_I',name:'I soldada',depth:.4,width:.2,flangeThickness:.012,webThickness:.008,bottomWidth:.18,bottomThickness:.014}];
 const areas={ROUND:Math.PI*64,CHS:Math.PI*58.8*1.5,L:291,BUILT_I:7912};
 assert.deepEqual(new Set(profiles.map(s=>s.shape)),new Set(['ROUND','CHS','U','L','C','Z','BUILT_I']));
 for(const s of profiles){
  const card=B.profileCard({...s,material:mat.id},mat,undefined,s.url||'Geometría de ensayo');
  const copy=B.readCard(m,JSON.parse(JSON.stringify(card)));
  const r=B.prepare(m,['C1'],{sectionDraft:copy.section,materialDraft:copy.material});
  const saved=r.next.sections.at(-1),plan=require('../connectors/etabs/plan').createPlan(r.next);
  assert.equal(saved.shape,s.shape);
  for(const k of M.profileFields[s.shape])assert.equal(plan.sections.at(-1)[k],s[k]);
  const area=sectionArea(saved);
  assert.equal(plan.sections.at(-1).expectedArea,area);
  if(areas[s.shape])assert(Math.abs(area*1e6-areas[s.shape])<1e-8);
  assert.match(B.sketch(saved),/<svg/);assert.doesNotMatch(B.sketch(saved),/NaN|Infinity/);
 }
});
test('Perfiles · bloquea diámetros contradictorios, pliegues solapados y alas incompatibles',()=>{
 const m=project();
 for(const bad of [{shape:'CHS',thickness:.05},{shape:'ROUND',width:.12},
   {shape:'C',lip:.06,radius:.005,thickness:.002},{shape:'Z',radius:.06,lip:.01,thickness:.002},
   {shape:'U',webThickness:.1,flangeThickness:.002},{shape:'L',flangeThickness:.1,webThickness:.002},
   {shape:'BUILT_I',webThickness:.012,flangeThickness:.007,bottomWidth:.01,bottomThickness:.006}]){
  assert.throws(()=>B.prepare(m,[],{sectionDraft:{id:'INV',name:'Prueba',width:.1,depth:.1,material:m.materials[0].id,...bad}}));
 }
});
