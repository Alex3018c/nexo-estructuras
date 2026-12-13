'use strict';
const components=['P','V2','V3','T','M2','M3'];
const forceTolerance=1e-5,stationTolerance=1e-7;
function validateSteelStaticReview(job,report,direct=false){
 if(report.sourceHash!==job.sourceHash||report.staticJob!==job.id||
    report.etabsVersion!==job.report.etabsFileVersion||report.analysis!==(direct?'direct_second_order_wind':'first_order')||
    report.code!=='AISC 360-10'||report.method!=='LRFD'||report.designReady!==false||
    !Array.isArray(report.bars)||!Array.isArray(report.combinations)||report.artifact?.file!=='galpon-diseno.edb'){
  throw Error('La revisión no pertenece al cálculo estático verificado.');
 }
 if(direct)return validateDirectWindReview(job,report);
 const strength=job.plan.static.combinations.filter(c=>c.purpose==='strength');
 const names=new Set(strength.map(c=>c.id));
 if(report.combinations.length!==strength.length||
    new Set(report.combinations.map(c=>c.name)).size!==strength.length||
    report.combinations.some(c=>!c.name.startsWith('NX_B_')||!names.has(c.name.slice(5)))){
  throw Error('Las combinaciones LRFD difieren del cálculo estático.');
 }
 const forces=new Map(job.plan.elements.map(e=>[e.id,components.map(()=>[Infinity,-Infinity])]));
 const stations=new Map(job.plan.elements.map(e=>[e.id,new Map()]));
 for(const combo of job.report.staticResults.combinations.filter(c=>names.has(c.case))){
  for(const row of combo.frameForces){
   const maxima=forces.get(row.frame);
   const memberStations=stations.get(row.frame);
   if(!memberStations||!Number.isFinite(row.station)||row.station< -stationTolerance||
    row.force?.length!==components.length||!row.force.every(Number.isFinite))throw Error('Resultado estático de barra o estación inválido.');
   if(!memberStations.has(combo.case))memberStations.set(combo.case,[]);
   memberStations.get(combo.case).push(row);
   row.force.forEach((value,i)=>{
    maxima[i][0]=Math.min(maxima[i][0],value);
    maxima[i][1]=Math.max(maxima[i][1],value);
   });
  }
 }
 const members=new Map(job.plan.elements.map(e=>[e.id,e.section]));
 if(report.bars.length!==members.size)throw Error('La revisión debe incluir todas las barras.');
 let count=0,maximumDifference=0;
 for(const bar of report.bars){
  if(!members.has(bar.id)||members.get(bar.id)!==bar.section||
     ![bar.interaction,bar.shearMajor,bar.shearMinor].every(Number.isFinite)){
   throw Error('La revisión contiene una barra incompleta o fuera de la revisión.');
  }
  members.delete(bar.id);
  for(const [i,key] of components.entries()){
   for(const [j,extreme] of ['min','max'].entries()){
    const read=bar.envelope?.[key]?.[extreme],difference=Math.abs(read?.value-forces.get(bar.id)[i][j]);
    const rows=read?.case?.startsWith('NX_B_')?stations.get(bar.id).get(read.case.slice(5)):null;
    if(!Number.isFinite(difference)||difference>forceTolerance||!Number.isFinite(read?.station)||
      !rows?.some(row=>Math.abs(row.station-read.station)<=stationTolerance&&Math.abs(row.force[i]-read.value)<=forceTolerance)){
     throw Error('La envolvente de '+bar.id+' difiere del cálculo estático.');
    }
    maximumDifference=Math.max(maximumDifference,difference);count++;
   }
  }
 }
 return {count,maximumDifference,absoluteTolerance:forceTolerance};
}

function validateDirectWindReview(job,report){
 const stability=report.stability,native=stability?.nativeComparison;
 const members=new Map(job.plan.elements.map(e=>[e.id,e.section]));
 if(stability?.method!=='AISC 360-10 C2'||stability.scope!=='gravity_roof_live_wind'||stability.notional!==.003||stability.tauB!==1||
    stability.stiffness?.factor!==.8||stability.stiffness.bars!==members.size||stability.minimumSegments<4||
    !Number.isInteger(stability.minimumSegments)||native?.bars!==members.size||native.values+native.interactionTableOnly!==3*members.size||
    !Number.isFinite(native.maximumDifference)||native.maximumDifference<0||native.maximumDifference>.00051||report.bars.length!==members.size){
  throw Error('Falta el cotejo nativo de resistencia y estabilidad.');
 }
 const expected=new Map();
 const applied=new Map(job.report.staticResults.combinations.map(c=>[c.case,c.appliedForce]));
 const gravityLoads=new Map(job.report.staticResults.cases.filter(c=>['D','R'].includes(c.case)).map(c=>[c.case,-c.appliedForce[2]]));
 for(const c of job.plan.static.outputRequests.filter(c=>c.purpose==='strength')){
  const forceReadback=applied.get(c.id);
  if(forceReadback?.length!==3||!forceReadback.every(Number.isFinite))throw Error('Falta la carga aplicada verificada.');
  const gravity=c.terms.reduce((sum,t)=>sum+(gravityLoads.get(t.case)??0)*t.factor,0);
  if(!Number.isFinite(gravity)||gravity<=0)throw Error('Falta la gravedad mayorada verificada.');
  for(const [index,axis] of ['X','Y'].entries())for(const sign of [1,-1]){
   const suffix=`${c.id}_${axis}${sign===1?'P':'M'}`;
   const force=[...forceReadback];force[index]+=gravity*stability.notional*sign;
   expected.set(`NX_D_${suffix}`,{name:`NX_BD_${suffix}`,base:c.id,axis,sign,force});
  }
 }
 const names=new Set(),checks=new Map(stability.reactionChecks?.map(row=>[row.case,row]));
 if(report.combinations.length!==expected.size||checks.size!==expected.size||stability.reactionChecks.length!==expected.size)throw Error('Faltan casos completos P–Delta.');
 for(const combo of report.combinations){
  const definition=expected.get(combo.case),row=checks.get(combo.case);
  if(!definition||names.has(combo.name)||combo.name!==definition.name||combo.base!==definition.base||combo.sign!==definition.sign||combo.axis!==definition.axis||
     row?.reaction?.length!==3||!row.reaction.every((v,i)=>Number.isFinite(v)&&Math.abs(v+definition.force[i])<=forceTolerance)){
   throw Error('Caso P–Delta inesperado o sin equilibrio de fuerzas.');
  }
  names.add(combo.name);
 }
 for(const row of report.bars){
  if(!members.has(row.id)||members.get(row.id)!==row.section||!names.has(row.combination?.replace(/\([CT]\)$/,''))||typeof row.status!=='string'||
     ![row.interaction,row.shearMajor,row.shearMinor].every(v=>Number.isFinite(v)&&v>=0)||
     row.stability?.Taub!==1||row.stability.EAFactor!==.8||row.stability.EIFactor!==.8||report.analysisMesh?.[row.id]<4||!Number.isInteger(report.analysisMesh?.[row.id])){
   throw Error('Barra fuera de la revisión de estabilidad.');
  }
  members.delete(row.id);
  for(const key of components)for(const extreme of ['min','max']){
   const value=row.envelope?.[key]?.[extreme];
   if(!names.has(value?.case)||!Number.isFinite(value.value)||!Number.isFinite(value.station)||value.station< -stationTolerance)throw Error('Envolvente de segundo orden incompleta.');
  }
 }
 return {count:native.values,maximumDifference:native.maximumDifference,absoluteTolerance:.00051};
}
module.exports={validateSteelStaticReview};
