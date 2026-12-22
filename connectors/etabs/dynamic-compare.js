'use strict';
const {storyKey,prepareStoryReview}=require('./nec-story-review');
const tolerance=1e-6;

function compareDynamic(reference,rebuilt,withSpectrum=false,necDesign=null,withStability=false){
 const differences=[];
 let checks=0,mismatchCount=0;
 const note=(detail)=>{mismatchCount++;if(differences.length<30)differences.push(detail)};
 const compare=(a,b,context)=>{
  if(!Number.isFinite(a)||!Number.isFinite(b))throw Error('ETABS devolvió un valor dinámico incompleto.');
  checks++;
  if(Math.abs(a-b)>tolerance*(1+Math.abs(a)))note({...context,reference:a,rebuilt:b});
 };
 if(!reference.modes.length||!rebuilt.modes.length)throw Error('Faltan resultados modales.');
 if(reference.modes.length!==rebuilt.modes.length)note({detail:'Número de modos distinto.'});
 for(const [i,row] of reference.modes.entries()){
  const other=rebuilt.modes[i];
  if(!other||row.mode!==other.mode){note({mode:row.mode,detail:'Modo sin correspondencia.'});continue}
  compare(row.period,other.period,{mode:row.mode,quantity:'period'});
  for(const key of ['ratios','cumulative']){
   if(row[key]?.length!==6||other[key]?.length!==6)throw Error('Participación modal incompleta.');
   row[key].forEach((value,axis)=>compare(value,other[key][axis],{mode:row.mode,quantity:key,axis}));
  }
 }
 const modalChecks=checks;
 if(reference.weight!=null||rebuilt.weight!=null)compare(reference.weight,rebuilt.weight,{quantity:'weight'});
 const crackingCounts={};
 if(necDesign?.cracking){
  const identity=row=>JSON.stringify([row.kind,row.story,row.label]);
  const locate=analysis=>new Map(analysis.cracking.map(row=>[identity(row),row]));
  const left=locate(reference),right=locate(rebuilt);
  if(left.size!==necDesign.cracking.length||right.size!==left.size)throw Error('Asignaciones agrietadas incompletas en ETABS.');
  for(const row of necDesign.cracking){
   const key=identity(row),a=left.get(key),b=right.get(key),n=row.axis==='F22'?1:2;
   if(!a||!b||a.effective.length!==n||b.effective.length!==n)throw Error('Faltan inercias verificadas para '+key+'.');
   for(let i=0;i<n;i++){
    if(Math.abs(a.effective[i]-row.factor)>1e-9||Math.abs(b.effective[i]-row.factor)>1e-9)throw Error('Factor agrietado efectivo incorrecto para '+key+'.');
    compare(a.effective[i],b.effective[i],{quantity:'crackedStiffness',name:row.label,story:row.story,axis:row.axis});
   }
   if(row.factor<1)crackingCounts[row.kind]=(crackingCounts[row.kind]||0)+1;
  }
 }
 if(necDesign?.gravity){
  const names=['CENTRO',...(withSpectrum?['XPOS','XNEG','YPOS','YNEG']:[])].map(s=>'NEXO_INICIAL_'+s);
  for(const name of names)compare(reference.gravity?.find(row=>row.case===name)?.reaction,rebuilt.gravity?.find(row=>row.case===name)?.reaction,{name,quantity:'gravityReaction'});
 }
 const designChecks=checks-modalChecks;
 if(withSpectrum){
  const directions=['X','Y',...(reference.weight!=null?['XPOS','XNEG','YPOS','YNEG']:[])].map(suffix=>'NEXO_SPECTRAL_'+suffix);
  for(const name of directions){
   const a=reference.spectrum?.find(row=>row.name===name),b=rebuilt.spectrum?.find(row=>row.name===name);
   if(!a||!b||a.base.length!==b.base.length||!a.base.length||a.peak.length!==6||b.peak.length!==6)throw Error('Respuesta espectral incompleta para '+name+'.');
   for(const row of a.base){
    const other=b.base.find(candidate=>candidate.step===row.step&&candidate.number===row.number);
    if(!other||row.values.length!==6||other.values.length!==6)throw Error('Reacciones no emparejables para '+name+'.');
    row.values.forEach((value,axis)=>compare(value,other.values[axis],{name,step:row.step,quantity:'base',axis}));
   }
   a.peak.forEach((value,axis)=>compare(value,b.peak[axis],{name,quantity:'peak',axis}));
   if(reference.weight!=null){
    for(const key of ['unscaled','static','minimum','factor'])compare(a.adjustment?.[key],b.adjustment?.[key],{name,quantity:key});
    compare(a.centerShift,b.centerShift,{name,quantity:'centerShift'});
    compare(a.assembled?.mass,b.assembled?.mass,{name,quantity:'assembledMass'});
    for(const axis of [0,1])compare(a.massParticipation?.[axis],b.massParticipation?.[axis],{name,quantity:'massParticipation',axis});
   }
  }
 }
 const spectralChecks=checks-modalChecks-designChecks;
 let storyReview=[],directional=[],ax=null,driftLimit=null;
 if(withSpectrum&&necDesign){
  const a=prepareStoryReview(reference.storyReview,reference.spectrum,necDesign.r);
  storyReview=prepareStoryReview(rebuilt.storyReview,rebuilt.spectrum,necDesign.r);
  const byKey=new Map(storyReview.map(row=>[storyKey(row),row]));
  for(const row of a){
   const other=byKey.get(storyKey(row)),context={story:row.story,name:row.case};
   if(!other){note({...context,detail:'Piso sin correspondencia.'});continue}
   byKey.delete(storyKey(row));
   for(const key of ['maximum','average','ratio','ax','targetShift','elasticDrift','inelasticDrift']){
    if(row[key]===null&&other[key]===null)continue;
    if(row[key]===null||other[key]===null){note({...context,quantity:key,detail:'Valor no evaluable en uno de los modelos.'});continue}
    compare(row[key],other[key],{...context,quantity:key});
   }
  }
  for(const extra of byKey.values())note({story:extra.story,name:extra.case,detail:'Piso adicional.'});
  const rebuildDirections=readDirectional(rebuilt.storyReview.directional,storyReview,necDesign.r);
  const nativeDirections=readDirectional(reference.storyReview.directional,a,necDesign.r);
  for(const [key,row] of nativeDirections){
   const other=rebuildDirections.get(key);
   if(!other){note({story:row.story,name:row.case,axis:row.axis,detail:'Deriva combinada sin correspondencia.'});continue}
   compare(row.elasticDrift,other.elasticDrift,{story:row.story,name:row.case,axis:row.axis,quantity:'directionalDrift'});
  }
  for(const [key,row] of rebuildDirections)if(!nativeDirections.has(key))note({story:row.story,name:row.case,axis:row.axis,detail:'Deriva combinada adicional.'});
  directional=[...rebuildDirections.values()];
  if(necDesign.applyAx){
   const before=reference.ax,after=rebuilt.ax;
   if(!before||!after)throw Error('Falta el recálculo de ETABS con traslado físico de masa.');
   const keyOf=row=>JSON.stringify([row.story,row.diaphragm,row.suffix]);
   const targets=new Map(after.verified.map(row=>[keyOf(row),row]));
   if(targets.size!==after.verified.length||targets.size!==before.verified.length||!targets.size)throw Error('Cobertura de diafragmas con Ax incompatible.');
   for(const row of before.verified){
    const key=keyOf(row),peer=targets.get(key);
    if(!peer)throw Error('Falta un traslado verificado para '+key+'.');
    for(const quantity of ['ax','span','maximum','edgeAverage','dx','dy','actualX','actualY','actualMass','actualInertia'])
     compare(row[quantity],peer[quantity],{quantity,story:row.story,diaphragm:row.diaphragm,name:row.suffix});
    targets.delete(key);
   }
   const a=readDirectional(before.directional,storyReview,necDesign.r,'AX_');
   const b=readDirectional(after.directional,storyReview,necDesign.r,'AX_');
   for(const [key,row] of a)compare(row.elasticDrift,b.get(key)?.elasticDrift,{quantity:'axDrift',story:row.story,name:row.case,axis:row.axis});
   for(const suffix of ['XPOS','XNEG','YPOS','YNEG']){
    const name='NEXO_SPECTRAL_AX_'+suffix;
    const row=before.spectrum.find(v=>v.name===name),peer=after.spectrum.find(v=>v.name===name);
    if(!row||!peer)throw Error('Falta el espectro amplificado '+name+'.');
    for(const quantity of ['unscaled','static','minimum','factor'])compare(row.adjustment[quantity],peer.adjustment[quantity],{quantity,name});
    for(const axis of [0,1])compare(row.massParticipation[axis],peer.massParticipation[axis],{quantity:'axModalMass',name,axis});
    const initial='NEXO_INICIAL_AX_'+suffix;
    compare(before.gravity.find(v=>v.case===initial)?.reaction,after.gravity.find(v=>v.case===initial)?.reaction,{quantity:'axGravity',name:initial});
   }
   ax={verified:after.verified,directional:[...b.values()],spectrum:after.spectrum};
   if(necDesign.driftClass&&!mismatchCount&&!reference.warnings.length&&!rebuilt.warnings.length){
    const limit=necDesign.driftClass==='masonry'?.01:.02;
    const governing=new Map();
    for(const row of ax.directional){
     const key=JSON.stringify([row.story,row.axis]);
     if(!governing.has(key)||row.inelasticDrift>governing.get(key).inelasticDrift)governing.set(key,row);
    }
    const rows=[...governing.values()].map(row=>({...row,ratio:row.inelasticDrift/limit,withinLimit:row.inelasticDrift<=limit}));
    driftLimit={limit,system:necDesign.driftClass,rows,withinLimit:rows.every(row=>row.withinLimit)};
   }
  }
 }
 const storyChecks=checks-modalChecks-designChecks-spectralChecks;
 let stability=[];
 if(withStability){
  const left=stabilityRows(reference.stability),right=stabilityRows(rebuilt.stability);
  if(left.size!==right.size)throw Error('Cobertura por pisos de Qi incompatible.');
  for(const [key,row] of left){
   const peer=right.get(key);
   if(!peer)throw Error('Falta Qi para '+key+'.');
   for(const quantity of ['height','gravity','shear','drift','qi'])compare(row[quantity],peer[quantity],{quantity,story:row.story,axis:row.axis});
  }
  stability=[...right.values()];
 }
 const accumulated=rebuilt.modes.at(-1).cumulative.slice(0,2);
 return {checks,modalChecks,designChecks,crackingCounts,weight:rebuilt.weight??null,gravity:rebuilt.gravity??[],spectralChecks,storyChecks,storyReview,directional,ax,driftLimit,stability,mismatchCount,differences,tolerance,modes:rebuilt.modes,accumulated,spectrum:rebuilt.spectrum||[],
  horizontalMass90:accumulated.every(value=>value>=.9),warnings:{reference:reference.warnings,rebuilt:rebuilt.warnings},designReady:false};
}
function stabilityRows(rows){
 const result=new Map(),stories=new Set();
 for(const row of rows??[]){
  const {story,axis,height,gravity,shear,drift}=row;
  const key=JSON.stringify([story,axis]);
  if(!story||!['X','Y'].includes(axis)||result.has(key)||![height,gravity,shear,drift].every(Number.isFinite)||
     height<=0||gravity<=0||shear<=0||drift<0)throw Error('Datos de estabilidad Qi incompletos o inválidos.');
  const qi=gravity*drift/(shear*height);
  result.set(key,{...row,qi,withinLimit:qi<=.3,amplification:qi<.1?1:qi<=.3?1/(1-qi):null});
  stories.add(story);
 }
 if(!stories.size||result.size!==stories.size*2)throw Error('Los pisos de Qi deben cubrir X e Y.');
 return result;
}
function readDirectional(rows,review,r,stage=''){
 const results=new Map();
 for(const row of rows??[]){
  const key=storyKey(row),[elasticDrift]=row.values??[];
  if(results.has(key)||!Number.isFinite(elasticDrift)||elasticDrift<0)throw Error('Deriva SRSS de ETABS inválida o duplicada.');
  results.set(key,{story:row.story,case:row.case,axis:row.axis,elasticDrift,inelasticDrift:.75*r*elasticDrift});
 }
 const floors=new Set(review.map(row=>row.story));
 for(const story of floors)for(const x of ['POS','NEG'])for(const y of ['POS','NEG'])for(const axis of ['X','Y']){
  const name='NEXO_'+stage+'SRSS_X'+x+'_Y'+y;
  if(!results.has(storyKey({story,case:name,axis})))throw Error('Deriva SRSS ausente en ETABS para '+story+' · '+name+' · '+axis+'.');
 }
 if(results.size!==8*floors.size)throw Error('ETABS devolvió filas adicionales de deriva SRSS.');
 return results;
}
module.exports={compareDynamic,stabilityRows,readDirectional};
