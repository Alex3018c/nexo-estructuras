/** Revisión de resultados: no calcula capacidad ni inventa límites normativos. */
'use strict';
const {verifyModifiers}=require('./modifier-review');
function buildReview(report,plan){
 const result={scope:'engineering_review_only',designReady:false,drifts:[],amplifications:[],alerts:[]};if(!plan.static||report.status!=='passed')return result;
 verifyModifiers(report,plan);require('./insertion-review').verifyInsertions(report,plan);require('./floor-review').verifyFloors(report,plan);
 if(plan.version==='0.10'){
  const supports=plan.nodes.filter(n=>n.springs);
  for(const field of ['supportReadback','reopenedSupports']){
   const rows=report[field];
   if(!Array.isArray(rows)||rows.length!==supports.length||supports.some(n=>{
    const matching=rows.filter(r=>r.node===n.id);
    return matching.length!==1||JSON.stringify(matching[0].restraints)!==JSON.stringify(n.restraint)||JSON.stringify(matching[0].springs)!==JSON.stringify(n.springs);
   }))throw Error('Lectura de apoyos incompleta o discrepante: '+field);
  }
  const springs=supports.flatMap(n=>n.springs.flatMap((stiffness,dof)=>stiffness>0?[{node:n.id,dof,stiffness}]:[]));
  const outputs=[...(report.staticResults?.cases||[]),...(report.staticResults?.combinations||[])];
  if(outputs.length!==plan.static.outputRequests.length)throw Error('Salidas de apoyo incompletas.');
  for(const out of outputs){
   if(!Array.isArray(out.springReactions)||out.springReactions.length!==springs.length)throw Error('Faltan reacciones de resortes.');
   for(const {node,dof,stiffness} of springs){
    const rows=out.springReactions.filter(r=>r.node===node&&r.dof===dof),movement=out.displacements.find(n=>n.node===node);
    const value=dof<3?movement?.u[dof]:movement?.rotation[dof-3];
    const expected=-stiffness*value;
    if(rows.length!==1||rows[0].stiffness!==stiffness||rows[0].displacement!==value||!Number.isFinite(expected)||
       !Number.isFinite(rows[0].reaction)||Math.abs(rows[0].reaction-expected)>Math.max(1e-8,Math.abs(expected)*1e-6))throw Error('Reacción de resorte no coincidente: '+node);
   }
  }
 }
 const outputs=[...(report.staticResults?.cases||[]),...(report.staticResults?.combinations||[])],nodes=new Map(plan.nodes.map(n=>[n.id,n]));
 function displacement(out,id){const matches=out.displacements.filter(n=>n.node===id);if(matches.length!==1||matches[0].u.length!==3||!matches[0].u.every(Number.isFinite))throw Error('Desplazamiento incompleto o ambiguo para revisión: '+id);return matches[0].u}
 for(const d of plan.static.driftChecks||[]){const a=nodes.get(d.bottom),b=nodes.get(d.top);if(!a||!b||b.z<=a.z||Math.hypot(a.x-b.x,a.y-b.y)>1e-7)throw Error('Par de deriva incompatible con el plan');for(const out of outputs){const top=displacement(out,d.top),bottom=displacement(out,d.bottom),axis=d.direction==='X'?0:1,relative=top[axis]-bottom[axis],height=b.z-a.z,ratio=relative/height,status=d.limit===null?'unassessed':Math.abs(ratio)<=d.limit?'within_declared_limit':'exceeds_declared_limit';result.drifts.push({id:d.id,output:out.case,analysisType:out.analysisType||'linear_static',bottom:d.bottom,top:d.top,direction:d.direction,height,relative,ratio,limit:d.limit,source:d.source,status});if(status==='exceeds_declared_limit')result.alerts.push({severity:'warning',check:d.id,output:out.case,message:'La deriva supera el límite declarado por el autor. Revisar rigidez lateral, apoyos y arriostramiento; confirmar cargas y criterio antes de cambiar secciones. No es una comprobación NEC.'})}}
 for(const c of plan.static.cases.filter(c=>c.type==='p_delta_static')){const out=outputs.find(o=>o.case===c.id),ref=outputs.find(o=>o.case===c.referenceCase);if(!out||!ref||out.status!=='finished'||ref.status!=='finished')throw Error('Falta resultado terminado para comparar P-Delta');for(const node of plan.nodes){const pd=displacement(out,node.id),linear=displacement(ref,node.id);for(let axis=0;axis<2;axis++){const comparable=Math.abs(linear[axis])>1e-10;result.amplifications.push({case:c.id,referenceCase:c.referenceCase,node:node.id,direction:axis===0?'X':'Y',linear:linear[axis],secondOrder:pd[axis],factor:comparable?Math.abs(pd[axis]/linear[axis]):null,status:comparable?'compared':'reference_near_zero'})}}}
 if(report.stabilityScreen)result.stabilityScreen=report.stabilityScreen;
 if(plan.static.cases.some(c=>c.type==='p_delta_static'))result.alerts.push({severity:'warning',message:'P-Delta elástico: carga total desde cero y estado final. Convergencia y equilibrio no demuestran estabilidad global ni capacidad; revisar advertencias del motor. No se superponen casos P-Delta.'});
 return result;
}
if(require.main===module){const fs=require('node:fs'),[planPath,reportPath,output]=process.argv.slice(2);if(!output)throw Error('Uso: node static-review.js plan.json report.json revision.json');const plan=JSON.parse(fs.readFileSync(planPath,'utf8')),report=JSON.parse(fs.readFileSync(reportPath,'utf8').replace(/^\uFEFF/,''));if(plan.sourceHash!==report.sourceHash)throw Error('El informe y el plan no corresponden');fs.writeFileSync(output,JSON.stringify(buildReview(report,plan),null,2)+'\n',{flag:'wx'})}
module.exports={buildReview};
