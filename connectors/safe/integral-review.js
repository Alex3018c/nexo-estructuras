'use strict';
// Contornos de referencia del modelo B. La familia se obtiene de la asignación
// de Nexo, no del prefijo histórico BP1 de los objetos sin rigidez en SAFE.
const close=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-7;
function checkGeometry(s,g,soil){
 const {base,x,y,z,footing:f,detail}=s;
 const fail=()=>{throw Error('Geometría de SAFE incompatible con '+base)};
 const pedestal=detail?.pedestal||f.pedestal;
 if(!g||!close(g.center.x,x)||!close(g.center.y,y)||!close(g.center.z,z)||
    !['width','depth','height'].every(k=>close(pedestal[k],f.pedestal[k]))||
    !close(f.thickness,soil.thickness))fail();
 const shapes=[[/^NX_Z_\d+$/,f.side,f.side],
  [/_PED_H([\d.]+)$/,pedestal.depth,pedestal.width,pedestal.height]];
 if(detail)shapes.push([/_BP1_T([\d.]+)$/,detail.plate.depth,detail.plate.width,detail.plate.thickness]);
 if(g.outlines.length!==shapes.length)fail();
 for(const [pattern,dx,dy,h] of shapes){
  const o=g.outlines.find(v=>pattern.test(v.name));
  if(!o||o.vertices.length!==4)fail();
  if(h===undefined){
   if(o.property!=='NX_ZAPATA'||o.section?.spring!=='NX_KZ'||
      !close(o.section.thickness,f.thickness)||!close(o.section.modulus,soil.modulus))fail();
  }else if(o.property!=='None'||o.section||!close(Number(o.name.match(pattern)[1])/1000,h))fail();
  for(const a of [-1,1])for(const b of [-1,1]){
   if(!o.vertices.some(v=>close(v.x,x+a*dx/2)&&close(v.y,y+b*dy/2)&&close(v.z,z)))fail();
  }
 }
}
function compareSteel(d,steps){
 const checks=[];
 for(const axis of ['X','Y'])for(const face of ['bottom','top']){
  const layers=d.detail.layers.filter(l=>l.axis===axis&&l.face===face);
  const areas=steps.map(step=>step.design.find(v=>v.base===d.base)?.native?.[axis]?.[face]);
  if(layers.length!==1||!Number.isFinite(layers[0].provided)||areas.some(v=>!Number.isFinite(v)||v<0))
   throw Error('Armado incompleto en '+d.base+' / '+axis+' / '+face);
  const required=Math.max(...areas)/d.side,provided=layers[0].provided/d.side;
  checks.push({axis,face,required,provided,ok:provided+1e-6>=required});
 }
 return checks;
}
// Para una base no modificada se conserva la última malla realmente
// distinta. Comparar dos veces la misma discretización ocultaría su variación.
function comparisonSteps(iterations){
 const prior=iterations.at(-3),a=iterations.at(-2),b=iterations.at(-1);
 if(!a||!b||a.safeVersion!==b.safeVersion)throw Error('Mallas de SAFE incompatibles.');
 if(!b.localMesh){
  if(!(b.mesh>0&&a.mesh>b.mesh))throw Error('Mallas de SAFE incompatibles.');
  return [a,b];
 }
 if(!prior||prior.mesh<=a.mesh||a.mesh!==b.mesh||prior.safeVersion!==a.safeVersion||a.localMesh||
    !b.localMesh.length||new Set(b.localMesh.map(x=>x.base)).size!==b.localMesh.length||
    b.localMesh.some(x=>!a.design.some(d=>d.base===x.base)))throw Error('Historial de malla local incompatible.');
 const grids=[];
 for(const d of a.design){
  const base=d.base,target=b.localMesh.find(x=>x.base===base);
  const count=step=>{
   const rows=step.rows.filter(r=>r.base===base);
   const n=Math.sqrt(rows[0]?.nodes)-1;
   if(!Number.isInteger(n)||n<=0||n%2||rows.some(r=>r.nodes!==(n+1)**2))throw Error('Malla irregular en '+base);
   return n;
  };
  const previous=count(a),initial=target?previous:count(prior),divisions=count(b);
  if(!(initial<divisions)||(target?(target.initial!==previous||target.divisions!==divisions||previous>divisions*.85):previous!==divisions))
   throw Error('Divisiones de SAFE incompatibles en '+base);
  grids.push({base,initial,divisions,localized:!!target,stepMM:1000*d.side/divisions});
 }
 const take=key=>grids.flatMap(g=>(g.localized?a:prior)[key].filter(x=>x.base===g.base));
 return [{...a,design:take('design'),rows:take('rows'),geometry:take('geometry')},b,grids];
}
function perimeterChanges(previous,current){
 const modes=['Interior','Edge 1','Edge 2','Edge 3','Edge 4','Corner 1','Corner 2','Corner 3','Corner 4'];
 const item=(rows,mode)=>{
  const matches=rows.filter(x=>x.mode===mode);
  if(matches.length!==1||rows.length!==modes.length)throw Error('Perímetro local ausente o repetido en '+mode);
  return matches[0];
 };
 return modes.map(mode=>{
  const a=item(previous,mode),b=item(current,mode);
  const change=Number.isFinite(a.ratio)&&Number.isFinite(b.ratio)?
   Math.abs(a.ratio-b.ratio)/Math.max(a.ratio,1e-6):null;
  return {mode,initial:a.ratio,final:b.ratio,initialCase:a.id,finalCase:b.id,change};
 });
}
function integralReview({iterations,supports,soil,design}){
 const [a,b,grids]=comparisonSteps(iterations),limit=.05;
 const cases=b.balances.filter(c=>c.purpose==='service');
 for(const step of [a,b]){
  if(!cases.length||step.rows.length!==cases.length*supports.length||step.geometry.length!==supports.length||
     step.balances.length!==b.balances.length||b.balances.some(c=>
      step.balances.filter(v=>v.id===c.id&&v.purpose===c.purpose).length!==1))throw Error('Inventario de SAFE incompatible.');
 }
 const rows=[];
 for(const s of supports){
  const {base,footing}=s,d=design.find(v=>v.base===base);
  if(!d||!close(d.side,footing.side)||!close(d.thickness,footing.thickness)||
    !['width','depth','height'].every(k=>close(d.pedestal[k],footing.pedestal[k])))throw Error('Dimensiones de armado incompatibles en '+base);
  for(const step of [a,b])checkGeometry(s,step.geometry.find(g=>g.base===base),soil);
  if(grids){
   const previous=iterations.at(-2).design.find(x=>x.base===base);
   const changes=perimeterChanges(previous.native.alternatives.cases,d.native.alternatives.cases);
   d.sensitivity.perimeters=changes;
   for(const c of changes)if(c.change===null||c.change>limit){
    d.ok=false;
    d.warnings.push('Revisar perímetro '+c.mode+' tras el refinamiento local.');
   }
  }
  d.steelComparison=compareSteel(d,[a,b]);
  if(d.steelComparison.some(c=>!c.ok)){
   d.ok=false;
   d.warnings.push('Acero colocado inferior al requerido por SAFE en al menos una cara o dirección.');
  }
  for(const {id} of cases){
   const [first,last]=[a,b].map(step=>{
    const pair=step.rows.filter(r=>r.base===base&&r.id===id);
    if(pair.length!==1||!close(pair[0].side,d.side))throw Error('Servicio ambiguo en '+base+' / '+id);
    return pair[0];
   });
   // Variaciones relativas de los máximos respecto a la malla anterior.
   const change=k=>Math.abs(last[k]-first[k])/Math.max(.001,Math.abs(first[k]));
   const pressure=change('max'),settlement=change('settlement');
   const stable=pressure<=limit&&settlement<=limit;
   if(!stable){
    d.ok=false;
    d.warnings.push('Servicio sensible a la malla en '+base+' / '+id+'. Revisar presión y asiento.');
   }
   rows.push({base,id,pressure,settlement,stable});
  }
 }
 const pending=design.filter(d=>!d.ok).map(d=>({base:d.base,warnings:d.warnings}));
 return {title:'2.3 · Validación integral con SAFE',meshes:[a.mesh,b.mesh],grids,limit,rows,pending,
  serviceStable:rows.every(r=>r.stable),geometryToleranceM:1e-7,balanceTolerance:.002};
}
module.exports={perimeterChanges,comparisonSteps,integralReview,checkGeometry};
