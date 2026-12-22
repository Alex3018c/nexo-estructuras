'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {buildBaseDesign}=require('../idea/export-base');
const {sizeFootings}=require('./footings');
const tolerance=1e-6;
const vector=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
function unique(rows,match,label){
 const hits=rows.filter(match);
 if(hits.length!==1)throw Error('Falta un registro único para '+label);
 return hits[0];
}
const supportedNodes=plan=>plan.nodes.filter(n=>n.restraint.some(Boolean)||n.springs?.some(k=>k>0));
function assertSafePlan(plan){
 if(!plan.floorSystem)return;
 const selected=plan.static.combinations;
 if(!['service','strength'].every(p=>selected.some(c=>c.purpose===p)))
  throw Error('Modelo con losas. Para transferir reacciones individuales define combinaciones de servicio y resistencia y repite la estática.');
 const nodes=supportedNodes(plan);
 for(const [i,n] of nodes.entries()){
  if(nodes.slice(0,i).some(v=>v.id.toUpperCase()===n.id.toUpperCase()||Math.hypot(n.x-v.x,n.y-v.y)<=tolerance))
   throw Error('Apoyos ambiguos en planta para SAFE en '+n.id);
 }
}
function verifyFloorTransfer(plan,job){
 const {verifySupportReactions,sealedPlan}=require('../etabs/result-validation');
 const {report,plan:saved}=job;
 if(!saved?.execution?.floorReactions||!sealedPlan(saved)||saved.sourceHash!==plan.sourceHash||
    !/^[a-f0-9]{64}$/.test(report.serviceValidation.reportSha256||'')){
  throw Error('Modelo con losas. Recalcula la estática en Nexo para verificar las reacciones individuales tras reabrir el EDB.');
 }
 verifySupportReactions(report,{...plan,execution:saved.execution});
 const {cases,combinations}=report.staticResults;
 const byCase=new Map(cases.filter(c=>c.analysisType==='linear_static').map(c=>[c.case,new Map(c.supportReactions.map(r=>[r.node,r]))]));
 for(const c of plan.static.combinations){
  if(!['service','strength'].includes(c.purpose))continue;
  const row=unique(combinations,r=>r.case===c.id,c.id);
  if(!c.terms.length||c.terms.some(t=>!byCase.has(t.case)||!Number.isFinite(t.factor)))
   throw Error('Se requieren casos lineales para reconstruir '+c.id);
  for(const r of row.supportReactions){
   for(const field of ['force','moment'])for(let i=0;i<3;i++){
    const expected=c.terms.reduce((sum,t)=>sum+t.factor*byCase.get(t.case).get(r.node)[field][i],0);
    if(!Number.isFinite(expected)||Math.abs(expected-r[field][i])>tolerance)
     throw Error('Reparto de reacciones incompatible con los casos en '+c.id+' / '+r.node);
   }
  }
 }
}
function buildTransfer(plan,job){
 const {id:jobId,report}=job;
 assertSafePlan(plan);
 const result=report.staticResults;
 if(report.sourceHash!==plan.sourceHash||report.serviceValidation?.status!=='passed'||report.status!=='passed'||
    result?.status!=='passed'||result.units!=='kN_m_C')throw Error('Resultado ETABS incompatible o sin verificar.');
 const nodes=supportedNodes(plan);
 if(!nodes.length)throw Error('El proyecto no tiene apoyos.');
 if(plan.floorSystem)verifyFloorTransfer(plan,job);
 const selected=plan.static.combinations.filter(c=>['service','strength'].includes(c.purpose));
 if(!selected.length||new Set(selected.map(c=>c.id.toUpperCase())).size!==selected.length)throw Error('Se requieren combinaciones únicas de servicio o resistencia.');
 const combinations=selected.map(({id,purpose,terms},i)=>{
  const c=unique(result.combinations,r=>r.case===id,id);
  if(c.kind!=='combination'||c.analysisType!=='linear_static'||c.status!=='finished'||c.supportReactions?.length!==nodes.length){
   throw Error('Se requiere una combinación estática lineal completa en '+id);
  }
  const supports=nodes.map(({id:node})=>{
   const {force,moment}=unique(c.supportReactions,r=>r.node===node,id+' / '+node);
   if(!vector(force,3)||!vector(moment,3))throw Error('Vector incompleto en '+id+' / '+node);
   const reaction=[...force,...moment];
   return {node,reaction,action:reaction.map(v=>v===0?0:-v)};
  });
  return {id,purpose,terms,pattern:'NX_'+(i+1),supports};
 });
 return {jobId,sourceHash:plan.sourceHash,reportSha256:report.serviceValidation.reportSha256,
  etabsVersion:report.etabsFileVersion,units:result.units,axes:'Global',components:['Fx','Fy','Fz','Mx','My','Mz'],combinations};
}
function compareActions(input,actions){
 const rows=[];
 for(const {id,pattern,purpose,supports,weightFactor} of input.combinations){
  for(const {node,reaction,action} of supports){
   const match=r=>r.node===node&&r.pattern===pattern;
   const implicitZero=action.every(v=>v===0)&&!actions.some(match);
   const row=implicitZero?{axes:'Global',values:[0,0,0,0,0,0]}:unique(actions,match,id+' / '+node);
   if(row.axes!=='Global'||!vector(row.values,6))throw Error('Lectura SAFE inválida en '+id+' / '+node);
   const errors=row.values.map((v,i)=>Math.abs(v-action[i]));
   rows.push({id,purpose,node,reaction,action,...(input.soil?{weightFactor}:{}),implicitZero,read:row.values,errors,passed:errors.every(e=>e<=tolerance)});
  }
 }
 if(rows.filter(r=>!r.implicitZero).length!==actions.length)throw Error('SAFE contiene cargas adicionales.');
 return rows;
}
// Las dimensiones se obtienen de la misma entrada que se envía a IDEA.
// Se dibujan contornos sin rigidez, sin desplazar el punto de aplicación.
function supportGeometry(model,plan,report){
 const supports=supportedNodes(plan).map(n=>({
  base:n.id,x:n.x,y:n.y,z:n.z,restraint:n.restraint,springs:n.springs||[],
  columns:plan.elements.filter(e=>e.type==='column'&&(e.start===n.id||e.end===n.id)).map(e=>e.id),
  detail:null
 }));
 for(const {member,castInHead} of model.basePlates||[]){
  try{
   const {node,preliminary:p}=buildBaseDesign(model,plan,report,member);
   const support=unique(supports,f=>f.base===node.id,member);
   if(support.detail)throw Error('Hay más de una placa en el apoyo '+node.id);
   const [width,depth,height]=p.pedestal_m;
   const r=p.anchorPitch_mm/2;
   const anchors=p.anchors_mm??[-r,r].flatMap(x=>[-r,r].map(y=>({x,y,diameter:p.anchorDiameter_mm,embedment:p.anchorEmbedment_mm})));
   support.detail={member,anchors:castInHead?anchors.map(a=>({...a,headDiameter:castInHead.diameter_mm,headThickness:castInHead.thickness_mm,
    ...(castInHead.rodTolerance_mm?{reserve:castInHead.rodTolerance_mm+castInHead.cageTolerance_mm}:{})})):anchors,...(p.family?{family:p.family,stiffeners:p.stiffeners_mm}:{}),pedestal:{width,depth,height},
    plate:{width:p.width_mm/1000,depth:p.depth_mm/1000,thickness:p.thickness_mm/1000}};
  }catch(error){throw Error('Placa de '+member+' · '+error.message)}
 }
 return supports;
}
const {envelope,refineMesh,additionalMesh,localRefinement,compareMeshes}=require('./design');
// Se prueba un espesor común constructivo. Recalcular el brazo, el peso y los lados
// desde los vectores originales en cada intento, sin arrastrar un área anterior.
function chooseThickness(input,soil,first=30,includeLayout=false){
 const layouts=new Map();
 const {quantities,total,rank,checkMaterials}=require('./optimization');
 const {detailFooting}=require('./detailing'),{designPedestal}=require('./pedestal');

 const evaluate=(t,straight)=>{
  if(straight)for(const support of t.supports)support.footing.straight=true;
  const rows=[],layout=[];
  for(const r of envelope(t)){
   if(!r.ok)return;
   const detail=detailFooting(r),cage=designPedestal(r,detail);
   if(!detail.ok||!cage.feasible)return;
   if(!checkMaterials(r,detail,cage))throw Error('Materiales fuera del filtro NEC-SE-HM en '+r.base);
   if(includeLayout){
    const {legs,hook,ties,bolts,count,diameter,straight:vertical}=cage;
    layout.push({base:r.base,side:r.side,thickness:r.thickness,pedestal:r.pedestal,fc:r.fc,fy:r.fy,cover:r.cover,
     detail:{layers:detail.layers},cage:{legs,hook,ties,count,diameter,straight:vertical,bolts:{closest:bolts.closest,minimum:bolts.minimum}},review:!cage.ok});
   }
   rows.push({base:r.base,side:r.side,diameter:cage.diameter,count:cage.count,...quantities(r,detail,cage)});
  }
  const option={cm:Math.round(t.soil.thickness*100),straight,rows,...total(rows)};
  if(includeLayout)layouts.set(option,layout);
  return option;
 };
 if(soil.fixedThickness){
  const cm=Math.round(soil.thickness*100);
  if(!Number.isFinite(cm)||Math.abs(cm-soil.thickness*100)>1e-7||cm<30||cm>80)
   throw Error('El espesor manual requiere centímetros enteros entre 30 y 80.');
  if(cm<first)throw Error('SAFE requiere aumentar el espesor manual. Revisa el diseño.');
  const trial=structuredClone(input);
  for(const c of trial.combinations)for(const row of c.supports)if(row.original)row.action=row.original;
  sizeFootings(trial,soil);
  let selected=evaluate(trial,true),out=trial;
  if(!selected){
   out=hookedThickness(input,soil,cm);
   selected=evaluate(out,false);
  }
  if(!selected)throw Error('No se verifica el espesor manual.');
  if(includeLayout)out.layout=layouts.get(selected);
  out.trials??=[{cm,manual:true}];
  out.optimization={baseline:selected,candidates:[selected],selected,bearing:out.soil.design.bearing,allowable:out.soil.allowable};
  return out;
 }
 const reference=hookedThickness(input,soil,first);
 const baseline=evaluate(reference,false);
 const candidates=[baseline],models=new Map([[baseline,reference]]);
 // Serie de centímetros. La longitud básica sin reducción es el límite inferior.
 for(let cm=Math.max(first,40);cm<=Math.min(80,baseline.cm);cm++){
  const trial=structuredClone(input);
  for(const c of trial.combinations)for(const row of c.supports)if(row.original)row.action=row.original;
  try{sizeFootings(trial,{...soil,thickness:cm/100})}catch(error){
   if(/superpuestas|Sin solución|malla común/.test(error.message))continue;
   throw error;
  }
  const choice=evaluate(trial,true);
  if(choice){candidates.push(choice);models.set(choice,trial)}
 }
 const selected=rank(candidates,baseline),out=models.get(selected);
 if(includeLayout)out.layout=layouts.get(selected);
 out.trials=reference.trials;
 out.optimization={baseline,candidates,selected,bearing:out.soil.design.bearing,allowable:out.soil.allowable};
 return out;
}
function hookedThickness(input,soil,first){
 const trials=[];
 const {embedment,designPedestal}=require('./pedestal');
 const {detailFooting}=require('./detailing');
 for(let cm=first;cm<=(soil.fixedThickness?first:80);cm+=5){
  const growth=new Map(),minSides=new Map();
  // Si la jaula coincide con la parrilla, probar pasos de 5 cm en planta
  // solo en el apoyo afectado antes de engrosar todo el conjunto.
  const allowGrid=input.supports.some(s=>s.detail?.anchors?.some(a=>a.reserve));
  for(let attempt=0;attempt<=(allowGrid?6:4);attempt++){
   const candidate=structuredClone(input);
   for(const support of candidate.supports){
    const p=growth.get(support.base);
    if(p)support.footing={pedestal:p};
   }
   for(const s of candidate.supports)if(s.footing)delete s.footing.straight;
   for(const c of candidate.combinations)for(const r of c.supports)if(r.original)r.action=r.original;
   const options={...soil,thickness:cm/100};
   try{
    sizeFootings(candidate,options,minSides);
   }catch(error){
    if(!/superpuestas|Sin solución|malla común/.test(error.message))throw error;
    trials.push({cm,error:error.message});
    if(minSides.size&&/malla común/.test(error.message)){
     for(const [base,side] of minSides)minSides.set(base,Math.round(side*20+1)/20);
     continue;
    }
    break;
   }
   const check=envelope(candidate);
   const inspect=r=>{
    const {required,available}=embedment(r);
    const trial={base:r.base,punch:r.punch.ratio,required,available,pedestal:r.pedestal,ok:false};
    if(!r.ok||available<required)return trial;
    const detail=detailFooting(r),cage=designPedestal(r,detail);
    return {...trial,ok:detail.ok&&cage.feasible,diameter:cage.diameter,count:cage.count,
     ratio:cage.interaction?.worst.ratio,warnings:detail.warnings.concat(cage.warnings)};
   };
   let checks=check.map(inspect);
   // Si solo algunos apoyos necesitan doblez, probar esperas rectas en los restantes.
   // Reconstruir el armado y verificar de nuevo desarrollo, cruces y flexocompresión.
   if(checks.some(c=>c.ok)&&checks.some(c=>!c.ok)){
    for(const s of candidate.supports){
     if(!checks.find(c=>c.base===s.base).ok)s.footing.straight=true;
    }
    const mixed=envelope(candidate).map(inspect);
    if(mixed.every(c=>c.ok))checks=mixed;
   }
   trials.push({cm,checks});
   if(checks.every(r=>r.ok)){
    candidate.trials=trials;
    return candidate;
   }
   const failed=checks.filter(r=>!r.ok);
   if(allowGrid&&failed.every(r=>r.warnings?.some(w=>/Interferencia de la placa|Sin distribución compatible/.test(w))&&
     candidate.supports.find(s=>s.base===r.base).detail?.anchors.some(a=>a.reserve))){
    for(const r of failed){
     const f=candidate.supports.find(s=>s.base===r.base).footing;
     minSides.set(r.base,Math.round(f.side*20+1)/20);
    }
    continue;
   }
   if(soil.fixedPedestal||!failed.every(r=>r.warnings&&candidate.supports.find(s=>s.base===r.base).footing.assumed))break;
   for(const {base,pedestal:p} of failed)
    growth.set(base,{...p,width:Math.round(p.width*100+5)/100,depth:Math.round(p.depth*100+5)/100});
  }
 }
 throw Error((soil.fixedThickness?'No se verifica el espesor manual de '+first:'No se encontró espesor entre '+first+' y 80')+' cm. Revisa geometría, esfuerzos y parámetros. '+(trials.at(-1).checks?.flatMap(c=>c.warnings||[]).join(' ')||''));
}
function prepareSafe(model,plan,job,soil,includeLayout=false){
 const input=buildTransfer(plan,job);
 input.supports=supportGeometry(model,plan,job.report);
 if(soil?.design)return chooseThickness(input,soil,30,includeLayout);
 if(soil)sizeFootings(input,soil);
 return input;
}
const {compareService,resize}=require('./analysis');
async function transferSafe(tools,model,input,replay){
 // Reproducir la misma secuencia adaptativa sin escribir en los ensayos archivados.
 const step=async (iterations,comparing,i)=>{
  if(!replay)return runSafe(tools,model,input,iterations,comparing);
  if(!replay[i-1]?.file)throw Error('Falta la malla archivada '+i);
  const folder=path.dirname(replay[i-1].file);
  const saved=JSON.parse(await fs.readFile(path.join(folder,'transferencia.json'),'utf8'));
  if(!require('node:util').isDeepStrictEqual(saved,JSON.parse(JSON.stringify(input))))
   throw Error('La transferencia archivada no corresponde a esta propuesta en la malla '+i);
  return readSafeRun(folder,input,iterations,comparing,false);
 };
 const iterations=[];
 let comparing=false;
 for(let i=1;i<=6;i++){
  const result=await step(iterations,comparing,i);
  if(input.soil?.localMesh){
   if(!result.meshChecked)throw Error('Falló el cotejo de la malla local. Consulta '+result.proof);
   return result;
  }
  if(result.meshChecked&&result.design.some(r=>r.cage?.feasible===false)&&i<=4&&input.soil.thickness<.8){
   // El armado nativo puede cambiar la cantidad de barras que cruzan el pedestal.
   comparing=false;
   input=chooseThickness(input,input.soil,Math.round(input.soil.thickness*100)+5);
   continue;
  }
  if(result.meshChecked&&result.reviewRequired&&i<6){
   const next=additionalMesh(input,result.design);
   const local=!next&&localRefinement(input,result.design,result.analysis);
   if(next||local){
    comparing=true;
    input=structuredClone(input);
    if(local)input.soil.localMesh=local;
    else input.soil.mesh=next;
    continue;
   }
  }
  if(!result.analysis||result.meshChecked||result.converged&&!result.design)return result;
  if(result.pendingRefinement&&i<6){
   comparing=true;
   input=structuredClone(input);
   input.soil.mesh=refineMesh(input);
   input.soil.checkPerimeters=true;
   continue;
  }
  comparing=false;
  if(input.soil?.checkPerimeters)delete input.soil.checkPerimeters;
  if(i===6)throw Error('Sin convergencia en seis análisis. Consulta '+result.proof);
  if(result.design?.some(d=>!d.ok)){
   input=chooseThickness(input,input.soil,Math.round(input.soil.thickness*100)+5);
  }else{
   const adjust=result.analysis.slice();
   for(const r of result.contact||[])if(!r.ok)adjust.push({...r,max:0,settlement:0});
   resize(input,adjust);
  }
 }
}
async function runSafe({root,execute,powershell},model,input,iterations,comparing){
 const folder=path.join(root,'results-local','safe',crypto.randomUUID());
 await fs.mkdir(folder,{recursive:true});
 const project=path.join(folder,'proyecto.estruct'),data=path.join(folder,'transferencia.json');
 await fs.writeFile(project,JSON.stringify(model));
 await fs.writeFile(data,JSON.stringify(input,null,2));
 await execute(powershell,['-NoProfile','-NonInteractive','-File',path.join(root,'connectors/safe/ensayo-dos-columnas.ps1'),'-Proyecto',project,'-Transferencia',data],
  // La malla fina vuelve a resolver el modelo para nueve perímetros adicionales.
  {timeout:input.soil?.checkPerimeters ? 45*60*1000 : 15*60*1000});
 return readSafeRun(folder,input,iterations,comparing);
}
// Separar la lectura permite reprocesar una corrida nativa completa sin volver a abrir SAFE.
async function readSafeRun(folder,input,iterations,comparing,persist=true){
 const check=JSON.parse(await fs.readFile(path.join(folder,'cotejo.json'),'utf8'));
 const file=path.join(folder,'Cimentaciones.fdb'),bytes=await fs.readFile(file);
 const sha256=crypto.createHash('sha256').update(bytes).digest('hex');
 if(check.status!=='releido'||check.sourceSha256.toLowerCase()!==input.sourceHash||check.units!==input.units||
    check.fileSha256.toLowerCase()!==sha256||check.reopenedSha256!==check.fileSha256)throw Error('Falló la integridad del FDB o del proyecto.');
 const rows=compareActions(input,check.actions);
 const proof=path.join(folder,'verificacion.json');
 const result={optimization:input.optimization,file,sha256,proof,jobId:input.jobId,sourceHash:input.sourceHash,reportSha256:input.reportSha256,
  etabsVersion:input.etabsVersion,safeVersion:check.safeVersion,units:input.units,axes:input.axes,components:input.components,
  soil:input.soil,supports:input.supports,geometry:check.afterOpen,tolerance,count:rows.length*6,passed:rows.every(r=>r.passed),rows};
 if(input.soil?.settlementLimit&&result.passed){
  const raw=await fs.readFile(path.join(folder,'tablas.json'));
  const tables=JSON.parse(raw.toString());
  result.balances=[];
  result.analysis=compareService(input,tables,check.afterOpen,'service',result.balances);
  if(input.soil.design){
   result.differential=require('./optimization').differential(input,result.analysis);
   result.contact=compareService(input,tables,check.afterOpen,'strength',result.balances);
   result.design=envelope(input,tables,check.afterOpen);
   result.trials=input.trials;
  }
  result.converged=[...result.analysis,...result.contact||[],...result.design||[]].every(r=>r.ok);
  iterations.push({file,sha256,mesh:input.soil.mesh,localMesh:input.soil.localMesh,thickness:input.soil.thickness,design:result.design,contact:result.contact,tableHash:crypto.createHash('sha256').update(raw).digest('hex'),rows:result.analysis});
  result.iterations=iterations;
  Object.assign(iterations.at(-1),{balances:result.balances,geometry:result.geometry,safeVersion:result.safeVersion});
  if(result.design&&result.converged){
   result.converged=false;
   if(comparing){
    const review=require('./integral-review');
    const [reference]=review.comparisonSteps(iterations);
    result.design=compareMeshes(reference.design,result.design);
    result.meshChecked=true;
    iterations.at(-1).punchChanges=result.design.map(d=>({base:d.base,change:d.sensitivity.punch}));
    const {total}=require('./optimization');
    if(result.optimization&&result.design.every(r=>r.materials)){
     const actual=total(result.design.map(r=>r.materials));
     const base=result.optimization.baseline;
     result.optimization={...result.optimization,actual};
     if(actual.steel>base.steel||actual.concrete>base.concrete){
      for(const r of result.design){r.ok=false;r.warnings.push('El consumo final supera la referencia.')}
     }
    }
    if(!result.differential.ok)for(const r of result.design){
     r.ok=false;r.warnings.push('Asiento diferencial inmediato superior al límite seleccionado.');
    }
    result.integral=review.integralReview(result);
    result.converged=result.integral.pending.length===0;
    result.reviewRequired=!result.converged;
   }else result.pendingRefinement=true;
  }
 }
 if(persist)await fs.writeFile(proof,JSON.stringify(result,null,2),{flag:'wx'});
 if(!result.passed)throw Error('Diferencias en las acciones de SAFE. Consulta '+proof);
 return {...result,fdb:bytes.toString('base64')};
}
module.exports={assertSafePlan,chooseThickness,prepareSafe,supportGeometry,buildTransfer,compareActions,transferSafe,readSafeRun};
