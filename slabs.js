/** Biblioteca de losas. Configuración y cálculo son capacidades independientes.
 * m, kN, MPa. El análisis estático admite filled deck y macizas en una o dos direcciones.
 */
(function(root){
 'use strict';
 const catalog={
  solid_one_way:{name:'Maciza unidireccional',fields:['thickness'],analysis:true},
  solid_two_way:{name:'Maciza bidireccional',fields:['thickness'],analysis:true},
  ribbed:{name:'Nervada unidireccional',fields:['topping','ribDepth','ribWidth','ribSpacing'],analysis:false},
  waffle:{name:'Casetonada / nervada bidireccional',fields:['topping','ribDepth','ribWidthX','ribWidthY','spacingX','spacingY'],analysis:false},
  filled_deck:{name:'Steel deck con hormigón',fields:['topping','ribDepth','ribWidthTop','ribWidthBottom','ribSpacing','shearThickness','deckWeight','studDiameter','studHeight','studFu'],analysis:true},
  unfilled_deck:{name:'Chapa deck sin hormigón',fields:['ribDepth','ribWidthTop','ribWidthBottom','ribSpacing','shearThickness','deckWeight'],analysis:false}
 };
 const deckFields={
  work:['Obra con hormigón fresco (kPa)',.96],bare:['Obra sobre chapa desnuda (kPa)',2.4],
  point:['Carga puntual por metro (kN)',2.19],lines:['Líneas de puntales (0 a 8)',0],cover:['Recubrimiento interior de barras (mm)',20],
  thickness:['Espesor base sin revestimiento (mm)',.1],effectiveI:['Inercia efectiva (mm⁴/m)',1],
  formM:['Flexión de chapa de diseño (kN·m/m)',.01],formV:['Cortante de chapa de diseño (kN/m)',.01],
  bearing:['Reacción admisible de diseño (kN/m)',.01],compositeM:['Flexión compuesta de diseño (kN·m/m)',.01],
  compositeV:['Cortante vertical de diseño (kN/m)',.01],bondM:['Momento de diseño por adherencia ensayada (kN·m/m)',.01]
 };
 function validateDeck(o){
  keys(o,[...Object.keys(deckFields),'reference']);
  for(const [k,v] of Object.entries(o)){
   if(k==='reference'){
    if(typeof v!=='string'||!v.trim()||v.length>300)throw Error('Identifica la ficha de deck.');
   }else if(!Number.isFinite(v)||v<deckFields[k][1]||k==='lines'&&(!Number.isInteger(v)||v>8)||k==='thickness'&&v>5)
    throw Error('Valor inválido en '+deckFields[k][0]);
  }
  if(['formM','formV','bearing','effectiveI','compositeM','compositeV','bondM'].some(k=>k in o)&&!o.reference)
   throw Error('Indica la ficha o ensayo de origen de las propiedades resistentes.');
 }
 const labels={thickness:'Espesor total (m)',topping:'Hormigón sobre la cresta del nervio (m)',ribDepth:'Altura del nervio (m)',ribWidth:'Ancho del nervio (m)',ribSpacing:'Separación entre nervios (m)',ribWidthTop:'Ancho superior del nervio (m)',ribWidthBottom:'Ancho inferior del nervio (m)',shearThickness:'Espesor equivalente de cortante de la chapa (m)',deckWeight:'Peso de la chapa por superficie (kN/m²)',studDiameter:'Diámetro de conector de referencia (m)',studHeight:'Altura de conector de referencia (m)',studFu:'Fu del conector de referencia (MPa)',ribWidthX:'Ancho del nervio X (m)',ribWidthY:'Ancho del nervio Y (m)',spacingX:'Separación X (m)',spacingY:'Separación Y (m)'};
 const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 function keys(v,allowed){if(!record(v)||Object.keys(v).some(k=>!allowed.includes(k)))throw Error('Losas: campos no admitidos.');}
 function source(v){if(typeof v.source!=='string'||!v.source.trim())throw Error('Losas: registra la fuente o el supuesto.');}
 function unique(list,limit=200){if(!Array.isArray(list)||list.length>limit)throw Error('Losas: lista inválida o demasiado grande.');const seen=new Set();for(const v of list){if(!v||typeof v.id!=='string'||!v.id.trim()||seen.has(v.id.toLowerCase()))throw Error('Losas: identificador ausente o repetido.');seen.add(v.id.toLowerCase());source(v)}}
 function geometry(panel,model){
  if(!Array.isArray(panel.nodes)||panel.nodes.length!==4||new Set(panel.nodes).size!==4)throw Error('Losas: se requieren cuatro nodos distintos.');
  const p=panel.nodes.map(id=>model.nodes.find(n=>n.id===id));if(p.some(n=>!n))throw Error('Losas: nodo inexistente.');
  const [a,b,c,d]=p,eps=1e-8;
  if(Math.max(...p.map(n=>n.z))-Math.min(...p.map(n=>n.z))>eps||!(b.x>a.x+eps&&d.y>a.y+eps)||Math.abs(a.y-b.y)>eps||Math.abs(b.x-c.x)>eps||Math.abs(c.y-d.y)>eps||Math.abs(d.x-a.x)>eps)throw Error('Losas: rectángulo horizontal ordenado SW, SE, NE, NW requerido.');
  return {area:(b.x-a.x)*(d.y-a.y),centroid:[(a.x+c.x)/2,(a.y+c.y)/2,a.z],width:b.x-a.x,depth:d.y-a.y,bounds:[a.x,b.x,a.y,d.y],z:a.z};
 }
 function validate(system,model){
  keys(system,['version','sections','panels','diaphragms','source','meshSize']);if(system.version!=='0.1')throw Error('Losas: versión no compatible.');source(system);
  if(system.meshSize!==undefined&&(!Number.isFinite(system.meshSize)||system.meshSize<=0))throw Error('Losas: el tamaño objetivo de malla debe ser positivo.');
  const imported=model.project.purpose==='imported_draft'&&model.analysis?.etabsImport?.status==='review_required';
  unique(system.sections);unique(system.panels,imported?1000:200);unique(system.diaphragms);if(!system.panels.length)throw Error('Losas: falta al menos un paño.');
  for(const s of system.sections){keys(s,['id','name','type','material','deckMaterial','parameters','source']);const spec=catalog[s.type];if(!spec||typeof s.name!=='string'||!s.name.trim())throw Error('Losas: tipo o nombre inválido.');
   const material=model.materials.find(m=>m.id===s.material);if(!material||material.type!==(s.type==='unfilled_deck'?'steel':'concrete'))throw Error('Losas: material incompatible con el tipo.');
   if(['filled_deck','unfilled_deck'].includes(s.type)&&!model.materials.some(m=>m.id===s.deckMaterial&&m.type==='steel'))throw Error('Losas: falta material de la chapa de acero.');
   keys(s.parameters,spec.fields);for(const k of spec.fields)if(!Number.isFinite(s.parameters[k])||s.parameters[k]<=0||s.parameters[k]>(k==='studFu'?2000:k==='deckWeight'?5:5))throw Error('Losas: parámetro inválido '+k+'.');
   const p=s.parameters;if(p.ribWidth&&p.ribWidth>=p.ribSpacing||p.ribWidthX&&p.ribWidthX>=p.spacingX||p.ribWidthY&&p.ribWidthY>=p.spacingY||p.ribWidthTop&&Math.max(p.ribWidthTop,p.ribWidthBottom)>=p.ribSpacing)throw Error('Losas: nervios incompatibles con su separación.');
  }
  const geometryRows=[];
  for(const p of system.panels){keys(p,['id','nodes','section','spanAxis','diaphragm','loads','source','deckDesign']);if(p.deckDesign!==undefined){validateDeck(p.deckDesign);if(!system.sections.some(s=>s.id===p.section&&s.type==='filled_deck'))throw Error('Ficha sin deck con hormigón.')}if(model.elements.some(e=>e.id.toLowerCase()===p.id.toLowerCase())||!system.sections.some(s=>s.id===p.section)||!['X','Y'].includes(p.spanAxis)||(!(imported&&p.diaphragm===null)&&!system.diaphragms.some(d=>d.id===p.diaphragm)))throw Error('Losas: sección, dirección, diafragma o identificador incompatible.');
   const g=geometry(p,model);geometryRows.push(g);
   // El borrador puede mostrar la discretización original. El cálculo exige vigas de borde.
   if(!imported)for(let i=0;i<4;i++){const a=p.nodes[i],b=p.nodes[(i+1)%4];if(!model.elements.some(e=>e.type==='beam'&&(e.start===a&&e.end===b||e.start===b&&e.end===a)))throw Error('Losas: falta viga de borde en '+p.id+'.');}
   const patterns=new Set();if(!Array.isArray(p.loads))throw Error('Losas: cargas superficiales inválidas.');for(const l of p.loads){keys(l,['pattern','value','source']);source(l);if(!model.loadSetup?.patterns.some(v=>v.id===l.pattern)||patterns.has(l.pattern)||!Number.isFinite(l.value)||l.value===0)throw Error('Losas: carga superficial inválida o duplicada.');patterns.add(l.pattern)}
  }
  for(let i=0;i<geometryRows.length;i++)for(let j=0;j<i;j++){const a=geometryRows[i],b=geometryRows[j];if(Math.abs(a.z-b.z)<1e-8&&Math.min(a.bounds[1],b.bounds[1])-Math.max(a.bounds[0],b.bounds[0])>1e-8&&Math.min(a.bounds[3],b.bounds[3])-Math.max(a.bounds[2],b.bounds[2])>1e-8)throw Error('Losas: paños superpuestos.');}
  for(const d of system.diaphragms){keys(d,['id','z','rigid','source']);if(!Number.isFinite(d.z)||typeof d.rigid!=='boolean')throw Error('Losas: diafragma inválido.');const panels=system.panels.filter(p=>p.diaphragm===d.id);if(!panels.length||panels.some(p=>Math.abs(geometry(p,model).z-d.z)>1e-8))throw Error('Losas: diafragma sin paños o con cotas distintas.');}
  return system;
 }
 function compile(system,model){
  if(model.analysis?.etabsImport)throw Error('Losas: el borrador de ETABS requiere verificar la equivalencia antes de calcular.');
  validate(system,model);if(model.loadSetup?.selfWeight!=='from_materials')throw Error('Losas: este adaptador requiere peso propio automático explícito.');
  if(model.loadSetup.cases.some(c=>c.type!=='linear_static'))throw Error('Losas: primer piloto limitado a casos estáticos lineales.');
  const used=new Set(system.panels.map(p=>p.section));const sections=system.sections.filter(s=>used.has(s.id)).map(s=>{
   if(!catalog[s.type].analysis)throw Error('Losas: '+catalog[s.type].name+' · el análisis por láminas no está implementado para este tipo. Para nervios usa Contrastar edificio en ETABS y SAFE.');
   const gamma=model.loadSetup.densities.find(d=>d.id===s.material)?.gamma;if(!gamma)throw Error('Losas: falta peso específico del hormigón.');
   const p=s.parameters,isSolid=s.type!=='filled_deck';
   const equivalentThickness=isSolid?p.thickness:p.topping+p.ribDepth*(p.ribWidthTop+p.ribWidthBottom)/(2*p.ribSpacing);
   const fc=model.materials.find(m=>m.id===s.material).fc;
   return {...JSON.parse(JSON.stringify(s)),...(fc>0?{fc}:{}),gamma,equivalentThickness,weightPerArea:gamma*equivalentThickness+(isSolid?0:p.deckWeight)};
  });
  const types=new Set(sections.map(s=>s.type));
  if((types.has('solid_two_way')||types.has('solid_one_way'))&&system.diaphragms.some(d=>!d.rigid))throw Error('Losas: el análisis de losas macizas admite diafragmas rígidos.');
  const shellSections=new Set(sections.filter(s=>s.type==='solid_two_way').map(s=>s.id));
  const panels=system.panels.map(p=>{
   const panel={...JSON.parse(JSON.stringify(p)),...geometry(p,model),angle:p.spanAxis==='X'?0:90};
   if(shellSections.has(p.section))panel.edgeFrames=p.nodes.map((a,i)=>{const b=p.nodes[(i+1)%4];return model.elements.find(e=>e.type==='beam'&&(e.start===a&&e.end===b||e.start===b&&e.end===a)).id});
   return panel;
  });
  const meshSize=system.meshSize;
  if(meshSize!==undefined){
   const shells=panels.filter(p=>shellSections.has(p.section));
   if(!shells.length)throw Error('Losas: el tamaño objetivo requiere un paño ShellThin.');
   const estimate=shells.reduce((sum,p)=>sum+Math.ceil(p.width/meshSize)*Math.ceil(p.depth/meshSize),0);
   if(estimate>1500)throw Error('Losas: el tamaño objetivo supera la previsión de 1.500 elementos ShellThin.');
  }
  return {version:'0.1',sections,panels,diaphragms:system.diaphragms.map(d=>({...d,nodes:[...new Set(system.panels.filter(p=>p.diaphragm===d.id).flatMap(p=>p.nodes))]})),source:system.source,...(meshSize===undefined?{}:{meshSize})};
 }
 // Cantidad de direcciones pertenece al tipo, no a un indicador sin equivalencia.
 for(const [id,spec]of Object.entries(catalog))spec.directions=['solid_two_way','waffle'].includes(id)?2:1;
 function edit(input,{panelId,sectionId,definition,scope='panel',spanAxis,loads,diaphragm,meshSize,deckDesign}={}){
  const next=JSON.parse(JSON.stringify(input)),system=next.floorSystem,panel=system?.panels.find(p=>p.id===panelId);if(!panel)throw Error('Selecciona un paño existente.');if(!['panel','shared'].includes(scope))throw Error('Ámbito de losa no válido.');
  const section=system.sections.find(s=>s.id===(sectionId||panel.section));if(!section)throw Error('Sección de losa inexistente.');panel.section=section.id;
  if(definition){keys(definition,['name','type','material','deckMaterial','parameters','source']);const proposed={...section,...JSON.parse(JSON.stringify(definition))};if(!['filled_deck','unfilled_deck'].includes(proposed.type))delete proposed.deckMaterial;const same=['name','type','material','deckMaterial','source'].every(k=>proposed[k]===section[k])&&Object.keys(proposed.parameters).length===Object.keys(section.parameters).length&&Object.keys(proposed.parameters).every(k=>proposed.parameters[k]===section.parameters[k]);if(!same){
   if(scope==='shared'){
    system.sections[system.sections.indexOf(section)]=proposed;
   }else{let id=section.id+'-copia',n=2;while(system.sections.some(s=>s.id.toLowerCase()===id.toLowerCase()))id=section.id+'-copia-'+n++;proposed.id=id;system.sections.push(proposed);panel.section=id;}
  }}
  if(spanAxis!==undefined)panel.spanAxis=spanAxis;if(loads!==undefined)panel.loads=JSON.parse(JSON.stringify(loads));if(diaphragm!==undefined)panel.diaphragm=diaphragm;
  if(deckDesign!==undefined){
   if(deckDesign===null)delete panel.deckDesign;
   else panel.deckDesign=JSON.parse(JSON.stringify(deckDesign));
  }
  for(const item of system.panels){
   if(!item.deckDesign)continue;
   const current=system.sections.find(s=>s.id===item.section);
   if(current?.type!=='filled_deck'){delete item.deckDesign;continue}
   const prev=input.floorSystem.panels.find(p=>p.id===item.id);
   const old=input.floorSystem.sections.find(s=>s.id===prev.section);
   const fingerprint=s=>JSON.stringify([s.material,s.deckMaterial,{...s.parameters,topping:undefined}]);
   if(!prev.deckDesign)continue;
   if(prev.spanAxis!==item.spanAxis||fingerprint(old)!==fingerprint(current)){
    for(const k of ['reference','formM','formV','bearing','effectiveI','compositeM','compositeV','bondM','thickness'])delete item.deckDesign[k];
   }else if(old.parameters.topping!==current.parameters.topping){
    for(const k of ['compositeM','compositeV','bondM'])delete item.deckDesign[k];
   }
  }
  if(meshSize===null)delete system.meshSize;else if(meshSize!==undefined)system.meshSize=meshSize;
  const modelApi=typeof module!=='undefined'?require('./model'):root.NexoModel;modelApi.assertModel(next);return next;
 }
 // Diagnóstico geométrico independiente de las asignaciones de análisis.
 function classify(model){
  const system=model.floorSystem;
  if(!system)return [];
  validate(system,model);
  const key=(a,b)=>JSON.stringify([a,b].sort());
  const frames=new Map(),adjacent=new Map(),points=new Map();
  function append(map,id,v){if(!map.has(id))map.set(id,[]);map.get(id).push(v)}
  for(const e of model.elements){
   if(e.type==='beam')append(frames,key(e.start,e.end),e);
   if(e.type==='column')for(const n of [e.start,e.end])append(points,n,e.id);
  }
  for(const p of system.panels)p.nodes.forEach((a,i)=>append(adjacent,key(a,p.nodes[(i+1)%4]),p.id));
  return system.panels.map(panel=>{
   const g=geometry(panel,model),s=system.sections.find(v=>v.id===panel.section),t=s.parameters;
   const spec=catalog[s.type],notes=[];
   const material=model.materials.find(m=>m.id===s.material);
   const steel=s.type.endsWith('deck')&&model.materials.find(m=>m.id===s.deckMaterial);
   const gamma=model.loadSetup?.densities?.find(d=>d.id===s.material)?.gamma;
   const concrete=material.type==='concrete';
   if(concrete&&!(material.fc>=21))notes.push('Confirmar f′c mínimo de 21 MPa para hormigón normal.');
   if(concrete&&!(gamma>0))notes.push('Falta peso específico del hormigón.');
   if(steel&&!steel.fu)notes.push('Sin fu de chapa. ETABS solo recibe propiedades elásticas del acero.');
   if(steel&&!(steel.fy>0))notes.push('Confirmar fluencia de la chapa.');
   const edges=panel.nodes.map((a,i)=>{
    const b=panel.nodes[(i+1)%4],k=key(a,b),candidates=frames.get(k)||[];
    const beam=candidates.length===1?candidates[0]:null;
    const section=beam&&model.sections.find(x=>x.id===beam.section);
    const side=['Sur','Este','Norte','Oeste'][i];
    const width=section?.shape==='RECT'&&!beam.placement&&!beam.angle&&section.width>0?section.width:null;
    if(!beam)notes.push(side+(candidates.length?' con vigas superpuestas.':' sin viga directa entre vértices.'));
    else if(!width)notes.push(side+' sin ancho de apoyo centrado verificable.');
    return {side,ambiguous:candidates.length>1,beam:beam?.id??null,width,neighbors:adjacent.get(k).filter(id=>id!==panel.id)};
   });
   const clear=(a,b,length)=>{
    if(!a.width||!b.width)return null;
    const span=length-(a.width+b.width)/2;
    if(span<=0)notes.push('Los anchos de apoyo agotan la luz.');
    return span>0?span:null;
   };
   const spans={X:clear(edges[1],edges[3],g.width),Y:clear(edges[0],edges[2],g.depth)};
   const x=!!(edges[1].beam&&edges[3].beam),y=!!(edges[0].beam&&edges[2].beam);
   const ratio=Math.max(g.width,g.depth)/Math.min(g.width,g.depth);
   const assigned=spec.directions===2?'XY':panel.spanAxis;
   let suggested=null;
   if(edges.some(e=>e.ambiguous))
    notes.push('Resolver apoyos ambiguos antes de clasificar.');
   else if(s.type.startsWith('solid_')){
    // ACI 318, R13.6.1.2. Cribado por luces entre ejes, sin habilitar diseño directo.
    if(x&&y)suggested=ratio<=2?'XY':g.width<g.depth?'X':'Y';
    else if(x||y)suggested=x?'X':'Y';
   }else if(assigned==='XY'?x&&y:assigned==='X'?x:y)suggested=assigned;
   if(!suggested)notes.push('No se identifica un par de apoyos compatible con el sistema.');
   else if(suggested!==assigned)notes.push('La hipótesis asignada difiere de la estimación geométrica. Verificar rigidez, continuidad y reparto.');
   if(!spec.analysis)notes.push(['ribbed','waffle'].includes(s.type)?'Transferencia por parrilla desde Contrastar edificio en ETABS y SAFE.':'Familia sin transferencia global de análisis.');
   if(model.analysis?.etabsImport)notes.push('Borrador importado. Verificar conectividad antes de calcular.');
   const thickness=t.thickness??((t.topping??0)+t.ribDepth);
   let equivalent=t.thickness;
   if(s.type==='filled_deck')equivalent=t.topping+t.ribDepth*(t.ribWidthTop+t.ribWidthBottom)/(2*t.ribSpacing);
   if(s.type==='ribbed')equivalent=t.topping+t.ribDepth*t.ribWidth/t.ribSpacing;
   if(s.type==='waffle')equivalent=t.topping+t.ribDepth*(1-(1-t.ribWidthX/t.spacingX)*(1-t.ribWidthY/t.spacingY));
   const weight=concrete?(gamma>0?gamma*equivalent+(t.deckWeight??0):null):t.deckWeight;
   return {id:panel.id,section:s.id,type:s.type,geometry:g,thickness,weight,ratio,spans,edges,
    corners:panel.nodes.map(node=>({node,columns:points.get(node)??[]})),
    material:material.id,fc:material.fc,E:material.E,gamma,deckMaterial:steel?.id,fy:steel?.fy,
    diaphragm:panel.diaphragm,assigned,suggested,notes,designReady:false};
  });
 }
 const api={deckFields,classify,catalog,labels,geometry,validate,compile,edit};if(typeof module!=='undefined')module.exports=api;else root.NexoSlabs=api;
})(typeof window!=='undefined'?window:globalThis);
