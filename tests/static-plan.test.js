'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),M=require('../model'),S=require('../session'),L=require('../loading'),{createStaticPlan}=require('../connectors/etabs/static-plan');
function fixture(){const m=S.migrate(M.demo());m.version='0.3';m.project.name='Voladizo: verificación estática ficticia';m.nodes=[{id:'BASE',x:0,y:0,z:0,support:'fixed'},{id:'TIP',x:0,y:0,z:3,support:'free'}];m.sections=[{id:'R',name:'Cuadrado 200 mm',shape:'RECT',depth:.2,width:.2,material:'AC-01'}];m.elements=[{id:'COL',type:'column',start:'BASE',end:'TIP',section:'R'}];m.loadSetup=L.defaults();const c=m.loadSetup;c.selfWeight='disabled';c.reference='Referencia analítica de voladizo, no diseño NEC';c.patterns=[{id:'P',name:'Prueba horizontal',category:'other',selfWeightMultiplier:0,source:'Ejemplo analítico'}];c.loads=[{id:'F',type:'nodal',target:'TIP',pattern:'P',direction:'X',value:10,includesSelfWeight:false,source:'P=10 kN'},{id:'Q',type:'uniform',target:'COL',pattern:'P',direction:'X',value:2,includesSelfWeight:false,source:'q=2 kN/m'}];c.cases=[{id:'C',type:'linear_static',terms:[{pattern:'P',factor:1}],source:'Lineal sin P-Delta'}];c.combinations=[{id:'B',name:'Identidad',purpose:'other',terms:[{case:'C',factor:1}],source:'Prueba funcional'}];return m}
test('estático: calcula fuerzas y momentos de referencia desde cargas nodales/uniformes',()=>{const p=createStaticPlan(fixture());assert.equal(p.format,'nexo-etabs-static-plan');assert.deepEqual(p.static.cases[0].expectedForce,[16,0,0]);assert.deepEqual(p.static.cases[0].expectedMoment,[0,39,0]);assert.equal(p.static.loads.length,2);assert.equal(p.designReady,false)});
test('Multiplicador manual de peso propio · barras, losas y bloqueo de doble conteo',()=>{
 const m=JSON.parse(require('fs').readFileSync(require.resolve('../examples/losas-mixtas-0.20.estruct')));
 const c=m.loadSetup,dead=c.patterns.find(p=>p.selfWeightMultiplier===1),before=createStaticPlan(m);
 dead.selfWeightMultiplier=1.15;
 const after=createStaticPlan(new S.Session(JSON.parse(JSON.stringify(m))).current);
 const draft=new S.Session(m);draft.inputs.safe={soil_side:'2.35'};
 assert.equal(createStaticPlan(draft.fileModel()).sourceHash,after.sourceHash);
 const force=p=>p.static.cases.find(x=>x.terms.some(t=>t.pattern===dead.id)).expectedForce[2];
 const sw=before.static.selfWeight.reduce((sum,x)=>sum+x.weight,0);
 const slabs=before.floorSystem.panels.reduce((sum,f)=>sum+f.area*before.floorSystem.sections.find(s=>s.id===f.section).weightPerArea,0);
 assert.ok(Math.abs(force(after)-force(before)+.15*(sw+slabs))<1e-7);
 assert.notEqual(before.sourceHash,after.sourceHash);
 c.patterns.find(p=>p!==dead).selfWeightMultiplier=.2;
 assert.throws(()=>createStaticPlan(m));
});
test('estático: agrupa cargas nodales por destino y patrón sin reemplazar ni perder componentes',()=>{const m=fixture();m.loadSetup.loads.push({...m.loadSetup.loads[0],id:'F2',direction:'Y',value:-5});const p=createStaticPlan(m);assert.deepEqual(p.static.loads.find(l=>l.type==='nodal').vector,[10,-5,0,0,0,0]);assert.deepEqual(p.static.cases[0].expectedForce,[16,-5,0])});
test('estático: rechaza peso propio y dinámica sin omitirlos',()=>{let m=fixture();m.loadSetup.selfWeight='from_materials';assert.throws(()=>createStaticPlan(m),/peso propio/);m=fixture();m.loadSetup.cases.push({id:'MOD',type:'modal',modes:3,source:'Prueba'});assert.throws(()=>createStaticPlan(m),/dinámicos/);m=fixture();m.loadSetup.mass.terms=[{pattern:'P',factor:1}];assert.throws(()=>createStaticPlan(m),/masas/)});
test('estático: bloquea modificadores no soportados y conserva el modelo original',()=>{const m=fixture(),before=JSON.stringify(m);createStaticPlan(m);assert.equal(JSON.stringify(m),before);m.elements[0].offsets={x:true};assert.throws(()=>createStaticPlan(m),/adicionales/)});
test('estático: verifica factores de casos y suma de momentos respecto al origen',()=>{const m=fixture();m.nodes.forEach(n=>n.y=2);m.loadSetup.cases[0].terms[0].factor=-2;const p=createStaticPlan(m);assert.deepEqual(p.static.cases[0].expectedForce,[-32,0,0]);assert.deepEqual(p.static.cases[0].expectedMoment,[0,-78,64])});
// Usado para generar el archivo de referencia, no se ejecuta ETABS al importar estas pruebas.
module.exports={fixture};
test('estático: rechaza propiedades físicas ignoradas y desbordamientos de factores',()=>{let m=fixture();m.materials[0].poisson=.25;m.materials[0].thermal=.000009;
 const p=createStaticPlan(m);
 assert.equal(p.materials[0].poisson,.25);assert.equal(p.materials[0].thermal,.000009);
 assert.notEqual(p.sourceHash,createStaticPlan(fixture()).sourceHash);
 m.materials[0].unmappedElasticity=1;assert.throws(()=>createStaticPlan(m),/adicionales/);m=fixture();m.loadSetup.cases[0].terms[0].factor=Number.MAX_VALUE;assert.throws(()=>createStaticPlan(m),/rango numérico/)});
