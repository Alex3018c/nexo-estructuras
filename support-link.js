'use strict';
// Estado efímero de la pestaña. No guardar lecturas nativas en .estruct.
function linkSupportSafe(record,report,support,key,generation){
 if(!record)return {status:'Pendiente',note:'Abre SAFE para predimensionar o transferir las acciones.'};
 const {data,native}=record;
 const stale={status:'Obsoleto',note:'Cambió el proyecto, el informe o el suelo. Actualiza SAFE.'};
 if(!key||record.key!==key||generation!==record.generation||!report.reportSha256||
    data.jobId!==report.jobId||data.sourceHash!==report.sourceHash||data.reportSha256!==report.reportSha256)return stale;
 const hits=data.supports.filter(s=>s.base===support.base);
 if(hits.length!==1)return stale;
 const footing=hits[0].footing;
 const layout=data.layout?.find(a=>a.base===support.base);
 if(!native)return {status:'Vista previa',note:'Propuesta local sin análisis nativo.',footing,layout};
 const rows=data.rows?.filter(r=>r.node===support.base);
 if(!data.passed||rows?.length!==support.states.length||support.states.some(c=>{
  const matches=rows.filter(r=>r.id===c.id&&r.purpose===c.purpose);
  const r=matches[0];
  if(matches.length!==1||!r.passed||r.read?.length!==6||r.action?.length!==6)return true;
  const expected=c.action.slice();
  if(data.soil){
   if(!footing?.pedestal||!Number.isFinite(r.weightFactor))return true;
   const p=footing.pedestal,arm=p.height+footing.thickness;
   expected[2]-=r.weightFactor*data.soil.gamma*p.width*p.depth*p.height;
   expected[3]-=arm*expected[1];
   expected[4]+=arm*expected[0];
  }
  return !expected.every((v,i)=>Math.abs(v-r.action[i])<=1e-9&&Number.isFinite(r.read[i])&&Math.abs(r.read[i]-v)<=1e-6);
 }))return stale;
 const design=data.design?.find(s=>s.base===support.base);
 const analysis=data.analysis?.filter(s=>s.base===support.base);
 const projectReview=data.reviewRequired||data.converged===false;
 const integral=data.integral&&{...data.integral,grids:data.integral.grids?.filter(r=>r.base===support.base),
  pending:data.integral.pending?.filter(r=>r.base===support.base),
  rows:data.integral.rows.filter(r=>r.base===support.base)};
 if(integral)integral.serviceStable=integral.rows.every(r=>r.stable);
 const otherSupports=projectReview&&design?.ok===true&&data.integral?.pending?.length>0&&!integral.pending.length;
 const review=design?.ok===false||projectReview&&!otherSupports;
 return {status:review?'Revisar':analysis?.length?'Analizado':'Releído',footing,design,analysis,rows,
  version:data.safeVersion,sha256:data.sha256,meshChecked:data.meshChecked,
  integral,
  note:otherSupports?'Este apoyo superó los cotejos del ensayo. Hay otros apoyos en revisión.':analysis?.length?'Resultados de SAFE de esta pestaña.':'Acciones verificadas al reabrir. Sin análisis de suelo.'};
}
if(typeof module!=='undefined')module.exports={linkSupportSafe};
