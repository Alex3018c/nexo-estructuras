'use strict';
function compile(m){
 const v=m.rcBeams;
 if(!v)return;
 const {fy,fu,Es,cover,top,bottom,tie,exposure}=v;
 const min=exposure==='manual'?v.manualMin:{interior:40,weather:50,ground:75}[exposure];
 if(min<1||!Number.isFinite(min)||![fy,fu,Es,cover,top,bottom,tie].every(x=>Number.isFinite(x)&&x>0)||fy>420||fu<=fy||Es<=fu||cover<min||Math.max(top,bottom)>36||Math.min(top,bottom)<8||tie<10||tie>16)
  throw Error('Revisa acero, diámetros y recubrimiento libre de las vigas.');
 const bars=[],sections=[],steel='NX_RC_REBAR';
 if(m.materials.some(x=>x.id.toUpperCase()===steel))throw Error('Nombre de acero reservado '+steel);
 for(const e of m.elements.filter(x=>x.type==='beam')){
  const s=m.sections.find(x=>x.id===e.section),mat=m.materials.find(x=>x.id===s.material);
  if(mat.type!=='concrete')continue;
  const [a,b]=[e.start,e.end].map(id=>m.nodes.find(x=>x.id===id));
  if(s.shape!=='RECT'||e.placement||Math.abs(a.z-b.z)>1e-7||m.elements.some(x=>x.section===s.id&&x.type!=='beam'))
   throw Error(e.id+' requiere sección rectangular exclusiva para vigas horizontales centradas.');
  if(!Number.isFinite(mat.fc)||mat.fc<21)throw Error('Revisa f’c de '+mat.id+' (mínimo de partida 21 MPa).');
  const h=s.depth*1000,w=s.width*1000,ct=cover+tie+top/2,cb=cover+tie+bottom/2;
  const clear=w-2*(cover+tie+Math.max(top,bottom));
  if(clear<Math.max(25,top,bottom)||h-ct-cb-(top+bottom)/2<25)throw Error('Espacio insuficiente para dos barras por cara en '+s.id);
  if(!sections.some(x=>x.id===s.id))sections.push({id:s.id,material:mat.id,fc:mat.fc,E:mat.E,w,h,ct,cb,dPositive:h-cb,dNegative:h-ct,clear});
  bars.push({id:e.id,section:s.id,start:a.id,end:b.id,length:Math.hypot(b.x-a.x,b.y-a.y)});
 }
 if(!bars.length)throw Error('No hay vigas de hormigón.');
 return {...v,min,steel,sections,bars};
}
const columns=require('./rc-columns');
const detailing=require('./rc-detail');
const flex=require('./rc-flexure'),shear=require('./rc-shear');
function review(plan,job,options,structure){
 const cfg=plan.rcBeams,r=job.report;
 let s=r?.staticResults;
 if(!cfg||!plan.sourceHash||r?.sourceHash!==plan.sourceHash||r.status!=='passed'||s?.status!=='passed'||s.units!=='kN_m_C'||plan.units!==s.units)
  throw Error('Revisa la configuración y repite la estática de estas entradas.');
 const {isDeepStrictEqual}=require('node:util');
 if(!isDeepStrictEqual(cfg,r.rcBeams))throw Error('Falta la relectura de materiales y recubrimientos de esta revisión.');
 const engine=require('./rc-seismic');
 const {adjusted,...seismic}=engine.prepare(plan,s,options?.seismic,structure);
 if(seismic.active&&r.secondOrderConfiguration?.length)throw Error('No superponer Qi a casos con segundo orden.');
 if(adjusted)s=adjusted;
 const labels=['P','V2','V3','T','M2','M3'];
 const combos=plan.static.combinations.filter(c=>['strength','service'].includes(c.purpose));
 if(!combos.some(c=>c.purpose==='strength'))throw Error('Se requieren combinaciones de resistencia.');
 const inputs=flex.settings(options,cfg.bars);
 inputs.columns=columns.settings(options?.columns,cfg);
 inputs.detail=detailing.settings(options?.detail,inputs.beam);
 inputs.shear=shear.settings(options?.shear,inputs.beam);
 const external=flex.comparison(options?.contrast,plan,r);
 if(external)inputs.contrast={code:options.contrast.code,sha256:require('node:crypto').createHash('sha256').update(JSON.stringify(options.contrast.rows)).digest('hex')};
 const beams=cfg.bars.map(b=>{
  const cuts=[],extremes={};
  for(const c of combos){
   const hits=s.combinations.filter(x=>x.case===c.id);
   if(hits.length!==1||hits[0].status!=='finished')throw Error('Combinación incompleta o duplicada '+c.id);
   const rows=hits[0].frameForces.filter(x=>x.frame===b.id);
   if(![0,b.length].every(z=>rows.some(x=>Math.abs(x.station-z)<1e-7)))throw Error('Faltan extremos en '+b.id+' · '+c.id);
   const group=extremes[c.purpose]??={};
   for(const x of rows){
    if(!Number.isFinite(x.station)||x.station< -1e-7||x.station>b.length+1e-7||x.localAxesAngle!==0||
       !Array.isArray(x.force)||x.force.length!==6||!x.force.every(Number.isFinite))throw Error('Corte o eje local incompatible en '+b.id);
    const cut={combination:c.id,purpose:c.purpose,station:x.station,element:x.element,elementStation:x.elementStation,force:x.force,seismic:x.seismic};
    cuts.push(cut);
    labels.forEach((label,i)=>{
     const range=group[label]??={min:cut,max:cut};
     if(x.force[i]<range.min.force[i])range.min=cut;
     if(x.force[i]>range.max.force[i])range.max=cut;
    });
   }
  }
  const section=cfg.sections.find(s=>s.id===b.section),reference=external?.get(b.id);
  const flexure=flex.design(cfg,section,cuts,inputs,b.id,reference);
  const chosen=flexure.combined??flexure.automatic;
  const automatic=shear.design(plan,s,b,section,cuts,chosen,{},reference);
  const custom=(!inputs.beam||inputs.beam===b.id)&&(flexure.manual||Object.keys(inputs.shear).length);
  const manual=custom?shear.design(plan,s,b,section,cuts,flexure.manual??chosen,inputs.shear,reference):null;
  const selected=!inputs.beam||inputs.beam===b.id;
  let pair=manual?flexure.manual??chosen:chosen;
  let check=manual??automatic;
  if(check.available&&check.torsion.alRequired){
   const adjusted={...inputs};
   for(const side of ['top','bottom']){
    const constraint=selected?inputs[side]:{};
    adjusted[side]={...constraint,minArea:Math.max(constraint.minArea??0,pair[side].selection.area+check.torsion.perHorizontal)};
   }
   pair=flex.design(cfg,section,cuts,adjusted,b.id,reference).manual;
   check=shear.design(plan,s,b,section,cuts,pair,manual?inputs.shear:{},reference);
  }
  let detail=detailing.detail(plan,b,section,pair,check,inputs,selected?inputs.detail:detailing.settings());
  if(detail.available&&seismic.stable){
   const fibers=require('./rc-curvature').section(plan,b,detail,options?.slab);
   if(selected&&inputs.detail.shifts.some(Boolean))fibers.shifts=inputs.detail.shifts;
   check=shear.design(plan,s,b,section,cuts,pair,manual?inputs.shear:{},reference,fibers);
   detail=detailing.detail(plan,b,section,pair,check,inputs,selected?inputs.detail:detailing.settings());
   detail.curvature=fibers;
   if(detail.available&&fibers.shifts){
    detail.hingeCheck=require('./rc-hinges').verify(detail,check,fibers.shifts);
    if(!detail.hingeCheck.ok)detail.notes.push('Rótula desplazada sin verificar. Revisar reserva en cara, confinamiento, anclajes y corte.');
   }
   Object.assign(manual??automatic,check);
   if(detail.available)detail.notes.push(...fibers.notes);
  }
  if(selected&&inputs.detail.shifts.some(Boolean)&&!detail.hingeCheck)throw Error('Se requiere análisis sísmico estable y detallado viable para desplazar rótulas en '+b.id);
  if(detail.available){
   detail.shear={probable:check.probable,d:check.d,required:check.required,end:check.end,middle:check.middle,
    comparison:check.comparison?.covers,interaction:check.torsion.interaction.ratio,withinLimits:check.withinSpacingAndStrength};
   detail.notes.push(...check.notes);
  }
  return {...b,cuts,extremes,flexure,shear:{automatic,manual},detail};
 });
 if(seismic.stable){
  seismic.nodes=engine.joints(plan,beams,seismic);
  seismic.slab=options?.slab??{};
  seismic.method='Flexión pura por compatibilidad de deformaciones. Hormigón parabólico con meseta, acero elastoplástico nominal y probable a 1,25 fy.';
  seismic.baseCuts=s.combinations.flatMap(c=>c.frameForces.filter(x=>x.seismic&&x.station===0&&
   plan.elements.some(e=>e.id===x.frame&&e.type==='column'&&plan.nodes.some(n=>n.id===e.start&&n.z===seismic.base)))
   .map(x=>({combo:c.case,id:x.frame,e:x.seismic.e})));
 }
 const concrete=columns.design(plan,s,beams,inputs,null,seismic);
 inputs.columnContrast=columns.compare(options?.columnContrast,plan,r,concrete.columns);
 const resize=require("./rc-resize").propose(plan,concrete.columns,seismic,options?.resize,concrete.joints);
 return {inputs,resize,designReady:false,sourceHash:plan.sourceHash,job:job.id,version:r.etabsFileVersion,units:s.units,labels,settings:cfg,combinations:combos,beams,seismic,...concrete};
}
module.exports={compile,review};
