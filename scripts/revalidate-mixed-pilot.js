'use strict';

const fs=require('node:fs/promises'),path=require('node:path');
const assert=require('node:assert/strict');
const {legacyRoot,jobRoot}=require('../connectors/etabs/job-storage');
const {VALIDATION_VERSION,sha256,verifiedModel,verifyBridgeResult}=require('../connectors/etabs/result-validation');
const {createStaticPlan}=require('../connectors/etabs/static-plan');
const {version}=require('../package.json');
const evidence=require('../docs/etabs-cierre-estatico-evidencia.json');

const root=path.join(__dirname,'..');
const parse=data=>JSON.parse(data.toString('utf8').replace(/^\uFEFF/,''));

async function preserveInput(file,data){
 try{await fs.writeFile(file,data,{flag:'wx'})}
 catch(e){if(e.code!=='EEXIST')throw e;assert.deepEqual(await fs.readFile(file),data)}
}

async function revalidate(id){
 assert.match(id,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
 const name='ui-'+id, source=path.join(legacyRoot(root),name), target=path.join(jobRoot(root),name);
 const present=await fs.stat(target).catch(e=>{if(e.code==='ENOENT')return null;throw e});
 const planBytes=await fs.readFile(source+'.plan.json'),inputBytes=await fs.readFile(source+'.input.json');
 const bridgeBytes=await fs.readFile(path.join(source,'bridge-report.json'));
 const bridge=parse(bridgeBytes),plan=parse(planBytes),{execution,...compiled}=plan;
 assert.deepEqual(compiled,JSON.parse(JSON.stringify(createStaticPlan(parse(inputBytes)))));
 assert.equal(plan.sourceHash,evidence.mixed.sourceHash);
 assert.equal(bridge.sourceRevision,plan.sourceRevision);
 assert.equal(bridge.etabsFileVersion,evidence.etabs);
 assert.equal(bridge.comparisons.length,evidence.mixed.checks);
 if(id===evidence.mixed.id)assert.deepEqual(bridge.modelArtifact,evidence.mixed.artifact);
 if(present){
  const saved=parse(await fs.readFile(path.join(target,'report.json')));
  assert.equal(saved.serviceValidation?.revalidatedFrom?.bridgeSha256,sha256(bridgeBytes));
  assert.deepEqual(parse(await fs.readFile(target+'.plan.json')),plan);
  assert.deepEqual(parse(await fs.readFile(target+'.input.json')),parse(inputBytes));
  await verifyBridgeResult(target,saved,plan);
  return {id,report:target,status:saved.status,checks:saved.comparisons.length,alreadyProtected:true};
 }
 const previousBytes=await fs.readFile(path.join(source,'report.json')),previous=parse(previousBytes);
 assert.equal(previous.status,'failed');
 assert.equal(previous.bridgeStatus,'passed');
 assert.equal(previous.serviceValidation?.applicationVersion,'0.17.1');
 assert.equal(previous.error,'Propiedad de losa no coincidente: MAC120');
 assert.ok(Number.isFinite(Date.parse(previous.serviceValidation.approvedAt)));
 assert.deepEqual(previous.modelArtifact,bridge.modelArtifact);
 await verifiedModel(source,bridge);

 await fs.mkdir(jobRoot(root),{recursive:true});
 const staging=await fs.mkdtemp(path.join(jobRoot(root),'.revalidate-'));
 try{
  for(const entry of await fs.readdir(source,{withFileTypes:true})){
   if(entry.isFile()&&!['report.json','bridge-report.json'].includes(entry.name)&&!entry.name.startsWith('.report-')){
    await fs.copyFile(path.join(source,entry.name),path.join(staging,entry.name));
   }
  }
  const review=await verifyBridgeResult(staging,bridge,plan);
  const copy=bridge.workingCopy?.artifact;
  assert.equal(copy?.file,'nexo-trabajo.edb');
  const workingBytes=await fs.readFile(path.join(staging,copy.file));
  assert.equal(workingBytes.length,copy.size);
  assert.equal(sha256(workingBytes),copy.sha256);
  const final={...bridge,modelFile:path.join(target,bridge.modelArtifact.file),bridgeStatus:bridge.status,review,
   serviceValidation:{version:VALIDATION_VERSION,applicationVersion:version,status:'passed',approvedAt:new Date().toISOString(),
    revalidatedFrom:{bridgeSha256:sha256(bridgeBytes),previousReportSha256:sha256(previousBytes),previousApplicationVersion:previous.serviceValidation.applicationVersion}}};
  await fs.writeFile(path.join(staging,'bridge-report.json'),bridgeBytes);
  await fs.writeFile(path.join(staging,'legacy-report.json'),previousBytes);
  await fs.writeFile(path.join(staging,'report.json'),JSON.stringify(final,null,2)+'\n');
  await preserveInput(target+'.plan.json',planBytes);
  await preserveInput(target+'.input.json',inputBytes);
  await fs.rename(staging,target);
  return {id,report:target,status:final.status,checks:bridge.comparisons.length,sha256:bridge.modelArtifact.sha256};
 }finally{
  const actual=await fs.realpath(staging).catch(e=>{if(e.code==='ENOENT')return null;throw e});
  if(actual&&path.dirname(actual)===await fs.realpath(jobRoot(root))&&path.basename(actual).startsWith('.revalidate-'))await fs.rm(actual,{recursive:true,force:true});
 }
}

async function main(){
 for(const id of [evidence.mixed.id,evidence.roundtrip.recalculated])console.log(JSON.stringify(await revalidate(id)));
}
main().catch(error=>{console.error(error.message);process.exitCode=1});
