'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {buildBaseExport}=require('../idea/export-base');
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
 if(plan.floorSystem)throw Error('Modelo con losas. El visor puede mostrar la estática, pero Nexo no admite transferir a SAFE las reacciones individuales de este tipo de modelo. Repetir el cálculo no habilita la transferencia.');
}
function buildTransfer(plan,{id:jobId,report}){
 assertSafePlan(plan);
 const result=report.staticResults;
 if(report.sourceHash!==plan.sourceHash||report.serviceValidation?.status!=='passed'||report.status!=='passed'||
    result?.status!=='passed'||result.units!=='kN_m_C')throw Error('Resultado ETABS incompatible o sin verificar.');
 const nodes=supportedNodes(plan);
 if(!nodes.length)throw Error('El proyecto no tiene apoyos.');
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
 for(const {id,pattern,purpose,supports} of input.combinations){
  for(const {node,reaction,action} of supports){
   const match=r=>r.node===node&&r.pattern===pattern;
   const implicitZero=action.every(v=>v===0)&&!actions.some(match);
   const row=implicitZero?{axes:'Global',values:[0,0,0,0,0,0]}:unique(actions,match,id+' / '+node);
   if(row.axes!=='Global'||!vector(row.values,6))throw Error('Lectura SAFE inválida en '+id+' / '+node);
   const errors=row.values.map((v,i)=>Math.abs(v-action[i]));
   rows.push({id,purpose,node,reaction,action,implicitZero,read:row.values,errors,passed:errors.every(e=>e<=tolerance)});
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
 for(const {member} of model.basePlates||[]){
  try{
   const {node,preliminary:p}=buildBaseExport(model,plan,report,member);
   const support=unique(supports,f=>f.base===node.id,member);
   if(support.detail)throw Error('Hay más de una placa en el apoyo '+node.id);
   const [width,depth,height]=p.pedestal_m;
   const r=p.anchorPitch_mm/2;
   const anchors=p.anchors_mm??[-r,r].flatMap(x=>[-r,r].map(y=>({x,y,diameter:p.anchorDiameter_mm,embedment:p.anchorEmbedment_mm})));
   support.detail={member,anchors,...(p.family?{family:p.family,stiffeners:p.stiffeners_mm}:{}),pedestal:{width,depth,height},
    plate:{width:p.width_mm/1000,depth:p.depth_mm/1000,thickness:p.thickness_mm/1000}};
  }catch(error){throw Error('Placa de '+member+' · '+error.message)}
 }
 return supports;
}
const {envelope,refineMesh,additionalMesh,compareMeshes}=require('./design');
// Se prueba un espesor común constructivo. Recalcular el brazo, el peso y los lados
// desde los vectores originales en cada intento, sin arrastrar un área anterior.
function chooseThickness(input,soil,first=30,includeLayout=false){
 const layouts=new Map();
 const {quantities,total,rank,checkMaterials}=require('./optimization');
 const {detailFooting}=require('./detailing'),{designPedestal}=require('./pedestal');
 const reference=hookedThickness(input,soil,first);
 const evaluate=(t,straight)=>{
  if(straight)for(const support of t.supports)support.footing.straight=true;
  const rows=[],layout=[];
  for(const r of envelope(t)){
   if(!r.ok)return;
   const detail=detailFooting(r),cage=designPedestal(r,detail);
   if(!detail.ok||!cage.feasible)return;
   if(!checkMaterials(r,detail,cage))throw Error('Materiales fuera del filtro NEC-SE-HM en '+r.base);
   if(includeLayout){
    const {legs,hook,ties}=cage;
    layout.push({base:r.base,side:r.side,thickness:r.thickness,detail:{layers:detail.layers},cage:{legs,hook,ties},review:!cage.ok});
   }
   rows.push({base:r.base,side:r.side,diameter:cage.diameter,count:cage.count,...quantities(r,detail,cage)});
  }
  const option={cm:Math.round(t.soil.thickness*100),straight,rows,...total(rows)};
  if(includeLayout)layouts.set(option,layout);
  return option;
 };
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
 for(let cm=first;cm<=80;cm+=5){
  const growth=new Map();
  for(let attempt=0;attempt<=4;attempt++){
   const candidate=structuredClone(input);
   for(const support of candidate.supports){
    const p=growth.get(support.base);
    if(p)support.footing={pedestal:p};
   }
   for(const s of candidate.supports)if(s.footing)delete s.footing.straight;
   for(const c of candidate.combinations)for(const r of c.supports)if(r.original)r.action=r.original;
   const options={...soil,thickness:cm/100};
   try{
    sizeFootings(candidate,options);
   }catch(error){
    if(!/superpuestas|Sin solución|malla común/.test(error.message))throw error;
    trials.push({cm,error:error.message});break;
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
   if(!failed.every(r=>r.warnings&&candidate.supports.find(s=>s.base===r.base).footing.assumed))break;
   for(const {base,pedestal:p} of failed)
    growth.set(base,{...p,width:Math.round(p.width*100+5)/100,depth:Math.round(p.depth*100+5)/100});
  }
 }
 throw Error('No se encontró espesor entre '+first+' y 80 cm. Revisa geometría, esfuerzos y parámetros. '+(trials.at(-1).checks?.flatMap(c=>c.warnings||[]).join(' ')||''));
}
function prepareSafe(model,plan,job,soil,includeLayout=false){
 const input=buildTransfer(plan,job);
 input.supports=supportGeometry(model,plan,job.report);
 if(soil?.design)return chooseThickness(input,soil,30,includeLayout);
 if(soil)sizeFootings(input,soil);
 return input;
}
const {compareService,resize}=require('./analysis');
async function transferSafe(tools,model,input){
 const iterations=[];
 let coarse;
 for(let i=1;i<=6;i++){
  const result=await runSafe(tools,model,input,iterations,coarse);
  if(result.meshChecked&&result.design.some(r=>r.cage?.feasible===false)&&i<=4&&input.soil.thickness<.8){
   // El armado nativo puede cambiar la cantidad de barras que cruzan el pedestal.
   coarse=undefined;
   input=chooseThickness(input,input.soil,Math.round(input.soil.thickness*100)+5);
   continue;
  }
  if(result.meshChecked&&result.reviewRequired&&i<6){
   const next=additionalMesh(input,result.design);
   if(next){
    // Usar resultados nativos consecutivos, sin arrastrar el aviso de la pareja anterior.
    coarse=iterations.at(-1).design;
    input=structuredClone(input);
    input.soil.mesh=next;
    continue;
   }
  }
  if(!result.analysis||result.meshChecked||result.converged&&!result.design)return result;
  if(result.pendingRefinement&&i<6){
   coarse=result.design;
   input=structuredClone(input);
   input.soil.mesh=refineMesh(input);
   input.soil.checkPerimeters=true;
   continue;
  }
  coarse=undefined;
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
async function runSafe({root,execute,powershell},model,input,iterations,coarse){
 const folder=path.join(root,'results-local','safe',crypto.randomUUID());
 await fs.mkdir(folder,{recursive:true});
 const project=path.join(folder,'proyecto.estruct'),data=path.join(folder,'transferencia.json');
 await fs.writeFile(project,JSON.stringify(model));
 await fs.writeFile(data,JSON.stringify(input,null,2));
 await execute(powershell,['-NoProfile','-NonInteractive','-File',path.join(root,'connectors/safe/ensayo-dos-columnas.ps1'),'-Proyecto',project,'-Transferencia',data],
  // La malla fina vuelve a resolver el modelo para nueve perímetros adicionales.
  {timeout:input.soil?.checkPerimeters ? 45*60*1000 : 15*60*1000});
 return readSafeRun(folder,input,iterations,coarse);
}
// Separar la lectura permite reprocesar una corrida nativa completa sin volver a abrir SAFE.
async function readSafeRun(folder,input,iterations,coarse){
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
  result.analysis=compareService(input,tables,check.afterOpen);
  if(input.soil.design){
   result.differential=require('./optimization').differential(input,result.analysis);
   result.contact=compareService(input,tables,check.afterOpen,'strength');
   result.design=envelope(input,tables,check.afterOpen);
   result.trials=input.trials;
  }
  result.converged=[...result.analysis,...result.contact||[],...result.design||[]].every(r=>r.ok);
  iterations.push({file,sha256,mesh:input.soil.mesh,thickness:input.soil.thickness,design:result.design,contact:result.contact,tableHash:crypto.createHash('sha256').update(raw).digest('hex'),rows:result.analysis});
  result.iterations=iterations;
  if(result.design&&result.converged){
   result.converged=false;
   if(coarse){
    result.design=compareMeshes(coarse,result.design);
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
    result.converged=result.design.every(r=>r.ok);
    result.reviewRequired=!result.converged;
   }else result.pendingRefinement=true;
  }
 }
 await fs.writeFile(proof,JSON.stringify(result,null,2),{flag:'wx'});
 if(!result.passed)throw Error('Diferencias en las acciones de SAFE. Consulta '+proof);
 return {...result,fdb:bytes.toString('base64')};
}
module.exports={assertSafePlan,chooseThickness,prepareSafe,supportGeometry,buildTransfer,compareActions,transferSafe,readSafeRun};
