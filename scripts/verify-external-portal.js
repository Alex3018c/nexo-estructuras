'use strict';

const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createImport}=require('../connectors/etabs/import-model');
const {createStaticPlan}=require('../connectors/etabs/static-plan');
const {verifyBridgeResult,sha256}=require('../connectors/etabs/result-validation');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const save=(file,data)=>fs.writeFileSync(file,JSON.stringify(data,null,2)+'\n',{flag:'wx'});

async function main(){
 const dir=process.argv[2];
 if(!dir)throw Error('Uso: node scripts/verify-external-portal.js carpeta-del-ensayo');
 const snapshot=read(path.join(dir,'capture','snapshot.json')),baseline=read(path.join(dir,'baseline.json'));
 assert.equal(sha256(fs.readFileSync(path.join(dir,'portico-externo.edb'))),baseline.modelSha256);
 const {model,review}=createImport(snapshot);
 assert.equal(review.status,'draft_available');
 assert.equal(snapshot.nodes.length,4);
 assert.equal(snapshot.frames.length,3);
 assert.equal(snapshot.areas.length,0);
 assert.equal(snapshot.links.length,0);
 assert.deepEqual(model.nodes.find(n=>n.id==='N:B').restraints,[false,true,true,true,true,true]);
 assert.deepEqual(model.nodes.find(n=>n.id==='N:B').springs,[2000,0,0,0,0,0]);
 assert.equal(model.loadSetup.loads.length,1);
 assert.equal(model.loadSetup.loads[0].pattern,'P:Empuje');
 assert.equal(model.loadSetup.loads[0].value,12);
 assert.equal(model.loadSetup.combinations.length,1);
 assert.deepEqual(model.loadSetup.combinations[0].terms,[{case:'C:NX_C_L',factor:1.5}]);
 assert(review.issues.every(i=>['Alcance','Modal','Niveles y ejes'].includes(i.entity)));

 // Copia de ensayo de este pórtico. Se comparan las dos salidas estáticas
 // bajo el caso declarado y su combinación. Modal y auxiliares internos quedan fuera.
 model.project.purpose='demonstration';
 model.project.notes='Copia de ensayo del pórtico externo. Fuente de geometría y cargas: '+review.snapshotHash;
 delete model.analysis.etabsImport;
 model.loadSetup.patterns=model.loadSetup.patterns.filter(p=>p.id==='P:Empuje');
 model.loadSetup.cases=model.loadSetup.cases.filter(c=>c.id==='C:NX_C_L');
 assert.equal(model.loadSetup.cases.length,1);
 const plan=createStaticPlan(model);
 const target=process.argv[3];
 if(!target){
  save(path.join(dir,'portico-importado.estruct'),model);
  save(path.join(dir,'portico-importado.plan.json'),plan);
  console.log('Copia de ensayo y plan generados desde ' + review.snapshotHash);
  return;
 }
 const report=read(path.join(target,'report.json'));
 await verifyBridgeResult(target,report,plan);
 const differences={reaction:0,reactionMoment:0,translation:0,rotation:0,axialShear:0,frameMoment:0};
 let scalars=0;
 function compare(a,b,key,tolerance){
  assert.equal(a.length,b.length);
  for(const [i,value] of a.entries()){
   assert(Number.isFinite(value)&&Number.isFinite(b[i]));
   differences[key]=Math.max(differences[key],Math.abs(value-b[i]));
   assert(Math.abs(value-b[i])<=tolerance,`${key}: ${value} frente a ${b[i]}`);scalars++;
  }
 }
 const outputs=[...baseline.staticResults.cases,...baseline.staticResults.combinations];
 for(const original of outputs){
  const reproduced=original.kind==='case'?report.staticResults.cases[0]:report.staticResults.combinations[0];
  compare(original.reaction,reproduced.reaction,'reaction',1e-6);
  compare(original.reactionMoment,reproduced.reactionMoment,'reactionMoment',1e-6);
  for(const node of original.displacements){
   const matched=reproduced.displacements.find(n=>n.node==='N:'+baseline.pointNames[node.node]);
   compare(node.u,matched.u,'translation',1e-9);compare(node.rotation,matched.rotation,'rotation',1e-9);
  }
  assert.equal(original.frameForces.length,reproduced.frameForces.length);
  for(const station of original.frameForces){
   const matches=reproduced.frameForces.filter(s=>s.frame==='F:'+baseline.frameNames[station.frame]&&Math.abs(s.station-station.station)<1e-7);
   assert.equal(matches.length,1);
   compare(station.force.slice(0,3),matches[0].force.slice(0,3),'axialShear',1e-6);
   compare(station.force.slice(3),matches[0].force.slice(3),'frameMoment',1e-6);
  }
 }
 const spring=report.staticResults.cases[0].springReactions.find(r=>r.node==='N:B'&&r.dof===0);
 assert.equal(spring.stiffness,2000);
 assert(Math.abs(spring.reaction+spring.displacement*2000)<1e-8);
 const proof={status:'passed',originalModelSha256:baseline.modelSha256,reconstructedModel:report.modelArtifact,checks:report.comparisons.length,differences,scalars,spring};
 save(path.join(target,'roundtrip.json'),proof);
 console.log(JSON.stringify(proof));
}
main().catch(e=>{console.error(e);process.exitCode=1});
