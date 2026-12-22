'use strict';
// Alternativa de taller sobre una copia del lote. No cambiar el modelo analítico
// ni transferir capacidades entre apoyos, aunque compartan geometría.
const {designPedestal}=require('./pedestal');
const {detailFooting,development}=require('./detailing');
const {quantities,checkMaterials}=require('./optimization');
const {consolidate}=require('../etabs/project-memo');
const {check}=require('../etabs/drawings');
const {createHash}=require('node:crypto');
const key=JSON.stringify;
const sum=a=>a.reduce((x,y)=>x+y,0);
const design=s=>s.r4.safe.design;
function cageKey(c){
 const t=c.ties;
 return key([c.diameter,c.count,c.straight,c.hook.angle,c.hook.cut,c.hook.inside,c.hook.tail,
  c.legs.map(l=>[l.x,l.y,l.start,l.end,l.dx,l.dy]),t.a,t.b,t.xs,t.ys,t.schedule]);
}
function concreteKeys(d){
 return {
  Z:key([d.side,d.thickness,d.fc,d.cover]),
  P:key([d.pedestal,d.fc]),
  M:key([d.side,d.thickness,d.fy,d.detail.layers.map(l=>[l.axis,l.face,l.z,l.diameter,l.positions,l.cut])]),
  J:key([d.pedestal,d.fy,cageKey(d.cage)])
 };
}
function signatures(s){
 const r=s.r4,d=design(s),sec=s.section,{Z,P,M,J}=concreteKeys(d);
 return {Z,P,
  B:key([r.family,r.plate,r.anchors,r.ribs,d.anchors,r.control.anchorage?.head,
   s.plate.anchorGrade,sec.shape,sec.depth,sec.width,sec.webThickness,sec.flangeThickness,s.material?.fy]),
  M,J};
}
// Familias del proyecto activo, sin depender de un archivo de comparación R4.
function projectFamilies(model,plan,data,report){
 const designs=data.design||data.layout;
 if(!designs?.length)return [];
 const byBase=new Map(designs.map(d=>[d.base,d]));
 if(byBase.size!==designs.length||data.supports.length!==designs.length)return [];
 const valid=[],rows=[];
 for(const s of data.supports){
  const d=byBase.get(s.base),p=s.detail;
  const row={base:s.base,member:p?.member,review:true};
  rows.push(row);
  if(!d||d.review||d.ok===false||!d.cage?.legs?.length||!d.cage.hook||!d.cage.ties||!d.detail?.layers?.length||
     ![d.side,d.thickness,d.fc,d.fy,d.cover].every(v=>Number.isFinite(v)&&v>0))continue;
  const element=plan.elements.find(e=>e.id===p?.member);
  const sec=plan.sections.find(x=>x.id===element?.section);
  const assignment=model.basePlates?.find(a=>a.member===p?.member);
  const base=assignment&&sec?require('../idea/export-base').buildBaseDesign(model,plan,report,p.member).preliminary:null;
  const plate=base?key([p.family||'BP1',p.plate,p.anchors,p.stiffeners,assignment.castInHead,
   sec.shape,sec.depth,sec.width,sec.webThickness,sec.flangeThickness,sec.material,base.weld_mm,base.anchorGrade,base.hole_mm,base.plateFy_MPa]):null;
  const tags=concreteKeys(d);
  if(!p)delete tags.P;
  if(plate)tags.B=plate;
  valid.push({base:s.base,tags});
  Object.assign(row,{review:!plate||!!data.reviewRequired,side:d.side,thickness:d.thickness,
   bars:d.cage.count,diameter:d.cage.diameter,assumed:!p});
 }
 const {labels}=catalog(valid,s=>s.tags);
 return rows.map(r=>({...r,codes:labels.get(r.base)||{}}));
}
function catalog(list,identify=signatures){
 const groups={Z:[],P:[],B:[],M:[],J:[]},labels=new Map();
 for(const s of list){
  const tags={};
  for(const [prefix,signature] of Object.entries(identify(s))){
   const a=groups[prefix];
   if(!a.includes(signature))a.push(signature);
   tags[prefix]=prefix+(a.indexOf(signature)+1);
  }
  labels.set(s.base,tags);
 }
 return {labels,counts:Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,v.length]))};
}
function recheck(d,detail,cage){
 if(!detail.ok||!cage.ok||!cage.feasible||!cage.ties.ok||!cage.bolts.verified||!cage.bolts.ok||
    !(cage.ties.clearance>=detail.clearMin&&cage.gridClear>=detail.clearMin)||
    !checkMaterials(d,detail,cage)||cage.interaction.checks.length!==2*d.demands.length||
    !cage.interaction.checks.every(x=>x.ok&&Number.isFinite(x.ratio)&&x.ratio<=1))return false;
 // Los desplazamientos interiores afectan al confinamiento para desarrollo.
 const h=d.thickness*1000;
 return detail.layers.every(l=>{
  const cb=Math.min(l.z,h-l.z,l.sideCover+l.diameter/2,l.minStep/2);
  l.ld=development({fc:d.fc,fy:d.fy,cb,z:l.z,diameter:l.diameter});
  for(const e of l.ends){
   e.margin=e.available-l.ld.required;
   e.ok=e.margin>=0;
  }
  l.anchored=l.ends.every(e=>e.ok);
  const native=d.steelComparison.filter(x=>x.axis===l.axis&&x.face===l.face);
  return l.anchored&&l.ok&&l.minStep>=100&&l.maxStep<=l.maxAllowed&&l.clear>=detail.clearMin&&
   l.sideCover>=d.cover&&native.length===1&&native[0].ok&&l.provided/d.side+1e-6>=native[0].required&&
   Math.abs(l.provided/d.side-native[0].provided)<1e-6;
 });
}
function alternative(d,pattern){
 const detail=detailFooting(d);
 const cage=designPedestal(d,detail,d.cage.straight,pattern);
 if(!recheck(d,detail,cage)||pattern&&cageKey(pattern)!==cageKey(cage))return null;
 const materials=quantities(d,detail,cage);
 if(materials.steel>d.materials.steel+1e-6||Math.abs(materials.concrete-d.materials.concrete)>1e-6)return null;
 return {...d,detail,cage,materials};
}
// Agrupar cortes por diámetro y grado, sin empalmes ni mezclar aceros.
// Comparar el corte conjunto con comprar por marca independiente.
function cutting(list,stock=12000){
 const groups=new Map();
 function add(d,diameter,length,count){
  if(!Number.isInteger(count)||count<=0||!Number.isFinite(length)||length<=0||length>stock)
   throw Error('Longitud de corte incompatible con el suministro previsto.');
  const id=key([d.fy,diameter]);
  if(!groups.has(id))groups.set(id,{diameter,fy:d.fy,pieces:[]});
  const pieces=groups.get(id).pieces;
  for(let i=0;i<count;i++)pieces.push(length);
 }
 for(const s of list){
  const d=design(s),c=d.cage;
  for(const l of d.detail.layers)add(d,l.diameter,l.cut,l.bars);
  add(d,c.diameter,c.hook.cut,c.count);
 }
 return [...groups.values()].sort((a,b)=>a.diameter-b.diameter||a.fy-b.fy).map(({diameter,fy,pieces})=>{
  const pack=split=>{
   const bins=[];
   for(const length of pieces){
    let best;
    for(const b of bins)if(b.free>=length&&(!split||length===b.cuts[0])&&(!best||b.free<best.free))best=b;
    if(!best){best={free:stock,cuts:[]};bins.push(best)}
    best.free-=length;best.cuts.push(length);
   }
   return bins;
  };
  pieces.sort((a,b)=>b-a);
  const separate=pack(true),combined=pack(false),bins=combined.length<=separate.length?combined:separate;
  const patterns=new Map();
  for(const {cuts,free} of bins){
   const k=key(cuts);
   if(!patterns.has(k))patterns.set(k,{cuts,free,count:0});
   patterns.get(k).count++;
  }
  return {diameter,fy,stock,separate:separate.length,bars:bins.length,pieces:pieces.length,
   used:sum(pieces),offcut:sum(bins.map(b=>b.free)),patterns:[...patterns.values()]};
 });
}
function standardize(source,plan){
 const review=structuredClone(source),list=review.supports;
 const before=consolidate(review,plan);
 if(!before.totals||!before.diff?.ok||before.rows.some(x=>x.nexo!=='Cumple'||x.safe!=='Cumple'||x.idea==='Incumple'))
  throw Error('Se requiere R4 compatible y controles favorables de base y cimentación.');
 const groups=new Map(),original=catalog(list),changes=[],trials=[];
 for(const s of list){
  check(s);
  const d=design(s),sig=signatures(s);
  if(!recheck(d,d.detail,d.cage))throw Error('Revisar el armado de '+s.base);
  const id=key([sig.P,sig.B,d.thickness,d.cover,d.fy,d.aggregate,d.cage.straight]);
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push(s);
 }
 for(const group of groups.values()){
  const templates=new Map(group.map(s=>[cageKey(design(s).cage),design(s).cage]));
  if(templates.size<2||design(group[0]).cage.straight)continue;
  const options=[];
  for(const pattern of templates.values()){
   const designs=group.map(s=>alternative(design(s),pattern));
   const viable=designs.every(Boolean),kg=viable?sum(designs.map(d=>d.materials.steel)):null;
   trials.push({bases:group.map(s=>s.base),diameter:pattern.diameter,count:pattern.count,viable,kg});
   if(viable)options.push({designs,kg});
  }
  const best=options.sort((a,b)=>a.kg-b.kg)[0];
  if(!best)continue;
  group.forEach((s,i)=>{
   const old=design(s),next=best.designs[i];
   if(cageKey(old.cage)===cageKey(next.cage))return;
   changes.push({base:s.base,from:[old.cage.count,old.cage.diameter],to:[next.cage.count,next.cage.diameter],
    saved:old.materials.steel-next.materials.steel});
   s.r4.safe.design=next;
   check(s);
  });
 }
 const final=catalog(list),after=consolidate(review,plan);
 if(after.rows.some(x=>x.safe!=='Cumple')||after.totals.steel>before.totals.steel+1e-6||
    Math.abs(after.totals.concrete-before.totals.concrete)>1e-6||
    ['Z','P','B','M','J'].some(k=>final.counts[k]>original.counts[k]))
  throw Error('La propuesta aumenta el consumo o la variedad de familias.');
 for(const s of list)s.familyCodes=final.labels.get(s.base);
 const digest=createHash('sha256').update(key([review.sourceHash,review.reportSha256,
  list.map(s=>[s.base,s.r4.saved,s.r4.safe.sha256,signatures(s)])])).digest('hex');
 review.standard={before:original.counts,after:final.counts,initial:before.totals.steel,steel:after.totals.steel,
  changes,trials,cuts:cutting(list),digest};
 return review;
}
module.exports={projectFamilies,standardize,cutting,catalog,alternative,recheck};
