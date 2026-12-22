'use strict';
const axes=['N','Vy','Vz','Mx','My','Mz'];
const vector=forces=>axes.map(k=>forces[k]);

// Contornos abiertos como entidades LINE independientes para el editor de placas.
// La sección de la cartela en el cálculo de Nexo es rectangular, sin recortes.
function contour(width,height){
 const corners=[[0,0],[width,0],[width,height],[0,height],[0,0]];
 const codes=[0,'SECTION',2,'HEADER',9,'$ACADVER',1,'AC1015',9,'$INSUNITS',70,4,0,'ENDSEC',0,'SECTION',2,'ENTITIES'];
 for(let i=0;i<4;i++){
  const [x,y]=corners[i],[u,v]=corners[i+1];
  codes.push(0,'LINE',8,'0',10,x,20,y,30,0,11,u,21,v,31,0);
 }
 return [...codes,0,'ENDSEC',0,'EOF',''].join('\r\n');
}
function attachments(plate,ribs,effects){
 const files=[{name:'contorno-placa-mm.dxf',data:contour(plate.depth,plate.width)}];
 for(const [i,r] of ribs.entries())files.push({name:'rigidizador-'+(i+1)+'-mm.dxf',data:contour(r.length,r.height)});
 files.push({name:'esfuerzos-kN-kNm.tsv',data:effects.map(e=>vector(e.forces).map(v=>v/1000).join('\t')).join('\r\n')});
 return files;
}
function catalogEntry(input){
 const {preliminary:p,section,member,node,sourceCombination,sourceHash,reportHash,etabsVersion}=input;
 if(!p||!p.review)throw Error('Asigna la placa antes de crear el catálogo.');
 const family=p.family||'BP1',n=family==='BP8R'?8:4;
 const h=p.anchorPitch_mm/2;
 const anchors=p.anchors_mm||[-h,h].flatMap(x=>[-h,h].map(y=>({x,y,diameter:p.anchorDiameter_mm,embedment:p.anchorEmbedment_mm})));
 const ribs=p.stiffeners_mm||[];
 if(!['BP1','BP4R','BP8R'].includes(family)||anchors.length!==n||ribs.length!==(family==='BP1'?0:n)||
    new Set(anchors.map(a=>a.x+','+a.y)).size!==n||
    anchors.some(a=>![a.x,a.y,a.diameter,a.embedment].every(Number.isFinite)||a.diameter<=0||a.embedment<=0||
     Math.abs(a.x)+p.hole_mm/2>p.depth_mm/2||Math.abs(a.y)+p.hole_mm/2>p.width_mm/2)||
    ribs.some(r=>![r.length,r.height,r.thickness].every(x=>Number.isFinite(x)&&x>0)||
     ![r.x0,r.y0,r.x1,r.y1].every(Number.isFinite)||Math.abs(Math.hypot(r.x1-r.x0,r.y1-r.y0)-r.length)>1e-6))
  throw Error('Geometría incompatible en el catálogo de '+member);
 const cases=p.review.combinations;
 const first=cases.find(c=>c.combination===sourceCombination);
 if(!first||!vector(input.forces).every((x,i)=>x===vector(first.forces_N_Nm)[i]))throw Error('U1 no coincide con el estado de la columna.');
 const effects=[first,...cases.filter(c=>c!==first)].map(c=>{
  if(!vector(c.forces_N_Nm).every(Number.isFinite))throw Error('Vector incompleto en '+c.combination);
  return {id:c.combination,name:c===first?'U1':c.combination,forces:c.forces_N_Nm};
 });
 if(new Set(effects.map(e=>e.name.toUpperCase())).size!==effects.length)throw Error('Nombre de efecto duplicado.');
 const governing=p.review.governing;
 const critical=governing.source?'':effects.find(e=>e.id===governing.combination)?.name;
 const plate={depth:p.depth_mm,width:p.width_mm,thickness:p.thickness_mm,fy:p.plateFy_MPa,weld:p.weld_mm,hole:p.hole_mm};
 return {files:attachments(plate,ribs,effects),columnCases:cases,reviewStatus:p.review.status,member,node,section,family,series:p.baseSeries,plate,anchors,ribs,head:p.review.anchorage?.head,
  grade:p.anchorGrade,pedestal:p.pedestal_m,concrete:p.concreteFc_MPa,
  sourceCombination,effects,governing,critical:critical||null,shared:p.sharedSupport||[],
  units:{node:'m',section:'m',pedestal:'m',detail:'mm',stress:'MPa',forces:'N, N·m',axes:'IDEA (Z, −Y, X) · extremo I'},
  status:'Pendiente de modelado y cálculo en Connection',sourceHash,reportHash,etabsVersion,
  jointCases:p.review.jointCombinations||[],requiredCases:p.review.requiredCombinations||[],pending:p.pending};
}
function columnProject(input){
 const c=catalogEntry(input);
 if(c.family==='BP1')throw Error('Para BP1 utiliza la exportación de placa existente.');
 return {...input,scope:'column-loads',family:c.family,effects:c.effects};
}
function reinforcedProject(input){
 const c=catalogEntry(input);
 const {plate,anchors,ribs,head,pedestal}=c;
 const radius=Math.hypot(anchors[0].x,anchors[0].y);
 if(!['BP4R','BP8R'].includes(c.family)||c.grade!=='ASTM F1554 Gr.105 1-1/4"-7 UNC'||
    plate.fy!==345||plate.hole!==38||plate.depth!==plate.width||
    ![plate.weld,plate.thickness,head?.diameter_mm,head?.thickness_mm,...(pedestal||[])].every(x=>Number.isFinite(x)&&x>0)||
    !head||head.diameter_mm<=plate.hole||!pedestal||pedestal.length!==3||pedestal[0]!==pedestal[1]||pedestal[0]*1000<plate.depth||
    (c.family==='BP4R'&&anchors.some(a=>Math.abs(a.x)!==Math.abs(anchors[0].x)||Math.abs(a.y)!==Math.abs(anchors[0].x)))||
    anchors.some(a=>a.diameter!==31.75||a.embedment!==anchors[0].embedment||Math.abs(Math.hypot(a.x,a.y)-radius)>1e-6)||
    ribs.some(r=>Math.abs(Math.abs(r.x0)-c.section.depth*500)>1e-6||Math.sign(r.x0)!==Math.sign(r.x1)||Math.abs(r.x1)<=Math.abs(r.x0)))
   throw Error('Geometría o anclaje fuera del piloto de Connection para '+c.member);
 return {...columnProject(input),reinforcement:{family:c.family,plate,anchors,ribs,head,pedestal}};
}
function verifyColumn(input,e){
 const full=input.reinforcement;
 if(full&&(e.operaciones?.cartelas!==full.ribs.length||e.operaciones?.anclajes!==full.anchors.length||
   e.operaciones?.origenIOM!==true||e.operaciones?.vinculos!==2*full.ribs.length||
   e.operaciones?.soldaduras!==2*full.ribs.length||e.operaciones?.grado!=='F1554 Gr.105'||
   e.operaciones?.estado!=='operaciones_releidas_sin_calcular'))throw Error('Operaciones incompletas en el proyecto de Connection.');
 if(full?.family==='BP8R'){
  const points=e.operaciones.apoyoCartesiano?.puntos_mm;
  if(!Array.isArray(points)||points.length!==8||full.anchors.some(a=>points.filter(p=>
   Number.isFinite(p?.x)&&Number.isFinite(p.y)&&Math.hypot(a.x-p.x,a.y-p.y)<=1e-5).length!==1))
   throw Error('Posiciones de anclajes BP8R distintas del catálogo.');
 }
 if(full?.family==='BP4R'){
  const steps=e.operaciones.apoyoCartesiano?.semipasos_mm;
  if(!Array.isArray(steps)||steps.length!==4||steps.some(v=>!Number.isFinite(v)||Math.abs(v-Math.abs(full.anchors[0].x))>1e-5))
   throw Error('Cuadrícula cartesiana BP4R distinta del catálogo.');
 }
 if(e.placa!==(full?.family||'SIN_PLACA')||e.nodo!==input.node.id||e.modeloSha256!==input.sourceHash||e.informeSha256!==input.reportHash||
    e.efectos?.length!==input.effects.length||input.effects.some((row,i)=>{
     const saved=e.efectos[i];
     return row.id!==saved.id||row.name!==saved.name||axes.some(k=>!Number.isFinite(saved.forces?.[k])||Math.abs(row.forces[k]-saved.forces[k])>.005);
    }))throw Error('El proyecto de columna no conserva los efectos del catálogo.');
}
module.exports={reinforcedProject,catalogEntry,columnProject,verifyColumn};
