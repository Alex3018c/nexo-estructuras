'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {readDesign,checkCells,cantilever,section}=require('../connectors/safe/strips');
const {refineMesh,compareMeshes,reinforce}=require('../connectors/safe/design');
const equal=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' frente a '+b);
const poly=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>({x,y,q:10+2*x-3*y}));
test('Modelo B · integra en ambos vuelos con presión biaxial y valida el equilibrio',()=>{
 checkCells([poly],2,40);
 const {M,V}=cantilever([poly],'x',.25,.25);
 equal(M,2*(10.5*.75**2/2+2*.75**3/3));
 equal(V,2*(11*.5+.5**2));
 equal(cantilever([poly],'y',.2,.2).V,2*(11.2*.6+1.5*.6**2));
 assert.throws(()=>checkCells([poly],2,42),/Desequilibrio/);
 assert.throws(()=>checkCells([poly.slice(0,3)],2,40),/rectangular/);
});
test('Lee ambas caras de los saltos e interpola entre estaciones contiguas',()=>{
 const rows=[{station:0,V:0},{station:.5,V:10},{station:.5,V:-30},{station:1,V:-20},{station:2,V:2}];
 equal(section(rows,2,.5,'V'),30);
 equal(section(rows,2,.25,'V'),25);
 assert.throws(()=>section(rows,2,1.2,'V'),/incompleta/);
});
function table(...rows){
 const fields=Object.keys(rows[0]);
 return {fields,count:rows.length,values:rows.flatMap(r=>fields.map(k=>r[k]))};
}
function fixture(){
 const support={base:'B',x:0,y:0,footing:{side:2,thickness:.35,pedestal:{depth:.6,width:.5}}};
 const input={supports:[support],combinations:[{purpose:'strength',id:'U1',pattern:'NX_1',supports:[{node:'B',action:[0,0,-40,0,0,0]}]}]};
 const layers=['A','B'];
 const tables={
  mesh:table({MeshOpt:'Rectangular',Localized:'Yes',MergeJoints:'Yes'}),
  preferences:table({CoverTop:.08,CoverBot:.08,InnerLayer:'Layer B',BarSize:16,PhiTen:.9,PhiShear:.75}),
  loads:table({UniqueName:'B',LoadPattern:'NX_1',XDim:.6,YDim:.5}),
  combos:table({ComboType:'Strength',ComboName:'U1'}),
  strips:table(...layers.map(Layer=>({Layer,Name:'S1'+Layer,NumSegs:1,WStartLeft:1,WStartRight:1,WEndLeft:1,WEndRight:1}))),
  punch:table({Point:'B',Depth:.254,Perimeter:3.216,Ratio:.25,GlobalX:0,GlobalY:0,Combo:'U1',Status:'OK',Location:'Interior',
   ShrStrMax:250,ShrStrCap:1000,ReinfType:'None',Gamma_v2:.4,Gamma_v3:.4}),
  forces:table(...layers.flatMap(l=>[0,.5,1,1.5,2].flatMap(Station=>['Before','After'].map(Location=>({
   StripObject:'S1'+l,Station,Location,OutputCase:'NX_1',CaseType:'LinStatic',CutWidth:2,
   GlobalX:l==='A'?Station-1:0,GlobalY:l==='B'?Station-1:0,V2:12,M3:10}))))),
  flexure:table(...layers.flatMap(Layer=>[.5,1,1.5].map(Station=>({Layer,StripObject:'S1'+Layer,Station,ConcWidth:2,FTopCombo:null,FTopMoment:0,FTopArea:0,
   FTopAMin:0,FBotCombo:'U1',FBotArea:.002,FBotAMin:.001,VCombo:'U1',VCapacity:100,VForce:12,VArea:0,Status:'OK'}))))
 };
 return {input,tables,read:()=>readDesign(input,tables)(support,0)};
}
test('Normaliza resultantes y acero una sola vez y exige dimensiones, ejes y combinación',()=>{
 const {input,read}=fixture(),r=read();
 equal(r.demand([poly],input.combinations[0],'X').moment,5);
 equal(r.native.X.steel,1000);
 assert.ok(reinforce(2,.35,262,5,12,1000).steel>=1000);
 for(const [key,field,value] of [['loads','XDim',.5],['combos','ComboName','S1'],['punch','Depth',.2],['forces','GlobalX',2],
  ['preferences','CoverTop',.015],['flexure','FTopArea',.001],['forces','Location','After'],
  ['flexure','Station',1],['flexure','FBotArea',-.001]]){
  const f=fixture(),t=f.tables[key];
  t.values[t.fields.indexOf(field)]=value;
  assert.throws(f.read);
 }
});
test('No acepta el OK automático de borde ni la falta de estabilidad entre mallas',()=>{
 const {input,read}=fixture(),{native}=read();
 const a={...reinforce(2,.35,246,10,20,1000),momentCase:'U1',shearCase:'U1'};
 const make=V=>{
  const demand={net:{M:10,V:12,sides:[12,12]},strip:{M:10,V,sides:[V,V],bound:5},gradient:{V,sides:[V,V]}};
  const open=['Edge','Corner'].flatMap(location=>Array.from({length:4},()=>({location,ratio:.2})));
  return {native:structuredClone(native),base:'B',side:2,thickness:.35,X:{...a,depth:262},Y:a,ok:true,punch:{ratio:.3},
   pedestal:{width:.5,depth:.6},cover:80,fc:27.57,fy:413.68,aggregate:19,
   cases:[{id:'U1',safe:{X:demand,Y:demand,open}}]};
 };
 const b=make(12);
 b.native.alternatives={cases:[],matches:['Interior']};
 const initial=make(12),fine=structuredClone(b);
 initial.native.punch.ratio=.02885;
 fine.native.punch.ratio=.031086;
 assert.match(compareMeshes([initial],[fine])[0].warnings.join(' '),/Punzonamiento sensible/);
 initial.native.punch.ratio=.029261;
 fine.native.punch.ratio=.029723;
 const refined=compareMeshes([initial],[fine])[0];
 assert.doesNotMatch(refined.warnings.join(' '),/Punzonamiento sensible/);
 equal(refined.sensitivity.punch,.000462/.029261);
 const stable=compareMeshes([make(12)],[b])[0];
 assert.deepEqual(stable.warnings,stable.cage.warnings);
 assert.equal(stable.ok,false);
 assert.match(stable.warnings.join(' '),/sin altura/);
 const short={...b,pedestal:{width:.5,depth:1.2}};
 const review=compareMeshes([short],[short])[0];
 assert.equal(review.ok,false);
 assert.match(review.warnings.join(' '),/anclaje recto/);
 assert.throws(()=>compareMeshes([short],[b]),/Geometría/);
 b.native.punch.location='Edge';b.native.punch.perimeter=3.75;
 const result=compareMeshes([make(15)],[b])[0];
 assert.equal(result.ok,false);
 assert.match(result.warnings.join(' '),/punzonamiento.*Cortante X/i);
 equal(result.sensitivity.X.V.change,.2);
 assert.throws(()=>compareMeshes([make(12)],[{...b,side:3}]),/Geometría/);
 input.soil={mesh:.18};
 assert.ok(refineMesh(input)<.18);
 input.soil.mesh=.05;
 assert.throws(()=>refineMesh(input),/segunda malla/);
});
test('M3 cuadrático recupera V a d sin cruzar el salto de la carga central',()=>{
 const {shearFromMoment}=require('../connectors/safe/strips');
 const pairs=[0,.2,.65,1,1.2,1.7,2].flatMap(station=>['Before','After'].map(location=>{
  const left=station<1||station===1&&location==='Before';
  return {station,location,M:left?station**2:50+3*(2-station)**2};
 }));
 const [l,r]=shearFromMoment(pairs,2,.15);
 equal(l,1.7);equal(r,5.1);
 assert.throws(()=>shearFromMoment(pairs.slice(6),2,.15),/estaciones/);
});
test('Perímetros abiertos · simetría, presión interior y longitud de lados resistentes',()=>{
 const {openPunching,lengthAt}=require('../connectors/safe/perimeters');
 const {insidePressure}=require('../connectors/safe/design');
 const f={side:2,pedestal:{depth:.6,width:.4}},d=.2;
 const cells=[poly.map(p=>({...p,q:10}))];
 const results=openPunching(f,[0,0,-40,0,0,0],cells,d,insidePressure,27.57);
 assert.equal(results.length,8);
 equal(lengthAt('Interior',f,d),2.8);
 for(const p of results){
  equal(p.perimeter,lengthAt(p.location,f,d));
  const opposite=results.find(v=>v.sx===-p.sx&&v.sy===-p.sy);
  equal(p.ratio,opposite.ratio);
  equal(p.vu,40-10*(p.sx?1.4:.8)*(p.sy?1.3:.6));
 }
});
test('SAFE · exige las nueve hipótesis, rastrea el perímetro automático y rechaza cambios de equilibrio',()=>{
 const {verifyAlternatives,lengthAt}=require('../connectors/safe/perimeters');
 const {records}=require('../connectors/safe/analysis');
 const {input,tables}=fixture();
 const s=input.supports[0],ids=['U1'];
 tables.balance=table({OutputCase:'NX_1',CaseType:'LinStatic',FZ:40,MX:0,MY:0,X:0,Y:0,Z:0});
 const kinds=['Interior','Edge 1','Edge 2','Edge 3','Edge 4','Corner 1','Corner 2','Corner 3','Corner 4'];
 tables.alternatives=kinds.map(mode=>{
  const Location=mode.split(' ')[0],Perimeter=lengthAt(Location,s.footing,.254);
  return {mode,settings:table({UniqueName:'B',CheckPunchingShear:'Program Determined',LocationType:mode,Perimeter:'Auto',EffDepthType:'Auto',OpeningDef:'Auto',RebarType:'None'}),
   balance:structuredClone(tables.balance),messages:table({Type:'Information'}),combos:tables.combos,
   punch:table({...records(tables.punch)[0],Location,Perimeter})};
 });
 const auto={location:'Interior',perimeter:3.216,depth:.254,id:'U1',ratio:.25,stress:250,capacity:1000};
 const check=()=>verifyAlternatives(input,tables,ids)(s,auto);
 assert.deepEqual(check().matches,['Interior']);
 const edge=tables.alternatives[1];
 edge.punch=table({Point:'B',Status:'Not Calculated',Ratio:null});
 assert.equal(check().cases[1].ratio,null);
 edge.balance.values[2]=80;
 assert.throws(check,/equilibrio/);
 edge.balance.values[2]=40;
 tables.alternatives.pop();
 assert.throws(check,/nueve/);
});

test('SAFE · vértice interior desplazado, presión lineal y cortes por las dos direcciones',()=>{
 const cells=[];
 for(const x of [-1,0])for(const y of [-1,0]){
  cells.push([[x,y],[x+1,y],[x+1,y+1],[x,y+1]].map(([u,v])=>{
   if(!u&&!v){u=.035;v=-.02}
   return {x:u,y:v,q:10+2*u-3*v};
  }));
 }
 checkCells(cells,2,40);
 for(const axis of ['x','y']){
  const reference=cantilever([poly],axis,.25,.25),result=cantilever(cells,axis,.25,.25);
  equal(result.M,reference.M);
  equal(result.V,reference.V);
  for(const i of [0,1])equal(result.sides[i],reference.sides[i]);
 }
 assert.throws(()=>checkCells(cells.slice(1),2,40),/continuidad/);
 assert.throws(()=>checkCells([...cells,cells[0]],2,40),/superpuestas/);
 const inverted=structuredClone(cells);
 inverted[0].reverse();
 assert.throws(()=>checkCells(inverted,2,40),/invertida/);
 const separated=structuredClone(cells);
 separated[0][2].x+=.001;
 assert.throws(()=>checkCells(separated,2,40),/continuidad/);
 assert.throws(()=>checkCells(cells,2,41),/Desequilibrio/);
});

test('Refinamiento adicional · conserva alertas ajenas a la sensibilidad y respeta el límite inferior',()=>{
 const {additionalMesh}=require('../connectors/safe/design');
 const input={soil:{mesh:.089},supports:[4.6,2.25].map(side=>({footing:{side}}))};
 const warning='Punzonamiento sensible a la malla.';
 const unstable={ok:false,warnings:[warning],sensitivity:{punch:.0853}};
 const stable={ok:true,warnings:[],sensitivity:{punch:.0015}};
 assert.equal(additionalMesh(input,[stable,unstable]),.075);
 assert.equal(additionalMesh(input,[stable]),null);
 assert.equal(additionalMesh(input,[unstable,{...stable,ok:false,warnings:['Flexocompresión']}]),null);
 assert.equal(additionalMesh(input,[{...unstable,warnings:[warning,'Cortante X']}]),null);
 assert.equal(additionalMesh(input,[{...unstable,sensitivity:{punch:.05}}]),null);
 assert.equal(input.soil.mesh,.089);
 input.soil.mesh=.075;
 assert.equal(additionalMesh(input,[unstable]),null);
});

test('Malla local · refina solo apoyos sensibles cuando se agotan los pasos comunes',()=>{
 const {localRefinement,additionalMesh}=require('../connectors/safe/design');
 const {comparisonSteps}=require('../connectors/safe/integral-review');
 const supports=[2.8,2.85,2.55,2.8].map((side,i)=>({base:'P'+Math.floor(i/2)+'B'+(i%2?'R':'L'),footing:{side}}));
 const input={soil:{mesh:.075,checkPerimeters:true},supports};
 const design=supports.map(({base,footing},i)=>({base,side:footing.side,ok:!!(i%2),
  warnings:i%2?[]:['Punzonamiento sensible a la malla.'],sensitivity:{punch:i%2 ? .0499 : .132}}));
 const step=(mesh,counts)=>({mesh,safeVersion:'23',design:design.map(d=>({...d,mesh})),geometry:supports,
  rows:counts.map((n,i)=>({base:supports[i].base,nodes:(n+1)**2}))});
 const a=step(.145,[20,20,18,20]),b=step(.075,[38,38,34,38]),c=step(.075,[46,38,42,38]);
 assert.equal(additionalMesh(input,design),null);
 c.localMesh=localRefinement(input,design,b.rows);
 assert.deepEqual(c.localMesh,[{base:'P0BL',initial:38,divisions:46},{base:'P1BL',initial:34,divisions:42}]);
 const run=()=>comparisonSteps([a,b,c]);
 const [ref,,grids]=run();
 assert.deepEqual(ref.design.map(d=>d.mesh),[.075,.145,.075,.145]);
 assert.deepEqual(grids.map(g=>g.initial),[38,20,34,20]);
 assert.throws(()=>comparisonSteps([b,c]),/Historial/);
 const wrong=structuredClone(c);
 wrong.rows[0].nodes=39**2;
 assert.throws(()=>comparisonSteps([a,b,wrong]),/Divisiones/);
 c.rows[1].nodes=41**2;
 assert.throws(run,/Divisiones/);
 design[1].warnings.push('Cortante X');
 assert.equal(localRefinement(input,design,b.rows),null);
 design[1].warnings=[];
 input.soil.localMesh=c.localMesh;
 assert.equal(localRefinement(input,design,b.rows),null);
});
