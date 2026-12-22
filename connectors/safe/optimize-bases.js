'use strict';
const {reinforcedGeometry} = require('../../idea-pedestal');
const {buildBaseDesign} = require('../idea/export-base');
const {prepareSafe} = require('./transfer');

// Propuesta desconectada del proyecto. Las alternativas no son resultados ETABS
// de otra revisión, solo usan los esfuerzos de la revisión de partida.
function optimizeBases(model,plan,job,soil,compareFamilies=false) {
  if (!soil?.design) throw Error('Activa el armado e indica los parámetros del suelo.');
  const plates = model.basePlates?.filter(p=>['BP4R','BP8R'].includes(p.family));
  if (!plates?.length) throw Error('Asigna una placa BP4R o BP8R antes de optimizar.');
  const trials=[], seen=new Set(), options=[];
  const volume=items=>items.reduce((v,a)=>v+a.pedestalWidth*a.pedestalDepth*a.pedestalHeight,0);
  const current={pedestal:volume(plates)};
  try {
    const existing=plates.map(p=>buildBaseDesign(model,plan,job.report,p.member).preliminary);
    current.plateSteel=existing.reduce((kg,p)=>kg+p.steelEstimate_kg,0);
    if(existing.some(p=>p.review.governing.ratio>1))throw Error('La placa inicial requiere ajuste.');
    const reference=prepareSafe(model,plan,job,soil,true);
    if(reference.layout.some(l=>l.review&&reference.supports.find(s=>s.base===l.base).detail))
      throw Error('Armado inicial sin verificar.');
    const {steel,concrete}=reference.optimization.selected;
    Object.assign(current,{steel:steel+current.plateSteel,concrete});
  }catch(e){current.reason=e.message;}
  for (const plate of plates) {
    const choices=[];
    for (const family of compareFamilies?['BP4R','BP8R']:[plate.family])
    for (const baseSeries of family==='BP4R'?['C']:['C','D','E','M','L']) {
      const {pedestal}=reinforcedGeometry(family,baseSeries);
      const candidate={...plate,family,baseSeries,...pedestal};
      // El cambio de patrón invalida la ficha ANTES de evaluar la alternativa.
      const changed=plate.family!==family||plate.baseSeries!==baseSeries||Object.keys(pedestal).some(k=>plate[k]!==pedestal[k]);
      if(changed)delete candidate.concreteAnchorage;
      const alternative={...model,basePlates:model.basePlates.map(a=>a===plate?candidate:a)};
      const trial={member:plate.member,family,baseSeries};
      trials.push(trial);
      try {
        const p=buildBaseDesign(alternative,plan,job.report,plate.member).preliminary;
        Object.assign(trial,{steel:p.steelEstimate_kg,edge:p.edge_mm,governing:p.review.governing});
        if (p.review.governing.ratio>1) {trial.reason='Demanda superior al límite preliminar';continue;}
        choices.push({candidate,trial,changed});
      } catch(e) {trial.reason=e.message;}
    }
    if(!choices.length)throw Error('Sin serie compatible para '+plate.member+'. '+trials.at(-1).reason);
    options.push(choices);
  }
  const {sets,scope}=searchSets(options);
  const layouts=[];
  for (const set of sets) {
    const key=set.map(c=>(compareFamilies?c.candidate.family+'-':'')+c.candidate.baseSeries).join('/');
    if(seen.has(key))continue;
    seen.add(key);
    const byMember=new Map(set.map(c=>[c.candidate.member,c.candidate]));
    const basePlates=model.basePlates.map(p=>byMember.get(p.member)??p);
    const row={key};
    layouts.push(row);
    try {
      const result=prepareSafe({...model,basePlates},plan,job,soil,true);
      const selected=result.optimization.selected;
      if(result.layout.some(l=>l.review&&result.supports.find(s=>s.base===l.base).detail))
        throw Error('Armado o interferencias sin resolver.');
      const plateSteel=set.reduce((s,c)=>s+c.trial.steel,0);
      if(current.steel!==undefined && (selected.concrete>current.concrete+1e-8||selected.steel+plateSteel>current.steel+1e-8))
        throw Error('Supera el consumo inicial de acero u hormigón.');
      Object.assign(row,{basePlates,pedestal:volume(set.map(c=>c.candidate)),cm:selected.cm,concrete:selected.concrete,plateSteel,
        steel:selected.steel+plateSteel,clearances:result.layout.map(l=>({base:l.base,mm:l.cage.ties.clearance}))});
    } catch(e) {row.reason=e.message;}
  }
  const viable=layouts.filter(r=>r.basePlates);
  if(!viable.length)throw Error(current.steel!==undefined ?
    'Conserva el conjunto inicial. No se encontró otra opción compatible sin aumentar el consumo.' :
    'No hay conjunto compatible. '+layouts[0].reason);
  const steel=Math.min(...viable.map(r=>r.steel)),concrete=Math.min(...viable.map(r=>r.concrete));
  for(const r of viable)r.score=r.steel/steel+r.concrete/concrete;
  const selected=viable.sort((a,b)=>a.score-b.score||a.cm-b.cm)[0];
  const pending=['Propuesta local. Recalcular ETABS, SAFE e IDEA antes de adoptar cambios.'];
  if(!soil.design.deadCase)pending.push('Peso propio con factor de ensayo. Define el caso permanente.');
  if(!soil.design.bearing)pending.push('Confirmar capacidad portante con el estudio geotécnico.');
  for(const p of selected.basePlates){
    if(!p.castInHead)pending.push(p.member+' sin datos de cabeza para la revisión del hormigón.');
    if(!p.requiredBaseActions?.length)pending.push(p.member+' sin acciones de resistencia requerida documentadas.');
  }
  return {sourceHash:plan.sourceHash,current,scope,pending,members:plates.map(p=>p.member),
    trials,layouts,selected,preliminary:true};
}
// Explorar cruces sin materializar el producto cartesiano de edificios grandes.
function searchSets(options,limit=12){
  if(!options.length||options.some(list=>!list.length))throw Error('Faltan series viables.');
  if(options.reduce((n,list)=>n*list.length,1)<=limit)
    return {scope:'combinaciones',sets:options.reduce((a,list)=>a.flatMap(row=>list.map(c=>[...row,c])),[[]])};
  const sorted=options.map(list=>list.slice().sort((a,b)=>a.trial.steel-b.trial.steel));
  const sets=[],seen=new Set();
  function add(row){
    const id=row.map(c=>c.candidate.family+c.candidate.baseSeries).join('/');
    if(!seen.has(id)&&sets.length<limit){sets.push(row);seen.add(id)}
  }
  const light=sorted.map(list=>list[0]);
  add(light);
  add(sorted.map(list=>list.find(c=>!c.changed)||list[0]));
  add(sorted.map(list=>list.reduce((a,b)=>a.trial.governing.ratio<=b.trial.governing.ratio?a:b)));
  for(let i=1;i<Math.max(...sorted.map(list=>list.length));i++)
    add(sorted.map(list=>list[Math.min(i,list.length-1)]));
  // Cambiar primero el apoyo más exigido, manteniendo el resto en su opción ligera.
  const order=light.map((c,i)=>i).sort((i,j)=>light[j].trial.governing.ratio-light[i].trial.governing.ratio);
  for(const i of order){
    if(sets.length>=limit)break;
    if(sorted[i].length>1)add(light.map((c,j)=>i===j?sorted[i][1]:c));
  }
  return {scope:'acotada',sets};
}
module.exports={optimizeBases,searchSets};
