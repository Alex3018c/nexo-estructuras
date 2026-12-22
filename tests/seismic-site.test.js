'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const S=require('../connectors/etabs/nec-spectrum'),{Session}=require('../session');
const {prepareNecDesign}=require('../connectors/etabs/nec-design');
const {createStaticPlan}=require('../connectors/etabs/static-plan');
function mixed(){return JSON.parse(fs.readFileSync(require.resolve('../examples/losas-mixtas-0.20.estruct'),'utf8'))}
function site(city='Quito',profile='D',category='ordinary'){
 const [province,,cities]=S.locations.find(row=>Object.hasOwn(row[2],city)),zone=cities[city];
 return {city,soilProfile:profile,seismic:{edition:'NEC-SE-DS 2015',method:'table',province,zone,z:S.zoneValues[zone-1],category,reference:'Supuesto ficticio para ensayo'}};
}
test('NEC §10.2 · seis zonas y excepciones regionales en losas mixtas',()=>{
 assert.equal(S.locations.length,24);
 for(const [city,z,eta] of [['Nueva Loja',.15,2.6],['Cuenca',.25,2.48],['Puyo',.3,2.6],['Guaranda',.35,2.48],['Quito',.4,2.48],['Guayaquil',.4,1.8],['Manta',.5,1.8],['Esmeraldas',.5,2.48]]){
  const m=mixed(),p=S.assignSite(m.project,site(city));
  assert.equal(p.z,z);assert.equal(p.eta,eta);
  require('../model').assertModel(m);
 }
 const {fa,fd,fs,tc}=S.siteParameters(site());
 assert.deepEqual([fa,fd,fs],[1.2,1.19,1.28]);
 assert.ok(Math.abs(tc-.55*1.28*1.19/1.2)<1e-12);
 assert.equal(S.siteParameters(site('Nueva Loja','E')).tl,4);
 assert.equal(S.siteParameters(site('Quito','D')).tl,2.4*1.19);
});
test('NEC · proyecto portable, invalidación, deshacer y recuperación de la configuración',()=>{
 const m=mixed(),x=new Session(m),initial=createStaticPlan(x.current);
 x.change('Ubicación',draft=>S.assignSite(draft.project,site()));
 const reloaded=new Session(JSON.parse(JSON.stringify(x.current)));
 assert.deepEqual(reloaded.current.project.site,site());
 require('../contract').validate(reloaded.current);
 const plan=createStaticPlan(reloaded.current);
 assert.notEqual(plan.sourceHash,initial.sourceHash);
 assert.deepEqual(plan.static,initial.static);
 assert.deepEqual(plan.floorSystem,initial.floorSystem);
 x.undo();assert.deepEqual(x.current.project.site,m.project.site);
 x.redo();assert.deepEqual(x.current.project.site,site());
});
test('NEC · zona VI manual, provincia sin ciudad tabulada y suelo F sin espectro automático',()=>{
 const s=site('Manta');
 s.seismic.z=.54;assert.throws(()=>S.siteParameters(s),/zona/);
 Object.assign(s.seismic,{method:'manual',province:'Galápagos'});s.city='Sitio de ensayo';
 assert.equal(S.siteParameters(s).eta,2.48);
 s.seismic.z=.49;assert.throws(()=>S.siteParameters(s),/zona/);
 const p=mixed().project;S.assignSite(p,site('Quito','F'));
 assert.equal(S.checkSite(p).spectrum,undefined);
 assert.throws(()=>S.checkSite(p,{family:'NEC'}),/estudio/);
});
test('NEC · evita contradicciones con el espectro almacenado y conserva la curva manual',()=>{
 const p=mixed().project;p.dynamicSetup={modes:9,spectrum:{family:'NEC'}};
 S.assignSite(p,site('Cuenca','E'));assert.equal(p.dynamicSetup.spectrum.zone,2);
 p.dynamicSetup.spectrum.zone=5;assert.throws(()=>S.checkSite(p),/difiere/);
 S.assignSite(p,site('Quito'));p.site.city='Guayaquil';assert.throws(()=>S.checkSite(p),/población/);
 const curve={family:'international',points:[[0,.1],[1,.3]],damping:.05};p.dynamicSetup.spectrum=curve;
 S.assignSite(p,site('Guayaquil'));assert.equal(p.dynamicSetup.spectrum,curve);
});
test('NEC tabla 6 · aplica I una sola vez al diseño y deja intacto el espectro elástico',()=>{
 const input={occupancy:'general',dead:['G'],live:[],regularity:'regular',phiP:1,phiE:1,r:5,taX:.4,taY:.5};
 const patterns=[{id:'G',type:'Dead',selfWeight:1}];
 for(const [category,i] of [['ordinary',1],['special',1.3],['essential',1.5]]){
  const s=site('Quito','D',category),p=S.siteParameters(s);
  assert.equal(p.importance,i);assert.deepEqual(p.spectrum,S.siteParameters(site()).spectrum);
  assert.equal(prepareNecDesign(input,patterns,p.importance).dynamicFactor,i/5);
 }
 const s=site();s.seismic.structure={...input,system:'Prueba',phiE:.9};
 assert.throws(()=>S.siteParameters(s),/regular/);
 assert.throws(()=>prepareNecDesign(input,patterns,2),/Importancia/);
});

test('Formulario sísmico · asigna el sitio, lo recupera y limpia datos geotécnicos al cambiar población',()=>{
 const vm=require('node:vm'),model=mixed(),controls=new Map();
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 class Control{
  constructor(){this.value='';this.checked=false;this.options=[]}
  add(option){this.options.push(option)}
  get valueAsNumber(){return this.value===''?NaN:Number(this.value)}
  replaceChildren(...options){this.options=options;this.value=''}
  reset(){}
  close(){this.open=false}
  showModal(){this.open=true}
 }
 function $(id){
  assert.ok(html.includes('id="'+id.slice(1)+'"'),id);
  if(!controls.has(id))controls.set(id,new Control());
  return controls.get(id);
 }
 const context={model,$,NexoSpectrum:S,structuredClone,Option:class{constructor(label,value){this.value=value}},
  applyChange:(label,fn)=>{fn(model);require('../model').assertModel(model);return true}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../seismic-site-ui.js'),'utf8'),context);
 const select=(key,value)=>{const target=$('#site'+key);target.value=value;$('#siteForm').oninput({target})};
 $('#openSite').onclick();select('Province','Pichincha');select('Town','Quito');
 select('Profile','D');select('Category','essential');select('Reference','Prueba ficticia');
 assert.match($('#sitePreview').textContent,/I 1.5/);
 $('#siteForm').onsubmit({preventDefault(){}});
 assert.equal(model.project.site.city,'Quito');
 $('#openSite').onclick();assert.equal($('#siteProfile').value,'D');
 $('#siteHasStructure').checked=true;$('#siteRun').checked=true;
 select('System','Pórtico de ensayo');select('Regular','regular');select('R','5');
 select('Use','general');select('PeriodX','rcFrame');
 assert.equal($('#siteSave').disabled,true);
 select('PeriodY','steelBraced');select('DriftMaterial','frame');
 assert.match($('#sitePreview').textContent,/80 %/);
 select('AutoRegularity','roof');select('Checks','D1 - 200 300');
 assert.equal($('#siteRegular').disabled,true);
 $('#siteForm').onsubmit({preventDefault(){}});
 $('#openSite').onclick();
 assert.equal($('#sitePeriodY').value,'steelBraced');
 assert.equal($('#siteDriftMaterial').value,'frame');
 assert.equal($('#siteAutoRegularity').value,'roof');
 assert.equal($('#siteChecks').value,'D1 - 200 300');
 $('#siteMechanics').checked=true;select('PeriodY','rcFrame');
 select('Bars','C400 20 10 100 40 420');
 $('#siteForm').onsubmit({preventDefault(){}});$('#openSite').onclick();
 assert.equal($('#siteMechanics').checked,true);
 assert.equal($('#siteBars').value,'C400 20 10 100 40 420');
 assert.equal(model.project.site.seismic.analysis.floorChecks,undefined);
 assert.equal(createStaticPlan(model).buildingSpectrum.baseShear.systems[0],'rcFrame');
 select('Town','Cayambe');assert.equal($('#siteProfile').value,'');assert.equal($('#siteReference').value,'');
 assert.equal($('#siteSave').disabled,true);
 $('#siteCancel').onclick();assert.equal(model.project.site.city,'Quito');
});

function spectralModel(use='general'){
 const m=mixed(),s=site();
 s.seismic.structure={system:'Pórtico de ensayo',regularity:'regular',r:5,phiP:1,phiE:1};
 s.seismic.analysis={occupancy:use,modes:12};
 S.assignSite(m.project,s);
 return m;
}
test('Losas mixtas · ensayo manual por proyecto y retorno a opciones NEC',()=>{
 const m=spectralModel(),s=m.project.site.seismic;
 const initial=createStaticPlan(m);
 s.manualImportance=1.35;
 Object.assign(s.analysis,{livePercent:15,timeX:.57,timeY:.64,driftPct:1.6,periodSystems:['rcFrame','rcFrame'],driftMaterial:'frame'});
 const session=new Session(m),next=new Session(JSON.parse(JSON.stringify(session.fileModel())));
 const p=createStaticPlan(next.current),cfg=p.buildingSpectrum;
 assert.notEqual(initial.sourceHash,p.sourceHash);
 assert.deepEqual(cfg.baseShear.ta,[.57,.64]);assert.equal(cfg.importance,1.35);
 assert.equal(cfg.review.limit,.016);assert.ok(Math.abs(cfg.weightKN-408.16)<1e-7);
 s.analysis.livePercent=0;assert.equal(createStaticPlan(m).buildingSpectrum.weightKN,initial.buildingSpectrum.weightKN);
 s.analysis.livePercent=101;assert.throws(()=>createStaticPlan(m));
});
test('Losas mixtas · peso reactivo, escala, diafragmas y casos espectrales independientes',()=>{
 const m=spectralModel(),plan=createStaticPlan(m),cfg=plan.buildingSpectrum;
 assert.ok(Math.abs(cfg.weightKN-384.16)<1e-8);
 assert.ok(Math.abs(cfg.scale-9.80665/5)<1e-12);
 assert.equal(cfg.spectrum.points.length,254);
 assert.deepEqual(cfg.cases.map(c=>c.axis),[0,1]);
 assert.deepEqual(plan.floorSystem.diaphragms.map(d=>[d.z,d.nodes.length]),[[3,6],[6,4]]);
 assert.deepEqual(plan.static.combinations.map(c=>c.id),['S','R1','R2']);
 assert.equal(createStaticPlan(mixed()).buildingSpectrum,undefined);
 const b=createStaticPlan(spectralModel('storage')).buildingSpectrum;
 assert.ok(Math.abs(b.weightKN-424.16)<1e-8);
 assert.deepEqual(b.weight.map(t=>[t.pattern,t.factor]),[['NX_P_G',1],['NX_P_L',.25]]);
 m.project.site.seismic.category='essential';
 const high=createStaticPlan(m).buildingSpectrum;
 assert.ok(Math.abs(high.scale-9.80665*1.5/5)<1e-10);
 assert.deepEqual(cfg.spectrum,high.spectrum);
});
test('Espectro automático · bloquea doble conteo, suelo especial y uso sin justificar',()=>{
 const m=spectralModel();
 m.loadSetup.mass.includeSelfMass=true;assert.throws(()=>createStaticPlan(m),/masa/);
 m.loadSetup.mass.includeSelfMass=false;m.project.site.soilProfile='F';
 assert.throws(()=>createStaticPlan(m),/suelo F/);
 m.project.site.soilProfile='D';m.project.site.seismic.analysis.occupancy='';
 assert.throws(()=>createStaticPlan(m),/uso para masa/);
});
test('Espectro · exige masa y ambas respuestas consistentes tras reabrir el EDB',()=>{
 const {verifyBuildingSpectrum}=require('../connectors/etabs/building-spectrum');
 const plan=createStaticPlan(spectralModel()),cfg=plan.buildingSpectrum;
 const x={designReady:false,points:cfg.spectrum.points.length,weightKN:cfg.weightKN,scale:cfg.scale,mass:{mass:cfg.mass},participation:[1,.95],
  cases:cfg.cases.map(c=>({...c,reactions:[{step:'Max',values:[1,2,0,3,4,5]}]}))};
 const report={buildingSpectrum:x,reopenedSpectrum:structuredClone(x)},check=()=>verifyBuildingSpectrum(report,plan);
 check();report.reopenedSpectrum.mass.mass+=1;assert.throws(check,/Masa/);
 report.reopenedSpectrum=structuredClone(x);report.reopenedSpectrum.cases[1].reactions[0].values[1]=0;
 assert.throws(check,/NEXO_SPECTRAL_Y/);
});

test('Método 1 · sistemas por eje, base común, altura relativa y regularidad declarada',()=>{
 const m=spectralModel(),s=m.project.site.seismic;
 const base=()=>createStaticPlan(m).buildingSpectrum.baseShear;
 assert.equal(base(),undefined);
 s.analysis.periodSystems=['rcFrame','steelBraced'];
 assert.deepEqual(base().ta,[.055*6**.9,.073*6**.75]);
 assert.equal(base().minimumRatio,.8);
 Object.assign(s.structure,{regularity:'irregular',phiP:.9});
 s.analysis.periodSystems=['walls','steelFrame'];
 assert.deepEqual(base().ta,[.055*6**.75,.072*6**.8]);
 assert.equal(base().minimumRatio,.85);
 s.analysis.periodSystems[0]='';
 assert.throws(()=>S.siteParameters(m.project.site),/ambas direcciones/);
 s.analysis.periodSystems[0]='rcFrame';
 m.nodes.find(n=>n.z===3).support='fixed';
 assert.throws(base,/base común/);
});
test('Modal · contrasta períodos, sumas, mínimo por eje y prohíbe reducir el cortante',()=>{
 const {verifyBuildingSpectrum}=require('../connectors/etabs/building-spectrum');
 const m=spectralModel();
 m.project.site.seismic.analysis.periodSystems=['rcFrame','rcFrame'];
 const plan=createStaticPlan(m),cfg=plan.buildingSpectrum,v=384.16*2.48*.4*1.2/5;
 const x={designReady:false,points:254,weightKN:384.16,scale:cfg.scale,mass:{mass:cfg.mass},participation:[.95,.9],
  modes:[{mode:1,period:.2,ux:.95,uy:0,rz:0,sumX:.95,sumY:0,sumRz:0},
   {mode:2,period:.15,ux:0,uy:.9,rz:.1,sumX:.95,sumY:.9,sumRz:.1}],
  adjustments:cfg.cases.map(({axis,name})=>{
   const unscaled=axis?100:50,factor=Math.max(1,.8*v/unscaled);
   return {name,unscaled,static:v,minimum:.8*v,minimumRatio:.8,ta:.055*6**.9,height:6,factor,finalScale:cfg.scale*factor};
  }),
  cases:cfg.cases.map(c=>({...c,reactions:[{step:'Max',values:[.8*v,100,0,0,0,0]}]}))};
 const check=y=>verifyBuildingSpectrum({buildingSpectrum:x,reopenedSpectrum:y},plan);
 check(structuredClone(x));
 for(const mutate of [r=>r.modes.pop(),r=>r.modes[0].period=.3,r=>r.modes[1].sumY=.91,
  r=>r.modes[1].rz=NaN,r=>r.participation[1]=.899,r=>r.adjustments[1].factor=.8,
  r=>r.adjustments[0].finalScale=cfg.scale,r=>r.adjustments[0].minimum=0]){
  const y=structuredClone(x);mutate(y);assert.throws(()=>check(y));
 }
});

function building324(){
 const m=spectralModel();
 Object.assign(m.project.site.seismic.analysis,{periodSystems:['rcFrame','rcFrame'],driftMaterial:'frame'});
 return m;
}
test('Revisión por piso · separa W y D+L, requiere diafragmas rígidos y ambos sistemas',()=>{
 const m=building324(),cfg=createStaticPlan(m).buildingSpectrum;
 assert.equal(cfg.cases.length,6);
 assert.deepEqual(cfg.cases.slice(2).map(c=>c.shift),[[0,.05],[0,-.05],[.05,0],[-.05,0]]);
 assert.equal(cfg.review.limit,.02);
 assert.ok(Math.abs(cfg.review.gravityKN-cfg.weightKN-160)<1e-8);
 assert.deepEqual(cfg.review.levels.map(l=>l.span),[[8,4],[4,4]]);
 m.project.site.seismic.analysis.driftMaterial='masonry';
 assert.equal(createStaticPlan(m).buildingSpectrum.review.limit,.01);
 m.floorSystem.diaphragms[0].rigid=false;
 assert.throws(()=>createStaticPlan(m),/rígido/);
 delete m.project.site.seismic.analysis.periodSystems;
 assert.throws(()=>S.siteParameters(m.project.site),/ambos sistemas/);
});

test('Método 2, estabilidad, extremos y envolvente direccional · comprueba magnitudes y rechaza pérdidas',()=>{
 const {compareDetails}=require('../connectors/etabs/building-review');
 const cfg=createStaticPlan(building324()).buildingSpectrum;
 const d={gravity:['CENTRO','XPOS','XNEG','YPOS','YNEG'].map(k=>({case:'NEXO_INICIAL_'+k,reaction:544.16})),
  variants:[],qi:[],review:{drifts:[],displacements:[],directional:[]}};
 const v=384.16*2.48*.4*1.2/5;
 for(const [i,{story,span}] of cfg.review.levels.entries()){
  for(const axis of ['X','Y']){
   d.qi.push({axis,story,height:3,gravity:i?144:544.16,mass:15,u:.001*(i+1),drift:.001,shear:i?v*2/3:v});
   for(const x of ['POS','NEG'])for(const y of ['POS','NEG'])
    d.review.directional.push({axis,story,case:'NEXO_SRSS_X'+x+'_Y'+y,values:[i ? .006 : .001]});
  }
  for(const c of cfg.cases){
   const item={story,case:c.name,axis:'XY'[c.axis]};
   d.review.drifts.push({...item,values:[.0008]});
   d.review.displacements.push({...item,values:[.002,.0018]});
   if(c.suffix)d.variants.push({story,name:c.name,dx:c.shift[0]*span[0],dy:c.shift[1]*span[1],mass:15,
    edge:{maximum:.003,average:.002,span:span[1-c.axis]},participation:[1,.98]});
  }
 }
 const r=compareDetails(cfg,d,structuredClone(d));
 assert.ok(Math.abs(r.periods[0].t2-2*Math.PI*Math.sqrt(15*.000005/(v*.005/3)))<1e-9);
 assert.equal(r.periods[0].adopted,r.periods[0].t2);
 assert.equal(r.stories[0].withinDrift,true);
 assert.equal(r.stories[1].withinDrift,false);
 assert.equal(r.torsion[0].ax,1.5625);
 assert.equal(r.requiresAx,true);
 assert.equal(r.appliedAx,false);
 const a=structuredClone(d);
 a.ax={rows:[],gravity:[],cases:[],adjustments:[],directional:d.review.directional.map(v=>({...v,case:v.case.replace('SRSS_','AX_SRSS_'),values:[.008]}))};
 for(const c of cfg.review.axCases){
  a.ax.gravity.push({case:'NEXO_INICIAL_'+c.suffix,reaction:544.16});
  a.ax.adjustments.push({name:c.name,static:v,unscaled:v,factor:1,minimum:.8*v});
  a.ax.cases.push({name:c.name,base:[{step:'Max',values:[v,v,0,0,0,0]}]});
  for(const b of d.variants.filter(t=>t.name===c.name.replace('_AX_','_')))
   a.ax.rows.push({...b,name:c.name,dx:b.dx*1.5625,dy:b.dy*1.5625,inertia:45,original:45});
 }
 const result=compareDetails(cfg,a,structuredClone(a));
 assert.equal(result.appliedAx,true);assert.equal(result.stories[0].inelastic,.03);
 for(const alter of [x=>x.gravity.pop(),x=>x.qi[0].u*=2,x=>x.review.directional.pop(),
   x=>x.variants[0].dy*=-1,x=>x.ax.rows[0].inertia++,x=>x.ax.rows[0].dy=0,x=>x.ax.cases.pop()]){
  const wrong=structuredClone(a);alter(wrong);assert.throws(()=>compareDetails(cfg,a,wrong));
 }
});

const regularity=require('../connectors/etabs/building-regularity');
test('NEC 3.2.5 · entrantes y huecos sobre la unión de paños, sin confundir el exterior',()=>{
 const rect=(x,y,w=1,h=1)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(([x,y])=>({x,y}));
 const l=regularity.footprint([rect(0,0),rect(1,0),rect(0,1)]);
 assert.deepEqual(l.corners,[[.5,.5]]);assert.equal(l.openRatio,0);
 const ring=regularity.footprint([rect(0,0,10),rect(0,9,10),rect(0,1,1,8),rect(9,1,1,8)]);
 assert.equal(ring.openRatio,.64);assert.equal(ring.area,36);assert.equal(ring.corners.length,0);
 assert.throws(()=>regularity.footprint([rect(0,0),rect(2,0)]),/desconectados/);
 assert.throws(()=>regularity.footprint([rect(0,0),rect(0,0)]),/solapados/);
});
function sample325(){
 const m=building324();
 m.project.site.seismic.analysis.autoRegularity='roof';
 const cfg=createStaticPlan(m).buildingSpectrum;
 const driftEdges=cfg.auto.floors.flatMap(f=>cfg.cases.slice(2).map(c=>({story:f.story,name:c.name,
   ends:f.edges[c.axis].map((e,i)=>({id:e.ids[0],drift:i ? .002 : .003}))})));
 const state={details:{driftEdges},adjustments:[{static:90},{static:90}]};
 const review={stories:cfg.auto.floors.flatMap((f,i)=>['X','Y'].map(axis=>({story:f.story,axis,mass:i ? 10 : 20,drift:.001,shear:100}))),
  periods:[0,1].map(()=>({change:.1,adopted:.2,baseKN:90}))};
 return {cfg,state,review,check:()=>regularity.evaluate(cfg,state,review)};
}
test('NEC tablas 13 y 14 · deriva de borde, cubierta liviana y agrupación de penalizaciones',()=>{
 const {cfg,state,review,check}=sample325();
 assert.equal(check().phiP,1);
 assert.equal(check().rows[0].E2,false);
 assert.equal(check().rows[0].E3,true);
 assert.equal(check().phiE,.9);
 cfg.auto.roof=false;
 const [a,b]=cfg.auto.floors;
 a.values=[49,69,70];b.values=[100,100,100];
 a.skew=true;a.corners=[[.16,.16]];
 state.details.driftEdges[0].ends[0].drift=.00301;
 review.stories[0].shear=69;
 const result=check(),row=result.rows[0];
 for(const flag of ['P1','P2','P3','P4','E1','E2','E3'])assert.equal(row[flag],true,flag);
 assert.equal(row.axes[0].weak,true);assert.equal(row.axes[1].weak,false);
 assert.equal(result.phiP,.81);assert.equal(result.phiE,.81);
 assert.equal(result.minimumRatio,.85);assert.deepEqual(result.pending,[]);
 assert.equal(result.stable,false);
 Object.assign(cfg,regularity.advance(cfg,result));
 assert.equal(check().stable,true);
 review.periods[0].change=.101;assert.equal(check().stable,false);
 review.periods[0].change=.01;review.periods[1].baseKN=92;assert.equal(check().stable,false);
 state.details.driftEdges.pop();assert.throws(check,/derivas/);
});
test('NEC · rigidez media de los tres pisos superiores y umbral estricto del 80 %',()=>{
 const {cfg,state,review,check}=sample325();
 for(const story of ['Tercero','Cuarto']){
  cfg.auto.floors.push({...cfg.auto.floors[1],story});
  state.details.driftEdges.push(...state.details.driftEdges.slice(-4).map(e=>({...e,story})));
  review.stories.push(...review.stories.slice(-2).map(q=>({...q,story})));
 }
 review.stories[0].shear=80;assert.equal(check().rows[0].E1,false);
 review.stories[0].shear=79;assert.equal(check().rows[0].E1,true);
});
test('NEC · entradas complementarias, modos manuales previos y datos inválidos',()=>{
 const m=building324(),s=m.project.site.seismic.analysis;
 assert.equal(createStaticPlan(m).buildingSpectrum.auto,undefined);
 Object.assign(s,{autoRegularity:'floor',floorChecks:[{id:'D1',values:[null,80,90]}]});
 assert.deepEqual(createStaticPlan(m).buildingSpectrum.auto.floors[0].values,[null,80,90]);
 s.floorChecks[0].id='D9';assert.throws(()=>createStaticPlan(m),/correspondencia/);
 s.floorChecks[0].values[1]=-1;assert.throws(()=>S.siteParameters(m.project.site),/rigidez/);
});

const mechanics=require('../connectors/etabs/floor-mechanics');
function floorFixture(){
 const m=building324();
 Object.assign(m.project.site.seismic.analysis,{autoRegularity:'roof',
  floorMechanics:[{section:'C400',bar:20,tie:10,spacing:100,cover:40,fy:420}]});
 const p=createStaticPlan(m),{levels,coupons}=p.floorMechanics;
 const floorCoupons=coupons.map(c=>{
  const stiffness=c.t*25000000/2.4;
  return {id:c.id,left:1/stiffness,right:1/stiffness,stiffness};
 });
 const cases=['G','L'].map(name=>({case:name,frameForces:levels.flatMap(l=>l.columns.flatMap(c=>[0,3].map(station=>
  ({frame:c.id,station,force:[-20],localAxesAngle:0}))))}));
 return {m,p,r:{floorCoupons,staticResults:{cases}}};
}
test('Membranas · rigidez por eje, variación estricta del 50 % y prueba de cortante',()=>{
 const {p,r}=floorFixture(),[base,top]=mechanics.check(p,r);
 assert.equal(top.k[0],1250000);assert.equal(top.k[1],1250000);
 assert.equal(base.k[0],1875000);
 assert.ok(Math.abs(base.k[1]-1250000/3)<1e-7);
 assert.deepEqual(base.axes.map(a=>a.discontinuous),[false,true]);
 assert.equal(base.axes[0].stiffness,1.5);
 r.floorCoupons[0].left*=1.02;
 assert.throws(()=>mechanics.check(p,r),/membrana/);
});
test('Piso débil · suma por columna, límite por estribos y rechazo de axiales incompletos',()=>{
 const {p,r}=floorFixture(),[low,high]=p.floorMechanics.levels;
 let base=mechanics.check(p,r)[0];
 assert.equal(base.columns.length,6);assert.equal(high.columns.length,4);
 assert.ok(Math.abs(base.axes[0].ratio-1.5)<1e-9);
 assert.equal(base.axes[0].weak,false);
 for(const c of low.columns)c.bars={...c.bars,tie:6,spacing:250};
 base=mechanics.check(p,r)[0];
 assert.ok(base.axes.every(a=>a.weak));
 const dir=base.columns[0].directions[0];
 assert.equal(dir.capacity,dir.shear);
 assert.ok(Math.abs(dir.shear-2*Math.PI*3**2*420*344/250/1000)<1e-8);
 r.staticResults.cases[0].frameForces.pop();
 assert.throws(()=>mechanics.check(p,r),/ausente/);
});
test('Armadura explícita · evita duplicados, mezcla manual y supuestos de material',()=>{
 const {m}=floorFixture(),s=m.project.site.seismic.analysis;
 s.floorChecks=[{id:'D1',values:[null,100,100]}];assert.throws(()=>createStaticPlan(m),/armado/);
 delete s.floorChecks;
 const bars=s.floorMechanics[0];s.floorMechanics.push({...bars});
 assert.throws(()=>createStaticPlan(m),/armado/);
 s.floorMechanics.pop();bars.cover=210;assert.throws(()=>createStaticPlan(m),/no cabe/);
 bars.cover=40;s.periodSystems=['steelFrame','steelFrame'];
 assert.throws(()=>createStaticPlan(m),/hormigón/);
});

test('Piso · distingue el peralte X y el ancho Y de una columna rectangular sin giro',()=>{
 const {p}=floorFixture(),column={...p.floorMechanics.levels[0].columns[0],depth:.6};
 const [x,y]=mechanics.columnCapacity(column,3,[80,70]).directions;
 assert.ok(x.capacity>y.capacity);
 assert.ok(x.moments[0]>y.moments[0]);
 assert.throws(()=>mechanics.columnCapacity(column,3,[1e9,80]),/dominio/);
});
