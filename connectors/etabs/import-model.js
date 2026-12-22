/** Captura ETABS -> borrador Nexo. Nunca importa resultados ni habilita recálculo.
 * Conserva nombres mediante prefijos por entidad; no adivina equivalencias físicas.
 */
'use strict';
const crypto=require('node:crypto'),M=require('../../model'),L=require('../../loading');
const {readInsertion}=require('./placement-plan');
const id=(kind,name)=>`${kind}:${name}`,near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-8;
const zeros=(v,n)=>Array.isArray(v)&&(n===undefined||v.length===n)&&v.every(x=>x===0);
const ones=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(x=>x===1);
function additiveTerms(terms,key,prefix){
 const factors=new Map();
 for(const term of terms)factors.set(term[key],(factors.get(term[key])||0)+term.factor);
 if([...factors.values()].some(value=>!Number.isFinite(value)))return [];
 return [...factors].filter(([,factor])=>factor!==0).map(([name,factor])=>({[key]:id(prefix,name),factor}));
}
function createImport(s,{editableFrameAssignments=false}={}){
 if(s?.format!=='nexo-etabs-snapshot'||s.version!=='0.1'||s.units!=='kN_m_C'||s.source?.fileVersion!=='23.3.2.4670'||s.source.unitsRestored!==true)throw Error('Captura de ETABS incompatible o unidades sin restaurar.');
 for(const key of ['nodes','frames','sections','materials','areas','floorSections','diaphragms','patterns','cases','combinations','links','warnings','tableInventory'])if(!Array.isArray(s[key]))throw Error('Captura incompleta: '+key);
 for(const key of ['nodes','frames','sections','materials','areas','floorSections','diaphragms','patterns','cases','combinations']){const ids=new Set();for(const v of s[key])if(!v||typeof v.id!=='string'||!v.id.trim()||ids.has(v.id))throw Error('Identificadores inválidos en '+key);else ids.add(v.id)}
 if(s.nodes.length>2000||s.frames.length>2000||s.areas.length>1000)throw Error('La captura excede el límite de importación: 2000 puntos, 2000 barras y 1000 áreas.');
 const hash=crypto.createHash('sha256').update(JSON.stringify(s)).digest('hex'),issues=s.warnings.map(message=>({severity:'pending',entity:'ETABS',message}));
 const note=(entity,message,fatal=false)=>issues.push({severity:fatal?'blocking':'pending',entity,message});
 note('Alcance','Borrador con cálculo y reenvío bloqueados. Masas, dinámica, mallado, diseño y otras asignaciones requieren una integración posterior; los resultados de ETABS no se importan.');
 const provenance=(kind,name)=>({author:'',reference:`ETABS ${kind}: ${name}`,assumptions:'Lectura automática; pendiente de revisión de ingeniería.',status:'provided'});
 const source='Importación ETABS · '+s.capturedAt;
 const c=L.defaults();c.version='0.2';c.reference=source;c.driftChecks=[];
 const m={format:'nexo-structural',version:s.areas.length?'0.7':'0.6',project:{name:'Importado de ETABS · '+((s.source.file||'Sin título').split(/[\\/]/).pop()),country:'EC',units:{length:'m',force:'kN',stress:'MPa'},purpose:'imported_draft',code:{family:'NEC',edition:null},site:{city:null,soilProfile:null},provenance:provenance('archivo',s.source.file||'Sin título')},metadata:{revision:0,createdAt:s.capturedAt,updatedAt:s.capturedAt,resultsValid:false},nodes:[],elements:[],materials:[],sections:[],levels:[],grids:[],loadPatterns:[],loads:[],combinations:[],loadSetup:c,analysis:{requested:[],massSource:null,designSystem:null,etabsImport:{version:'0.1',status:'review_required',snapshotHash:hash,sourceFile:s.source.file||'',processId:s.source.processId}},review:{status:'draft'}};
 const connected=new Set(s.frames.flatMap(f=>[f.start,f.end]).concat(s.areas.flatMap(a=>a.nodes)));
 const sourceNodes=new Map(s.nodes.map(n=>[n.id,n]));
 const floorBounds=new Map();
 for(const area of s.areas){
  if(!s.diaphragms.some(d=>d.id===area.diaphragm&&d.rigid))continue;
  const b=floorBounds.get(area.diaphragm)||{minX:Infinity,minY:Infinity,minZ:Infinity,maxX:-Infinity,maxY:-Infinity,maxZ:-Infinity};
  for(const name of area.nodes){const p=sourceNodes.get(name);if(!p)continue;b.minX=Math.min(b.minX,p.x);b.maxX=Math.max(b.maxX,p.x);b.minY=Math.min(b.minY,p.y);b.maxY=Math.max(b.maxY,p.y);b.minZ=Math.min(b.minZ,p.z);b.maxZ=Math.max(b.maxZ,p.z);}
  floorBounds.set(area.diaphragm,b);
 }
 const auxiliary=[];
 for(const n of s.nodes){
  const b=floorBounds.get(n.diaphragm);
  const inFloor=b&&near(b.minZ,n.z)&&near(b.maxZ,n.z)&&n.x>=b.minX-1e-8&&n.x<=b.maxX+1e-8&&n.y>=b.minY-1e-8&&n.y<=b.maxY+1e-8;
  const coupledData=n.springMatrix??[];
  if(n.special===true&&n.connectivity===0&&!connected.has(n.id)&&inFloor&&n.diaphragmOption==='DefinedDiaphragm'&&Array.isArray(n.restraint)&&n.restraint.length===6&&n.restraint.every(x=>x===false)&&zeros(n.mass,6)&&zeros(n.spring)&&zeros(coupledData)&&Array.isArray(n.forces)&&n.forces.length===0){auxiliary.push(n.id);continue}
  const r=n.restraint;if(!Array.isArray(r)||r.length!==6||r.some(v=>typeof v!=='boolean'))throw Error('Restricciones incompletas en '+n.id);
  let support='free';if(r.every(Boolean))support='fixed';else if(r.every((v,i)=>v===(i<3)))support='pinned';else if(r.some(Boolean))support='custom';
  const springs=n.spring?.length?n.spring:Array(6).fill(0),hasSprings=!zeros(springs,6)||!zeros(coupledData);
  const diagonal=new Map([0,6,11,15,18,20].map((key,i)=>[key,springs[i]]));
  const globallyAligned=zeros(n.axes,3)&&!n.advancedAxes;
  const uncoupled=n.springMatrix?.length===21&&n.springMatrix.every((v,i)=>near(v,diagonal.get(i)||0));
  if(hasSprings||support==='custom'){
   if(!globallyAligned||hasSprings&&!uncoupled||springs.length!==6||springs.some((v,i)=>!Number.isFinite(v)||v<0||r[i]&&v!==0))note(n.id,'Apoyo parcial o resorte acoplado, restringido o en ejes locales sin equivalencia.',true);
   else support='custom';
  }
  if(!zeros(n.mass,6)||!globallyAligned)note(n.id,'Masa o ejes locales del punto pendientes de representación.');
  m.nodes.push({id:id('N',n.id),x:n.x,y:n.y,z:n.z,support,...(support==='custom'?{restraints:r,springs}:{}),provenance:provenance('punto',n.id)});
 }
 for(const a of s.materials){
  const type={Steel:'steel',Concrete:'concrete',NoDesign:'etabs_no_design'}[a.type];if(!type){note(a.id,'Material sin equivalencia: '+a.type,true);continue}
  const properties=type==='steel'?{fy:a.fy,...(a.fu>0?{fu:a.fu}:{})}:type==='concrete'?{fc:a.fc}:{poisson:a.poisson,thermal:a.thermal,gamma:a.gamma,massDensity:a.massDensity};
  if(type!=='etabs_no_design'){
   if(Number.isFinite(a.poisson))properties.poisson=a.poisson;
   if(Number.isFinite(a.thermal))properties.thermal=a.thermal;
  }
  m.materials.push({id:id('M',a.id),name:a.id,type,E:a.E,...properties,provenance:provenance('material',a.id)});
  if(type==='etabs_no_design')note(a.id,'Material sin diseño de ETABS; se conservan sus propiedades elásticas y de peso/masa sin asignarle resistencia.');
  if(a.gamma>0)c.densities.push({id:id('M',a.id),gamma:a.gamma,source});
  if(a.symmetry!==0)note(a.id,'Material no isotrópico sin equivalencia.',true);
 }
 for(const v of s.sections){
  if(v.type==='None'||v.type==='Unresolved'){
   if(v.type==='None'&&s.frames.filter(f=>f.section===v.id).every(f=>f.orientation==='Null'&&f.curveType===0))continue;
   note(v.id,v.type==='None'?'ETABS contiene barras sin sección asignada. La captura conserva sus objetos.':`ETABS no pudo leer la sección asignada (código ${v.apiCode}).`,true);
   continue;
  }
  const shape={Circle:'ROUND',Pipe:'CHS',Channel:'U',Angle:'L',Cold_C:'C',Cold_Z:'Z',I:v.nexoBuilt?'BUILT_I':'I',Box:'RHS',Rectangular:'RECT',ConcreteTee:'CONCRETE_T',Concrete_L:'ETABS_GENERAL',General:'ETABS_GENERAL',SD:'ETABS_SD'}[v.type];if(!shape){note(v.id,'Sección sin equivalencia: '+v.type,true);continue}
  if(v.type==='Concrete_L'&&!v.concreteL){note(v.id,'La captura no incluye la geometría completa de la sección L.',true);continue}
  if(shape==='I'&&(!near(v.width,v.bottomWidth)||!near(v.flangeThickness,v.bottomThickness))||shape==='RHS'&&!near(v.flangeThickness,v.webThickness)){note(v.id,'Sección asimétrica o de espesores distintos sin equivalencia.',true);continue}
  if(['U','L','C','Z'].includes(shape)&&(v.mirrored!==false||
     (['U','L'].includes(shape)&&v.cornerRadius!==0)||(shape==='Z'&&!near(v.lipAngle,90)))){
   note(v.id,'Radio, orientación o ángulo de labio sin equivalencia comprobada.',true);continue;
  }
  const dimensions=shape==='ETABS_SD'?{depth:null,width:null}:{depth:v.depth,width:v.width};
  const detail=shape==='BUILT_I'?{webThickness:v.webThickness,flangeThickness:v.flangeThickness,bottomWidth:v.bottomWidth,bottomThickness:v.bottomThickness}:
   shape==='CHS'?{thickness:v.webThickness}:['Z','C'].includes(shape)?{thickness:v.webThickness,radius:v.cornerRadius,lip:v.lip}:
   ['L','U','I'].includes(shape)?{flangeThickness:v.flangeThickness,webThickness:v.webThickness}:shape==='RHS'?{thickness:v.webThickness}:shape==='CONCRETE_T'?{flangeThickness:v.flangeThickness,webWidthAtFlange:v.webWidthAtFlange,webWidthAtTip:v.webWidthAtTip,mirrorAbout3:v.mirrorAbout3}:{};
  m.sections.push({id:id('S',v.id),name:v.id,material:id('M',v.material),shape,...dimensions,...detail,...(v.properties?{etabsProperties:v.properties}:{}),...(v.concreteL?{etabsConcreteL:v.concreteL}:{}),...(shape==='ETABS_SD'?{etabsDesigner:v.designer}:{}),provenance:provenance('sección',v.id)});
  if(shape==='ETABS_SD')note(v.id,'Section Designer: se conservan las propiedades de sección y el inventario de componentes. El contorno y el refuerzo requieren el EDB.');
  if(shape==='ETABS_GENERAL')note(v.id,'Sección General: se conservan las propiedades de ETABS. El visor muestra la barra por su eje.');
  if(!ones(v.modifiers,8))note(v.id,'Los modificadores de sección requieren revisión; la captura conserva los factores originales.');
  if(shape==='RHS')note(v.id,'El radio de esquina original está en la captura; el formato editable todavía no lo representa.');
 }
 const nodeIndex=new Map(m.nodes.map(node=>[node.id,node]));
 const sectionIndex=new Map(m.sections.map(section=>[section.id,section]));
 const materialIndex=new Map(m.materials.map(material=>[material.id,material]));
 const nullLines=s.frames.filter(f=>f.section==='None'&&f.orientation==='Null'&&f.curveType===0);
 const nullIds=new Set(nullLines.map(f=>f.id));
 const native=m.analysis.etabsImport;
 if(editableFrameAssignments)native.frameAssignments=[];
 native.materialMassDensities=s.materials.map(({id,gamma,massDensity})=>({id,weight:gamma,mass:massDensity})).filter(row=>Number.isFinite(row.weight)&&Number.isFinite(row.mass));
 if(nullLines.some(f=>(f.pointLoads?.length??0)!==(f.pointLoadCount??0)))note('Líneas nulas','Faltan filas de cargas puntuales. Vuelve a capturar desde ETABS.',true);
 if(nullLines.length)native.nullLines=nullLines.map(f=>({id:f.id,nodes:[id('N',f.start),id('N',f.end)],distributed:f.distributed,points:f.pointLoads??[],pointLoadCount:f.pointLoadCount}));
 for(const f of s.frames){
  if(nullIds.has(f.id))continue;
  if(f.curveType!==0){note(f.id,'Barra curva sin equivalencia.',true);continue}
  let type={Column:'column',Beam:'beam',Brace:'brace'}[f.orientation];if(!type){note(f.id,'Orientación de diseño sin clasificación compatible.',true);continue}
  const e={id:id('F',f.id),type,start:id('N',f.start),end:id('N',f.end),section:id('S',f.section),provenance:provenance('barra',f.id)};
  const r=f.releases;if(!r||!['i','j'].every(k=>Array.isArray(r[k])&&r[k].length===6&&r[k].every(v=>typeof v==='boolean')))throw Error('Liberaciones incompletas en '+f.id);
  if(r.i.slice(0,editableFrameAssignments?3:4).some(Boolean)||r.j.slice(0,editableFrameAssignments?3:4).some(Boolean)||!zeros(r.springI,6)||!zeros(r.springJ,6))note(f.id,'Liberaciones axiales/cortantes/torsionales o resortes parciales pendientes.');
  e.releases={i:{m2:r.i[4],m3:r.i[5]},j:{m2:r.j[4],m3:r.j[5]}};
  if(Array.isArray(f.modifiers)&&f.modifiers.length===8&&f.modifiers.slice(0,6).every(v=>Number.isFinite(v)&&v>0&&v<=1))e.modifiers={...Object.fromEntries(['area','shear2','shear3','torsion','i2','i3'].map((k,i)=>[k,f.modifiers[i]])),source};
  else note(f.id,'Modificadores por barra fuera del contrato; consultar captura.');
  if(!ones(f.modifiers?.slice(6),2))note(f.id,'Factores de masa/peso por barra pendientes.');
  const o=f.offsets;
  const section=sectionIndex.get(e.section);
  const placement=readInsertion(f,nodeIndex.get(e.start),nodeIndex.get(e.end),section,materialIndex.get(section?.material),source);
  if(placement){e.placement=placement;m.version='0.8';}
  if(editableFrameAssignments){
   if(!o)throw Error('Faltan asignaciones de extremos en '+f.id+'.');
   native.frameAssignments.push({
    id:e.id,autoSection:f.autoSection,
    endOffsets:{automatic:o.automatic,i:o.i,j:o.j,rigidZone:o.rigidZone},
    insertion:{cardinal:o.cardinal,mirror:o.mirror,stiffTransform:o.stiffTransform,offsetI:o.offset1,offsetJ:o.offset2,system:o.system},
    torsion:{i:r.i[3],j:r.j[3]}
   });
  }
  if(f.angle!==0||f.advancedAxes||!o||!editableFrameAssignments&&(f.autoSection||o.automatic||o.i!==0||o.j!==0||o.rigidZone!==0)){
   note(f.id,'Ejes, selección automática, desplazamientos longitudinales o zonas rígidas requieren revisión.');
  }
  if(o&&!placement&&!editableFrameAssignments&&(o.cardinal!==10||o.mirror||!zeros(o.offset1,3)||!zeros(o.offset2,3))){
   note(f.id,`El punto de inserción ETABS ${o.cardinal} requiere revisión: sistema ${o.system}, transformación de rigidez ${o.stiffTransform?'activa':'inactiva'}. Desplazamientos I [${o.offset1}] y J [${o.offset2}] m. El visor muestra la línea entre nodos.`);
  }
  m.elements.push(e);
 }
 const weights=s.patterns.filter(p=>p.selfWeightMultiplier!==0),weightCompatible=weights.length<=1&&weights.every(p=>p.selfWeightMultiplier===1);
 m.analysis.etabsImport.originalSelfWeightMultipliers=s.patterns.map(p=>({pattern:p.id,value:p.selfWeightMultiplier}));
 c.selfWeight=weightCompatible?(weights.length?'from_materials':'disabled'):'pending';
 if(!weightCompatible)note('Peso propio','ETABS tiene multiplicadores que este contrato no puede representar simultáneamente. Se dejan pendientes y se conservan sus valores en la captura.');
 for(const p of s.patterns){c.patterns.push({id:id('P',p.id),name:p.id,category:{Dead:'dead',SuperDead:'dead',Live:'live',Wind:'wind',Quake:'seismic'}[p.type]||'other',selfWeightMultiplier:weightCompatible?p.selfWeightMultiplier:0,source});if(p.autoSeismic&&p.autoSeismic!=='None'||p.autoWind&&p.autoWind!=='None')note(p.id,'Generación automática de viento/sismo sin convertir.');}
 let loadIndex=0;
 const addLoad=(type,target,pattern,direction,value)=>{if(value!==0)c.loads.push({id:'ET_L'+(++loadIndex),type,target,pattern:id('P',pattern),direction,value,includesSelfWeight:false,source})};
 for(const n of s.nodes.filter(n=>!auxiliary.includes(n.id)))for(const l of n.forces){if(l.system!=='Global'||l.step!==0||!Array.isArray(l.values)||l.values.length!==6||!l.values.every(Number.isFinite)){note(n.id,'Carga nodal en sistema o paso sin convertir.');continue}for(let i=0;i<3;i++)addLoad('nodal',id('N',n.id),l.pattern,'XYZ'[i],l.values[i]);if(l.values.slice(3).some(v=>v!==0))note(n.id,'Momentos nodales no convertidos.');}
 for(const f of s.frames.filter(f=>!nullIds.has(f.id)))for(const l of f.distributed){const direction={4:'X',5:'Y',6:'Z',10:'Z'}[l.direction];if(l.type!==1||l.system!=='Global'||!direction||!near(l.start,0)||!near(l.end,1)||!near(l.value1,l.value2)){note(f.id,'Carga distribuida no uniforme, parcial, local o momento sin convertir.');continue}addLoad('uniform',id('F',f.id),l.pattern,direction,l.value1*(l.direction===10?-1:1));}
 for(const v of s.cases){
  const compatible=v.type==='LinearStatic'&&v.terms.every(t=>t.type==='Load'&&s.patterns.some(p=>p.id===t.pattern)&&Number.isFinite(t.factor));
  const terms=compatible?additiveTerms(v.terms,'pattern','P'):[];
  if(!terms.length){note(v.id,'Caso '+v.type+' sin convertir o sin factores compatibles.');continue}
  c.cases.push({id:id('C',v.id),type:'linear_static',terms,source});
 }
 for(const v of s.combinations){
  const compatible=v.type===0&&v.terms.every(t=>t.type==='LoadCase'&&c.cases.some(a=>a.id===id('C',t.case))&&Number.isFinite(t.factor));
  const terms=compatible?additiveTerms(v.terms,'case','C'):[];
  if(!terms.length){note(v.id,'Combinación fuera del alcance aditivo, con casos sin convertir o sin factores resultantes.');continue}
  if(terms.length!==v.terms.length)note(v.id,'Se sumaron los factores de casos repetidos; las filas originales se conservan en la captura.');
  c.combinations.push({id:id('B',v.id),name:v.id,purpose:'other',terms,source});
 }
 if(s.links.length)note('Links',s.links.length+' elementos link sin equivalencia.',true);
 if(s.areas.length){
  const wallSections=new Set(s.floorSections.filter(section=>section.type==='Wall').map(section=>section.id));
  const walls=s.areas.filter(area=>area.orientation==='Wall'||wallSections.has(area.section));
  if(walls.length&&s.areas.every(a=>['Wall','Floor'].includes(a.orientation))&&s.floorSections.every(v=>['Wall','Slab','SolidSlab','Filled'].includes(v.type))){
   const definitions=new Set(s.floorSections.map(v=>v.id));
   if(s.areas.some(a=>a.nodes.length<3||new Set(a.nodes).size!==a.nodes.length||!definitions.has(a.section)||a.nodes.some(n=>!nodeIndex.has(id('N',n)))))note('Áreas de ETABS','Conectividad de área o sección incompleta.',true);
   else{
    native.areaSections=s.floorSections;
    native.areas=s.areas.map(a=>({...a,nodes:a.nodes.map(n=>id('N',n))}));
    note('Muros de ETABS',`Se conservaron ${walls.length} muros y ${s.areas.length-walls.length} áreas de piso con sus propiedades y etiquetas originales.`);
   }
  }else{
  const floor={version:'0.1',sections:[],panels:[],diaphragms:[],source};m.floorSystem=floor;
  if(walls.length)note('Muros de ETABS','Faltan clasificaciones o definiciones completas de las áreas del modelo.',true);
  for(const v of s.floorSections){
   if(wallSections.has(v.id))continue;
   const type={Filled:{Membrane:'filled_deck'},SolidSlab:{Membrane:'solid_one_way'},Slab:{ShellThin:'solid_two_way'}}[v.type]?.[v.shell];
   if(!type){note(v.id,'Sección de área sin equivalencia en Nexo.',true);continue}
   floor.sections.push({id:id('L',v.id),name:v.id,type,material:id('M',v.material),...(type==='filled_deck'?{deckMaterial:id('M',v.deckMaterial)}:{}),parameters:{...v.parameters},source});
   if(!ones(v.modifiers,10))note(v.id,'Modificadores de sección de área pendientes.');
  }
  const floorDiaphragms=new Map(s.diaphragms.map(d=>[d.id,{rigid:d.rigid,levels:[]}]));
  for(const a of s.areas){
   if(a.orientation==='Wall'||wallSections.has(a.section))continue;
   const points=a.nodes.map(name=>nodeIndex.get(id('N',name)));if(points.length!==4||points.some(p=>!p)){note(a.id,'Área sin cuatro vértices compatibles.',true);continue}
   const minX=Math.min(...points.map(p=>p.x)),minY=Math.min(...points.map(p=>p.y)),maxX=Math.max(...points.map(p=>p.x)),maxY=Math.max(...points.map(p=>p.y));
   const corners=[[minX,minY],[maxX,minY],[maxX,maxY],[minX,maxY]].map(([x,y])=>points.find(p=>near(p.x,x)&&near(p.y,y)));
   if(corners.some(p=>!p)||new Set(corners.map(p=>p.id)).size!==4||points.some(p=>!near(p.z,points[0].z))){note(a.id,'Área no rectangular horizontal alineada con X/Y.',true);continue}
   const angle=((a.angle%180)+180)%180,axis=near(angle,0)?'X':near(angle,90)?'Y':null;if(!axis||a.advancedAxes){note(a.id,'Ejes de deck sin equivalencia X/Y.',true);continue}
   let diaphragm=null;
   if(a.diaphragm&&a.diaphragm!=='None'){
    const definition=floorDiaphragms.get(a.diaphragm);
    if(!definition){note(a.id,'No se encontró la definición del diafragma '+a.diaphragm+'.',true);continue}
    const z=corners[0].z;
    let group=definition.levels.find(level=>near(level.z,z));
    if(!group){
     const groupId=definition.levels.length?id('D'+(definition.levels.length+1),a.diaphragm):id('D',a.diaphragm);
     group={id:groupId,z,rigid:definition.rigid,source};
     definition.levels.push(group);floor.diaphragms.push(group);
    }
    diaphragm=group.id;
   }
   const p={id:id('A',a.id),nodes:corners.map(n=>n.id),section:id('L',a.section),spanAxis:axis,diaphragm,loads:[],source};
   for(const l of a.loads){if(l.system!=='Global'||![6,10].includes(l.direction)){note(a.id,'Presión de área no global Z sin convertir.');continue}const value=l.value*(l.direction===10?-1:1),existing=p.loads.find(v=>v.pattern===id('P',l.pattern));if(existing)existing.value+=value;else if(value!==0)p.loads.push({pattern:id('P',l.pattern),value,source});}p.loads=p.loads.filter(l=>l.value!==0);floor.panels.push(p);
   if(!ones(a.modifiers,10))note(a.id,'Modificadores de área pendientes.');
  }
  }
 }
 m.levels=[...new Set(m.nodes.map(n=>n.z))].sort((a,b)=>a-b).map((z,i)=>({id:'Z'+i,name:i===0?'Cota base importada':'Cota importada '+i,z}));
 const diaphragmGroups=new Map();
 const diaphragmTypes=new Map(s.diaphragms.map(d=>[d.id,d.rigid]));
 for(const node of s.nodes){
  if(node.diaphragmOption!=='DefinedDiaphragm'||!node.diaphragm)continue;
  const key=JSON.stringify([node.diaphragm,node.z]);
  if(!diaphragmGroups.has(key))diaphragmGroups.set(key,{id:node.diaphragm,z:node.z,rigid:diaphragmTypes.get(node.diaphragm)??null,points:[]});
  diaphragmGroups.get(key).points.push(node.id);
 }
 if(diaphragmGroups.size){
  m.analysis.etabsImport.nodalDiaphragms=[...diaphragmGroups.values()];
  note('Diafragmas en nodos',`La captura conserva ${diaphragmGroups.size} asignaciones agrupadas por diafragma y cota. Se requiere comprobar su equivalencia antes del reenvío para cálculo.`);
 }
 if(nullLines.length)note('Líneas nulas',`ETABS tiene ${nullLines.length} líneas nulas, ${nullLines.filter(f=>f.distributed.length||f.pointLoadCount).length} con asignaciones de carga. No se convierten en barras de rigidez supuesta.`);
 note('Niveles y ejes','Las cotas se reconstruyen de las coordenadas; nombres de pisos y ejes de ETABS no se convierten. Normativa, ubicación y suelo quedan pendientes.');
 let valid=!issues.some(i=>i.severity==='blocking');if(valid)try{M.assertModel(m)}catch(e){note('Contrato Nexo',e.message,true);valid=false}
 const review={status:valid?'draft_available':'incompatible',snapshotHash:hash,issues,auxiliaryPoints:auxiliary,counts:{sourcePoints:s.nodes.length,nodes:m.nodes.length,bars:m.elements.length,panels:m.floorSystem?.panels.length||native.areas?.filter(a=>a.orientation==='Floor').length||0,walls:native.areas?.filter(a=>a.orientation==='Wall').length||0,nullLines:nullLines.length,materials:m.materials.length,sections:m.sections.length,patterns:c.patterns.length,loads:c.loads.length,cases:c.cases.length,combinations:c.combinations.length},designReady:false};
 m.analysis.etabsImport.issues=issues;
 return {model:valid?m:null,review};
}
module.exports={createImport};
