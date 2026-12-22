'use strict';
function verifyFloors(report,plan){
 if(!plan.floorSystem)return;
 const f=plan.floorSystem,near=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<=Math.max(1e-9,Math.abs(b)*1e-9),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const extra=report.auxiliaryPoints,seen=new Map(),maxCenters=plan.buildingSpectrum?.review?9:1;
 if(!Array.isArray(extra)||report.reopenCheck?.nodes!==plan.nodes.length||report.reopenCheck?.objectNodes!==plan.nodes.length+extra.length||report.reopenCheck?.elements!==plan.elements.length)throw Error('Falta comprobación de puntos reabiertos de los pisos.');
 for(const a of extra){const d=f.diaphragms.find(d=>d.id===a.diaphragm&&d.rigid),nodes=d?.nodes.map(id=>plan.nodes.find(n=>n.id===id));if(!d||seen.get(d.id)>=maxCenters||a.special!==true||a.connectivity!==0||a.loadCount!==0||a.position?.length!==3||!a.position.every(Number.isFinite)||!near(a.position[2],d.z)||a.position[0]<Math.min(...nodes.map(n=>n.x))-1e-8||a.position[0]>Math.max(...nodes.map(n=>n.x))+1e-8||a.position[1]<Math.min(...nodes.map(n=>n.y))-1e-8||a.position[1]>Math.max(...nodes.map(n=>n.y))+1e-8||a.restraint?.length!==6||a.restraint.some(v=>v!==false)||a.mass?.length!==6||a.mass.some(v=>v!==0)||!Array.isArray(a.spring)||a.spring.some(v=>v!==0))throw Error('Punto auxiliar de diafragma no compatible.');seen.set(d.id,(seen.get(d.id)||0)+1)}
 if(plan.buildingSpectrum?.review){
  const details=report.reopenedSpectrum?.details;
  for(const level of plan.buildingSpectrum.review.levels){
   const story=plan.stories.levels.find(s=>s.name===level.story);
   const d=f.diaphragms.find(d=>near(d.z,story.elevation));
   const basic=details?.variants?.filter(v=>v.story===level.story);
   const center=basic?.[0]?.center;
   if(!d||!center||basic.length!==4)throw Error('Faltan centros de diafragma.');
   const expected=[{dx:0,dy:0},...basic,...(details.ax?.rows||[]).filter(v=>v.story===level.story)];
   const points=extra.filter(p=>p.diaphragm===d.id);
   if(new Set(points.map(p=>p.name)).size!==points.length)throw Error('Centro de masa auxiliar repetido.');
   for(const p of points){
    const i=expected.findIndex(v=>near(p.position[0],center[0]+v.dx)&&near(p.position[1],center[1]+v.dy));
    if(i<0)throw Error('Punto auxiliar ajeno a las fuentes sísmicas.');
    expected.splice(i,1);
   }
  }
 }
 for(const stage of ['floorReadback','reopenedFloors']){
  const r=report[stage];if(!r||r.loadsIncluded!==true)throw Error('Falta lectura completa de losas: '+stage);
  for(const key of ['sections','panels','diaphragms']){if(!Array.isArray(r[key])||r[key].length!==f[key].length||new Set(r[key].map(v=>v.id)).size!==r[key].length)throw Error('Lectura de losas incompleta o duplicada.');}
  for(const s of f.sections){const a=r.sections.find(v=>v.id===s.id);const solid=s.type!=='filled_deck';const shell=s.type==='solid_two_way'?'ShellThin':'Membrane';if(s.fc!=null&&!near(a?.fc,s.fc))throw Error('Resistencia f′c ausente o distinta en '+s.id+'. Repite el análisis de losas en ETABS.');if(!a||a.type!==s.type||a.material!==s.material||a.deckMaterial!==s.deckMaterial||solid&&a.shell!==shell||!near(a.thickness,solid?s.parameters.thickness:s.parameters.topping)||Object.entries(s.parameters).some(([k,v])=>!near(a.parameters?.[k],v))||!Array.isArray(a.modifiers)||a.modifiers.length!==10||a.modifiers.some(v=>v!==1))throw Error('Propiedad de losa no coincidente: '+s.id)}
  for(const p of f.panels){const a=r.panels.find(v=>v.id===p.id);if(!a||!same(a.nodes,p.nodes)||a.section!==p.section||!near(a.angle,p.angle)||a.diaphragm!==p.diaphragm||a.modifiers?.length!==10||a.modifiers.some(v=>v!==1)||a.loads?.length!==p.loads.length||p.loads.some(l=>{const rows=a.loads.filter(v=>v.pattern===l.pattern);return rows.length!==1||!near(rows[0].value,l.value)}))throw Error('Paño o carga de losa no coincidente: '+p.id)}
  for(const d of f.diaphragms){const a=r.diaphragms.find(v=>v.id===d.id);if(!a||a.rigid!==d.rigid||!same(a.nodes,d.nodes))throw Error('Diafragma no coincidente: '+d.id)}
 }
 if(['0.9','0.11'].includes(plan.version))verifyShellResults(report,plan,near,same);
 if(f.meshSize!==undefined&&(!near(report.floorMeshSize,f.meshSize)||!near(report.reopenedFloorMeshSize,f.meshSize)))throw Error('Tamaño objetivo de malla no confirmado al reabrir.');
}

function verifyShellResults(report,plan,near,same){
 const mesh=report.shellMesh;
 const sections=new Set(plan.floorSystem.sections.filter(s=>s.type==='solid_two_way').map(s=>s.id));
 const panels=plan.floorSystem.panels.filter(p=>sections.has(p.section));
 if(!Array.isArray(mesh)||mesh.length!==panels.length||!same(mesh,report.reopenedShellMesh))throw Error('La malla maciza falta o cambió al reabrir.');
 const outputs=[...(report.staticResults?.cases||[]),...(report.staticResults?.combinations||[])];
 const reopened=report.reopenedShellResults;
 if(outputs.length!==plan.static.outputRequests.length||!Array.isArray(reopened)||reopened.length!==outputs.length)throw Error('Salidas de losa maciza incompletas.');
 for(const request of plan.static.outputRequests){
  if(outputs.filter(output=>output.case===request.id&&output.kind===request.kind).length!==1)throw Error('Salida de losa maciza ausente o repetida: '+request.id);
 }
 const close=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<=Math.max(1e-8,Math.abs(b)*1e-6);
 for(const panel of panels){
  const matches=mesh.filter(row=>row.panel===panel.id), row=matches[0];
  const angle=panel.angle*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle),axes=[c,-s,0,s,c,0,0,0,1];
  if(matches.length!==1||!Number.isInteger(row.elements)||row.elements<2||!near(row.area,panel.area)||
     !Number.isFinite(row.maxSide)||row.maxSide<=0||!Number.isInteger(row.boundaryEdges)||row.boundaryEdges<4||
     !Array.isArray(row.axes)||row.axes.length!==9||!row.axes.every((value,i)=>near(value,axes[i]))||
     !row.cells||Object.keys(row.cells).length!==row.elements||!row.points||Object.keys(row.points).length<4)throw Error('Malla maciza no coincidente: '+panel.id);
  for(const output of outputs){
   const rows=output.shellPanels;
   const found=rows?.filter(result=>result.panel===panel.id);
   const result=found?.[0];
   if(rows?.length!==panels.length||found?.length!==1||result.momentSamples!==row.elements*4||
      result.displacementSamples!==Object.keys(row.points).length)throw Error('Muestras de losa incompletas: '+panel.id);
   const recalculated=reopened.filter(item=>item.case===output.case&&item.kind===output.kind);
   const recalculatedPanel=recalculated[0]?.shellPanels?.filter(item=>item.panel===panel.id);
   if(recalculated.length!==1||recalculatedPanel?.length!==1)throw Error('Falta el recálculo del paño reabierto: '+panel.id);
   if(result.moments||recalculatedPanel[0].moments){
    const samples=items=>{
     if(!Array.isArray(items)||items.length!==result.momentSamples)throw Error('Campo de momentos incompleto.');
     const map=new Map();
     for(const [cell,node,...v] of items){
      const k=JSON.stringify([cell,node]);
      if(!Object.hasOwn(row.cells,cell)||!row.cells[cell].includes(node)||map.has(k)||v.length!==3||!v.every(Number.isFinite))
       throw Error('Muestra de momento de losa inválida.');
      map.set(k,v);
     }
     return map;
    };
    const restored=samples(recalculatedPanel[0].moments);
    for(const [key,values] of samples(result.moments)){
     if(!values.every((x,i)=>close(x,restored.get(key)?.[i])))throw Error('Campo de momentos distinto al reabrir.');
    }
   }
   for(const component of ['UZ','M11','M22','M12']){
    const range=result.extrema?.[component];
    if(!range||![range.min,range.max].every(sample=>sample&&Number.isFinite(sample.value)&&
       Object.hasOwn(row.points,sample.point)&&same(row.points[sample.point],sample.position)&&
       (component==='UZ'||Object.hasOwn(row.cells,sample.element)&&row.cells[sample.element].includes(sample.point)))||
       range.min.value>range.max.value)throw Error('Extremo de losa inválido: '+panel.id+' · '+component);
    const recalculatedRange=recalculatedPanel[0].extrema?.[component];
    if(!close(recalculatedRange?.min?.value,range.min.value)||!close(recalculatedRange?.max?.value,range.max.value))throw Error('Extremo de losa discrepante tras reabrir: '+panel.id+' · '+component);
   }
  }
 }
}
module.exports={verifyFloors};
