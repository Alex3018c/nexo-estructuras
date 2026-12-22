'use strict';
const {checkSite,prepareSpectrum}=require('./nec-spectrum');

// NEC-SE-DS 6.3.3, método 1. El período modal se informa por separado.
function baseReference(model,systems){
 const coefficients={steelFrame:[.072,.8],steelBraced:[.073,.75],rcFrame:[.055,.9],walls:[.055,.75]};
 const bases=new Set(model.nodes.filter(n=>n.support&&n.support!=='free').map(n=>n.z));
 const top=Math.max(...model.nodes.map(n=>n.z)),height=top-[...bases][0];
 if(bases.size!==1||!(height>0)||!model.floorSystem.diaphragms.some(d=>d.z===top))
  throw Error('El ajuste NEC requiere una base común y un diafragma a la altura máxima.');
 const {timeX,timeY}=model.project.site.seismic.analysis;
 const ta=systems.map((k,i)=>{const [ct,alpha]=coefficients[k];return [timeX,timeY][i]??ct*height**alpha});
 return {height,systems,ta,minimumRatio:model.project.site.seismic.structure.regularity==='regular' ? .8 : .85};
}
function prepareBuildingSpectrum(model,totals,floors){
 const site=model.project.site,config=site?.seismic?.analysis;
 if(config===undefined)return;
 const p=checkSite(model.project),st=site.seismic.structure,c=model.loadSetup;
 if(!p.spectrum||!st||model.project.dynamicSetup?.spectrum.family==='international')
  throw Error('Define un sitio NEC tabulado y el sistema estructural. Este flujo no admite curvas manuales.');
 if(!floors?.diaphragms?.length||floors.panels.some(a=>!floors.diaphragms.some(d=>d.id===a.diaphragm)))
  throw Error('Asigna los diafragmas de cada paño antes de generar los casos NEC.');
 if(c.cases.some(a=>a.type!=='linear_static')||c.mass.includeSelfMass||c.mass.terms.length)
  throw Error('La fuente NEC automática necesita casos lineales y una fuente manual vacía.');
 const dead=c.patterns.filter(a=>a.category==='dead'),live=c.patterns.filter(a=>a.category==='live');
 if(c.selfWeight!=='from_materials'||dead.filter(a=>a.selfWeightMultiplier===1).length!==1||
    c.patterns.some(a=>a.category!=='dead'&&a.selfWeightMultiplier))
  throw Error('Asigna el peso propio una sola vez en un patrón permanente.');
 const liveFactor=(config.livePercent??(config.occupancy==='storage'?25:0))/100;
 const storage=liveFactor>0;
 if(!c.patterns.every(a=>Number.isFinite(a.selfWeightMultiplier)))throw Error('Revisa los multiplicadores de peso propio.');
 if(storage&&!live.length)throw Error('Para almacenaje define los patrones de carga viva de piso.');
 const weight=[...dead,...(storage?live:[])].map(a=>{
  const total=totals[a.id];
  if(!total||total.X||total.Y||total.Z>0||c.loads.some(l=>l.pattern===a.id&&(l.direction!=='Z'||l.value>0))||
     floors.panels.some(f=>f.loads.some(l=>l.pattern===a.id&&l.value>0)))
   throw Error('La masa requiere cargas gravitatorias descendentes en '+a.id);
  return {pattern:'NX_P_'+a.id,factor:a.category==='dead'?1:liveFactor,weightKN:-total.Z};
 });
 const weightKN=weight.reduce((sum,w)=>sum+w.factor*w.weightKN,0);
 if(!Number.isFinite(weightKN)||weightKN<=0)throw Error('Peso sísmico no positivo.');
 const spectrum=prepareSpectrum(p.spectrum),factor=p.importance/(st.r*st.phiP*st.phiE);
 const scale=9.80665*factor;
 if(!Number.isFinite(scale)||scale<=0)throw Error('Factor espectral inválido.');
 const cases=['X','Y'].map((v,axis)=>({name:'NEXO_SPECTRAL_'+v,axis,modal:'NEXO_MODAL',shift:[0,0]}));
 let review,gravity=null;
 if(config.driftMaterial){
  const ds=floors.diaphragms;
  const baseZ=Math.min(...model.nodes.map(q=>q.z));
  if(!ds.every(d=>d.rigid)||new Set(ds.map(d=>d.z)).size!==ds.length||
    model.nodes.some(n=>n.z===baseZ&&n.support!=='fixed'))
   throw Error('La revisión por piso requiere una base fija y un diafragma rígido único por nivel.');
  if(live.some(a=>!totals[a.id]||totals[a.id].X||totals[a.id].Y||totals[a.id].Z>0||
    c.loads.some(l=>l.pattern===a.id&&(l.direction!=='Z'||l.value>0))||
    floors.panels.some(f=>f.loads.some(l=>l.pattern===a.id&&l.value>0))))
   throw Error('Revisa las cargas vivas descendentes para P-Δ.');
  gravity=[...dead,...live].map(a=>({pattern:'NX_P_'+a.id,factor:1}));
  const gravityKN=-[...dead,...live].reduce((v,a)=>v+totals[a.id].Z,0);
  if(!(gravityKN>=weightKN))throw Error('Revisa la gravedad D + L para P-Δ.');
  review={axCases:[],limit:config.driftPct!==undefined?config.driftPct/100:(config.driftMaterial==='masonry' ? .01 : .02),gravityKN};
  for(const axis of [0,1])for(const sign of [1,-1]){
   const suffix='XY'[axis]+(sign>0?'POS':'NEG'),shift=[0,0];
   shift[1-axis]=sign*.05;
   review.axCases.push({axis,dx:shift[0],dy:shift[1],suffix:'AX_'+suffix,name:'NEXO_SPECTRAL_AX_'+suffix,modal:'NEXO_MODAL_AX_'+suffix});
   cases.push({axis,suffix,shift,name:'NEXO_SPECTRAL_'+suffix,modal:'NEXO_MODAL_'+suffix});
  }
 }
 return {...(review?{review}:{}),...(config.periodSystems?{baseShear:baseReference(model,config.periodSystems)}:{}),spectrum,scale,factor,importance:p.importance,structure:st,occupancy:config.occupancy,
  gravity,modes:config.modes,weight,weightKN,mass:weightKN/9.80665,
  cases};
}
function verifyModes(res,first,cfg,close){
 const modes=res.modes;
 if(!Array.isArray(modes)||!modes.length||modes.length>cfg.modes||modes.length!==first.modes?.length)
  throw Error('Cantidad de modos incompatible con el análisis.');
 const sums=[0,0,0];
 for(const [i,m] of modes.entries()){
  if(m.mode!==i+1||!(m.period>0)||m.period>(modes[i-1]?.period??Infinity)+1e-7||
     (!i&&m.period<cfg.spectrum.t0)||!close(m.period,first.modes[i].period))
   throw Error('Período modal inválido o distinto al reabrir.');
  for(const [j,key] of ['ux','uy','rz'].entries()){
   const total=['sumX','sumY','sumRz'][j];
   sums[j]+=m[key];
   if(m[key]<0||sums[j]>1.00001||!close(m[key],first.modes[i][key],1e-5)||!close(m[total],sums[j],1e-5))
    throw Error('Participación de masa incompatible en modo '+m.mode);
  }
 }
 if(!res.participation.every((v,i)=>close(v,sums[i],1e-5)))throw Error('Participación acumulada incompatible.');
}
function verifyAdjustment(res,first,cfg,item,close){
 const {axis,name}=item,{height,ta,minimumRatio}=cfg.baseShear;
 const i=cfg.cases.findIndex(c=>c.name===name);
 const a=res.adjustments?.[i],s=cfg.spectrum;
 const sa=s.eta*s.z*s.fa*Math.min(1,(s.tc/ta[axis])**s.r);
 const v=sa*cfg.weightKN*cfg.factor,target=v*minimumRatio;
 const factor=Math.max(1,target/a?.unscaled);
 if(res.adjustments?.length!==cfg.cases.length||a?.name!==name||!(a.unscaled>0)||!close(a.unscaled,first.adjustments[i].unscaled)||
    !close(a.ta,ta[axis])||!close(a.height,height)||!close(a.static,v)||!close(a.minimumRatio,minimumRatio)||
    !close(a.minimum,target)||!close(a.factor,factor)||!close(a.finalScale,cfg.scale*factor)||
    !close(Math.abs(item.reactions[0].values[axis]),Math.max(target,a.unscaled),1e-5))
  throw Error('Ajuste de cortante basal incompatible en '+name);
}
function verifyBuildingSpectrum(report,plan){
 let cfg=plan.buildingSpectrum;
 if(!cfg)return;
 const close=(x,y,eps=1e-6)=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=eps*Math.max(1,Math.abs(y));
 const first=report.buildingSpectrum;
 if(cfg.auto)cfg=require('./building-regularity').resolve(cfg,first,report.reopenedSpectrum,(state,trial)=>{
  if(!close(state.scale,trial.scale)||state.cases?.length!==trial.cases.length)
   throw Error('Escala o casos incompatibles en el historial NEC.');
  for(const c of trial.cases){
   const item=state.cases.find(s=>s.name===c.name&&s.axis===c.axis);
   if(!item)throw Error('Falta un caso en el historial NEC.');
   verifyAdjustment(state,state,trial,item,close);
  }
 }).cfg;
 if(cfg.review)require('./building-review').compareDetails(cfg,first?.details,report.reopenedSpectrum?.details);
 for(const res of [first,report.reopenedSpectrum]){
  if(!res||res.designReady!==false||res.points!==cfg.spectrum.points.length||!close(res.scale,cfg.scale)||
    !close(res.weightKN,cfg.weightKN)||!close(res.mass?.mass,cfg.mass,1e-5)||
    !Array.isArray(res.participation)||res.participation.length!==2||res.participation.some(v=>!Number.isFinite(v)||v<.9||v>1.00001)||
    !Array.isArray(res.cases)||res.cases.length!==cfg.cases.length)throw Error('Masa o configuración espectral incompatible al verificar el EDB.');
  if(cfg.baseShear||first.modes||res.modes)verifyModes(res,first,cfg,close);
  for(const {name,axis} of cfg.cases){
   const item=res.cases.find(c=>c.name===name&&c.axis===axis);
   const previous=first.cases.find(c=>c.name===name&&c.axis===axis);
   if(!item||item.reactions?.length!==1||item.reactions[0].step!=='Max'||
      !Array.isArray(item.reactions[0].values)||item.reactions[0].values.length!==6||
      !(Math.abs(item.reactions[0].values[axis])>0)||
      item.reactions[0].values.some((v,i)=>!close(v,previous.reactions[0].values[i],1e-5)))
    throw Error('Respuesta espectral incompleta o distinta al reabrir '+name);
   if(cfg.baseShear)verifyAdjustment(res,first,cfg,item,close);
  }
 }
}
module.exports={prepareBuildingSpectrum,verifyBuildingSpectrum};
