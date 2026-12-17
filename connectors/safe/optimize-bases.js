'use strict';
const {reinforcedGeometry} = require('../../idea-pedestal');
const {buildBaseExport} = require('../idea/export-base');
const {prepareSafe} = require('./transfer');

// Propuesta desconectada del proyecto. Las alternativas no son resultados ETABS
// de otra revisión, solo usan los esfuerzos de la revisión de partida.
function optimizeBases(model,plan,job,soil) {
  if (!soil?.design) throw Error('Activa el armado e indica los parámetros del suelo.');
  const plates = model.basePlates?.filter(p=>['BP4R','BP8R'].includes(p.family));
  if (!plates?.length) throw Error('Asigna una placa BP4R o BP8R antes de optimizar.');
  const trials=[], seen=new Set(), options=[];
  const volume=items=>items.reduce((v,a)=>v+a.pedestalWidth*a.pedestalDepth*a.pedestalHeight,0);
  const current={pedestal:volume(plates)};
  try {
    const existing=plates.map(p=>buildBaseExport(model,plan,job.report,p.member).preliminary);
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
    for (const baseSeries of plate.family==='BP4R'?['C']:['C','M','L']) {
      const {pedestal}=reinforcedGeometry(plate.family,baseSeries);
      const candidate={...plate,baseSeries,...pedestal};
      const alternative={...model,basePlates:model.basePlates.map(a=>a===plate?candidate:a)};
      const trial={member:plate.member,baseSeries};
      trials.push(trial);
      try {
        const p=buildBaseExport(alternative,plan,job.report,plate.member).preliminary;
        Object.assign(trial,{steel:p.steelEstimate_kg,edge:p.edge_mm,governing:p.review.governing});
        if (p.review.governing.ratio>1) {trial.reason='Demanda superior al límite preliminar';continue;}
        // El límite antiguo solo sirve como filtro de comparación. Nunca trasladar
        // la ficha de resistencia a un patrón, profundidad o pedestal distinto.
        const changed=plate.baseSeries!==baseSeries||Object.keys(pedestal).some(k=>plate[k]!==pedestal[k]);
        if(changed)delete candidate.concreteAnchorage;
        choices.push({candidate,trial});
      } catch(e) {trial.reason=e.message;}
    }
    if(!choices.length)throw Error('Sin serie compatible para '+plate.member+'. '+trials.at(-1).reason);
    options.push(choices);
  }
  // Enumerar los cruces para lotes pequeños. Para lotes grandes probar
  // únicamente los tres niveles del catálogo para limitar el coste.
  const count=options.reduce((n,list)=>n*list.length,1);
  const sets=count<=12 ? options.reduce((a,list)=>a.flatMap(row=>list.map(c=>[...row,c])),[[]]) :
    [0,1,2].map(i=>options.map(list=>list[Math.min(i,list.length-1)]));
  const layouts=[];
  for (const set of sets) {
    const key=set.map(c=>c.candidate.baseSeries).join('/');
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
  return {sourceHash:plan.sourceHash,current,scope:count>12?'niveles':'combinaciones',members:plates.map(p=>p.member),
    trials,layouts,selected,preliminary:true};
}
module.exports={optimizeBases};
