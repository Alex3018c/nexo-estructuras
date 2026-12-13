'use strict';
const crypto=require('node:crypto');
const M=require('../../model');
const {createImport}=require('./import-model');
const sha=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const unquote=token=>token?.replace(/^"|"$/g,'');
const labelKey=(label,story)=>JSON.stringify([label,story]);
const fixtureId=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const numeric=value=>{if(!Number.isFinite(value))throw Error('Coordenada de reconstrucción inválida.');return String(value)};
const lengthFactor={IN:.0254,FT:.3048,M:1,MM:.001,CM:.01};

// El texto de intercambio se transforma en registros. Se excluyen historial y metadatos del proyecto.
function parseExchange(text){
 const tables=[];let table,terminated=false;
 for(const raw of text.split(/\r?\n/)){
  const line=raw.trim();
  if(!line||line.startsWith('$ File '))continue;
  if(line==='$ END OF MODEL FILE'){terminated=true;break}
  if(line.startsWith('$ ')){
   table={name:line.slice(2).trim(),records:[]};
   if(!['LOG','PROJECT INFORMATION'].includes(table.name))tables.push(table);
   continue;
  }
  if(!table)throw Error('Registro ETABS sin sección.');
  if(['LOG','PROJECT INFORMATION'].includes(table.name))continue;
  const tokens=line.match(/"[^"]*"|[^\s"]+/g);
  if(!tokens||tokens.join('')!==line.replace(/"[^"]*"|\s+/g,s=>s.startsWith('"')?s:''))throw Error('Registro ETABS con comillas incompletas.');
  table.records.push({tokens,raw});
 }
 if(!terminated||!tables.some(t=>t.name==='POINT COORDINATES'))throw Error('Intercambio ETABS incompleto.');
 return tables;
}

// Las coordenadas X/Y son las entradas editables habilitadas para estos ensayos.
// El resto permanece sellado hasta implementar y validar su ida y vuelta.
function fixedInputs(model){
 const {nodes,elements,sections,materials,levels,grids,floorSystem,loadSetup,analysis,loads,loadPatterns,combinations}=model;
 const auxiliary=new Set(analysis.etabsRebuild.labels.nodes.filter(row=>row.generated).map(row=>row.modelId));
 const assignments=analysis.etabsImport?.frameAssignments;
 const checkedAnalysis=assignments?{...analysis,etabsImport:{...analysis.etabsImport,frameAssignments:assignments.map(row=>row.id)}}:analysis;
 return {nodes:nodes.map(({x,y,...node})=>auxiliary.has(node.id)?{...node,x,y}:node),elements,sections,materials,levels,grids,floorSystem,loadSetup,
  analysis:checkedAnalysis,loads,loadPatterns,combinations};
}

function prepareRebuildProject(snapshot,labels,text,referenceId,options){
 if(!fixtureId.test(referenceId))throw Error('Referencia local inválida.');
 const converted=createImport(snapshot,options);
 if(!converted.model)throw Error('La captura todavía no produce un modelo editable.');
 const model=converted.model;
 const byId=new Map(model.nodes.map(node=>[node.id,node]));
 const tables=parseExchange(text);
 const pointLabels=new Set(tables.find(t=>t.name==='POINT COORDINATES').records.map(({tokens})=>unquote(tokens[1])));
 const rawNodes=new Map(snapshot.nodes.map(node=>['N:'+node.id,node]));
 const tied=new Set();
 const nodeLabels=labels.nodes.map(row=>{
  let modelId='N:'+row.id;
  if(!byId.has(modelId)){
   const matches=model.nodes.filter(node=>row.coordinates?.every((value,i)=>Math.abs(value-node[['x','y','z'][i]])<=1e-8));
   if(matches.length!==1)throw Error('Punto sin correspondencia inequívoca: '+row.label+'.');
   modelId=matches[0].id;
  }
  if(tied.has(modelId))throw Error('Etiqueta ETABS duplicada para '+modelId+'.');
  tied.add(modelId);
  if(pointLabels.has(row.label))return {...row,modelId};
  const raw=rawNodes.get(modelId);
  if(!raw?.special||raw.connectivity!==0||raw.diaphragmOption!=='DefinedDiaphragm')throw Error('Falta un punto de modelo en el intercambio: '+row.label+'.');
  return {...row,modelId,generated:true};
 });
 if(tied.size!==model.nodes.length)throw Error('Faltan etiquetas para los nodos del proyecto.');
 model.analysis.etabsRebuild={version:1,referenceId,labels:{...labels,nodes:nodeLabels},tables,
  ...(options?.editableFrameAssignments?{kind:'semirigid'}:{})};
 const seal=sha(fixedInputs(model));
 compileExchange(model,seal);
 return {model,seal};
}

function compileExchange(model,seal){
 M.assertModel(model);
 const rebuild=model.analysis.etabsRebuild;
 if(model.project.purpose!=='imported_draft'||!rebuild||rebuild.version!==1||!fixtureId.test(rebuild.referenceId)||sha(fixedInputs(model))!==seal)throw Error('Se modificó una asignación que aún no admite reconstrucción.');
 const units=rebuild.tables.find(t=>t.name==='CONTROLS')?.records.find(row=>row.tokens[0]==='UNITS')?.tokens;
 const factor=lengthFactor[unquote(units?.[2])];
 if(!factor)throw Error('Unidad de longitud ETABS incompatible.');
 const nodes=new Map(model.nodes.map(node=>[node.id,node]));
 const byLabel=new Map();
 for(const {modelId,label,generated} of rebuild.labels.nodes){
  if(generated)continue;
  const node=nodes.get(modelId);
  if(!node)throw Error('No se encontró el nodo ETABS '+label+'.');
  const xy=[node.x,node.y],existing=byLabel.get(label);
  if(existing&&xy.some((value,i)=>Math.abs(value-existing[i])>1e-8))throw Error('El punto '+label+' comparte X/Y entre pisos en ETABS. Edita sus instancias de forma consistente.');
  if(!existing)byLabel.set(label,xy);
 }
 const used=new Set();
 const lines=rebuild.tables.flatMap(table=>[
  '$ '+table.name,
  ...table.records.map(({tokens:row,raw})=>{
   if(table.name!=='POINT COORDINATES'||row[0]!=='POINT')return raw;
   const label=unquote(row[1]),xy=byLabel.get(label);
   if(!xy)return raw; // punto de plantilla sin objeto de análisis
   used.add(label);
   return raw.replace(/^(\s*POINT\s+"[^"]+"\s+)\S+(\s+)\S+/,(_all,prefix,gap)=>prefix+numeric(xy[0]/factor)+gap+numeric(xy[1]/factor));
  }),
  ''
 ]);
 if(used.size!==byLabel.size)throw Error('El intercambio tiene nodos sin correspondencia editable.');
 return ['$ File modelo.e2k saved by Nexo',' ',...lines,
  '$ PROJECT INFORMATION','',
  '$ LOG','  STARTCOMMENTS  ','','  ENDCOMMENTS  ','',
  '  END','$ END OF MODEL FILE',''].join('\r\n');
}

function compileRebuildSettings(model){
 const tables=model.analysis.etabsRebuild.tables;
 const rows=name=>tables.find(t=>t.name===name)?.records.map(row=>row.tokens)||[];
 const massSources=rows('MASS SOURCE').filter(row=>row[0]==='MASSSOURCE').map(row=>unquote(row[1]));
 const pointDiaphragms=rows('POINT ASSIGNS').filter(row=>row[0]==='POINTASSIGN'&&row.includes('DIAPH')).map(row=>({
  label:unquote(row[1]),story:unquote(row[2]),diaphragm:unquote(row[row.indexOf('DIAPH')+1])
 }));
 const densities=model.analysis.etabsImport?.materialMassDensities||[];
 const byMaterial=new Map(densities.map(density=>['M:'+density.id,density]));
 const frameSections=model.sections.filter(section=>byMaterial.has(section.material)).map(section=>({name:section.id.slice(2),...byMaterial.get(section.material)}));
 const areaSections=(model.analysis.etabsImport?.areaSections||[]).filter(section=>byMaterial.has('M:'+section.material)).map(section=>({name:section.id,type:section.type,...byMaterial.get('M:'+section.material)}));
 const frameAssignments=model.analysis.etabsImport?.frameAssignments;
 if(!frameAssignments)return {massSources,pointDiaphragms,frameSections,areaSections};
 const labels=new Map(model.analysis.etabsRebuild.labels.frames.map(row=>['F:'+row.id,row]));
 const elements=new Map(model.elements.map(e=>[e.id,e]));
 const settings=frameAssignments.map(row=>{
  const native=labels.get(row.id),element=elements.get(row.id);
  if(!native)throw Error('Falta la etiqueta ETABS de '+row.id+'.');
  return {...row,label:native.label,story:native.story,section:element.section.slice(2)};
 });
 return {massSources,pointDiaphragms,frameSections,areaSections,frameAssignments:settings};
}

function compileSteelRebuild(model,reference,seal){
 M.assertModel(model);
 const original=new Map(reference.elements.map(e=>[e.id,e]));
 const sections=new Map(model.sections.map(s=>[s.id,s]));
 const steel=new Set(model.materials.filter(m=>m.type==='steel').map(m=>m.id));
 const overrides=new Set();
 const elements=model.elements.map(e=>{
  const previous=original.get(e.id);
  if(!previous)throw Error('El ensayo de resistencia requiere las barras originales.');
  if(e.section!==previous.section){
   if(!steel.has(sections.get(e.section)?.material))throw Error('Selecciona una sección de acero existente.');
   overrides.add(e.id);
  }
  return {...e,section:previous.section,provenance:previous.provenance};
 });
 const exchange=compileExchange({...model,elements},seal);
 const assignments=compileRebuildSettings(model).frameAssignments.map(row=>overrides.has(row.id)?{...row,autoSection:''}:row);
 return {exchange,assignments};
}

module.exports={prepareRebuildProject,compileExchange,compileRebuildSettings,compileSteelRebuild,labelKey,sha};
