'use strict';

const EDIFICIO_FINAL='66cb132a-e3ea-4269-be19-aafe60e980a8';

function prepareEdificioFinalCracking(model){
 const context=model.analysis.etabsRebuild;
 if(context.referenceId!==EDIFICIO_FINAL)throw Error('La revisión de muros está preparada para EDIFICIO FINAL.');
 const tokens=name=>context.tables.find(t=>t.name===name)?.records.map(r=>r.tokens)||[];
 const value=(row,tag)=>row.includes(tag)?row[row.indexOf(tag)+1]:undefined;
 const decode=token=>JSON.parse(token);
 const byId=new Map(model.elements.map(row=>[row.id,row]));
 const sections=new Map(model.sections.map(row=>[row.id,row]));
 const concrete=new Set(model.materials.filter(row=>row.type==='concrete').map(row=>row.id));
 const frames=context.labels.frames.flatMap(row=>{
  const element=byId.get('F:'+row.id);
  if(!element||!concrete.has(sections.get(element.section)?.material)||!['beam','column'].includes(element.type))return [];
  return [{label:row.label,story:row.story,kind:element.type,axis:'I22/I33',factor:element.type==='beam'?.5:.8}];
 });
 if(!frames.some(row=>row.kind==='beam')||!frames.some(row=>row.kind==='column'))throw Error('La revisión requiere etiquetas nativas de vigas y columnas de hormigón.');

 // La geometría de las placas verticales de este EDB usa cuatro esquinas y dos niveles consecutivos.
 const stories=tokens('STORIES - IN SEQUENCE FROM TOP').toReversed();
 let z=Number(value(stories[0],'ELEV'));
 const spans=new Map();
 for(const story of stories.slice(1)){
  const bottom=z;
  z+=Number(value(story,'HEIGHT'));
  spans.set(story[1],{bottom,top:z});
 }
 const point=new Map(tokens('POINT COORDINATES').map(row=>[row[1],row.slice(2,4).map(Number)]));
 const connectivity=new Map(tokens('AREA CONNECTIVITIES').map(row=>[row[1],row]));
 const material=new Map(tokens('WALL PROPERTIES').map(row=>[row[1],decode(value(row,'MATERIAL'))]));
 const walls=tokens('AREA ASSIGNS').flatMap(row=>{
  const section=value(row,'SECTION');
  if(!material.has(section))return [];
  const kind=material.get(section)==='LADRILLO'?'brick':'wall';
  if(kind==='wall'&&material.get(section)!=='CONC')throw Error('Material de muro no revisado.');
  const shape=connectivity.get(row[1]),span=spans.get(row[2]);
  const a=point.get(shape?.[4]),b=point.get(shape?.[5]),length=a&&b?Math.hypot(b[0]-a[0],b[1]-a[1]):0;
  if(shape?.[3]!=='4'||shape[4]!==shape[7]||shape[5]!==shape[6]||!span||!Number.isFinite(length)||length<=0)throw Error('Geometría de muro no revisada: '+row[1]+' '+row[2]+'.');
  return [{label:decode(row[1]),story:decode(row[2]),section:decode(section),kind,axis:'F22',...span,a,b,length}];
 });
 const byStack=new Map();
 for(const wall of walls){
  const endpoints=[wall.a.join(','),wall.b.join(',')].sort();
  const key=JSON.stringify([wall.kind,...endpoints]);
  if(!byStack.has(key))byStack.set(key,[]);
  byStack.get(key).push(wall);
 }
 const second=[...spans.values()][1].top;
 for(const stack of byStack.values()){
  stack.sort((a,b)=>a.bottom-b.bottom);
  const first=stack[0].bottom,last=stack.at(-1).top;
  if(stack.some((w,i)=>i&&Math.abs(w.bottom-stack[i-1].top)>1e-6))throw Error('Hay muros apilados con discontinuidad vertical en el ensayo NEC.');
  for(const wall of stack){
   if(wall.kind==='brick'){
    wall.aspect=(last-first)/wall.length;
    wall.factor=Math.min(1,Math.max(.5,1-(wall.aspect-1.5)/3));
   }else{
    const length=connectedConcreteLength(wall,walls);
    wall.factor=wall.bottom<Math.max(second,first+length)-1e-6?.6:1;
   }
  }
 }
 if(walls.filter(row=>row.kind==='brick').length!==48)throw Error('La revisión de EDIFICIO FINAL requiere los 48 paños de ladrillo.');
 return [...frames,...walls.map(({label,story,section,kind,axis,factor,aspect})=>({label,story,section,kind,axis,factor,...(aspect!=null?{aspect}:{})}))];
}

function connectedConcreteLength(wall,walls){
 const ux=(wall.b[0]-wall.a[0])/wall.length,uy=(wall.b[1]-wall.a[1])/wall.length;
 const project=p=>(p[0]-wall.a[0])*ux+(p[1]-wall.a[1])*uy;
 const onLine=p=>Math.abs((p[0]-wall.a[0])*uy-(p[1]-wall.a[1])*ux)<1e-3;
 const intervals=walls.filter(w=>w.story===wall.story&&w.kind==='wall'&&onLine(w.a)&&onLine(w.b))
  .map(w=>[project(w.a),project(w.b)].sort((a,b)=>a-b)).sort((a,b)=>a[0]-b[0]);
 let left=0,right=wall.length;
 // Expande el intervalo mientras existan paños contiguos en el mismo plano.
 for(let previous;previous!==right-left;){
  previous=right-left;
  for(const [a,b] of intervals)if(a<=right+1e-3&&b>=left-1e-3){left=Math.min(left,a);right=Math.max(right,b)}
 }
 return right-left;
}

module.exports={EDIFICIO_FINAL,prepareEdificioFinalCracking};
