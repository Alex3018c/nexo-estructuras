'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const {verifyDemandCoverage,analyzeBase,analyzeWeldedEnd}=require('../connectors/etabs/galpon-connections');
const {solveBaseContact}=require('../connectors/etabs/base-contact');
const {tensionCone,useRatio}=require('../connectors/etabs/galpon-anchors');
const {restrainedWarping,faceActions,baseWeldGroup,baseLocalActions}=require('../connectors/etabs/galpon-details');
const {flexibleMesh}=require('../connectors/etabs/flexible-base');
const {integration}=require('../connectors/etabs/base-solid');

test('placa base: pierde contacto con momento excéntrico y con levantamiento',()=>{
 const rows=[{case:'compresión',vector:[0,0,202.5,0,0,0]},{case:'flexión',vector:[0,0,202.5,40,0,0]},
  {case:'levantamiento',vector:[3,4,-2,0,0,0]}];
 const base=analyzeBase({shape:'I',depth:.3,width:.25},rows);
 assert.equal(base.fullContact,1);
 assert.equal(base.lossOfContact,2);
 assert.ok(base.checks[0].demand>1);
 assert.ok(base.checks[1].demand>5);
 assert.ok(base.checks[2].demand>0);
 assert.equal(base.shear.value,5);
 assert.equal(base.netUplift.value,2);
 assert.equal(base.minimumPressure.case,'flexión');
});

test('contacto base: presión uniforme y cuatro anclajes simétricos en levantamiento puro',()=>{
 const model={side:.45,pitch:.355,anchorArea:.0028};
 const centered=solveBaseContact(model,[0,0,202.5,0,0,0]);
 assert.ok(Math.abs(centered.maximumPressure-1)<1e-10);
 assert.equal(centered.anchorTension,0);
 assert.equal(centered.fullContact,true);
 const lifted=solveBaseContact(model,[0,0,-8,0,0,0]);
 assert.equal(lifted.maximumPressure,0);
 assert.ok(Math.abs(lifted.anchorTension-2)<1e-10);
 assert.equal(lifted.fullContact,false);
});

test('unión soldada: la resultante y la tracción usan esfuerzos de un mismo caso',()=>{
 const section={depth:.42,width:.2,webThickness:.008,flangeThickness:.014},properties={area:.01,i2:1e-5,i3:1e-4};
 const checks=analyzeWeldedEnd(section,properties,345,[{case:'A',vector:[0,30,40,0,0,0]},
  {case:'B',vector:[100,0,10,0,1,-10]}]);
 assert.equal(checks[0].demand,50);
 assert.equal(checks[0].case,'A');
 assert.equal(checks[1].demand,41);
 assert.equal(checks[1].case,'B');
});

test('demandas del piloto: equilibrio por apoyo, estado final y estación',()=>{
 const plan={nodes:[{id:'BASE',x:2,y:0,z:0,restraint:Array(6).fill(true)},
  {id:'ALERO',x:2,y:0,z:4,restraint:Array(6).fill(false)},{id:'CENTRO',x:0,y:0,z:4,restraint:Array(6).fill(false)}],
 elements:[{id:'C',type:'column',section:'IC',start:'BASE',end:'ALERO'},{id:'V',type:'beam',section:'IV',start:'CENTRO',end:'ALERO'}]};
 const tag={case:'U1',step:'Step',number:1};
 const report={combinations:[tag],stability:{reactionChecks:[{case:'U1',reaction:[0,0,10]}]},connectionDemands:{version:1,
  base:{reference:[0,0,0],rows:[{...tag,vector:[0,0,10,1,-18,3]}]},
  joints:[{...tag,node:'BASE',vector:[0,0,10,1,2,3]}],
  members:[{...tag,node:'ALERO',member:'V',end:'j',station:2,vector:[1,2,3,4,5,6]}]}};
 assert.equal(verifyDemandCoverage(plan,report).maximumDifference,0);
 const row=report.connectionDemands.members[0];row.station=1;
 assert.throws(()=>verifyDemandCoverage(plan,report),/fuera del extremo/);
 row.station=2;row.number=0;
 assert.throws(()=>verifyDemandCoverage(plan,report),/estado final/);
 row.number=1;report.connectionDemands.joints[0].vector[4]=3;
 assert.throws(()=>verifyDemandCoverage(plan,report),/no restituyen/);
});

test('anclajes: descuenta el solape de conos y la excentricidad real del grupo activo',()=>{
 const anchors=[[-.1775,-.1775],[.1775,-.1775],[.1775,.1775],[-.1775,.1775]];
 assert.equal(tensionCone(anchors,[10,0,0,0],100),100);
 const symmetric=100*(1+355/540);
 assert.ok(Math.abs(tensionCone(anchors,[10,10,0,0],100)-symmetric)<1e-9);
 assert.ok(tensionCone(anchors,[19,1,0,0],100)<symmetric);
});

test('ACI D.7: usa demandas simultáneas y deja vigentes los límites individuales',()=>{
 assert.equal(useRatio(.8,.2),.8);
 assert.equal(useRatio(.2,1.1),1.1);
 assert.ok(useRatio(.7,.6)>1);
 assert.ok(useRatio(.6,.5)<1);
});

test('detalle del tirante: la excentricidad añade momentos sin disminuir la demanda original',()=>{
 const force=faceActions([30,10,4,2,3,5],12,0,.3,.5);
 assert.deepEqual(force,[30,10,4,4,3.6,21.5]);
});

test('alabeo impedido: el bimomento es nulo sin torsión y se aproxima a TL/2 en el tramo corto',()=>{
 const section={depth:.42,width:.2,flangeThickness:.014},material={E:2e8,poisson:.3};
 assert.deepEqual(restrainedWarping(section,2e-7,material,6,0),{bimoment:0,stress:0});
 const short=restrainedWarping(section,2e-7,material,.0001,10);
 assert.ok(Math.abs(short.bimoment-.0005)<1e-10);
 assert.ok(short.stress>0);
});

test('base: la tracción del perno flecta la franja neta y la soldadura toma la reacción centrada',()=>{
 const column={depth:.3,width:.25,webThickness:.01,flangeThickness:.016};
 const details={plateSide:450,plateFy:250,plateThickness:25,anchorPitch:355};
 const weld=baseWeldGroup(column,8);
 const force=baseLocalActions(column,details,weld,{vector:[0,0,20,0,0,0],anchorTension:10,maximumPressure:0});
 assert.ok(Math.abs(force.plateMoment-.8)<1e-10);
 assert.ok(Math.abs(force.weldStress-20000/weld.area)<1e-10);
 assert.ok(Math.abs(.90*250*28*force.requiredThickness**2/4e6-.8)<1e-10);
});

test('placa flexible: equilibra compresión centrada sin activar los anclajes',()=>{
 const column={depth:.3,width:.25,webThickness:.01,flangeThickness:.016};
 const model={plateSide:450,plateThickness:32,anchorPitch:355,anchorE:200000,anchorTensileArea:215.5,
  anchorStretchLength:307,bearingE:25000,bearingDepth:500};
 const area=450**2-4*32**2;
 const result=flexibleMesh(column,model,[0,0,area/1000,0,0,0],48);
 assert.ok(result.peakPressure>=1);
 assert.ok(result.contactFraction>.95);
 assert.ok(result.equilibrium<1e-7);
 assert.deepEqual(result.anchors,[0,0,0,0]);
 assert.ok(Math.max(...result.averageStress)-Math.min(...result.averageStress)<1e-6);
});

test('placa flexible: el momento biaxial genera contacto parcial y tracción en el lado opuesto',()=>{
 const column={depth:.3,width:.25,webThickness:.01,flangeThickness:.016};
 const model={plateSide:450,plateThickness:32,anchorPitch:355,anchorE:200000,anchorTensileArea:215.5,
  anchorStretchLength:307,bearingE:25000,bearingDepth:500};
 const result=flexibleMesh(column,model,[0,0,30,2,13,0],48);
 assert.ok(result.contactFraction>0&&result.contactFraction<1);
 assert.ok(result.anchors[1]>0&&result.anchors[2]>0);
 assert.equal(result.anchors[0],0);
 assert.ok(result.equilibrium<1e-7&&result.washerResidual<1e-7&&Math.max(...result.averageStress)>0);
 assert.ok(result.washerContact[1]>.9&&result.washerContact[2]>.9);
});

test('placa flexible: el refinamiento del borde circular reduce el error geométrico del agujero',()=>{
 const column={depth:.3,width:.25,webThickness:.01,flangeThickness:.016};
 const model={plateSide:450,plateThickness:32,anchorPitch:355,anchorE:200000,anchorTensileArea:215.5,
  anchorStretchLength:307,bearingE:25000,bearingDepth:500};
 const load=[0,0,100,0,0,0],circleArea=Math.PI*16**2;
 const coarse=flexibleMesh(column,model,load,32,20),refined=flexibleMesh(column,model,load,32,10);
 assert.ok(coarse.holeArea<refined.holeArea&&refined.holeArea<circleArea);
 assert.ok(refined.holeSagitta<coarse.holeSagitta&&refined.holeSegments>coarse.holeSegments);
 assert.ok((circleArea-refined.holeArea)/circleArea<.02);
});

test('sólido 3D: reproduce deformación uniforme y rotación rígida en un hexaedro distorsionado',()=>{
 const xy=[[0,0],[4,0],[3,3],[0,2]],height=8;
 const motion=[0,height].flatMap(z=>xy.flatMap(([x,y])=>[.01*x-.5*y,.5*x,.02*z]));
 let volume=0;
 integration(xy,height,(b,weight)=>{
  const strain=b.map(row=>row.reduce((s,v,i)=>s+v*motion[i],0));
  [.01,0,.02,0,0,0].forEach((expected,i)=>assert.ok(Math.abs(strain[i]-expected)<1e-12));
  volume+=weight;
 });
 assert.ok(Math.abs(volume-72)<1e-10);
});
