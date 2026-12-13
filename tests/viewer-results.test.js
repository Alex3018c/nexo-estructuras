'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),V=require('../viewer-results');
function fixture(){const model={nodes:[{id:'I',x:0,y:0,z:0},{id:'J',x:0,y:0,z:4}],elements:[{id:'B',start:'I',end:'J'}]},output={case:'G',status:'finished',displacements:[{node:'I',u:[0,0,0],rotation:[0,0,0]},{node:'J',u:[.002,-.001,-.003],rotation:[0,.001,0]}],frameForces:[{frame:'B',element:'a',station:4,elementStation:4,localAxesAngle:0,force:[-2,-3,4,5,-6,7]},{frame:'B',element:'a',station:0,elementStation:0,localAxesAngle:0,force:[2,3,-4,-5,6,-7]},{frame:'B',element:'a',station:2,elementStation:2,localAxesAngle:0,force:[1,1,1,1,1,1]}]};return {model,output}}
test('visor: selecciona segmentos verticales, diagonales y de longitud proyectada cero en píxeles CSS',()=>{
 const segments=[{id:'V',a:[30,10],b:[30,110]},{id:'D',a:[100,10],b:[200,110]},{id:'P',a:[250,20],b:[250,20]}];assert.equal(V.pick([33,50],segments),'V');assert.equal(V.pick([150,63],segments),'D');assert.equal(V.pick([252,22],segments),'P');assert.equal(V.pick([0,0],segments),null);assert.equal(V.pick([NaN,0],segments),null);
});
test('visor: prioriza barra sobre paño, último trazo en empate y no selecciona fuera de un polígono',()=>{
 const panels=[{id:'A',points:[[0,0],[100,0],[100,100],[0,100]]}],segments=[{id:'B',a:[0,0],b:[100,0]},{id:'B2',a:[0,0],b:[100,0]}];assert.equal(V.pick([50,5],segments,panels),'B2');assert.equal(V.pick([50,50],segments,panels),'A');assert.equal(V.pick([50,140],segments,panels),null);
});
test('resultados: exige aprobación, hash exacto, unidades y casos terminados; admite igual nombre entre caso y combinación',()=>{
 const {output}=fixture(),bundle={status:'passed',sourceHash:'abc',analysis:{status:'passed',units:'kN_m_C',cases:[output],combinations:[{...output}]}};assert.equal(V.outputs(bundle,'abc').length,2);for(const alter of [b=>b.status='failed',b=>b.sourceHash='otro',b=>b.analysis.units='kip_ft',b=>b.analysis.cases[0].analysisType='modal',b=>b.analysis.cases[0].status='running',b=>b.analysis.cases.push(structuredClone(b.analysis.cases[0]))]){const b=structuredClone(bundle);alter(b);assert.throws(()=>V.outputs(b,'abc'));}
});
test('resultados: no permuta cortantes o momentos ni cambia signos; ordena por estación sin modificar datos',()=>{
 const {model,output}=fixture(),before=JSON.stringify(output),r=V.frame(model,output,'B');assert.deepEqual(r.stations.map(s=>s.station),[0,2,4]);for(const [key,index]of [['P',0],['V2',1],['V3',2],['T',3],['M2',4],['M3',5]])assert.equal(V.series(r,key).points[0].y,output.frameForces[1].force[index]);assert.equal(V.series(r,'M3').min,-7);assert.equal(V.series(r,'M3').max,7);assert.equal(V.series(r,'M3').unit,'kN·m');assert.equal(V.series(r,'V3').unit,'kN');assert.equal(JSON.stringify(output),before);
});
test('resultados: conserva saltos en estaciones compartidas sin promediar ni ocultar extremos',()=>{
 const {model,output}=fixture();output.frameForces.push({...output.frameForces[2],element:'b',elementStation:0,force:[10,20,30,40,50,60]});const r=V.frame(model,output,'B'),s=V.series(r,'M3');assert.deepEqual(s.points.map(p=>[p.x,p.y]),[[0,-7],[2,1],[2,60],[4,7]]);assert.equal(s.max,60);
});
test('resultados: rechaza estaciones fuera de barra, vectores inválidos, desplazamientos ausentes y nodo repetido',()=>{
 for(const alter of [o=>o.frameForces[0].station=5,o=>o.frameForces[0].localAxesAngle=20,o=>o.frameForces[0].force[2]=Infinity,o=>o.frameForces[1].station=.1,o=>o.displacements.pop(),o=>o.displacements.push(structuredClone(o.displacements[0])),o=>o.displacements[0].rotation=[]]){const {model,output}=fixture();alter(output);assert.throws(()=>V.frame(model,output,'B'));}
});
test('deformada nodal: amplifica vectores globales sin alterar geometría ni inventar nodos intermedios',()=>{
 const {model,output}=fixture(),before=JSON.stringify(model),nodes=V.deformed(model,output,100);assert.equal(nodes.length,2);assert.deepEqual(nodes[1],{id:'J',x:.2,y:-.1,z:3.7});assert.equal(JSON.stringify(model),before);assert.equal(V.deformed(model,output,1)[1].x,.002);for(const scale of [0,-1,Infinity,1000001])assert.throws(()=>V.deformed(model,output,scale));assert(Number.isFinite(V.autoScale(model,output)));output.displacements.forEach(n=>n.u=[0,0,0]);assert.equal(V.autoScale(model,output),1);
});
test('diagrama: valores nulos producen SVG finito, ejes y tabla de muestras conservan precisión y texto seguro',()=>{
 const series={label:'M<3',unit:'kN·m',min:0,max:0,points:[{x:0,y:0},{x:4,y:0}]},svg=V.chart(series,4);assert(!/NaN|Infinity|undefined/.test(svg));assert(svg.includes('M&lt;3'));assert(svg.includes('I · 0 m'));assert(svg.includes('J · 4 m'));assert.equal(V.format(-0),'0');assert.notEqual(V.format(1e-7),'0');
});
module.exports={fixture};
test('diagramas: columna orienta las estaciones verticalmente y conserva I/J al invertir la barra',()=>{
 const s={label:'M3',unit:'kN·m',min:-10,max:20,points:[{x:0,y:-10},{x:1.5,y:0},{x:3,y:20}]},circles=svg=>[...svg.matchAll(/<circle cx="([^"]+)" cy="([^"]+)"/g)].map(m=>[Number(m[1]),Number(m[2])]);
 const vertical=circles(V.chart(s,3,{orientation:'column'})),reverse=circles(V.chart(s,3,{orientation:'column',reverse:true}));assert(vertical[0][1]>vertical[2][1]);assert(reverse[0][1]<reverse[2][1]);assert.equal(vertical[1][0],reverse[1][0]);assert(vertical[0][0]<vertical[1][0]&&vertical[2][0]>vertical[1][0]);
});
test('diagramas: áreas cruzan cero con colores de signo y barras conservan cada estación sin unirlas',()=>{
 const s={label:'V2',unit:'kN',min:-2,max:3,points:[{x:0,y:-2},{x:1,y:3}]},before=JSON.stringify(s),area=V.chart(s,1,{style:'area'}),bars=V.chart(s,1,{style:'bars'});assert(area.includes('fill="#c56d3e"'));assert(area.includes('fill="#256dcc"'));assert.equal((bars.match(/stroke-width="4"/g)||[]).length,2);assert(!bars.includes('<polygon'));assert.equal(JSON.stringify(s),before);
});
test('diagramas: comparación usa pares V2/M3 y V3/M2 con unidades y escalas propias',()=>{
 const f=fixture(),r=V.frame(f.model,f.output,'B'),a=V.comparison(r,'M3',{orientation:'column'}),b=V.comparison(r,'V3',{orientation:'beam'});assert(a.includes('V2 / M3'));assert(b.includes('V3 / M2'));assert(a.includes('kN·m')&&a.includes('kN'));assert(a.includes('Escalas independientes'));assert.equal(V.comparison(r,'P'),null);
});
test('mapas: convierten a mm sin amplificar y distinguen signos, magnitud y campo nulo',()=>{
 const points=[{u:[-.001,0,0]},{u:[.002,0,0]}],signed=V.scalarField(points,'UX'),magnitude=V.scalarField(points,'UMAG');assert.equal(signed.min,-1);assert.equal(signed.max,2);assert.deepEqual(signed.domain,[-2,2]);assert.notEqual(signed.color(-1),signed.color(1));assert.equal(magnitude.min,1);assert.equal(magnitude.max,2);assert.equal(V.scalarField([{u:[0,0,0]}]).color(0),'rgb(151,166,187)');assert.throws(()=>V.scalarField([{u:[Infinity,0,0]}]));
});
test('gráficos de desplazamiento y giro: usan mm/mrad y distinguen curva interior de nodos',()=>{
 const f=fixture(),r=V.frame(f.model,f.output,'B'),node=V.dofSeries(r,'UX'),rotation=V.dofSeries(r,'RY'),curve=V.dofSeries(r,'UZ',{points:[{station:0,u:[0,0,0]},{station:2,u:[0,0,-.004]},{station:4,u:[0,0,-.003]}]});assert.equal(node.max,2);assert.equal(rotation.max,1);assert.equal(rotation.unit,'mrad');assert.equal(curve.min,-4);assert.equal(curve.scope,'reconstructed_curve');assert.equal(node.scope,'end_nodes_only');
});
test('diagramas: rechazan longitud cero, muestras no finitas y presentaciones desconocidas',()=>{
 const s={label:'V',unit:'kN',min:0,max:1,points:[{x:0,y:0},{x:1,y:1}]};assert.throws(()=>V.chart(s,0));assert.throws(()=>V.chart(s,1,{style:'other'}));assert.throws(()=>V.chart({...s,points:[{x:1,y:NaN}]},1));
});
