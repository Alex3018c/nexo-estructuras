'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {jobRoot}=require('../connectors/etabs/job-storage');
const root=path.resolve(__dirname,'..');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const sectionArea=s=>2*s.width*s.flangeThickness+(s.depth-2*s.flangeThickness)*s.webThickness;

function checkJob(id){
 assert.match(id,/^[a-f0-9-]{36}$/);
 const dir=path.join(jobRoot(root),'ui-'+id),input=dir+'.input.json';
 const model=read(input),calc=read(path.join(dir,'report.json')),design=read(path.join(dir,'galpon-diseno.json'));
 assert.equal(calc.status,'passed');
 assert.equal(calc.sourceHash,hash(input));
 assert.equal(design.sourceHash,calc.sourceHash);
 assert.equal(hash(path.join(dir,design.artifact.file)),design.artifact.sha256);
 assert.equal(model.nodes.length,5);
 assert.equal(model.elements.length,4);
 const elements=new Map(model.elements.map(e=>[e.id,e]));
 const area=id=>sectionArea(model.sections.find(s=>s.id===elements.get(id).section));
 // En planta, cada faldón cubre 6 × 6 m. Las reacciones se suman respecto al pie izquierdo.
 const length=Math.hypot(6,1.5),column=5*78.5*area('P0CL');
 const left=length*78.5*area('P0FL'),right=length*78.5*area('P0FR');
 const deadRoof=.25*72,roofLive=.70*72,suction=.70*72,wind=.65*6*5;
 const expected={
  D:[0,deadRoof+2*column+left+right,-(6*deadRoof+12*column+3*left+9*right)],
  R:[0,roofLive,-6*roofLive],
  WX:[-wind,-suction,6*suction-2.5*wind]
 };
 const combine=terms=>[0,1,2].map(i=>terms.reduce((sum,t)=>sum+t.factor*expected[t.pattern??t.case][i],0));
 const cases=new Map(calc.staticResults.cases.map(r=>[r.case,r]));
 const combinations=new Map(calc.staticResults.combinations.map(r=>[r.case,r]));
 let balance=0,balanceError=0,envelope=0,envelopeError=0;
 function equal(actual,reference,type,tolerance){
  const difference=Math.abs(actual-reference);
  assert.ok(Number.isFinite(difference)&&difference<=tolerance,type+': '+actual+' / '+reference);
  return difference;
 }
 for(const row of [...model.loadSetup.cases,...model.loadSetup.combinations]){
  const actual=cases.get(row.id)??combinations.get(row.id);
  const result=combine(row.terms);
  const measured=[actual.reaction[0],actual.reaction[2],actual.reactionMoment[1]];
  // El momento en segundo orden se lee en la configuración desplazada.
  for(let i=0;i<(row.id==='PD_WX'?2:3);i++){
   balanceError=Math.max(balanceError,equal(measured[i],result[i],row.id,1e-5));balance++;
  }
 }
 const strength=design.combinations.map(o=>o.name.slice('NX_B_'.length));
 assert.deepEqual(strength.sort(),model.loadSetup.combinations.filter(c=>c.purpose==='strength').map(c=>c.id).sort());
 for(const bar of design.bars){
  assert.equal(bar.section,elements.get(bar.id).section);
  const forces=strength.flatMap(id=>combinations.get(id).frameForces.filter(row=>row.frame===bar.id));
  for(const [i,key] of ['P','V2','V3','T','M2','M3'].entries()){
   const values=forces.map(r=>r.force[i]);
   for(const [side,ref] of [['min',Math.min(...values)],['max',Math.max(...values)]]){
    envelopeError=Math.max(envelopeError,equal(bar.envelope[key][side].value,ref,bar.id+' '+key+' '+side,1e-5));envelope++;
   }
  }
 }
 const ux=id=>cases.get(id).displacements.find(n=>n.node==='P0C').u[0]*1000;
 return {id,sourceSha256:calc.sourceHash,staticEdbSha256:calc.modelArtifact.sha256,designEdbSha256:design.artifact.sha256,
  etabs:calc.etabsFileVersion,bridgeChecks:calc.comparisons.length,balance,balanceError,envelope,envelopeError,
  gravitySagMm:-1000*combinations.get('S_GRAV').displacements.find(n=>n.node==='P0C').u[2],
  lateralLinearMm:ux('LIN_WX'),lateralPdMm:ux('PD_WX'),upliftKn:-combinations.get('U6_WX').reaction[2],
  bars:design.bars.map(b=>({id:b.id,section:b.section,ratio:b.interaction,majorShear:b.shearMajor,governing:b.combination,status:b.status}))};
}
if(require.main===module){
 const jobs=process.argv.slice(2);
 if(!jobs.length)throw Error('Indica uno o más UUID de cálculos del piloto.');
 console.log(JSON.stringify(jobs.map(checkJob),null,2));
}
module.exports={checkJob};
