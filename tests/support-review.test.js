'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {supportReview}=require('../connectors/etabs/support-review');
const {linkSupportSafe}=require('../support-link');
test('Ficha · traduce acciones al plano de contacto con el peso del pedestal exactamente una vez',()=>{
 const report=fixture().run(),s=report.supports[0];
 const data={sourceHash:'model',jobId:'run',reportSha256:'seal',passed:true,soil:{gamma:24},
  supports:[{base:'A',footing:{thickness:.5,pedestal:{width:1,depth:1,height:1}}}],
  rows:s.states.map(({id,purpose,action})=>{
   const values=[-1,2,-27,-7,-6.5,action[5]];
   return {node:'A',id,purpose,weightFactor:1,action:values,read:values,passed:true};
  })};
 const run=()=>linkSupportSafe({data,key:'k',generation:1,native:true},report,s,'k',1);
 assert.equal(run().status,'Releído');
 data.integral={meshes:[.15,.1],rows:[{base:'A',id:'S1'},{base:'B',id:'S1'}]};
 assert.deepEqual(run().integral.rows,[{base:'A',id:'S1'}]);
 data.analysis=[{base:'A'}];
 data.design=[{base:'A',ok:true}];
 data.reviewRequired=true;
 data.integral.pending=[{base:'B'}];
 assert.equal(run().status,'Analizado');
 assert.match(run().note,/otros apoyos/);
 data.integral.pending.push({base:'A'});
 assert.equal(run().status,'Revisar');
 data.rows[0].action[2]-=24;
 assert.equal(run().status,'Obsoleto');
 assert.equal(run().integral,undefined);
});
function fixture(){
 const plan={sourceRevision:2,sourceHash:'model',nodes:['A','B'].map(id=>({id,restraint:[true]})),
  elements:[{id:'COL',type:'column',start:'A',end:'C',section:'R'}],sections:[{id:'R',material:'M'}],
  static:{combinations:[{id:'U2',purpose:'strength'},{id:'S1',purpose:'service'}]}};
 const model={materials:[{id:'M'}]};
 const job={id:'run',report:{sourceHash:'model',status:'passed',serviceValidation:{status:'passed',reportSha256:'seal'},
  staticResults:{status:'passed',units:'kN_m_C',combinations:plan.static.combinations.map(({id},i)=>({
   case:id,kind:'combination',analysisType:'linear_static',status:'finished',
   frameForces:[{frame:'COL',station:0,elementStation:0,localAxesAngle:0,force:[-7,2,3,4,5,6+i]}],
   supportReactions:[{node:'B',force:[9,0,0],moment:[0,0,0]},{node:'A',force:[1,-2,3],moment:[4,5,-6-i]}]
  }))}}};
 return {model,plan,job,run:()=>supportReview(model,plan,job)};
}
test('Ficha · acciones completas por nudo y estado sin confundir la barra y la reacción',()=>{
 const {run,plan}=fixture(),r=run();
 assert.equal(r.revision,2);
 assert.equal(r.supports[0].material.id,'M');
 const [u,s]=r.supports[0].states;
 assert.deepEqual(u.reaction,[1,-2,3,4,5,-6]);
 assert.deepEqual(s.action,[-1,2,-3,-4,-5,7]);
 assert.deepEqual(s.endI,[-7,2,3,4,5,7]);
 assert.match(r.supports[1].issue,/Sin placa/);
 assert.equal(r.supports[1].states[0].endI,undefined);
 plan.floorSystem={};
 assert.throws(run,/losas/);
});
test('Ficha · rechaza duplicados y resultados incompatibles. Aísla un extremo ambiguo',()=>{
 const {run,job}=fixture();
 const c=job.report.staticResults.combinations[0];
 c.frameForces.push(c.frameForces[0]);
 assert.equal(run().supports[0].states[0].endI,undefined);
 c.supportReactions[0].node='A';
 assert.throws(run,/único/);
 job.report.sourceHash='otro';
 assert.throws(run,/incompatible/);
});
test('Ficha · los datos SAFE exigen el mismo modelo, suelo, sello, trabajo, pestaña y seis lecturas',()=>{
 const report=fixture().run(),s=report.supports[0];
 const data={sourceHash:'model',jobId:'run',reportSha256:'seal',supports:[{base:'A',footing:{side:3}}],
  passed:true,rows:s.states.map(({id,purpose,action})=>({node:'A',id,purpose,action,read:[...action],passed:true}))};
 const record={key:'soil',generation:1,native:false,data};
 const read=(key='soil',gen=1)=>linkSupportSafe(record,report,s,key,gen);
 assert.equal(read().status,'Vista previa');
 assert.equal(read().rows,undefined);
 record.native=true;
 assert.equal(read().status,'Releído');
 assert.equal(read('other').footing,undefined);
 assert.equal(read('soil',2).status,'Obsoleto');
 for(const k of ['sourceHash','reportSha256','jobId']){
  const old=data[k];data[k]='otro';assert.equal(read().status,'Obsoleto');data[k]=old;
 }
 data.rows[1].read[5]+=1;
 assert.equal(read().rows,undefined);
 data.rows[1]=data.rows[0];
 assert.equal(read().status,'Obsoleto');
});
