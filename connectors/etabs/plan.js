/** Plan geométrico verificable. No calcula ni convierte parámetros de diseño no definidos. */
'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),M=require('../../model'),S=require('../../session');
function createPlan(input){
  if(input?.reviewInputs!==undefined){input={...input};delete input.reviewInputs}
  const model=S.migrate(input);M.assertModel(model);if(model.elements.some(e=>e.placement))throw Error('Disposición excéntrica o giro pendiente de validación en ETABS. No se transferirá como barra centrada.');
  if(model.analysis.etabsImport)throw new Error('El modelo importado de ETABS es un borrador con equivalencias pendientes; su reenvío y cálculo están bloqueados.');
  if(model.nodes.some(n=>n.support==='custom'))throw Error('Los apoyos personalizados requieren transferencia estática lineal.');
  if(model.project.purpose!=='demonstration')throw new Error('Este conector experimental solo admite ejemplos marcados como demonstration.');
  if(model.floorSystem)throw new Error('Las losas requieren el modo estático; no se omitirán sus datos.');
  if(model.loadSetup)throw new Error('La configuración de cargas todavía no se transfiere a ETABS. No se omitirá silenciosamente.');
  if(model.loads.length||model.combinations.length)throw new Error('La prueba geométrica no transfiere cargas ni combinaciones.');
  if(model.nodes.length>500)throw new Error('Límite de prueba: 500 nodos.');
  // Evitar que el motor fusione silenciosamente puntos distintos.
  for(let i=0;i<model.nodes.length;i++)for(let j=0;j<i;j++)if(Math.hypot(model.nodes[i].x-model.nodes[j].x,model.nodes[i].y-model.nodes[j].y,model.nodes[i].z-model.nodes[j].z)<1e-7)throw new Error('Hay nodos coincidentes o demasiado próximos para esta prueba.');
  const z=[...new Set(model.nodes.map(n=>n.z))].sort((a,b)=>a-b);
  if(z.length<2)throw new Error('La prueba ETABS requiere al menos dos cotas.');
  const pairs=new Set();for(const e of model.elements){const pair=[e.start,e.end].sort().join('|');if(pairs.has(pair))throw new Error('Hay elementos duplicados entre los mismos nodos.');pairs.add(pair)}
  for(const s of model.sections)if(s.shape==='RHS'&&2*s.thickness>=Math.min(s.depth,s.width)/2)throw new Error('El radio ilustrativo 2t no cabe en la sección tubular. Define otra sección para esta prueba.');
  return {format:'nexo-etabs-geometry-plan',version:'0.1',sourceHash:crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex'),sourceRevision:model.metadata.revision,project:model.project.name,
    units:'kN_m_C',designReady:false,
    warnings:['SOLO GEOMETRÍA: no ejecutar análisis ni diseño con este modelo de prueba.','Fy y Fu se transfieren juntos solo si están declarados. Si falta Fu, ETABS conserva resistencias predeterminadas. La resistencia del hormigón, densidad de diseño, cargas, masas, diafragmas, liberaciones y normativa no se transfieren en esta etapa.','Sin datos explícitos se adoptan ν de 0,30 para acero y 0,20 para hormigón y dilatación de 12 µ/°C; peso y masa se fijan en cero.','En RHS se adopta radio exterior ilustrativo de dos espesores. No es una propiedad certificada de catálogo.','No se valida orientación de ejes locales, modificadores ni mallado.'],
    stories:{base:z[0],levels:z.slice(1).map((elevation,i)=>({name:'NX_Nivel_'+(i+1),elevation,height:elevation-z[i]}))},
    materials:model.materials.map(m=>({id:m.id,type:m.type,E:m.E*1000,poisson:m.poisson??(m.type==='steel'?.3:.2),thermal:m.thermal??0.000012,weight:0,...(m.type==='steel'&&m.fu!==undefined?{fy:m.fy*1000,fu:m.fu*1000}:{})})),
    sections:model.sections.map(s=>({id:s.id,material:s.material,shape:s.shape,...(["ROUND","CHS","U","L","C","Z","BUILT_I"].includes(s.shape)?{expectedArea:require('./section-area').sectionArea(s)}:{}),depth:s.depth,width:s.width,webThickness:s.webThickness,flangeThickness:s.flangeThickness,thickness:s.thickness,...Object.fromEntries(['radius','lip','bottomWidth','bottomThickness'].filter(k=>s[k]!==undefined).map(k=>[k,s[k]])),...(s.shape==='RHS'?{cornerRadius:2*s.thickness}:{})})),
    nodes:model.nodes.map(n=>({id:n.id,x:n.x,y:n.y,z:n.z,restraint:n.support==='fixed'?[true,true,true,true,true,true]:n.support==='pinned'?[true,true,true,false,false,false]:[false,false,false,false,false,false]})),
    elements:model.elements.map(e=>({id:e.id,start:e.start,end:e.end,section:e.section,type:e.type}))};
}
if(require.main===module){const [input,output]=process.argv.slice(2);if(!input||!output){console.error('Uso: node connectors/etabs/plan.js entrada.estruct salida.plan.json');process.exitCode=1}else{try{const plan=createPlan(JSON.parse(fs.readFileSync(input,'utf8')));fs.writeFileSync(output,JSON.stringify(plan,null,2),{flag:'wx'});console.log(JSON.stringify({output,hash:plan.sourceHash,nodes:plan.nodes.length,elements:plan.elements.length,designReady:false}))}catch(e){console.error(e.message);process.exitCode=1}}}
module.exports={createPlan};
