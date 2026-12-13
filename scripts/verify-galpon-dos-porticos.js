'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {jobRoot}=require('../connectors/etabs/job-storage');
const root=path.resolve(__dirname,'..');
function capture(id){
 assert.match(id,/^[a-f0-9-]{36}$/);
 const folder=path.join(jobRoot(root),'ui-'+id);
 const parse=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
 const digest=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
 const input=folder+'.input.json',report=parse(path.join(folder,'report.json'));
 assert.equal(report.status,'passed');assert.equal(report.staticResults.status,'passed');
 assert.equal(digest(input),report.sourceHash);
 assert.equal(digest(path.join(folder,report.modelArtifact.file)),report.modelArtifact.sha256);
 return {id,model:parse(input),report};
}
function verify(panelJob,manualJob){
 const a=capture(panelJob),b=capture(manualJob);
 assert.equal(a.model.loadSetup.windPanels.length,16);
 assert.equal(a.report.windPanels.length,16);
 assert.equal(a.report.windPanelObjects.length,8);
 assert.equal(a.report.reopenedWindPanelObjects,true);
 assert.equal(b.model.loadSetup.windPanels,undefined);
 assert.equal(a.report.etabsFileVersion,b.report.etabsFileVersion);
 for(const key of ['nodes','elements','sections','materials'])assert.deepEqual(a.model[key],b.model[key]);
 for(const key of ['patterns','cases','combinations','densities'])assert.deepEqual(a.model.loadSetup[key],b.model.loadSetup[key]);
 const metrics={forces:{count:0,max:0},movements:{count:0,max:0},reactions:{count:0,max:0},balance:{count:0,max:0}};
 const compare=(bucket,actual,expected,tolerance)=>{
  const error=Math.abs(actual-expected);
  assert.ok(Number.isFinite(error)&&error<=tolerance,bucket+': '+actual+' / '+expected);
  metrics[bucket].count++;
  metrics[bucket].max=Math.max(metrics[bucket].max,error);
 };
 const force=(left,right,bucket='forces')=>left.forEach((value,i)=>compare(bucket,value,right[i],1e-5));
 const motion=(left,right)=>left.forEach((value,i)=>compare('movements',value,right[i],1e-9));
 const lookup=(rows,key)=>new Map(rows.map(row=>[key(row),row]));
 const series=r=>[...r.staticResults.cases,...r.staticResults.combinations];
 const other=lookup(series(b.report),x=>x.kind+':'+x.case);
 for(const base of series(a.report)){
  const same=other.get(base.kind+':'+base.case);
  assert.ok(same,base.case);
  force(base.reaction,same.reaction,'reactions');force(base.reactionMoment,same.reactionMoment,'reactions');
  assert.equal(base.displacements.length,same.displacements.length);
  const nodes=lookup(same.displacements,row=>row.node);
  for(const row of base.displacements){
   const ref=nodes.get(row.node);motion(row.u,ref.u);motion(row.rotation,ref.rotation);
  }
  const marker=row=>[row.frame,row.element,row.station,row.elementStation].join('|');
  const frames=lookup(same.frameForces,marker);
  assert.equal(frames.size,same.frameForces.length);
  assert.equal(base.frameForces.length,same.frameForces.length);
  for(const row of base.frameForces)force(row.force,frames.get(marker(row)).force);
 }
 const roofUplift=.70*12*6,wallForce=(.65+.30)*5*6;
 const winds=a.report.staticResults.cases.filter(x=>['WX','WN'].includes(x.case));
 for(const wind of winds){
  const sign=wind.case==='WX'?1:-1;
  force(wind.reaction,[-sign*wallForce,0,-roofUplift],'balance');
  force(wind.reactionMoment,[-3*roofUplift,6*roofUplift-sign*wallForce*2.5,sign*wallForce*3],'balance');
 }
 const peaks=(outputs,id,index)=>{
  const rows=outputs.flatMap(r=>r.frameForces.filter(row=>row.frame===id));
  assert.ok(rows.length,id);
  return Math.max(...rows.map(row=>Math.abs(row.force[index])));
 };
 return {
  jobs:[a,b].map(x=>({id:x.id,inputSha256:x.report.sourceHash,edbSha256:x.report.modelArtifact.sha256,bridgeChecks:x.report.comparisons.length})),
  metrics,winds:winds.map(x=>({id:x.case,reaction:x.reaction,moment:x.reactionMoment})),
  secondary:{purlinMajorMoment:peaks(winds,'LOL',5),wallGirtMajorMoment:peaks(winds,'LML',4),roofBraceAxial:peaks(winds,'ACL',0),wallBraceAxial:peaks(winds,'AVL',0)},
  uplift:a.report.staticResults.combinations.filter(x=>['U6_WX','U6_WN'].includes(x.case)).map(x=>({id:x.case,reactionZ:x.reaction[2]}))
 };
}
if(require.main===module)console.log(JSON.stringify(verify(...process.argv.slice(2)),null,2));
module.exports={verify};
