'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {compile,review}=require('../connectors/etabs/rc-beams');
const {createStaticPlan}=require('../connectors/etabs/static-plan');
function sample(){
 const m=JSON.parse(fs.readFileSync(require.resolve('../examples/losas-mixtas-0.20.estruct')));
 m.rcBeams={fy:420,fu:630,Es:200000,cover:40,top:20,bottom:16,tie:10,exposure:'interior'};
 return m;
}
test('Vigas · configuración opcional, d por signo y revisión',()=>{
 const m=sample(),a=createStaticPlan(m);
 assert.equal(a.rcBeams.bars.length,11);
 assert.deepEqual(a.rcBeams.sections.map(s=>[s.ct,s.cb,s.dPositive,s.dNegative]),[[60,58,392,390]]);
 const b=JSON.parse(JSON.stringify(m));b.rcBeams.cover=45;
 assert.notEqual(a.sourceHash,createStaticPlan(b).sourceHash);
 delete b.rcBeams;assert.equal(createStaticPlan(b).rcBeams,undefined);
});
test('Vigas · exposición, sección, materiales y espacio',()=>{
 for(const data of [{cover:39},{fy:500},{fu:400},{tie:8},{exposure:'weather'},{exposure:'ground',cover:74}]){
  const m=sample();Object.assign(m.rcBeams,data);assert.throws(()=>compile(m));
 }
 const m=sample();m.sections[1].width=.14;assert.throws(()=>compile(m),/Espacio/);
 m.sections[1].width=.3;m.materials[0].fc=19;assert.throws(()=>compile(m),/21 MPa/);
});
test('Vigas · separa servicio y resistencia, conserva discontinuidades y bloquea cortes alterados',()=>{
 const plan=createStaticPlan(sample()),{sourceHash,units,rcBeams}=plan,status='passed';
 const combinations=plan.static.combinations.map(c=>({case:c.id,status:'finished',
  frameForces:rcBeams.bars.flatMap(b=>[0,b.length/2,b.length/2,b.length].map((station,i)=>({
   frame:b.id,station,element:'a'+i,localAxesAngle:0,force:[i,2,3,4,5,c.purpose==='service'?999:[0,43,-20,0][i]]}))) }));
 const report={status,sourceHash,rcBeams,staticResults:{units,status,combinations}},run=()=>review(plan,{report});
 const {cuts,extremes,flexure}=run().beams[0];
 assert.equal(flexure.automatic.top.native,20);
 assert.equal(flexure.automatic.bottom.native,43);
 assert.equal(cuts.length,12);assert.equal(extremes.service.M3.max.force[5],999);
 assert.deepEqual(extremes.strength.M3.max.force,[1,2,3,4,5,43]);assert.equal(extremes.strength.M3.min.element,'a2');
 report.sourceHash='otra';assert.throws(run);report.sourceHash=sourceHash;
 report.rcBeams={};assert.throws(run);report.rcBeams=rcBeams;
 const first=combinations[0].frameForces[0];first.localAxesAngle=90;assert.throws(run);first.localAxesAngle=0;
 first.force[4]=NaN;assert.throws(run);combinations[0].frameForces.shift();assert.throws(run,/extremos/);
});
const flex=require('../connectors/etabs/rc-flexure');
const shear=require('../connectors/etabs/rc-shear');
function shearTrial(){
 const cfg=compile(sample()),s=cfg.sections[0],b={id:'V',start:'A',end:'B',length:5};
 const plan={rcBeams:cfg,nodes:['A','B','C','D'].map((id,i)=>({id,x:i%2*5,y:0,z:i<2?3:0})),
  elements:[b,{type:'column',start:'C',end:'A',section:'C'},{type:'column',start:'D',end:'B',section:'C'}],
  sections:[{id:'C',shape:'RECT',width:.4,depth:.4}],
  static:{patterns:[{id:'D',category:'dead',selfWeightMultiplier:1}],cases:[{id:'D',type:'linear_static',terms:[{pattern:'D',factor:1}]}]}};
 const cuts=[-60,0,60].map((v,i)=>({station:2.5*i,force:[0,v,0,0,0,0],combination:'U',purpose:'strength'}));
 cuts.push({...cuts[0],purpose:'service',force:[0,500,0,0,0,0]});
 const frameForces=cuts.slice(0,3).map(r=>({...r,frame:'V',localAxesAngle:0,force:[0,r.force[1]/2,0,0,0,0]}));
 const results={cases:[{case:'D',status:'finished',frameForces}]};
 const a=flex.design(cfg,s,cuts,flex.settings(),b.id).automatic;
 return {run:(opts,ext)=>shear.design(plan,results,b,s,cuts,a,opts,ext),plan,b,cuts,frameForces};
}
test('Cortante · caras, carga muerta a d/2, doble curvatura, paso y resistencia',()=>{
 const {run}=shearTrial(),v=run();
 assert.equal(v.analysis,60);assert.equal(v.span,4.6);assert.equal(v.d,392);assert.equal(v.vc,0);
 assert.ok(Math.abs(v.probable.vug-(30-12*(.2+.196)))<1e-9);
 const force=2*Math.PI*8**2*525;
 const mp=force*(392-force/(2*.85*28*300))/1e6;
 assert.ok(Math.abs(v.probable.vu-(2*mp/4.208+v.probable.vug))<1e-9);
 assert.equal(v.end.spacing,95);assert.equal(v.middle.spacing,195);assert.equal(v.first,50);assert.equal(v.zoneLength,900);
 assert.equal(v.withinSpacingAndStrength,true);
 assert.equal(run({vu:0}).demand,v.demand);
 assert.equal(run({end:105}).end.ok,false);assert.equal(run({vu:500}).withinSpacingAndStrength,false);
 assert.equal(run({span:4.2,vug:40}).probable.vug,40);
 assert.throws(()=>run({span:6}));assert.throws(()=>shear.settings({vug:0},''));assert.throws(()=>shear.settings({middle:0},'V'));
});
test('Cortante · no supone empotramiento, carga lineal ni aporte de losa',()=>{
 const {run,b,plan,frameForces}=shearTrial();
 b.releases={i:{m3:true}};assert.equal(run().probable,null);delete b.releases;
 frameForces[1].force[1]=10;assert.equal(run().probable,null);
 plan.floorSystem={};assert.equal(run({vug:33}).probable,null);
});
test('Cortante · compara solo resistencia por estación y conserva torsión por separado',()=>{
 const {run}=shearTrial();
 const rows=[{station:0,vc:'NX_B_U',av:250,tt:0},{station:2.5,vc:'NX_B_U',av:0,tt:80}];
 const v=run({},rows);assert.deepEqual(v.comparison.points.map(p=>p.delta),[0,0]);
 assert.equal(v.comparison.complete,false);
 assert.throws(()=>run({},[{station:0,tl:20}]),/Falta Av/);
 assert.equal(v.comparison.points[1].tt,80);rows[1].vc='NX_B_S';assert.throws(()=>run({},rows),/incompatible/);
});
test('Torsión · interacción simultánea, umbral, paso, sobrecarga y ensayo manual',()=>{
 const {cuts,run}=shearTrial();
 cuts[3].force[3]=100;
 assert.equal(run().torsion.active,false);
 cuts[1].force[3]=-8;
 const v=run(),t=v.torsion;
 assert.ok(Math.abs(t.geometry.threshold-4.00216)<.0001);
 assert.equal(t.geometry.ph,1140);assert.equal(t.maxSpacing,142.5);
 assert.equal(v.middle.spacing,140);
 assert.ok(Math.abs(t.transverse.at-8e9/(1.5*.85*210*360*420))<1e-6);
 assert.equal(t.transverse.v2,0);
 assert.ok(Math.abs(t.combined.required-Math.max(2*t.transverse.at,60e6/(.75*420*392)))<1e-6);
 assert.ok(Math.abs(2*(t.perHorizontal+t.perVertical)-t.longitudinal.al)<1e-6);
 assert.equal(run({vu:100,tu:8}).torsion.combined.combination,'Manual');
 assert.throws(()=>shear.settings({tu:1},'V'),/simultáneo/);
 assert.throws(()=>shear.settings({tu:-1,vu:20},'V'));
 assert.equal(run({vu:0,tu:60}).withinSpacingAndStrength,false);
 assert.ok(run({vu:0,tu:60}).torsion.interaction.ratio>1);
});
test('Torsión · diez diferencias del piloto, sin elegir el lado por el valor del armado',()=>{
 const {run,cuts}=shearTrial(),external=[];
 cuts.length=0;
 function add(station,element,elementStation,v,t,av,avReq,tt,tl){
  cuts.push({purpose:'strength',combination:'R2',station,element,elementStation,force:[0,v,0,t,0,0]});
  external.push({station,vc:'NX_B_R2',ttCombo:'NX_B_R2',tlCombo:'NX_B_R2',av,avReq,tt,tl});
 }
 for(const x of [0,1,3,4]){
  if(x===3)add(x,'L',1,32.459,2.46665,0,0,0,0);
  add(x,'A',x===3?0:x%2, x===1||x===3?43.239:68.263,6.369874,0,316.858,158.429,535.616);
  if(x===1)add(x,'R',0,32.459,2.46665,0,0,0,0);
 }
 for(const x of [.2,.4,.6,.8])add(x,'B',x,11.45,4.131289,44.4964,250,102.7518,573.8722);
 cuts.reverse();
 const c=run({},external).comparison;
 assert.equal(c.points.filter(p=>Math.abs(p.originalDelta)>.1).length,10);
 assert.equal(c.complete,true);assert.equal(c.differences,0);
 assert.equal(c.points[2].element,'R');
 external[0].tl+=1;assert.equal(run({},external).comparison.differences,1);
 external[0].tlCombo='NX_B_MISSING';assert.throws(()=>run({},external),/incompatible/);
 external[0].tlCombo='NX_B_R2';external.splice(2,1);assert.throws(()=>run({},external),/ambiguo/);
});
test('Vigas · mínimo manual persiste y cambia la huella sin perder los preajustes',()=>{
 const m=sample(),old=createStaticPlan(m);
 Object.assign(m.rcBeams,{exposure:'manual',manualMin:33.5,cover:34});
 const p=createStaticPlan(JSON.parse(JSON.stringify(m)));
 assert.notEqual(p.sourceHash,old.sourceHash);assert.equal(p.rcBeams.min,33.5);
 m.rcBeams.cover=33;assert.throws(()=>compile(m));delete m.rcBeams.manualMin;assert.throws(()=>compile(m));
});
test('Flexión · viga simple, selección, límites, signo y armado manual insuficiente',()=>{
 const cfg=compile(sample()),s=cfg.sections[0],cuts=[79.65,-10].map(m=>({purpose:'strength',force:[0,0,0,0,0,m]}));
 const solve=o=>flex.design(cfg,s,cuts,flex.settings(o,cfg.bars),cfg.bars[0].id);
 const {automatic:a,manual:m,rho}=solve({bottom:{count:2,diameter:12,moment:0}});
 assert.ok(Math.abs(a.bottom.ref-561.16375)<.001);
 assert.equal(a.bottom.selection.d,394);assert.equal(a.bottom.selection.n,5);
 assert.ok(a.top.selection.area>=a.top.selection.asMin&&a.bottom.selection.area<=a.bottom.selection.asMax);
 assert.ok(Math.abs(rho.min-1/300)<1e-10);assert.ok(rho.max<=.025);
 assert.equal(m.feasible,false);assert.equal(m.bottom.native,79.65);assert.ok(m.bottom.selection.issues.includes('Demanda ETABS'));
 assert.equal(solve({top:{count:10,diameter:32}}).manual.feasible,false);
 assert.equal(solve({bottom:{minArea:580,maxArea:600}}).manual.feasible,false);
 assert.equal(solve({top:{maxPct:.2}}).manual.feasible,false);
 assert.ok(solve({top:{minPct:.5}}).manual.top.selection.pct>=.5);
 assert.equal(solve({bottom:{moment:1e5}}).manual.feasible,false);
 assert.throws(()=>solve({aggregate:0}));assert.throws(()=>solve({beam:'inexistente'}));
});
test('Flexión · contraste externo no sustituye M3 y rechaza otra revisión o cortes incompletos',()=>{
 const cfg=compile(sample()),s=cfg.sections[0],cuts=[0,4].map(station=>({station,combination:'U',purpose:'strength',force:[0,0,0,0,0,20]}));
 const rows=cuts.map(c=>({station:c.station,beam:'A',frame:'x',tc:'NX_B_U',bc:'NX_B_U',top:536,bot:495}));
 const plan={sourceHash:'h',rcBeams:{bars:[{id:'A'}]}},data={sourceHash:'h',version:'23',code:'ACI 318-14',rows};
 const read=()=>flex.comparison(data,plan,{etabsFileVersion:'23',elementMap:{A:'x'}}).get('A');
 const solve=()=>flex.design(cfg,s,cuts,flex.settings(), 'A',read());
 const f=solve();assert.ok(f.automatic.top.selection.area<536);assert.ok(f.combined.top.selection.area>=536);
 assert.equal(f.combined.bottom.native,20);
 data.sourceHash='otro';assert.throws(read);data.sourceHash='h';rows.pop();assert.throws(solve);
});
