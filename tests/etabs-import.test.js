'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{snapshot}=require('./reference/etabs-import'),{createImport}=require('../connectors/etabs/import-model'),M=require('../model'),S=require('../session'),{createStaticPlan}=require('../connectors/etabs/static-plan'),{createPlan}=require('../connectors/etabs/plan');
test('importación: conserva unidades normalizadas, identidad por entidad, signos, factores y origen sin modificar captura',()=>{
 const raw=snapshot(),before=JSON.stringify(raw),r=createImport(raw),m=r.model;assert(m);assert.equal(JSON.stringify(raw),before);M.assertModel(m);assert.equal(m.materials[0].E,200000);assert.equal(m.materials[0].fy,345);assert.equal(m.nodes[0].support,'fixed');assert.equal(m.elements[0].start,'N:1');assert.equal(m.elements[0].id,'F:1');assert.equal(m.loadSetup.loads.find(l=>l.type==='uniform').value,-3);assert.deepEqual(m.loadSetup.loads.filter(l=>l.type==='nodal').map(l=>[l.direction,l.value]),[['X',2],['Z',-10]]);assert.equal(m.loadSetup.selfWeight,'from_materials');assert.equal(m.loadSetup.patterns[0].selfWeightMultiplier,1);assert.equal(m.loadSetup.combinations[0].terms[1].factor,1);assert.equal(m.metadata.resultsValid,false);
});
test('importación: conserva bloqueos al guardar, recuperar, editar, deshacer y cambiar propósito',()=>{
 const m=createImport(snapshot()).model,session=new S.Session(M.demo());session.change('importar',draft=>{for(const k of Object.keys(draft))delete draft[k];Object.assign(draft,m)});assert.throws(()=>createPlan(session.current),/borrador/);assert.throws(()=>createStaticPlan(session.current),/borrador/);session.undo();assert.equal(session.current.project.purpose,'demonstration');session.redo();session.change('propósito',m=>m.project.purpose='demonstration');assert.throws(()=>createStaticPlan(session.current),/borrador/);const storage={setItem(k,v){this.value=v},getItem(){return this.value}};S.persist(storage,session.current,true);assert.equal(S.recover(storage).model.analysis.etabsImport.status,'review_required');
});
test('importación: deck recupera hormigón, chapa, presión y dirección; ordena vértices y separa centro inocuo',()=>{
 const raw=snapshot({deck:true}),r=createImport(raw),m=r.model;assert(m);assert.equal(m.nodes.length,5);assert.deepEqual(r.review.auxiliaryPoints,['CM']);const p=m.floorSystem.panels[0];assert.equal(p.id,'A:1');assert.deepEqual(p.nodes,['N:2','N:3','N:4','N:5']);assert.equal(p.spanAxis,'Y');assert.equal(p.loads[0].value,-2);assert.equal(m.floorSystem.sections[0].deckMaterial,'M:Steel');assert.equal(m.materials[1].fc,28);assert.equal(m.floorSystem.sections[0].parameters.studFu,450);M.assertModel(m);
});
test('importación: nunca separa un punto especial que tenga cargas, masa, apoyo, resorte o conectividad',()=>{
 for(const alter of [n=>n.mass[0]=1,n=>{n.spring=[1,0,0,0,0,0];n.springMatrix=Array(21).fill(0);n.springMatrix[0]=1;},n=>n.restraint.fill(true),n=>n.connectivity=1,n=>n.forces=[{pattern:'Q',system:'Global',step:0,values:[0,0,-1,0,0,0]}],n=>n.x=40]){const raw=snapshot({deck:true});alter(raw.nodes.at(-1));const r=createImport(raw);assert(!r.review.auxiliaryPoints.includes('CM'));assert(r.model?.nodes.some(n=>n.id==='N:CM'));}
});
test('importación: apoyos parciales, curvas, secciones desconocidas/asimétricas y áreas no compatibles impiden aplicar',()=>{
 for(const alter of [s=>{s.nodes[0].restraint=[true,false,false,false,false,false];s.nodes[0].axes=[30,0,0];},s=>s.frames[0].curveType=1,s=>s.sections[0].type='Circle',s=>s.sections[0].bottomWidth=.2,s=>s.floorSections[0].type='Slab',s=>s.areas[0].angle=30,s=>s.links.push('LINK1')]){const raw=snapshot({deck:true});alter(raw);const r=createImport(raw);assert.equal(r.model,null);assert.equal(r.review.status,'incompatible');assert(r.review.issues.some(i=>i.severity==='blocking'));}
});

test('importación: conserva un resorte independiente y rechaza términos acoplados',()=>{
 const raw=snapshot(),node=raw.nodes[0];
 node.restraint=[false,true,true,true,true,true];node.spring=[2000,0,0,0,0,0];
 node.springMatrix=Array(21).fill(0);node.springMatrix[0]=2000;
 const imported=createImport(raw);
 assert.deepEqual(imported.model.nodes[0].springs,node.spring);
 assert.equal(imported.model.nodes[0].support,'custom');
 node.springMatrix[1]=100;
 assert.equal(createImport(raw).review.status,'incompatible');
});
test('importación: no oculta multiplicadores de peso propio incompatibles ni convierte dinámica o combinaciones anidadas',()=>{
 const raw=snapshot();raw.patterns[1].selfWeightMultiplier=.5;raw.cases.push({id:'Modal',type:'Modal',terms:[]});raw.combinations.push({id:'Nested',type:0,terms:[{type:'LoadCombo',case:'S',factor:1}]});const r=createImport(raw);assert(r.model);assert.equal(r.model.loadSetup.selfWeight,'pending');assert(r.model.loadSetup.patterns.every(p=>p.selfWeightMultiplier===0));assert.equal(raw.patterns[1].selfWeightMultiplier,.5);assert(!r.model.loadSetup.cases.some(c=>c.id==='C:Modal'));assert(!r.model.loadSetup.combinations.some(c=>c.id==='B:Nested'));assert(r.review.issues.some(i=>i.entity==='Peso propio'));assert(r.review.issues.some(i=>i.entity==='Modal'));assert(r.review.issues.some(i=>i.entity==='Nested'));
});
test('importación: casos con aceleración, momentos, cargas parciales/locales y ejes modificados quedan identificados',()=>{
 const raw=snapshot();raw.nodes[2].forces[0].values[3]=5;raw.frames[1].distributed[0].start=.2;raw.frames[0].angle=20;raw.cases[0].terms[0].type='Accel';const r=createImport(raw);assert(r.model);assert(!r.model.loadSetup.cases.some(c=>c.id==='C:G'));assert(!r.model.loadSetup.loads.some(l=>l.type==='uniform'));assert(r.review.issues.some(i=>/Momentos nodales/.test(i.message)));assert(r.review.issues.some(i=>/Carga distribuida/.test(i.message)));assert(r.review.issues.some(i=>/Ejes/.test(i.message)));
});
test('importación: captura incompleta, unidad errónea, duplicados y restauración no confirmada se rechazan',()=>{
 for(const alter of [s=>delete s.nodes,s=>s.units='kip_ft_F',s=>s.source.unitsRestored=false,s=>s.frames.push(structuredClone(s.frames[0])),s=>s.source.fileVersion='24']){const raw=snapshot();alter(raw);assert.throws(()=>createImport(raw));}
});
test('importación: una barra sin sección o con sección ilegible conserva diagnóstico y bloquea el borrador',()=>{
 for(const [type,expected] of [['None',/sin sección asignada/],['Unresolved',/código 1/]]){
  const raw=snapshot();raw.sections[0]={id:'I300',type,apiCode:1};
  const {model,review}=createImport(raw);
  assert.equal(model,null);
  assert(review.issues.some(issue=>issue.entity==='I300'&&issue.severity==='blocking'&&expected.test(issue.message)));
 }
});
test('importación: conserva diafragmas asignados a nodos por cota aunque no existan paños',()=>{
 const raw=snapshot();
 raw.diaphragms.push({id:'D1',rigid:false});
 for(const node of raw.nodes)Object.assign(node,{diaphragm:'D1',diaphragmOption:'DefinedDiaphragm'});
 const {model,review}=createImport(raw);
 assert.deepEqual(model.analysis.etabsImport.nodalDiaphragms,[
  {id:'D1',z:0,rigid:false,points:['1']},
  {id:'D1',z:3,rigid:false,points:['2','3']}
 ]);
 assert.equal(model.floorSystem,undefined);
 assert(review.issues.some(issue=>issue.entity==='Diafragmas en nodos'));
});
test('importación: separa por cota el diafragma semirrígido que ETABS reutiliza en varios pisos',()=>{
 const raw=snapshot({deck:true});
 const original=raw.areas[0];
 raw.diaphragms[0].rigid=false;
 const ids=original.nodes.map(name=>{
  const node=raw.nodes.find(row=>row.id===name);
  const id=name+'-upper';
  raw.nodes.push({...structuredClone(node),id,z:node.z+3});
  return id;
 });
 raw.areas.push({...structuredClone(original),id:'upper',nodes:ids});
 const {model}=createImport(raw);
 assert(model);
 const {panels,diaphragms}=model.floorSystem;
 assert.equal(diaphragms.length,2);
 assert.notEqual(panels[0].diaphragm,panels[1].diaphragm);
 assert.equal(diaphragms[1].z-diaphragms[0].z,3);
 assert(diaphragms.every(row=>!row.rigid));
});
test('importación: conserva muros y líneas auxiliares sin convertirlos en losas o barras resistentes',()=>{
 const raw=snapshot({deck:true});
 raw.areas[0].orientation='Wall';
 raw.areas[0].pier='P1';
 raw.floorSections[0].type='Wall';
 raw.sections.push({id:'None',type:'None'});
 raw.frames.push({...structuredClone(raw.frames[1]),id:'99',orientation:'Null',section:'None',pointLoadCount:1,
  pointLoads:[{pattern:'Q',direction:10,relativeDistance:.25,distance:1,value:3}]});
 const {model,review}=createImport(raw);
 assert(model);
 assert.equal(model.floorSystem,undefined);
 assert.equal(review.counts.panels,0);
 assert.equal(review.counts.walls,1);
 assert.equal(review.counts.nullLines,1);
 assert.equal(model.analysis.etabsImport.areas[0].pier,'P1');
 assert.equal(model.analysis.etabsImport.nullLines[0].points[0].value,3);
 assert(!model.elements.some(e=>e.id==='F:99'));
});
test('importación: detecta enrase superior aunque los desplazamientos I/J sean cero',()=>{
 const raw=snapshot();
 raw.frames[0].offsets.cardinal=8;
 const result=createImport(raw);
 assert(result.model);
 assert(result.review.issues.some(i=>i.entity===raw.frames[0].id&&/punto de inserción/.test(i.message)));
 assert.throws(()=>createStaticPlan(result.model),/borrador/);
});
test('importación: recupera el enrase vertical global comprobado y conserva el bloqueo de recálculo',()=>{
 const raw=snapshot(),frame=raw.frames[1];
 Object.assign(raw.sections[0],{type:'Rectangular',depth:.3,width:.2});
 frame.orientation='Beam';
 Object.assign(frame.offsets,{cardinal:8,system:'Global',stiffTransform:true,offset1:[0,0,.1],offset2:[0,0,.1]});
 const result=createImport(raw);
 assert.equal(result.model.version,'0.8');
 assert.deepEqual(result.model.elements[1].placement.offsetI,[.1,0]);
 assert.equal(result.model.elements[1].placement.point,'top');
 assert.throws(()=>createStaticPlan(result.model),/borrador/);
 frame.offsets.stiffTransform=false;
 const unsupported=createImport(raw);
 assert.equal(unsupported.model.elements[1].placement,undefined);
 assert(unsupported.review.issues.some(issue=>issue.entity===frame.id&&/punto de inserción/.test(issue.message)));
});
test('importación: representa tubo uniforme y rectángulo de hormigón sin inventar dimensiones o resistencia',()=>{
 for(const type of ['Box','Rectangular']){const raw=snapshot();Object.assign(raw.sections[0],{type,depth:.4,width:.3,flangeThickness:.006,webThickness:.006});if(type==='Rectangular'){Object.assign(raw.materials[0],{type:'Concrete',E:24000,fy:0,fc:28,gamma:24});}const r=createImport(raw);assert(r.model);assert.equal(r.model.sections[0].shape,type==='Box'?'RHS':'RECT');assert.equal(r.model.sections[0].depth,.4);assert.equal(r.model.sections[0].width,.3);if(type==='Box')assert.equal(r.model.sections[0].thickness,.006);else assert.equal(r.model.materials[0].fc,28);}
});

test('importación: una T conserva el ala, el alma variable y la orientación',()=>{
 const raw=snapshot();
 Object.assign(raw.materials[0],{type:'Concrete',E:24000,fc:28});
 Object.assign(raw.sections[0],{type:'ConcreteTee',depth:.2,width:.4,flangeThickness:.05,webWidthAtFlange:.12,webWidthAtTip:.10,mirrorAbout3:true});
 const model=createImport(raw).model;
 assert(model);
 const {shape,depth,width,flangeThickness,webWidthAtFlange,webWidthAtTip,mirrorAbout3}=model.sections[0];
 assert.deepEqual([shape,depth,width,flangeThickness,webWidthAtFlange,webWidthAtTip,mirrorAbout3],['CONCRETE_T',.2,.4,.05,.12,.10,true]);
 assert.throws(()=>createStaticPlan(model),/borrador/);
});

test('importación: paño sin diafragma ni vigas de borde queda como borrador y suma factores repetidos',()=>{
 const raw=snapshot({deck:true});
 const area=raw.areas[0];area.diaphragm='None';raw.diaphragms=[];
 raw.frames=raw.frames.slice(0,2);
 const combination=raw.combinations[0],term=combination.terms[0];
 combination.terms=[term,{...term,factor:1.7}];
 const {model,review}=createImport(raw);
 assert(model);
 assert.equal(model.floorSystem.panels[0].diaphragm,null);
 assert.deepEqual(model.floorSystem.diaphragms,[]);
 assert.deepEqual(model.loadSetup.combinations[0].terms,[{case:`C:${term.case}`,factor:term.factor+1.7}]);
 assert(review.issues.some(issue=>/casos repetidos/.test(issue.message)));
 assert.throws(()=>createStaticPlan(model),/borrador/);
});

test('importación: conserva propiedades de Section Designer y General sin fabricar un contorno ni resistencia',()=>{
 const properties=Object.fromEntries(['area','as2','as3','torsion','i22','i33','s22','s33','z22','z33','r22','r33'].map(k=>[k,1]));
 for(const [type,shape] of [['SD','ETABS_SD'],['General','ETABS_GENERAL']]){
  const raw=snapshot();
  Object.assign(raw.materials[0],{type:'NoDesign',poisson:0,thermal:0,gamma:0,massDensity:0});
  Object.assign(raw.sections[0],{type,properties,designer:{designType:3,shapes:[{name:'1',type:201}]}});
  const {model}=createImport(raw);
  assert(model);
  assert.equal(model.materials[0].type,'etabs_no_design');
  assert.equal(model.materials[0].fc,undefined);
  assert.equal(model.sections[0].shape,shape);
  assert.deepEqual(model.sections[0].etabsProperties,properties);
  if(type==='SD')assert.equal(model.sections[0].depth,null);
  assert.throws(()=>createStaticPlan(model),/borrador/);
 }
});

test('Catálogo · retorno de los siete tipos y resistencias declaradas',()=>{
 const types={ROUND:'Circle',CHS:'Pipe',U:'Channel',L:'Angle',C:'Cold_C',Z:'Cold_Z',BUILT_I:'I'};
 const sections=[...require('../bar-properties').commercial,{shape:'BUILT_I',depth:.4,width:.2,webThickness:.008,flangeThickness:.012,bottomWidth:.18,bottomThickness:.014}];
 for(const s of sections){
  const raw=snapshot();
  Object.assign(raw.materials[0],{fy:248,fu:400,poisson:.28,thermal:11.5e-6});
  Object.assign(raw.sections[0],{type:types[s.shape],depth:s.depth,width:s.width,
   flangeThickness:s.flangeThickness,webThickness:s.webThickness??s.thickness,
   bottomWidth:s.bottomWidth,bottomThickness:s.bottomThickness,nexoBuilt:s.shape==='BUILT_I',
   mirrored:false,cornerRadius:s.radius??0,lip:s.lip,lipAngle:90});
  const {model:m}=createImport(raw);
  assert(m,s.shape);
  const section=m.sections[0];
  assert.equal(section.shape,s.shape);
  for(const k of M.profileFields[s.shape])assert.equal(section[k],s[k]);
  assert.equal(m.materials[0].fu,400);
  assert.equal(m.materials[0].poisson,.28);
  assert.equal(m.metadata.resultsValid,false);
 }
});
test('Catálogo · bloquear perfiles con orientación o pliegue sin equivalencia',()=>{
 for(const data of [{type:'Angle',mirrored:false,cornerRadius:.01},{type:'Channel',mirrored:null},
  {type:'Cold_Z',lipAngle:45,mirrored:false},{type:'Cold_C',mirrored:true}]){
  const raw=snapshot();
  Object.assign(raw.sections[0],{cornerRadius:.01,lip:.03,...data});
  assert.equal(createImport(raw).model,null);
 }
});
