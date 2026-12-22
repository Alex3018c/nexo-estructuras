'use strict';

const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {buildReview}=require('./static-review');
const {cross}=require('./static-plan');
const MODEL='nexo-geometria.edb',VALIDATION_VERSION='0.1',SEALED_VALIDATION='0.2';
const sha256=data=>crypto.createHash('sha256').update(data).digest('hex');
const sealedPlan=plan=>plan.execution?.reportIntegrity===SEALED_VALIDATION;
const supportNodes=plan=>plan.floorSystem&&!plan.execution?.floorReactions?[]:plan.nodes.filter(n=>n.restraint.includes(true)||n.springs?.some(v=>v>0));
const vector=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);

function verifySupportReactions(report,plan){
 const nodes=supportNodes(plan),byId=new Map(nodes.map(n=>[n.id,n]));
 if(!nodes.length)return;
 if(byId.size!==nodes.length)throw Error('Identificador de apoyo ambiguo.');
 const groups=[['case',report.staticResults.cases],['combination',report.staticResults.combinations]];
 for(const [kind,rows] of groups){
  const expected=plan.static.outputRequests.filter(r=>r.kind===kind);
  if(!Array.isArray(rows)||rows.length!==expected.length||new Set(rows.map(row=>row.case)).size!==expected.length){
   throw Error('Faltan salidas de reacciones o están repetidas.');
  }
  const results=new Map(rows.map(r=>[r.case,r]));
  for(const request of expected){
   const row=results.get(request.id),type=request.analysisType||'linear_static';
   if(!row||row.kind!==kind||row.status!=='finished'||row.analysisType!==type)throw Error('Salida de reacciones incompatible: '+request.id);
   if(type!=='linear_static')continue;
   const reactions=row.supportReactions;
   if(!Array.isArray(reactions)||reactions.length!==nodes.length||new Set(reactions.map(r=>r.node)).size!==nodes.length||
    ![row.reference,row.reaction,row.reactionMoment].every(vector)){
    throw Error('Reacciones por apoyo incompletas o repetidas: '+request.id);
   }
   if(plan.floorSystem){
    const reopened=row.reopenedSupportReactions;
    if(!Array.isArray(reopened)||reopened.length!==nodes.length)throw Error('Faltan reacciones al reabrir el EDB.');
    const after=new Map(reopened.map(r=>[r.node,r]));
    for(const before of reactions){
     const other=after.get(before.node);
     if(!other||!['force','moment'].every(field=>vector(before[field])&&vector(other[field])&&
       before[field].every((v,i)=>Math.abs(v-other[field][i])<=1e-6)))
      throw Error('Reacción ambigua o distinta al reabrir el EDB en '+before.node+' · '+request.id);
    }
   }
   const force=[0,0,0],moment=[0,0,0];
   for(const reaction of reactions){
    const point=byId.get(reaction.node);
    if(!point||!vector(reaction.force)||!vector(reaction.moment))throw Error('Reacción de apoyo inválida: '+request.id);
    const arm=[point.x,point.y,point.z].map((v,i)=>v-row.reference[i]),transfer=cross(arm,reaction.force);
    for(const [i,v] of reaction.force.entries()){
     force[i]+=v;
     moment[i]+=reaction.moment[i]+transfer[i];
    }
   }
   for(const [actual,reference] of [[force,row.reaction],[moment,row.reactionMoment]]){
    if(!actual.every((value,i)=>Math.abs(value-reference[i])<=Math.max(1e-5,Math.abs(reference[i])*1e-6))){
     throw Error('El equilibrio de reacciones por apoyo difiere de ETABS: '+request.id);
    }
   }
  }
 }
}

function reportDigest(report){
 const {reportSha256,...validation}=report.serviceValidation;
 return sha256(JSON.stringify({...report,serviceValidation:validation}));
}
async function verifyStaticInputs(folder,plan){
 const [source,planBytes]=await Promise.all([fs.readFile(folder+'.input.json'),fs.readFile(folder+'.plan.json')]);
 const planSha256=sha256(planBytes);
 if(sha256(source)!==plan.sourceHash||planSha256!==sha256(JSON.stringify(plan,null,2))){
  throw Error('Las entradas o el plan del cálculo estático cambiaron.');
 }
 return planSha256;
}
async function sealStaticReport(folder,report,plan){
 report.serviceValidation.planSha256=await verifyStaticInputs(folder,plan);
 report.serviceValidation.reportSha256=reportDigest(report);
}
async function verifyStaticSeal(folder,report,plan){
 if(!sealedPlan(plan)&&report.serviceValidation?.version!==SEALED_VALIDATION)return;
 const validation=report.serviceValidation;
 if(validation?.version!==SEALED_VALIDATION||validation.status!=='passed'||!sealedPlan(plan)||
  validation.planSha256!==await verifyStaticInputs(folder,plan)){
  throw Error('Falta el sello del cálculo estático o el plan verificado cambió.');
 }
 const saved=JSON.parse(await fs.readFile(path.join(folder,'report.json'),'utf8'));
 if(saved.serviceValidation?.reportSha256!==validation.reportSha256||reportDigest(saved)!==validation.reportSha256){
  throw Error('El informe estático cambió después de su aprobación.');
 }
}

function validateCalculation(report,plan){
 if(plan.floorMechanics)require('./floor-mechanics').check(plan,report);
 if(plan.buildingSpectrum)require('./building-spectrum').verifyBuildingSpectrum(report,plan);
 if(report?.status!=='passed'||report.sourceHash!==plan.sourceHash||!/^[a-f0-9]{64}$/.test(report.sourceHash)||plan.static&&report.staticResults?.status!=='passed')throw Error('Informe de cálculo incompatible.');
 if(!Array.isArray(report.comparisons)||!report.comparisons.length||!report.comparisons.every(c=>c.pass===true))throw Error('Hay controles de cálculo ausentes o no coincidentes.');
}

async function verifiedModel(folder,report){
 const seal=report?.modelArtifact;
 if(seal?.file!==MODEL||!/^[a-f0-9]{64}$/.test(seal.sha256)||!Number.isSafeInteger(seal.size)||seal.size<1)throw Error('Falta una huella válida del archivo EDB generada por el puente.');
 let data;
 try{data=await fs.readFile(path.join(folder,MODEL))}catch{throw Error('El archivo EDB no está disponible; no se puede mantener su aprobación.')}
 if(data.length!==seal.size||sha256(data)!==seal.sha256)throw Error('El archivo EDB cambió después de la comprobación del puente. Los resultados anteriores no aprueban este archivo; vuelve a calcular el modelo.');
 return data;
}

async function verifyBridgeResult(folder,report,plan){
 validateCalculation(report,plan);
 if(sealedPlan(plan))verifySupportReactions(report,plan);
 if(plan.execution?.backupRequired){
  const seal=report.previousModelBackup;
  if(seal?.file!=='modelo-anterior.edb'||!/^[a-f0-9]{64}$/.test(seal.sha256))throw Error('Falta el respaldo previo requerido.');
  const data=await fs.readFile(path.join(folder,seal.file));
  if(data.length!==seal.size||sha256(data)!==seal.sha256)throw Error('El respaldo previo no coincide.');
 }
 const review=plan.static?buildReview(report,plan):undefined;
 await verifiedModel(folder,report);
 return review;
}

module.exports={MODEL,VALIDATION_VERSION,SEALED_VALIDATION,sha256,supportNodes,verifySupportReactions,validateCalculation,verifiedModel,verifyBridgeResult,sealedPlan,sealStaticReport,verifyStaticSeal};
