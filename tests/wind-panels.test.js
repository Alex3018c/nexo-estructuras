'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const S=require('../session'),L=require('../loading'),M=require('../model');
const {createStaticPlan}=require('../connectors/etabs/static-plan');
const fixture=()=>JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/galpon-panos-viento.estruct'),'utf8'));
const near=(actual,expected)=>actual.forEach((value,i)=>assert.ok(Math.abs(value-expected[i])<1e-9,value+' != '+expected[i]));

test('paños de viento: fachada y faldones conservan fuerza, momento y sentido',()=>{
 const model=fixture(),plan=createStaticPlan(model);
 const [wall,west,east]=plan.static.windPanels;
 assert.equal(wall.area,30);
 near(wall.q,[1.95,0,0]);
 near(wall.force,[19.5,0,0]);
 near(west.force,[-6.3,0,25.2]);
 near(east.force,[6.3,0,25.2]);
 const wind=plan.static.cases.find(c=>c.id==='WX');
 near(wind.expectedForce,[19.5,0,50.4]);
 near(wind.expectedMoment,[151.2,-253.65,-58.5]);
 assert.equal(plan.static.loads.filter(load=>load.pattern==='WX').length,10);
 assert.equal(S.migrate(model).loadSetup.version,'0.3');
 assert.equal(L.review(model.loadSetup,model).warnings.some(s=>s.includes('WX')),false);
});

test('paños de viento: acepta borde opuesto invertido y rechaza paños sesgados o duplicados',()=>{
 const model=fixture(),panel=model.loadSetup.windPanels[0],edge=model.elements.find(e=>e.id===panel.edgeB);
 [edge.start,edge.end]=[edge.end,edge.start];
 near(L.compileWindPanel(panel,model).force,[19.5,0,0]);
 model.nodes.find(n=>n.id==='P1EL').x=.1;
 assert.throws(()=>M.assertModel(model),/rectángulo/);
 model.nodes.find(n=>n.id==='P1EL').x=0;
 model.loadSetup.windPanels.push({...panel,id:'Duplicado',edgeA:panel.edgeB,edgeB:panel.edgeA});
 assert.throws(()=>M.assertModel(model),/ya existe/);
 model.loadSetup.windPanels.pop();
 model.loadSetup.version='0.2';
 assert.throws(()=>M.assertModel(model),/0\.3/);
});


test('paños adyacentes: conserva la succión en cumbrera y omite la componente cancelada',()=>{
 const model=JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/galpon-dos-porticos-viento.estruct'),'utf8'));
 const loads=createStaticPlan(model).static.loads.filter(l=>l.target==='LC'&&l.pattern==='WX');
 assert.deepEqual(loads.map(l=>l.direction),['Z']);
 near(loads.map(l=>l.value),[2.1]);
});

test('viento NEC: presión por zona, orientación exterior y distribución coinciden con la referencia lineal',()=>{
 const {build}=require('../scripts/verify-galpon-nec-wind');
 const model=build(),c=model.loadSetup,plan=createStaticPlan(model),ref=createStaticPlan(build(true));
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/galpon-viento-nec.estruct'),'utf8')),model);
 const wall=plan.static.windPanels.find(p=>p.id==='WXO1'),roof=plan.static.windPanels.find(p=>p.id==='WXC3');
 near([wall.pressureCalculation.sigma,wall.pressureCalculation.correctedSpeed,wall.pressure],[.86,25.8,.33282]);
 near([roof.pressureCalculation.sigma,roof.pressureCalculation.exterior,roof.pressure],[.872,-.2566296,-.2966296]);
 for(const [i,row] of plan.static.outputRequests.entries()){
  near(row.expectedForce,ref.static.outputRequests[i].expectedForce);
  near(row.expectedMoment,ref.static.outputRequests[i].expectedMoment);
 }
 assert.equal(plan.static.combinations.filter(v=>v.purpose==='strength').length,15);
 assert.equal(plan.static.combinations.filter(v=>v.purpose==='service').length,5);
 assert.deepEqual(plan.static.combinations.find(v=>v.id==='V_U6_YM').terms,[{case:'D',factor:.9},{case:'WS',factor:1}]);
 c.windPanels[0].pressure=.5;
 assert.throws(()=>M.assertModel(model),/una sola fuente|oneOf/);
 delete c.windPanels[0].pressure;
 c.windSite.speed=20;
 assert.throws(()=>M.assertModel(model),/windSite\.speed|21/);
});

test('combinaciones de viento: los sentidos deben referenciar patrones lineales distintos',()=>{
 const {build}=require('../scripts/verify-galpon-nec-wind'),c=build().loadSetup;
 const refs={dead:'D',roof:'R',xPlus:'WX',xMinus:'WN',yPlus:'WY',yMinus:'WS'};
 c.cases.find(row=>row.id==='WY').terms[0].pattern='WX';
 assert.throws(()=>L.roofWindCombinations(c,refs),/patrón.*distinto/);
 assert.throws(()=>L.roofWindCombinations(c,{...refs,roof:'D'}),/seis casos distintos/);
});

test('viento longitudinal: hastiales de cinco barras, faldones de tres y equilibrio en 26 salidas',()=>{
 const {buildComplete}=require('../scripts/verify-galpon-nec-wind');
 const model=buildComplete(),plan=createStaticPlan(model).static,reference=createStaticPlan(buildComplete(true)).static;
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/galpon-viento-completo.estruct'),'utf8')),model);
 const triangle=plan.windPanels.find(p=>p.id==='WYH0'),roof=plan.windPanels.find(p=>p.id==='WYFO');
 assert.equal(triangle.area,9);
 assert.equal(triangle.receivers.length,5);
 near(triangle.force,[0,3.0795552,0]);
 near(triangle.centroid,[6,0,5.5]);
 near(roof.force,[-2.6696664,0,10.6786656]);
 assert.deepEqual(roof.receivers.map(r=>r.bar),['LEL','LOL','LC']);
 near(roof.receivers.map(r=>r.width),[Math.hypot(3,.75)/2,Math.hypot(3,.75),Math.hypot(3,.75)/2]);
 for(const [i,row] of plan.outputRequests.entries()){
  near(row.expectedForce,reference.outputRequests[i].expectedForce);
  near(row.expectedMoment,reference.outputRequests[i].expectedMoment);
 }
 const source=model.loadSetup.windPanels.find(p=>p.id==='WYH0');
 source.geometry.receivers.pop();assert.throws(()=>M.assertModel(model),/tres lados/);
});

test('paños sobre tres barras: admite espaciamiento desigual e impide una receptora fuera del plano',()=>{
 const model=require('../scripts/verify-galpon-nec-wind').buildComplete();
 const source=model.loadSetup.windPanels.find(p=>p.id==='WYFO');
 for(const n of model.nodes.filter(n=>['P0OL','P1OL'].includes(n.id))){n.x=2;n.z=5.5}
 source.geometry.receivers.reverse();
 const panel=L.compileWindPanel(source,model),unit=Math.hypot(1,.25);
 near(panel.receivers.map(r=>r.width),[unit,3*unit,2*unit]);
 model.nodes.find(n=>n.id==='P0OL').z+=.1;
 assert.throws(()=>L.compileWindPanel(source,model),/paralelas/);
});
