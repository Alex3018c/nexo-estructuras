'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const F=require('../slabs');
const sample=()=>JSON.parse(require('node:fs').readFileSync(require.resolve('../examples/losas-mixtas-0.20.estruct'),'utf8'));
test('Losas mixtas · luces, materiales, cargas, vecinos y discrepancia de P2 sin cambiar el proyecto',()=>{
 const m=sample(),before=JSON.stringify(m);
 const [a,b,c]=F.classify(m);
 assert.deepEqual([a.suggested,b.suggested,c.suggested],['XY','XY','X']);
 assert.equal(b.assigned,'Y');assert.match(b.notes.join(' '),/difiere/);
 assert.equal(a.geometry.area,16);assert.deepEqual(a.spans,{X:3.7,Y:3.7});
 assert.equal(a.edges[1].beam,'B1_1');assert.deepEqual(a.edges[1].neighbors,['DECK_E']);
 assert.equal(a.fc,28);assert.equal(a.weight,2.88);assert.equal(c.weight,2.14);
 assert.equal(c.fy,250);assert.equal(c.thickness,.11);
 assert.equal(JSON.stringify(m),before);
 assert.ok(F.compile(m.floorSystem,m).sections.every(s=>s.fc===28));
});
test('Límite entre ejes, identificación del vano corto y giro de las vigas de borde',()=>{
 const m=sample();
 for(const n of m.nodes)n.y*=2;
 for(const e of m.elements)[e.start,e.end]=[e.end,e.start];
 assert.equal(F.classify(m)[0].suggested,'XY');
 for(const n of m.nodes)n.y*=1.01;
 assert.equal(F.classify(m)[0].suggested,'X');
 m.materials.find(x=>x.id==='CONC').fc=18;
 assert.match(F.classify(m)[0].notes.join(' '),/21 MPa/);
});
test('Borradores sin vigas, apoyos puntuales y vigas duplicadas no suponen continuidad',()=>{
 const m=sample();m.project.purpose='imported_draft';m.analysis={etabsImport:{status:'review_required'}};
 m.elements=m.elements.filter(e=>e.id!=='B1_0');
 assert.equal(F.classify(m)[0].suggested,'X');
 m.elements=m.elements.filter(e=>e.id!=='B1_1');
 assert.equal(F.classify(m)[0].suggested,null);
 assert.equal(F.classify(m)[2].suggested,null);
 const n=sample();
 n.elements.push({...n.elements.find(e=>e.id==='B1_2'),id:'extra'});
 const a=F.classify(n)[0];assert.equal(a.suggested,null);assert.equal(a.spans.Y,null);
});
test('La dirección del deck sigue los nervios y la familia casetonada excluye el solape de nervios',()=>{
 const m=sample(),p=m.floorSystem.panels[2];
 p.spanAxis='Y';assert.equal(F.classify(m)[2].suggested,'Y');
 const s=m.floorSystem.sections.find(s=>s.id===p.section);
 delete s.deckMaterial;
 s.type='waffle';s.parameters={topping:.05,ribDepth:.2,ribWidthX:.1,ribWidthY:.1,spacingX:.5,spacingY:.5};
 const r=F.classify(m)[2];
 assert.equal(r.suggested,'XY');assert.ok(Math.abs(r.weight-2.928)<1e-9);
 assert.throws(()=>F.compile(m.floorSystem,m),/no está implementado/);
});