'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildTransfer,compareActions}=require('../connectors/safe/transfer');

function fixture(){
 const nodes=['BASE','BASE2'].map(id=>({id,restraint:Array(6).fill(true)}));
 const combinations=[{id:'U1',purpose:'strength'},{id:'S1',purpose:'service'}];
 const plan={sourceHash:'a',nodes,static:{combinations}};
 const report={sourceHash:'a',status:'passed',serviceValidation:{status:'passed'},staticResults:{
  status:'passed',units:'kN_m_C',combinations:combinations.map(({id},i)=>({
   case:id,kind:'combination',analysisType:'linear_static',status:'finished',
   supportReactions:[
    {node:'BASE2',force:[-7,8,9],moment:[10,11,-12]},
    {node:'BASE',force:[1+i,-2,3],moment:[-4,5,6]}
   ]
  }))
 }};
 return {plan,job:{report}};
}
function readings(input){
 return input.combinations.flatMap(c=>c.supports.map(s=>({node:s.node,pattern:c.pattern,axes:'Global',values:[...s.action]})));
}
test('SAFE conserva apoyo y combinación e invierte los seis signos globales, incluida la torsión',()=>{
 const {plan,job}=fixture(),input=buildTransfer(plan,job);
 const actions=readings(input).reverse();
 assert.deepEqual(actions.map(a=>a.values),[
  [7,-8,-9,-10,-11,12],[-2,2,-3,4,-5,-6],[7,-8,-9,-10,-11,12],[-1,2,-3,4,-5,-6]
 ]);
 assert.ok(compareActions(input,actions).every(r=>r.passed));
 for(let i=0;i<6;i++){
  const changed=structuredClone(actions);
  changed[0].values[i]+=2e-6;
  assert.equal(compareActions(input,changed).filter(r=>!r.passed).length,1);
 }
 assert.throws(()=>compareActions(input,[...actions,actions[0]]));
 actions[0].axes='Local';
 assert.throws(()=>compareActions(input,actions));
});
test('SAFE solo admite ausencia de carga con seis ceros explícitos de ETABS',()=>{
 const {plan,job}=fixture();
 const support=job.report.staticResults.combinations[0].supportReactions[1];
 support.force=support.moment=[0,0,0];
 const input=buildTransfer(plan,job),actions=readings(input).slice(1);
 assert.equal(compareActions(input,actions)[0].implicitZero,true);
 assert.throws(()=>compareActions(input,actions.slice(1)));
 actions[0].values[0]=NaN;
 assert.throws(()=>compareActions(input,actions));
});
test('SAFE rechaza resultados obsoletos, ambiguos, incompletos o sin validar',()=>{
 for(const change of [
  r=>r.sourceHash='otro',r=>r.serviceValidation.status='failed',r=>r.staticResults.units='N_mm_C',
  (r,c)=>c.pop(),(r,c)=>c.push(c[0]),(r,c)=>c[0].supportReactions[0].node='BASE',
  (r,c)=>c[1].supportReactions[0].moment[2]=null,(r,c)=>c[1].analysisType='nonlinear'
 ]){
  const {plan,job}=fixture();
  change(job.report,job.report.staticResults.combinations);
  assert.throws(()=>buildTransfer(plan,job));
 }
});

test('SAFE identifica cada nudo restringido o con resortes una vez, aunque no tenga columnas',()=>{
 const {plan,job}=fixture();
 plan.nodes=[
  {id:'A',restraint:[true,true,true,false,false,false]},
  {id:'B',restraint:Array(6).fill(false),springs:[0,0,30,0,0,0]},
  {id:'C',restraint:[false,true,false,false,false,false]},
  {id:'D',restraint:Array(6).fill(false)}
 ];
 plan.elements=[{id:'K',type:'column',start:'D',end:'A'}];
 for(const c of job.report.staticResults.combinations){
  c.supportReactions=['C','B','A'].map((node,i)=>({node,force:[0,0,i],moment:[0,0,0]}));
 }
 const {prepareSafe}=require('../connectors/safe/transfer');
 const input=prepareSafe({},plan,job);
 assert.deepEqual(input.supports.map(s=>[s.base,s.columns,s.detail]),[['A',['K'],null],['B',[],null],['C',[],null]]);
 assert.deepEqual(input.combinations[0].supports.map(s=>s.action[2]),[-2,-1,0]);
 job.report.staticResults.combinations[0].supportReactions.pop();
 assert.throws(()=>prepareSafe({},plan,job),/completa/);
});

test('SAFE conserva el pedestal asignado y las dimensiones BP1 de IDEA por columna, en metros',()=>{
 const {plan,job}=fixture();
 const model={materials:[{id:'S',type:'steel',E:200000,fy:345}],
  basePlates:[{member:'K',pedestalWidth:.72,pedestalDepth:.82,pedestalHeight:.65}]};
 plan.elements=[{id:'K',type:'column',start:'BASE2',end:'TOP',section:'I'}];
 plan.sections=[{id:'I',shape:'I',material:'S',depth:.33,width:.23,flangeThickness:.017,webThickness:.011}];
 Object.assign(plan.nodes[1],{x:-2,y:4,z:1});
 plan.nodes.push({id:'TOP',x:-2,y:4,z:5,restraint:Array(6).fill(false)});
 const c=job.report.staticResults.combinations[0];
 c.frameForces=[{frame:'K',station:0,elementStation:0,localAxesAngle:0,force:[-10,2,3,4,5,6]}];
 const {prepareSafe}=require('../connectors/safe/transfer');
 const [a,b]=prepareSafe(model,plan,job).supports;
 assert.equal(a.detail,null);
 assert.deepEqual([b.x,b.y,b.z],[-2,4,1]);
 assert.deepEqual(b.detail.pedestal,{width:.72,depth:.82,height:.65});
 const p=require('../connectors/idea/export-base').buildBaseExport(model,plan,job.report,'K').preliminary;
 assert.deepEqual(b.detail.plate,{width:p.width_mm/1000,depth:p.depth_mm/1000,thickness:p.thickness_mm/1000});
 model.basePlates.push({...model.basePlates[0]});
 assert.throws(()=>prepareSafe(model,plan,job),/más de una placa/);
 model.basePlates[0].member='inexistente';
 assert.throws(()=>prepareSafe(model,plan,job),/inexistente/);
});
test('Vista previa de SAFE muestra apoyos sin placa y bloquea una transferencia sin cálculo vigente',async()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 const js=fs.readFileSync(path.join(__dirname,'../workspace-ui.js'),'utf8');
 const rows=[],body={replaceChildren(){rows.length=0},insertRow(){
  const row=[];rows.push(row);
  return {insertCell(){const cell={};row.push(cell);return cell}};
 }};
 const controls={};
 function $(selector){
  assert.ok(html.includes('id="'+selector.slice(1)+'"'));
  return controls[selector]??={value:'',dataset:{},tBodies:[body],showModal(){}};
 }
 const model={nodes:[{id:'K',support:'custom',x:3,y:2,z:1},{id:'T',support:'free'}],elements:[]};
 const context={session:{generation:0},model,$,closeWorkspacePanels(){},requestEtabs:async()=>{throw Error('Cálculo pendiente')}};
 const fields=[['sizeFootings','checkbox'],['safeReinforce','checkbox'],['soil_allowable','number'],['soil_divisor','select-one']]
  .map(([id,type])=>Object.assign($('#'+id),{id,type,tagName:type==='select-one'?'SELECT':'INPUT'}));
 $('#safeSoil').elements=fields;
 $('#safeSoil').reset=()=>fields.forEach(el=>{el.checked=false;el.value=''});
 $('#safeAlternatives').closest=()=>({});
 vm.runInNewContext(js.slice(js.indexOf('function showSafeSupports'),js.indexOf("for(const id of ['import'")),context);
 await $('#safeReview').onclick();
 assert.equal($('#safeRun').disabled,true);
 assert.equal($('#safeStatus').textContent,'Cálculo pendiente');
 assert.deepEqual(rows[0].map(c=>c.textContent),['K','—','3, 2, 1','—','Sin asignar']);
 context.requestEtabs=async()=>({combinations:4,supports:[{base:'K',x:3,y:2,z:1,columns:['M'],
  detail:{pedestal:{width:.7,depth:.8,height:.6},plate:{width:.4,depth:.5,thickness:.028}}}]});
 await $('#safeReview').onclick();
 assert.equal($('#safeRun').disabled,false);
 $('#sizeFootings').checked=true;
 $('#safeReinforce').checked=true;
 $('#soil_allowable').value='179';
 $('#soil_divisor').value='160';
 $('#safeSoil').oninput();
 await $('#safeReview').onclick();
 assert.equal($('#soil_allowable').value,'179');
 assert.equal($('#safeStrengthFields').hidden,false);
 assert.equal($('#safeRun').disabled,true);
 context.session.generation++;
 context.model={...model,name:'Otro ensayo'};
 await $('#safeReview').onclick();
 assert.equal($('#sizeFootings').checked,false);
 assert.equal($('#soil_allowable').value,'');
 context.session.generation++;
 context.model=model;
 await $('#safeReview').onclick();
 assert.equal($('#soil_allowable').value,'179');
 assert.equal($('#soil_divisor').value,'160');
 assert.equal($('#safeRun').disabled,true);
 context.confirm=()=>true;
 $('#soilReset').onclick();
 assert.equal($('#soil_allowable').value,'');
 assert.equal($('#safeReinforce').checked,false);
 assert.equal($('#safeMaterials').hidden,true);
 await context.previewSafe();
 assert.deepEqual(rows[0].map(c=>c.textContent),['K','M','3, 2, 1','700 × 800 × 600','400 × 500 × 28']);
});

test('Losas 3.1 · compara apoyos por identidad al reabrir y rechaza ambigüedad y desequilibrio',()=>{
 const {verifySupportReactions}=require('../connectors/etabs/result-validation');
 const plan={floorSystem:{},execution:{floorReactions:true},nodes:['A','B'].map((id,x)=>({id,x,y:0,z:0,restraint:[true]})),
  static:{outputRequests:[{id:'G',kind:'case'}]}};
 const loads=['A','B'].map((node,i)=>({node,force:[0,0,1+i],moment:[0,0,0]}));
 const row={kind:'case',case:'G',status:'finished',analysisType:'linear_static',reference:[0,0,0],
  reaction:[0,0,3],reactionMoment:[0,-2,0],supportReactions:loads,reopenedSupportReactions:structuredClone(loads).reverse()};
 const check=()=>verifySupportReactions({staticResults:{cases:[row],combinations:[]}},plan);
 check();
 row.reopenedSupportReactions[0].node='A';assert.throws(check,/ambigua/);
 row.reopenedSupportReactions=structuredClone(loads);
 row.reopenedSupportReactions[0].force[0]+=.01;row.reopenedSupportReactions[1].force[0]-=.01;
 assert.throws(check,/reabrir/);
 row.reopenedSupportReactions=structuredClone(loads);row.reactionMoment[1]=0;
 assert.throws(check,/equilibrio/);
 row.supportReactions=[loads[0],loads[0]];assert.throws(check,/repetidas/);
 delete plan.execution.floorReactions;check();
});

test('SAFE con losas exige relectura y detecta redistribuciones que conservan el equilibrio',()=>{
 const {plan,job}=fixture();
 plan.floorSystem={};
 plan.nodes.forEach((n,i)=>Object.assign(n,{x:i,y:0,z:0}));
 plan.static.combinations.forEach((c,i)=>c.terms=[{case:'D',factor:i?1:1.4}]);
 plan.static.outputRequests=[{id:'D',kind:'case'},...plan.static.combinations.map(c=>({id:c.id,kind:'combination'}))];
 const make=(id,kind,v)=>{
  const supportReactions=plan.nodes.map(({id},i)=>({node:id,force:[0,0,v*(i+1)],moment:[0,0,0]}));
  return {kind,case:id,status:'finished',analysisType:'linear_static',reaction:[0,0,3*v],reactionMoment:[0,-2*v,0],
   reference:[0,0,0],supportReactions,reopenedSupportReactions:structuredClone(supportReactions).reverse()};
 };
 const result=job.report.staticResults;
 result.cases=[make('D','case',10)];
 result.combinations=[make('U1','combination',14),make('S1','combination',10)];
 job.report.serviceValidation.reportSha256='b'.repeat(64);
 job.plan={...plan,execution:{reportIntegrity:'0.2'}};
 const run=()=>buildTransfer(plan,job);
 assert.throws(run,/Recalcula/);
 job.plan.execution.floorReactions=true;
 assert.equal(run().combinations[0].supports[1].action[2],-28);
 const row=result.combinations[0];
 for(const r of [...row.supportReactions,...row.reopenedSupportReactions])r.force[0]=r.node==='BASE'?1:-1;
 assert.throws(run,/Reparto/);
 plan.nodes[1].x=0;assert.throws(run,/ambiguos/);
 plan.static.combinations.pop();assert.throws(run,/servicio y resistencia/);
});

test('Losas mixtas · peso propio y factores de resistencia sin duplicar la presión de control',()=>{
 const model=JSON.parse(require('node:fs').readFileSync(require.resolve('../examples/losas-mixtas-0.20.estruct'),'utf8'));
 const plan=require('../connectors/etabs/static-plan').createStaticPlan(model);
 const total=Object.fromEntries(plan.static.cases.map(c=>[c.id,-c.expectedForce[2]]));
 const expected={S:544.16,R1:537.824,R2:716.992};
 assert.deepEqual(plan.static.combinations.map(c=>c.id),Object.keys(expected));
 for(const c of plan.static.combinations){
  assert.equal(c.purpose,c.id==='S'?'service':'strength');
  assert.ok(c.terms.every(t=>['G','L'].includes(t.case)));
  assert.ok(Math.abs(c.terms.reduce((s,t)=>s+t.factor*total[t.case],0)-expected[c.id])<1e-6);
 }
});
