'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{rectangleTorsion,twist}=require('./reference/torsion'),{createStaticPlan}=require('../connectors/etabs/static-plan'),{renderReport}=require('../connectors/etabs/report');
test('torsión: reproduce la constante del cuadrado, simetría y escala geométrica',()=>{
 assert(Math.abs(rectangleTorsion(1,1)-.140577014955)<2e-10);assert.equal(rectangleTorsion(.2,.3),rectangleTorsion(.3,.2));assert(Math.abs(rectangleTorsion(.6,.4)/rectangleTorsion(.3,.2)-16)<1e-12);assert(Math.abs(rectangleTorsion(100,1)/(100/3)-1)<.007);
});
test('torsión: conserva signo, longitud, unidades y relación inversa del modificador',()=>{
 const input={width:.3,depth:.2,E:2e8,nu:.3,length:3,torque:20},base=twist(input);assert.equal(twist({...input,torque:-20}).rotation,-base.rotation);assert.equal(twist({...input,torque:0}).rotation,0);assert(Math.abs(twist({...input,factor:.4}).rotation/base.rotation-2.5)<1e-12);assert.equal(twist({...input,length:6}).rotation,2*base.rotation);
});
test('torsión: rechaza geometría, materiales y factores sin sentido',()=>{
 for(const dims of [[0,1],[-1,1],[NaN,1],[Infinity,1]])assert.throws(()=>rectangleTorsion(...dims),/inválidos/);
 const input={width:.3,depth:.2,E:2e8,nu:.3,length:3,torque:20};for(const fields of [{factor:0},{factor:2},{nu:.5},{nu:-1},{E:0},{torque:Infinity},{length:0}])assert.throws(()=>twist({...input,...fields}),/inválidos/);
});
test('torsión: los pares de fuerzas producen torque conocido sin resultante ni peso propio',()=>{
 const m=JSON.parse(fs.readFileSync('examples/torsion-estatica-0.11.estruct','utf8')),before=JSON.stringify(m),p=createStaticPlan(m);assert.equal(p.nodes.length,104);assert.equal(p.elements.length,96);assert.deepEqual(p.static.cases[0].expectedForce,[0,0,0]);assert.deepEqual(p.static.cases[0].expectedMoment,[40,0,-120]);assert.deepEqual(p.static.cases[1].expectedMoment,[-40,0,120]);assert.deepEqual(p.static.outputRequests[2].expectedMoment,[60,0,-180]);assert.equal(p.static.selfWeight.length,0);assert(p.materials.every(m=>m.weight===0));assert.equal(JSON.stringify(m),before);
});
test('informe: distingue J torsional del polar y escapa los nombres de sección',()=>{
 const html=renderReport({status:'failed',workingCopy:{scope:'separate_from_verified_artifact'},sectionProperties:[{section:'<img src=x>',area:.1,shear2:.08,shear3:.08,torsion:.002,i2:.003,i3:.004}]});assert(html.includes('Propiedades geométricas del motor'));assert(html.includes('no el momento polar'));assert(html.includes('copia de trabajo separada'));assert(html.includes('&lt;img'));assert(!html.includes('<img'));
});
