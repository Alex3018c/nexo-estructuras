// Novacero, Catálogo estructuras metálicas y mixtas, ed. 3 (2019), pp. 9–16.
// Datos normalizados a SI. Cada serie incluye capa (mm), Id (mm4/m), phiMn
// (kN·m/m), luz simple de obra (m), sobrecargas (kPa) de 1,6 a 4 m cada 0,2 m.
(function(root){
'use strict';
const F=typeof module==='undefined'?root.NexoSlabs:require('./slabs');
const url='https://www.novacero.com/wp-content/uploads/2021/12/Novalosa-Catalogo-Digital.pdf';
const tables=[
 [
  [50,5935700,9.316317,1.853,16.8086,12.99381,10.26756,8.24739,6.70775,5.51134,4.56009,3.79517,3.16755,2.6478,2.2163,1.84365,1.52984],
  [60,7739800,10.875575,1.78,19.6133,15.21992,12.03276,9.67916,7.88455,6.492,5.38385,4.48164,3.75595,3.14793,2.63799,2.2065,1.84365],
  [80,12387500,14.141189,1.612,19.6133,19.6133,15.76909,12.69961,10.36563,8.5514,7.10982,5.95264,5.00139,4.20705,3.55001,2.99103,2.5105],
  [100,18619800,17.544097,1.359,19.6133,19.6133,19.6133,15.86716,12.96439,10.71867,8.92405,7.48247,6.30568,5.32501,4.51106,3.81479,3.22639],
  [120,26672000,21.035264,1.174,19.6133,19.6133,19.6133,19.12297,15.65141,12.94478,10.80693,9.07115,7.65899,6.4822,5.50153,4.66797,3.96189],
  [140,36777600,24.595078,1.034,19.6133,19.6133,19.6133,19.6133,18.38747,15.22973,12.71923,10.69906,9.04173,7.6688,6.52142,5.55056,4.717],
  [160,49168800,28.194119,0.924,19.6133,19.6133,19.6133,19.6133,19.6133,17.53429,14.66094,12.34657,10.45389,8.87502,7.56093,6.44297,5.49172]
 ],
 [
  [50,6545700,12.062179,2.078,19.6133,17.23028,13.69008,11.07171,9.08096,7.53151,6.30568,5.3152,4.50125,3.82459,3.26561,2.78509,2.38302],
  [60,8518400,14.092156,1.996,19.6133,19.6133,16.04368,12.984,10.65983,8.8554,7.41383,6.25664,5.3152,4.53067,3.86382,3.31465,2.83412],
  [80,13587400,18.358049,1.864,19.6133,19.6133,19.6133,17.04396,14.0137,11.66011,9.78704,8.27681,7.04117,6.02128,5.1583,4.43261,3.81479],
  [100,20355500,22.820075,1.761,19.6133,19.6133,19.6133,19.6133,17.53429,14.61191,12.27793,10.40486,8.87502,7.60015,6.53123,5.62902,4.85429],
  [120,29060700,27.419393,1.678,19.6133,19.6133,19.6133,19.6133,19.6133,17.65197,14.85707,12.61135,10.7579,9.23786,7.95319,6.86465,5.94283],
  [140,39938500,32.106972,1.608,19.6133,19.6133,19.6133,19.6133,19.6133,19.6133,17.49506,14.85707,12.69961,10.90499,9.40458,8.13952,7.05098],
  [160,53223000,36.863197,1.549,19.6133,19.6133,19.6133,19.6133,19.6133,19.6133,19.6133,17.15183,14.67075,12.61135,10.88538,9.434,8.18855]
 ],
 [
  [50,9490000,15.112048,2.298,19.6133,19.6133,17.35777,14.07254,11.58165,9.63994,8.10029,6.86465,5.84476,5.00139,4.29531,3.69711,3.18716],
  [60,11850300,17.269511,2.215,19.6133,19.6133,19.6133,16.13194,13.2782,11.0619,9.30651,7.88455,6.72736,5.7565,4.95236,4.2757,3.6873],
  [80,17695300,21.829603,2.08,19.6133,19.6133,19.6133,19.6133,16.88705,14.08235,11.85624,10.06162,8.60043,7.38441,6.36452,5.50153,4.75623],
  [100,25242100,26.625055,1.793,19.6133,19.6133,19.6133,19.6133,19.6133,17.27932,14.56288,12.37599,10.58138,9.10057,7.85513,6.80582,5.9036],
  [120,34729100,31.58722,1.563,19.6133,19.6133,19.6133,19.6133,19.6133,19.6133,17.37738,14.77862,12.66039,10.89519,9.41438,8.16894,7.10001],
  [140,46391700,36.667064,1.385,19.6133,19.6133,19.6133,19.6133,19.6133,19.6133,19.6133,17.2499,14.78843,12.73884,11.02267,9.5811,8.33565],
  [160,60463300,41.835169,1.244,19.6133,19.6133,19.6133,19.6133,19.6133,19.6133,19.6133,19.6133,16.9557,14.62172,12.67019,11.01287,9.60071]
 ],
 [
  [50,10477800,14.651135,2.604,19.6133,19.6133,16.76937,13.59202,11.16977,9.2869,7.79629,6.59007,5.6094,4.78565,4.10899,3.53039,3.03025],
  [60,13046000,16.710532,2.511,19.6133,19.6133,19.16219,15.53373,12.77806,10.63041,8.93386,7.56093,6.43316,5.50153,4.717,4.05995,3.50097],
  [80,19399600,21.084297,2.358,19.6133,19.6133,19.6133,19.6133,16.2202,13.51356,11.36591,9.63994,8.21797,7.04117,6.06051,5.22694,4.51106],
  [100,27580800,25.713036,2.237,19.6133,19.6133,19.6133,19.6133,19.6133,16.59285,13.96467,11.85624,10.12046,8.68869,7.49228,6.47239,5.6094],
  [120,37830000,30.518295,2.137,19.6133,19.6133,19.6133,19.6133,19.6133,19.6133,16.68111,14.17061,12.12102,10.41466,8.9927,7.78648,6.75678],
  [140,50384600,35.460846,2.053,19.6133,19.6133,19.6133,19.6133,19.6133,19.6133,19.47601,16.56343,14.18042,12.19947,10.54215,9.1398,7.94339],
  [160,65479900,40.501464,1.981,19.6133,19.6133,19.6133,19.6133,19.6133,19.6133,19.6133,19.00529,16.28885,14.02351,12.13083,10.53234,9.16922]
 ]
];
const products=[
 [55,.76,255,7.47,36.89,11.46,9.03,.02491,975],
 [55,1,255,9.82,52.38,16.76,12.02,.02473,975],
 [76,.76,340,8.13,81.47,20.42,9.83,.03332,895],
 [76,1,255,10.7,114.64,29.59,13.10,.03320,895]
].map(([depth,mm,fy,mass,ie,se,area,fill,useful],i)=>({
 code:'NL'+depth+'-'+Math.round(mm*100),name:'Novalosa '+depth+' · '+mm.toFixed(2)+' mm',
 depth,mm,fy,mass,fill,useful,I:ie*1e4,S:se*1000,A:area*100,rows:tables[i]
}));
function geometry(product,h){
 // Trapecio de análisis equivalente por volumen, tres ondas por ancho útil.
 const pitch=product.useful/3000,depth=product.depth/1000,mean=pitch*product.fill/depth;
 const offset=depth/Math.tan(62*Math.PI/180);
 return {topping:h/1000,ribDepth:depth,ribWidthTop:mean+offset,ribWidthBottom:mean-offset,
  ribSpacing:pitch,shearThickness:product.mm/1000,deckWeight:product.mass*.00980665};
}
function identify(section,steel){
 if(!section.source.startsWith('Nexo EC · Novacero · '))return null;
 const product=products.find(v=>section.source===source(v));
 const s=section.parameters,row=product?.rows.find(x=>x[0]===s.topping*1000);
 if(!row||steel?.fy!==product.fy||steel.E!==200000||
  Object.entries(geometry(product,row[0])).some(([k,v])=>Math.abs(s[k]-v)>1e-9))
  throw Error('La sección difiere de la ficha. Vuelve a seleccionar el producto o cambia la fuente para edición manual.');
 return {product,row};
}
function source(p){return 'Nexo EC · Novacero · '+p.code+' · ed. 3 · trapecio equivalente por volumen'}
function check(entry,a,r,rows,opts){
 const {product:p,row}=entry,L=a.L,idx=Math.max(0,Math.ceil((L-1.6)/.2-1e-9));
 if(L>4||idx>12)throw Error('Luz fuera de la tabla de 4 m.');
 const reasons=[],limit=row[4+idx],nominal=2400*.00980665;
 const demand=Math.max(...rows.filter(x=>x.purpose==='service').map(x=>x.live+x.extra))
  +Math.max(0,r.gamma-nominal)*(p.fill+row[0]/1000);
 const supports=r.assigned==='X'?[1,3]:[0,2];
 if(supports.some(i=>r.edges[i].ambiguous||!(r.edges[i].width>=.1)))reasons.push('Apoyo de borde');
 if(r.gamma<23||r.gamma>24.1)reasons.push('Densidad fuera del piloto');
 if((opts.work??.96)>.96||(opts.point??2.19)>2.19||(opts.bare??2.4)>2.4)reasons.push('Cargas especiales de obra');
 if(a.form.selected.L>row[3]+1e-9||!a.form.selected.fit)reasons.push('Apuntalamiento o chapa');
 if(demand>limit)reasons.push('Sobrecarga');
 if(a.ultimate.M>row[2])reasons.push('Flexión positiva');
 if(a.composite.liveDelta>a.composite.liveLimit)reasons.push('Flecha de uso');
 if(!a.mesh)reasons.push('Recubrimiento de malla');
 return {code:p.code,profile:p.name,fy:p.fy,mm:p.mm,h:row[0],depth:p.depth,total:row[0]+p.depth,
  reference:url,maxSpan:row[3],spanColumn:+(1.6+idx*.2).toFixed(1),limit,demand,phiM:row[2],
  lines:a.form.selected.lines,weight:a.weight,ratio:Math.max(demand/limit,a.ultimate.M/row[2],a.composite.liveDelta/a.composite.liveLimit),
  reasons,fit:!reasons.length};
}
function prepare(m,id,p,h,lines){
 const draft=JSON.parse(JSON.stringify(m)),panel=draft.floorSystem.panels.find(x=>x.id===id);
 const old=draft.floorSystem.sections.find(s=>s.id===panel.section);
 if(old.type!=='filled_deck')throw Error('Selecciona un paño de steel deck.');
 const key='NLFY'+p.fy;
 const existing=draft.materials.find(x=>x.id===key);
 if(existing&&(existing.type!=='steel'||existing.fy!==p.fy||existing.E!==200000))throw Error('Material incompatible '+key);
 if(!existing)draft.materials.push({id:key,type:'steel',name:'Chapa Novalosa Fy '+p.fy,E:200000,fy:p.fy,source:url});
 if(!draft.loadSetup.densities.some(x=>x.id===key))draft.loadSetup.densities.push({id:key,gamma:77,source:'Acero de referencia. Chapa por peso superficial de ficha.'});
 const options=Object.fromEntries(Object.entries(panel.deckDesign||{}).filter(([k])=>['work','point','bare','cover'].includes(k)));
 if(lines!=null)options.lines=lines;
 return F.edit(draft,{panelId:id,deckDesign:options,definition:{deckMaterial:key,source:source(p),name:p.name+' · capa '+h+' mm',parameters:{...old.parameters,...geometry(p,h)}}});
}
function select(m,id,{code,h,lines,priority='props'}={}){
 const D=typeof module==='undefined'?root.NexoDeck:require('./deck-design');
 const candidates=[],errors=[];
 if(lines===undefined)lines=m.floorSystem?.panels.find(p=>p.id===id)?.deckDesign?.lines;
 if(!['props','weight'].includes(priority))throw Error('Prioridad no válida.');
 for(const p of products)for(const row of p.rows){
  if(code&&p.code!==code||h&&row[0]!==h)continue;
  try{
   const draft=prepare(m,id,p,row[0],lines);
   const a=D.review(draft,id);
   candidates.push(a.catalog);
  }catch(e){errors.push(e.message)}
 }
 if(!candidates.length)throw Error(errors[0]||'No existe esa combinación de catálogo.');
 const valid=candidates.filter(x=>x.fit).sort((a,b)=>(priority==='props'?a.lines-b.lines:0)||a.weight-b.weight||a.lines-b.lines||a.ratio-b.ratio);
 const best=valid[0];
 if(!best)return {candidates,errors,best:null};
 const applied=prepare(m,id,products.find(p=>p.code===best.code),best.h,best.lines);
 return {candidates,errors,best,applied,review:D.review(applied,id)};
}
const api={products,identify,check,select,url};
if(typeof module==='undefined')root.NexoDeckEC=api;else module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
