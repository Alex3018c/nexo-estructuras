'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {jobRoot}=require('../connectors/etabs/job-storage');
const {build,axes}=require('../beam-curvature');
const {support,movements}=require('../service-review');
const root=path.resolve(__dirname,'..');
const selectedBars=['LOL','LML','P0ELOL'];
const ratios=[.25,.5,.75];
const read=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function reference(file){
 const model=read(file);
 assert.equal(model.loadSetup.windPanels,undefined,'Usa la referencia de cargas lineales manuales.');
 model.loadSetup.cases=model.loadSetup.cases.filter(c=>c.type==='linear_static');
 model.loadSetup.combinations.push({id:'UP_TRIAL',name:'0.3 D + WX · contraste de levantamiento',purpose:'strength',
  terms:[{case:'D',factor:.3},{case:'WX',factor:1}],source:'Factor ficticio para provocar levantamiento en el ensayo'});
 for(const id of selectedBars){
  const frame=model.elements.find(e=>e.id===id);
  assert.ok(frame&&!frame.releases&&!frame.placement);
  const ends=[frame.start,...ratios.map((_,i)=>id+'_CHK'+i),frame.end];
  const [a,b]=[frame.start,frame.end].map(n=>model.nodes.find(v=>v.id===n));
  for(const [i,t] of ratios.entries()){
   const xyz=Object.fromEntries(['x','y','z'].map(k=>[k,a[k]+t*(b[k]-a[k])]));
   model.nodes.push({id:ends[i+1],...xyz,support:'free'});
  }
  const added=ends.slice(0,-1).map((start,i)=>({...frame,id:id+'_PART'+i,start,end:ends[i+1]}));
  model.elements.splice(model.elements.indexOf(frame),1,...added);
  const loads=model.loadSetup.loads.filter(l=>l.target===id);
  assert.ok(loads.every(l=>l.type==='uniform'));
  model.loadSetup.loads=model.loadSetup.loads.filter(l=>l.target!==id);
  for(const [i,bar] of added.entries())for(const load of loads){
   model.loadSetup.loads.push({...load,id:load.id+'_CHK'+i,target:bar.id});
  }
 }
 return model;
}

function capture(id){
 assert.match(id,/^[a-f0-9-]{36}$/);
 const folder=path.join(jobRoot(root),'ui-'+id),input=folder+'.input.json',report=read(path.join(folder,'report.json'));
 assert.equal(report.status,'passed');
 assert.equal(sha(input),report.sourceHash);
 assert.equal(sha(path.join(folder,report.modelArtifact.file)),report.modelArtifact.sha256);
 const model=read(input),plan=read(folder+'.plan.json');
 const outputs=[...report.staticResults.cases,...report.staticResults.combinations].filter(o=>o.analysisType==='linear_static');
 const mechanics={version:'0.1',units:plan.units,materials:plan.materials,sections:report.sectionProperties,elements:plan.elements,
  modifiers:report.stiffnessModifiers.elements,configuration:report.frameConfiguration};
 return {model,outputs,mechanics,version:report.etabsFileVersion,job:{id,inputSha256:report.sourceHash,edbSha256:report.modelArtifact.sha256}};
}

function verify(pilotId,referenceId){
 const pilot=capture(pilotId),ref=capture(referenceId);
 assert.equal(pilot.version,ref.version);
 const metrics={
  support:{count:0,max:0,tolerance:1e-5},
  movement:{count:0,max:0,tolerance:1e-9},
  relative:{count:0,max:0,tolerance:1e-7},
  uplift:{count:0,max:0,tolerance:1e-5}
 };
 function near(bucket,a,b){
  const error=Math.abs(a-b),metric=metrics[bucket];
  assert.ok(error<=metric.tolerance,`${bucket}: ${a} / ${b} · diferencia ${error}`);
  metric.count++;metric.max=Math.max(metric.max,error);
 }
 const key=o=>o.kind+':'+o.case,nodes=rows=>new Map(rows.map(r=>[r.node,r]));
 for(const output of pilot.outputs){
  const target=ref.outputs.find(o=>key(o)===key(output));
  const supportRef=nodes(target.supportReactions),uRef=nodes(target.displacements);
  assert.equal(output.supportReactions.length,4);
  for(const r of output.supportReactions)for(const name of ['force','moment'])r[name].forEach((v,i)=>near('support',v,supportRef.get(r.node)[name][i]));
  for(const r of output.displacements)r.u.forEach((v,i)=>near('movement',v,uRef.get(r.node).u[i]));
  if(!pilot.model.loadSetup.combinations.some(c=>c.id===output.case&&c.purpose==='service'))continue;
  for(const id of selectedBars){
   const frame=pilot.model.elements.find(e=>e.id===id),geometry=[frame.start,frame.end].map(n=>pilot.model.nodes.find(v=>v.id===n));
   const curve=build(pilot.model,output,id,pilot.mechanics,{samples:257});
   const basis=axes(...geometry,curve.localAxesAngle),ui=uRef.get(frame.start).u,uj=uRef.get(frame.end).u;
   for(const [i,t] of ratios.entries()){
    const actual=uRef.get(id+'_CHK'+i).u.map((u,k)=>u-ui[k]-(uj[k]-ui[k])*t);
    const calculated=curve.points[t*256].relativeToChord;
    for(const axis of basis.slice(1))near('relative',axis.reduce((s,v,k)=>s+v*calculated[k],0),axis.reduce((s,v,k)=>s+v*actual[k],0));
   }
  }
 }
 const trial=ref.outputs.find(o=>o.case==='UP_TRIAL'),gravity=nodes(pilot.outputs.find(o=>o.case==='D').supportReactions),wind=nodes(pilot.outputs.find(o=>o.case==='WX').supportReactions);
 const uplift=trial.supportReactions.map(r=>{
  for(const name of ['force','moment'])r[name].forEach((v,i)=>near('uplift',v,.3*gravity.get(r.node)[name][i]+wind.get(r.node)[name][i]));
  assert.equal(support(ref.outputs,r.node).uplift.case,'UP_TRIAL');
  return {node:r.node,fz:r.force[2]};
 });
 const flechas=selectedBars.map((id,i)=>{
  const {governing}=movements(pilot.model,pilot.outputs,pilot.mechanics,{kind:'bar',id,axis:i===1?2:1});
  return {bar:id,case:governing.combination.id,mm:governing.value,station:governing.station};
 });
 return {etabs:pilot.version,jobs:[pilot.job,ref.job],metrics,uplift,flechas};
}

if(require.main===module){
 const [mode,...args]=process.argv.slice(2);
 console.log(JSON.stringify(mode==='reference'?reference(...args):verify(mode,...args),null,2));
}
module.exports={reference,verify};
