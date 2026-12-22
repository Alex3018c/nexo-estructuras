/** Preparación de acciones y presiones. Unidades m/kN/s. */
(function(root){
 'use strict';
 const defaults=()=>({version:'0.1',patterns:[],loads:[],cases:[],combinations:[],spectra:[],densities:[],selfWeight:'pending',mass:{includeSelfMass:false,gravity:9.80665,terms:[]},reference:''});
 function ensureModelVersion(model,minimum){
  if(Number(model.version)<Number(minimum))model.version=minimum;
  model.loadSetup??=defaults();
  if(Number(model.version)>=.5&&model.loadSetup.version==='0.1')model.loadSetup.version='0.2';
 }
 const subtract=(b,a)=>b.map((value,i)=>value-a[i]);
 const dot=(a,b)=>a.reduce((total,value,i)=>total+value*b[i],0);
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const scale=(a,f)=>a.map(value=>value*f);
 const norm=a=>Math.hypot(...a);
 const average=points=>points[0].map((_,i)=>points.reduce((sum,p)=>sum+p[i],0)/points.length);
 function receiverLoads(receivers,pattern){
  return receivers.flatMap(({bar,q})=>q.flatMap((value,i)=>value===0?[]:[{
   type:'uniform',target:bar,pattern,direction:'XYZ'[i],value,includesSelfWeight:false
  }]));
 }
 function polygonWind({geometry,pattern},model,pressure,invalid){
  const {shape,vertices,receivers:ids}=geometry;
  if(!['triangle','rectangle'].includes(shape)||!Array.isArray(vertices)||vertices.length!==(shape==='triangle'?3:4)||
   new Set(vertices).size!==vertices.length||!Array.isArray(ids)||ids.length< (shape==='triangle'?3:2)||
   ids.length>60||new Set(ids).size!==ids.length)invalid('indica vértices únicos en el perímetro y barras receptoras distintas.');
  const nodes=new Map(model.nodes.map(n=>[n.id,[n.x,n.y,n.z]]));
  const elements=new Map(model.elements.map(e=>[e.id,e]));
  const corners=vertices.map(id=>nodes.get(id));
  if(corners.some(p=>!p))invalid('algún vértice no existe.');
  const [a,b,c,d]=corners,along=subtract(b,a),across=subtract(d||c,a);
  const length=norm(along),width=norm(across),product=cross(along,across),doubleArea=norm(product);
  const tol=1e-8*Math.max(1,length,width);
  if(length<=tol||width<=tol||doubleArea<=tol*Math.max(length,width))invalid('la superficie debe tener área positiva.');
  const normal=scale(product,1/doubleArea),area=shape==='triangle'?doubleArea/2:doubleArea;
  const members=ids.map(id=>{
   const e=elements.get(id);
   if(!e||e.placement)invalid('usa barras receptoras existentes y centradas.');
   return {id,ends:[nodes.get(e.start),nodes.get(e.end)]};
  });
  function lineDistance(p,origin,direction){
   const delta=subtract(p,origin);
   return {s:dot(delta,direction),distance:norm(cross(delta,direction))};
  }
  let allocations;
  if(shape==='triangle'){
   const sides=corners.map((origin,i)=>{
    const segment=subtract(corners[(i+1)%3],origin),L=norm(segment);
    return {origin,direction:scale(segment,1/L),length:L,bars:[]};
   });
   for(const member of members){
    const candidates=sides.flatMap(side=>{
     const positions=member.ends.map(p=>lineDistance(p,side.origin,side.direction));
     const [start,end]=positions.map(p=>p.s).sort((x,y)=>x-y);
     return positions.every(p=>p.distance<=tol)&&start>=-tol&&end<=side.length+tol&&end-start>tol?[{side,start,end}]:[];
    });
    if(candidates.length!==1)invalid('cada barra del triángulo debe pertenecer a un lado del perímetro.');
    const {side,start,end}=candidates[0];
    side.bars.push({bar:member.id,start,end});
   }
   allocations=sides.flatMap(side=>{
    const bars=side.bars.sort((x,y)=>x.start-y.start);
    let stop=0;
    for(const bar of bars){
     if(Math.abs(bar.start-stop)>tol)invalid('completa los tres lados del triángulo sin huecos ni solapes.');
     stop=bar.end;
    }
    if(Math.abs(stop-side.length)>tol)invalid('completa los tres lados del triángulo sin huecos ni solapes.');
    return bars.map(bar=>({bar:bar.bar,width:area/(3*side.length)}));
   });
  }else{
   if(Math.abs(dot(along,across))>tol*length||norm(subtract(subtract(c,d),along))>tol)invalid('ordena los cuatro vértices de un rectángulo.');
   const u=scale(along,1/length),v=scale(across,1/width);
   const stations=members.map(member=>{
    const ends=member.ends.map(p=>subtract(p,a)),s=ends.map(p=>dot(p,u)).sort((x,y)=>x-y),y=ends.map(p=>dot(p,v));
    if(ends.some(p=>Math.abs(dot(p,normal))>tol)||Math.abs(s[0])>tol||Math.abs(s[1]-length)>tol||
     Math.abs(y[0]-y[1])>tol||y[0]<-tol||y[0]>width+tol)invalid('las barras del rectángulo deben ser paralelas al primer lado y cruzar todo el paño.');
    return {bar:member.id,offset:(y[0]+y[1])/2};
   }).sort((x,y)=>x.offset-y.offset);
   if(Math.abs(stations[0].offset)>tol||Math.abs(stations.at(-1).offset-width)>tol||
    stations.some((s,i)=>i&&s.offset-stations[i-1].offset<=tol))invalid('incluye ambos bordes receptores y separa las barras interiores.');
   allocations=stations.map((s,i)=>({bar:s.bar,width:((stations[i+1]?.offset??width)-(stations[i-1]?.offset??0))/2}));
  }
  const receivers=allocations.map(({bar,width})=>({bar,width,q:scale(normal,pressure*width)}));
  const force=scale(normal,pressure*area),centroid=average(corners),moment=cross(centroid,force);
  if(![...force,...moment,...receivers.flatMap(r=>r.q)].every(Number.isFinite))invalid('las resultantes exceden el rango numérico.');
  return {shape,nodeIds:vertices,corners,area,length,width,centroid,normal,force,moment,receivers,loads:receiverLoads(receivers,pattern)};
 }
 const windSigma=[
  [5,.91,.86,.80],[10,1,.90,.80],[20,1.06,.97,.88],
  [40,1.14,1.03,.96],[80,1.21,1.14,1.06],[150,1.28,1.22,1.15]
 ];
 const nonempty=value=>typeof value==='string'&&!!value.trim();
 function validateWindSite(site){
  if(!site||Object.keys(site).some(k=>!['location','speed','density','exposure','source','enclosure'].includes(k))||
   ![site.location,site.source,site.enclosure].every(nonempty)||!['A','B','C'].includes(site.exposure)||
   !Number.isFinite(site.speed)||site.speed<21||!Number.isFinite(site.density)||site.density<=0){
   throw Error('Viento NEC: indica ubicación, fuente, cerramiento, exposición A/B/C, densidad positiva y velocidad de diseño de al menos 21 m/s.');
  }
 }
 function windPressure(site,zone){
  validateWindSite(site);
  if(!zone||Object.keys(zone).some(k=>!['name','height','ce','cf','interiorPressure','outward'].includes(k))||
   !nonempty(zone.name)||![zone.height,zone.ce,zone.cf,zone.interiorPressure].every(Number.isFinite)||
   zone.height<5||zone.height>150||zone.ce<=0||![-1,1].includes(zone.outward)){
   throw Error('Completa la zona, altura de referencia (5 a 150 m), Ce positivo, Cf, presión interior con signo y orientación exterior.');
  }
  const column='ABC'.indexOf(site.exposure)+1;
  const high=windSigma.findIndex(row=>row[0]>=zone.height),b=windSigma[high],a=windSigma[Math.max(0,high-1)];
  const sigma=a===b?b[column]:a[column]+(b[column]-a[column])*(zone.height-a[0])/(b[0]-a[0]);
  const correctedSpeed=site.speed*sigma;
  const velocityPressure=.5*site.density*correctedSpeed**2/1000;
  const exterior=velocityPressure*zone.ce*zone.cf;
  const net=exterior-zone.interiorPressure;
  const pressure=-zone.outward*net;
  if(![velocityPressure,exterior,net,pressure].every(Number.isFinite))throw Error('La presión del paño excede el rango numérico.');
  return {sigma,correctedSpeed,velocityPressure,exterior,net,pressure};
 }
 function compileWindPanel(panel,model,site=model.loadSetup?.windSite){
  const {id,pattern,edgeA,edgeB}=panel;
  const invalid=reason=>{throw Error('Paño '+id+': '+reason)};
  const recipe=panel.nec?windPressure(site,panel.nec):null;
  if(recipe&&Object.hasOwn(panel,'pressure'))invalid('selecciona una sola fuente de presión.');
  const pressure=recipe?recipe.pressure:panel.pressure;
  if(!Number.isFinite(pressure)||(!recipe&&pressure===0))invalid('la presión manual debe ser finita y distinta de cero.');
  const pressureInfo=recipe?{pressureCalculation:{standard:'NEC-SE-CG §3.2.4',site:{...site},zone:{...panel.nec},source:panel.source,...recipe}}:{};
  if(panel.geometry){
   if(edgeA!==undefined||edgeB!==undefined)invalid('elige una sola definición de geometría.');
   return {id,pattern,pressure,...polygonWind(panel,model,pressure,invalid),...pressureInfo};
  }
  const members=[edgeA,edgeB].map(key=>model.elements.find(element=>element.id===key));
  if(edgeA===edgeB||members.some(member=>!member))invalid('selecciona dos barras distintas.');
  if(members.some(member=>member.placement))invalid('usa barras receptoras centradas, sin asignación de enrase.');
  const coordinates=key=>{const {x,y,z}=model.nodes.find(node=>node.id===key);return [x,y,z]};
  const ends=members.map(member=>[coordinates(member.start),coordinates(member.end)]);
  const [a,b]=ends[0],along=subtract(b,a);
  let [d,c]=ends[1];
  let [idD,idC]=[members[1].start,members[1].end];
  if(dot(along,subtract(c,d))<0){[d,c]=[c,d];[idD,idC]=[idC,idD];}
  const across=subtract(d,a),length=norm(along),width=norm(across);
  const tol=1e-8*Math.max(1,length,width);
  if(length<=tol||width<=tol||norm(subtract(subtract(c,d),along))>tol||Math.abs(dot(along,across))>tol*length){
   invalid('los extremos deben formar un rectángulo con dos bordes opuestos completos.');
  }
  const product=cross(along,across),area=norm(product),normal=scale(product,1/area);
  const force=scale(normal,pressure*area),q=scale(normal,pressure*width/2);
  const centroid=a.map((value,i)=>value+(along[i]+across[i])/2);
  const moment=cross(centroid,force);
  if(![area,...q,...force,...moment].every(Number.isFinite))invalid('las resultantes exceden el rango numérico.');
  const receivers=members.map(member=>({bar:member.id,width:width/2,q}));
  return {id,pattern,edgeA,edgeB,pressure,nodeIds:[members[0].start,members[0].end,idC,idD],corners:[a,b,c,d],area,length,width,centroid,normal,q,force,moment,receivers,loads:receiverLoads(receivers,pattern),...pressureInfo};
 }
 function compileWindPanels(c,m){
  return (c.windPanels||[]).map(panel=>compileWindPanel(panel,m,c.windSite));
 }
 function roofWindCombinations(config,{dead,roof,xPlus,xMinus,yPlus,yMinus}){
  const winds=[['XP',xPlus],['XM',xMinus],['YP',yPlus],['YM',yMinus]];
  const ids=[dead,roof,...winds.map(([,id])=>id)];
  if(new Set(ids).size!==6)throw Error('Selecciona seis casos distintos para D, Lr y los cuatro sentidos de viento.');
  const categories=new Map(config.patterns.map(p=>[p.id,p.category]));
  function requireCase(id,category){
   const c=config.cases.find(c=>c.id===id);
   if(c?.type!=='linear_static'||!c.terms?.length||c.terms.some(t=>t.factor!==1||categories.get(t.pattern)!==category)||
    (category==='wind'&&c.terms.length!==1))throw Error('El caso '+(id||'sin seleccionar')+' debe ser lineal y contener solo patrones de su acción con factor 1.');
   return c;
  }
  requireCase(dead,'dead');requireCase(roof,'live');
  const windPatterns=winds.map(([,id])=>requireCase(id,'wind').terms[0].pattern);
  if(new Set(windPatterns).size!==4)throw Error('Cada sentido debe usar un patrón de viento distinto.');
  const resistance='NEC-SE-CG §3.4.3 · solo D, Lr y W; confirmar las demás acciones aplicables';
  const service='Combinación de servicio propuesta para el piloto; confirmar el criterio del proyecto';
  const make=(id,purpose,terms)=>({
   id:'V_'+id,purpose,
   name:terms.map(([label,,factor])=>(factor===1?'':factor+' ')+label).join(' + '),
   terms:terms.map(([,id,factor])=>({case:id,factor})),
   source:purpose==='strength'?resistance:service
  });
  const d=f=>['D',dead,f],r=f=>['Lr',roof,f];
  return [
   make('U1','strength',[d(1.4)]),make('U2','strength',[d(1.2),r(.5)]),
   make('U3','strength',[d(1.2),r(1.6)]),make('S_GRAV','service',[d(1),r(1)]),
   ...winds.flatMap(([tag,id])=>{
    const w=f=>[id,id,f];
    return [
     make('U3_'+tag,'strength',[d(1.2),r(1.6),w(.5)]),
     make('U4_'+tag,'strength',[d(1.2),w(1),r(.5)]),
     make('U6_'+tag,'strength',[d(.9),w(1)]),
     make('S_'+tag,'service',[d(1),w(1)])
    ];
   })
  ];
 }
 function validate(c,m){
  const fail=s=>{throw new Error('Cargas: '+s)};const finite=(v,label)=>{if(!Number.isFinite(v))fail(label+' debe ser un número finito.')};
  if(!c||!['0.1','0.2','0.3','0.4','0.5'].includes(c.version))fail('versión no compatible.');
  const maps={};for(const key of ['patterns','loads','cases','combinations','spectra','densities']){if(!Array.isArray(c[key]))fail('falta '+key);maps[key]=new Map();for(const v of c[key]){if(!v||typeof v.id!=='string'||!v.id.trim()||maps[key].has(v.id))fail('identificador ausente o repetido en '+key);maps[key].set(v.id,v)}}
  const source=v=>{if(typeof v.source!=='string'||!v.source.trim())fail(v.id+': indica fuente o supuesto.');};
  function terms(list,key,reference,positive=false){if(!Array.isArray(list))fail('lista de factores inválida.');const seen=new Set();for(const t of list){if(!t||!maps[reference].has(t[key])||seen.has(t[key]))fail('referencia inexistente o repetida en factores.');seen.add(t[key]);finite(t.factor,'Factor');if(positive?t.factor<=0:t.factor===0)fail('factor no admitido.')}}
  for(const p of c.patterns){if(!['dead','live','wind','seismic','other'].includes(p.category)||(!Number.isFinite(p.selfWeightMultiplier)||p.selfWeightMultiplier<0)||typeof p.name!=='string'||!p.name.trim())fail(p.id+': patrón inválido.');source(p)}
  const automatic=c.patterns.filter(p=>p.selfWeightMultiplier>0);if(automatic.length>1)fail('el peso propio automático solo puede estar en un patrón.');
  if(!['pending','disabled','from_materials'].includes(c.selfWeight))fail('modo de peso propio inválido.');
  if(c.selfWeight==='disabled'&&automatic.length)fail('peso propio desactivado con un multiplicador activo.');
  for(const d of c.densities){if(!m.materials.some(a=>a.id===d.id))fail('material de peso específico inexistente.');finite(d.gamma,'Peso específico');if(d.gamma<=0)fail('peso específico debe ser positivo.');source(d)}
  const sums=new Map();for(const l of c.loads){if(!maps.patterns.has(l.pattern)||!['nodal','uniform'].includes(l.type)||!['X','Y','Z'].includes(l.direction))fail(l.id+': asignación inválida.');const entities=l.type==='nodal'?m.nodes:m.elements;if(!entities.some(v=>v.id===l.target))fail(l.id+': destino inexistente.');finite(l.value,l.id);if(l.value===0)fail(l.id+': la carga no puede ser cero.');if(typeof l.includesSelfWeight!=='boolean')fail(l.id+': declara si incluye peso propio.');if(automatic.length&&l.includesSelfWeight)fail('posible doble conteo: hay cargas que incluyen peso propio y un patrón automático.');source(l);let force=l.value;if(l.type==='uniform'){const e=m.elements.find(e=>e.id===l.target),a=m.nodes.find(n=>n.id===e.start),b=m.nodes.find(n=>n.id===e.end);force*=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)}const key=l.pattern+':'+l.direction,total=(sums.get(key)||0)+force;finite(total,'Resultante explícita');sums.set(key,total)}
  if(c.windSite!==undefined){
   if(!['0.4','0.5'].includes(c.version))fail('el sitio de viento NEC requiere configuración 0.4 o 0.5.');
   validateWindSite(c.windSite);
  }
  if(c.windPanels!==undefined){
   if(!['0.3','0.4','0.5'].includes(c.version))fail('los paños de viento requieren configuración 0.3 a 0.5.');
   if(!Array.isArray(c.windPanels)||c.windPanels.length>200)fail('se admiten hasta 200 paños de viento.');
   const ids=new Set(),edges=new Set();
   for(const panel of c.windPanels){
    if(!panel||typeof panel.id!=='string'||!panel.id.trim()||ids.has(panel.id)||Object.keys(panel).some(k=>!['id','pattern','edgeA','edgeB','pressure','source','nec','geometry'].includes(k)))fail('paño de viento inválido o repetido.');
    if(Object.hasOwn(panel,'nec')&&(!['0.4','0.5'].includes(c.version)||!panel.nec||!c.windSite))fail(panel.id+': configura el sitio de viento NEC.');
    if(Object.hasOwn(panel,'geometry')&&(c.version!=='0.5'||!panel.geometry))fail(panel.id+': los paños por vértices requieren configuración 0.5.');
    if(maps.patterns.get(panel.pattern)?.category!=='wind')fail(panel.id+': asigna un patrón de viento.');
    source(panel);
    ids.add(panel.id);
    const compiled=compileWindPanel(panel,m,c.windSite);
    const pair=JSON.stringify([panel.pattern,...[...compiled.nodeIds].sort()]);
    if(edges.has(pair))fail(panel.id+': ya existe un paño con esos vértices para este patrón.');
    edges.add(pair);
   }
  }
  for(const s of c.spectra){if(s.units!=='m/s2'||typeof s.name!=='string'||!s.name.trim()||!Array.isArray(s.points)||s.points.length<2)fail(s.id+': espectro inválido.');finite(s.damping,'Amortiguamiento');if(s.damping<=0||s.damping>=1)fail('amortiguamiento debe estar entre 0 y 1.');let previous=-1;for(const p of s.points){finite(p.period,'Periodo');finite(p.acceleration,'Aceleración');if(p.period<0||p.period<=previous||p.acceleration<0)fail('periodos deben ser crecientes y aceleraciones no negativas.');previous=p.period}source(s)}
  for(const s of c.spectra)if(!s.points.some(p=>p.acceleration>0))fail(s.id+': el espectro debe contener alguna aceleración positiva.');
  for(const a of c.cases){source(a);if(['linear_static','p_delta_static'].includes(a.type)){terms(a.terms,'pattern','patterns');if(!a.terms.length)fail(a.id+': agrega patrones al caso.')}else if(a.type==='modal'){if(!Number.isInteger(a.modes)||a.modes<1||a.modes>10000)fail(a.id+': número de modos inválido.')}else if(a.type==='response_spectrum'){if(maps.cases.get(a.modalCase)?.type!=='modal'||!maps.spectra.has(a.spectrum)||!['X','Y','Z'].includes(a.direction)||!['CQC','SRSS'].includes(a.modalCombination))fail(a.id+': configuración espectral incompleta.');finite(a.scale,'Escala');if(a.scale<=0)fail('escala debe ser positiva.')}else fail(a.id+': tipo de caso inválido.')}
  for(const a of c.cases)if(a.type==='p_delta_static'){
   if(c.version==='0.1')fail('P-Delta requiere configuración 0.2.');
   if(Object.keys(a).some(k=>!['id','type','source','terms','referenceCase','solution'].includes(k)))fail(a.id+': parámetros P-Delta adicionales no soportados.');
   const r=maps.cases.get(a.referenceCase),canonical=terms=>JSON.stringify(terms.map(t=>[t.pattern,t.factor]).sort((a,b)=>a[0].localeCompare(b[0])));
   if(r?.type!=='linear_static'||canonical(r.terms)!==canonical(a.terms))fail(a.id+': el caso lineal de referencia debe tener los mismos patrones y factores.');
   const v=a.solution;if(!v||Object.keys(v).length!==3||!Number.isInteger(v.maxSteps)||v.maxSteps<1||v.maxSteps>1000||!Number.isInteger(v.maxIterations)||v.maxIterations<1||v.maxIterations>100||!Number.isFinite(v.tolerance)||v.tolerance<1e-9||v.tolerance>1e-4)fail(a.id+': controles de convergencia inválidos.');
  }
  if(c.driftChecks!==undefined){if(c.version==='0.1'||!Array.isArray(c.driftChecks))fail('derivas requieren configuración 0.2.');const ids=new Set();for(const d of c.driftChecks){const a=m.nodes.find(n=>n.id===d.bottom),b=m.nodes.find(n=>n.id===d.top);if(!d.id||typeof d.id!=='string'||ids.has(d.id)||!a||!b||b.z-a.z<=1e-6||Math.hypot(a.x-b.x,a.y-b.y)>1e-7||!['X','Y'].includes(d.direction)||!(d.limit===null||Number.isFinite(d.limit)&&d.limit>0&&d.limit<=.1)||Object.keys(d).some(k=>!['id','bottom','top','direction','limit','source'].includes(k)))fail('comprobación de deriva inválida.');ids.add(d.id);source(d)}}
  for(const b of c.combinations){if(!['service','strength','other'].includes(b.purpose)||typeof b.name!=='string'||!b.name.trim())fail(b.id+': combinación inválida.');terms(b.terms,'case','cases');if(!b.terms.length)fail(b.id+': agrega casos a la combinación.');if(b.terms.some(t=>['modal','p_delta_static'].includes(maps.cases.get(t.case).type)))fail('no se superponen casos P-Delta ni resultados modales de autovalores como esfuerzos.');source(b)}
  if(!c.mass||typeof c.mass.includeSelfMass!=='boolean')fail('fuente de masas inválida.');finite(c.mass.gravity,'Gravedad');if(c.mass.gravity<=0)fail('gravedad debe ser positiva.');terms(c.mass.terms,'pattern','patterns',true);
  if(c.mass.includeSelfMass&&c.mass.terms.some(t=>maps.patterns.get(t.pattern).selfWeightMultiplier>0))fail('la fuente de masas duplica masa propia y patrones con peso propio.');
  if(c.mass.includeSelfMass&&c.loads.some(l=>l.includesSelfWeight&&c.mass.terms.some(t=>t.pattern===l.pattern)))fail('la fuente de masas duplica masa propia y cargas explícitas con peso propio.');
  if(typeof c.reference!=='string')fail('referencia de configuración inválida.');return c;
 }
 function review(c,m){
  validate(c,m);const pending=[];
  if(!c.patterns.length)pending.push('Definir patrones de carga.');if(!c.loads.length&&!c.windPanels?.length)pending.push('Asignar cargas explícitas.');if(!c.cases.length)pending.push('Definir casos de análisis.');if(!c.combinations.length)pending.push('Definir combinaciones y justificar sus factores.');
  if(c.selfWeight==='pending')pending.push('Decidir cómo incluir el peso propio.');
  if(c.selfWeight==='from_materials'){if(c.patterns.filter(p=>p.selfWeightMultiplier>0).length!==1)pending.push('Asignar peso propio a un único patrón.');const used=new Set(m.elements.map(e=>m.sections.find(s=>s.id===e.section).material));for(const id of used)if(!c.densities.some(d=>d.id===id))pending.push('Definir peso específico del material '+id+'.');}
  if(c.cases.some(a=>!['linear_static','p_delta_static'].includes(a.type))&&!c.mass.includeSelfMass&&!c.mass.terms.length)pending.push('Definir una fuente de masas para los casos dinámicos.');
  if(c.mass.includeSelfMass){const used=new Set(m.elements.map(e=>m.sections.find(s=>s.id===e.section).material));for(const id of used)if(!c.densities.some(d=>d.id===id))pending.push('La masa propia requiere peso específico de '+id+'.');}
  if(!c.reference.trim())pending.push('Registrar el criterio y responsable de la configuración.');if(!m.project.code?.edition)pending.push('Confirmar edición normativa.');if(!m.project.site?.city||!m.project.site?.soilProfile)pending.push('Completar ubicación y suelo.');if(!m.analysis.designSystem)pending.push('Definir sistema resistente y criterios de modelación.');
  const totals=Object.create(null);for(const p of c.patterns)totals[p.id]={X:0,Y:0,Z:0};for(const l of c.loads){let value=l.value;if(l.type==='uniform'){const e=m.elements.find(e=>e.id===l.target),a=m.nodes.find(n=>n.id===e.start),b=m.nodes.find(n=>n.id===e.end);value*=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)}totals[l.pattern][l.direction]+=value}
  const wind=compileWindPanels(c,m);
  for(const panel of wind)panel.force.forEach((value,i)=>{totals[panel.pattern]['XYZ'[i]]+=value});
  if(m.floorSystem)for(const p of m.floorSystem.panels){const area=(typeof module!=='undefined'?require('./slabs'):root.NexoSlabs).geometry(p,m).area;for(const l of p.loads)totals[l.pattern].Z+=l.value*area;}
  const warnings=['La suma muestra solo fuerzas explícitas, sin peso propio automático, reacciones ni cálculo de masa.','La integridad de datos no demuestra cumplimiento NEC ni estabilidad.'];
  const assigned=new Set([...c.loads,...wind].map(l=>l.pattern));for(const p of c.patterns)if(!assigned.has(p.id)&&p.selfWeightMultiplier===0)warnings.push('Patrón '+p.id+' sin cargas asignadas.');
  return {pending,warnings,totals,readyForEngineeringReview:pending.length===0,analysisEnabled:false};
 }
 const api={defaults,ensureModelVersion,validate,review,compileWindPanel,compileWindPanels,roofWindCombinations};if(typeof module!=='undefined')module.exports=api;else root.NexoLoading=api;
})(typeof window!=='undefined'?window:globalThis);
