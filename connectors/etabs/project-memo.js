'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const {sections,style,esc,n,p,h,note,table,names}=require('../../support-memo');
const {quantities,checkMaterials,differential}=require('../safe/optimization');
const sum=values=>values.reduce((a,b)=>a+b,0);
const mass=mm3=>mm3*7.85e-6;
const positive=x=>Number.isFinite(x)&&x>0;
const close=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-6;
function frameItems(plan){
 const nodes=new Map(plan.nodes.map(a=>[a.id,a]));
 const groups=new Map();
 for(const e of plan.elements){
  const section=plan.sections.find(s=>s.id===e.section);
  const a=nodes.get(e.start),b=nodes.get(e.end);
  const length=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
  if(!positive(length)||!positive(section?.expectedArea))throw Error('Geometría incompleta en '+e.id);
  const group=groups.get(e.section)||{section:e.section,material:section.material,area:section.expectedArea,
   steel:plan.materials.find(m=>m.id===section.material)?.type==='steel',length:0,count:0};
  group.length+=length;
  group.count++;
  groups.set(e.section,group);
 }
 return [...groups.values()].map(g=>({...g,kg:g.steel?7850*g.length*g.area:null}));
}
function takeoff(r){
 const d=r.safe.design,foot=d.side**2*d.thickness;
 const {width,depth,height}=d.pedestal,ped=width*depth*height;
 const q=quantities(d,d.detail,d.cage);
 if(![width,depth,height].every((v,i)=>positive(v)&&close(v,r.pedestal[i]))||
    !close(d.side,r.safe.footing.side)||!close(d.thickness,r.safe.footing.thickness)||
    !Object.keys(q).every(k=>positive(q[k])&&close(q[k],d.materials?.[k])))
  throw Error('Metrado de cimentación incompatible en '+r.base);
 const t=r.plate.thickness;
 const plate=mass(t*r.plate.depth*r.plate.width);
 const ribs=mass(sum(r.ribs.map(v=>v.length*v.height*v.thickness)));
 const rods=mass(sum(r.anchors.map(v=>Math.PI*v.diameter**2/4*(v.embedment+t))));
 if(!positive(plate)||!positive(rods)||!(r.ribs.length?positive(ribs):ribs===0)||
    r.anchors.length!==({BP1:4,BP4R:4,BP8R:8})[r.family])throw Error('Detalle incompleto en '+r.base);
 return {...q,foot,ped,plate,ribs,rods,connection:plate+ribs+rods,bolts:r.anchors.length,stiffeners:r.ribs.length};
}
function assess(s){
 const r=s.r4,g=r?.governing||s.plate?.review?.governing;
 const base=s.base,nexo=!Number.isFinite(g?.ratio)?'Pendiente':g.ratio>1?'Incumple':'Cumple';
 if(!r)return {base,g,nexo,idea:'Pendiente',safe:'Pendiente',status:nexo==='Incumple'?'Incumple':'Parcial'};
 const checks=r.idea.checks,omitted=checks.filter(x=>x.skipped==='true').map(x=>x.name);
 const idea=r.idea.state==='failed'||checks.some(x=>x.skipped==='false'&&x.status==='false')?'Incumple':
  omitted.length||!checks.length||checks.some(x=>x.status!=='true')?'Parcial':'Cumple';
 const f=r.safe,d=f.design;
 const material=checkMaterials(d,d.detail,d.cage);
 const failed=f.analysis.some(x=>x.max>f.soil.allowable||x.settlement>f.soil.settlementLimit)||
  [d.punch.ratio,d.X.shearRatio,d.Y.shearRatio,d.X.flexRatio,d.Y.flexRatio].some(v=>v>1)||
  d.steelComparison?.some(x=>x.ok===false);
 const safe=failed?'Incumple':d.ok&&material&&f.meshChecked&&f.status==='Analizado'&&
  f.analysis.length&&f.analysis.every(x=>x.ok)&&d.steelComparison?.length===4&&d.steelComparison.every(x=>x.ok)&&
  d.detail.ok&&d.cage.feasible?'Cumple':'Revisar';
 const states=[nexo,idea,safe];
 return {base,g,nexo,idea,safe,material,omitted,q:takeoff(r),status:states.includes('Incumple')?'Incumple':
  states.every(x=>x==='Cumple')?'Cumple':'Parcial'};
}
function consolidate(review,plan){
 const list=review.supports;
 if(review.r4Issue)throw Error(review.r4Issue);
 if(!list.length||review.sourceHash!==plan.sourceHash||!review.reportSha256||!review.jobId||
    new Set(list.map(s=>s.base)).size!==list.length)throw Error('Proyecto sin sello compatible o apoyos repetidos.');
 const first=list[0].r4,cases=plan.static.combinations;
 for(const s of list){
  const r=s.r4;
  if(Boolean(r)!==Boolean(first)||s.states.length!==cases.length||
    cases.some(c=>s.states.filter(x=>x.id===c.id&&x.purpose===c.purpose).length!==1))
   throw Error('Cobertura incompleta en '+s.base);
  if(!r)continue;
  if(!r.safe?.sha256||r.safe.sha256!==first.safe.sha256||r.candidateHash!==first.candidateHash||
    !equal(r.safe.soil,first.safe.soil)||r.base!==s.base||r.member!==s.member||r.safe.design?.base!==s.base||
    r.safe.rows.some(x=>x.node!==s.base)||r.safe.analysis.some(x=>x.base!==s.base)||
    !r.original||!r.saved)throw Error('Evidencias incompatibles en '+s.base);
 }
 const frames=frameItems(plan),rows=list.map(assess);
 const totals=first?Object.fromEntries(Object.keys(rows[0].q).map(k=>[k,sum(rows.map(x=>x.q[k]))])):null;
 const diff=first?differential({soil:first.safe.soil,supports:list,combinations:cases},list.flatMap(s=>s.r4.safe.analysis)):null;
 return {rows,frames,totals,diff,frameKg:sum(frames.filter(x=>x.steel).map(x=>x.kg))};
}
const docs='https://www.habitatyvivienda.gob.ec/wp-content/uploads/';
function references(){
 const refs=[
  ['NEC-SE-CG','Cargas no sísmicas','Contrastar los factores declarados con §3.4.3. Verificar las acciones ausentes y su aplicabilidad.','downloads/2019/06/Manual-para-la-Regulacion-de-Procesos-Constructivos.pdf#page=51'],
  ['NEC-SE-DS','Peligro sísmico','Pendientes la caracterización del sitio, las acciones sísmicas y la revisión sismorresistente.','2023/03/2.-NEC-SE-DS-Peligro-Sismico-parte-1.pdf'],
  ['NEC-SE-AC','Estructuras de acero','Revisión local de placa, rigidizadores, soldaduras y anclajes. Quedan pendientes los miembros y el sistema global.','2023/03/9.-NEC-SE-AC-Estructuras-de-Acero.pdf'],
  ['NEC-SE-HM','Hormigón armado','Contraste de resistencia y armado. El filtro de materiales considera resistencia mínima y diámetros del piloto. Revisar durabilidad y certificados.','2023/03/8.-NEC-SE-HM-Hormigon-Armado.pdf'],
  ['NEC-SE-GC','Geotecnia y cimentaciones','Contraste de servicio y asiento diferencial inmediato entre centros, con divisor del ensayo. Confirmar la categoría de la tabla 7 y evaluar el asiento a largo plazo.','2023/03/7.-NEC-SE-GC-Geotecnia-y-Cimentaciones.pdf#page=47']
 ];
 return refs.map(([id,label,scope,url])=>h(id+' · '+label)+p(scope)+'<a href="'+docs+url+'">'+(id==='NEC-SE-CG'?'Manual MIDUVI · combinaciones':'Consultar documento oficial')+'</a>').join('');
}
function generate(review,plan){
 const {rows,frames,totals:t,diff,frameKg}=consolidate(review,plan);
 const project=plan.project,list=review.supports,cases=plan.static.combinations;
 const annexes=list.map(s=>sections({...review,project,support:s,safe:{status:'Pendiente'}}));
 const pages=[],add=(title,html)=>pages.push({title,html});
 const failed=rows.filter(x=>x.status==='Incumple').length;
 const pending=rows.filter(x=>x.status==='Parcial').length;
 const result=failed||diff?.ok===false?'Incumplimientos detectados':'Revisión pendiente';
 const top=rows.filter(x=>Number.isFinite(x.g?.ratio)).sort((a,b)=>b.g.ratio-a.g.ratio)[0];
 const summary=rows.map(x=>[x.base,x.nexo,x.idea,x.safe,x.status]);
 const index=rows.map((x,i)=>'<a href="#apoyo-'+i+'">'+esc(x.base+' · '+(list[i].member||'Sin columna única'))+'</a>').join(' &nbsp; ');
 add('Memoria integral del proyecto','<div class="cover">'+esc(project)+'</div>'+p('Revisión '+review.revision+' · '+(review.standard?'Familias 2.7 sobre R4':t?'Propuesta R4 con suelo archivado':'Proyecto actual · memoria parcial')+' · '+new Date().toISOString().slice(0,10))+
  '<div class="stats">'+[[list.length,'Apoyos'],[plan.elements.length,'Barras'],[cases.length,'Combinaciones'],[t?sum(list.map(s=>s.r4.idea.effects.length)):'—','Efectos IDEA']].map(([v,label])=>'<div><strong>'+v+'</strong>'+label+'</div>').join('')+'</div>'+
  note(result+' · '+failed+' apoyos con incumplimientos identificados y '+pending+' con revisión parcial. El alcance de esta memoria no acredita cumplimiento integral de la NEC ni autoriza la construcción.')+
  h('Resumen de cumplimiento por apoyo')+table(['Nudo','Nexo · base','IDEA','Cimentación','Balance'],summary)+
  p('Cumple se refiere a los controles ejecutados en cada columna del cuadro. Parcial indica revisiones omitidas o pendientes.')+
  (top?p('Mayor índice de base en Nexo · '+top.base+' · '+(names[top.g.check]||top.g.check)+' · '+top.g.combination+' · D/C '+n(top.g.ratio,6)):p('Bases sin evaluar.'))+
  h('Índice')+'<nav>'+['Normativa y alcance','Acciones de cálculo','Resultados y pendientes','Cantidades de materiales',...(review.standard?['Familias de fabricación','Plan de corte']:[])].map((v,i)=>'<a href="#parte-'+(i+1)+'">'+(i+1)+' · '+v+'</a>').join('')+'</nav>'+
  h('Anexos por apoyo')+index+p('ETABS '+review.etabsVersion+' · trabajo '+review.jobId)+'<code>'+esc(review.sourceHash)+'</code>');
 add('Normativa ecuatoriana y alcance',note('Marco de referencia del piloto NEC 2015. Confirmar edición aplicable, requisitos municipales y condiciones del proyecto antes de adoptar el detalle.')+
  references()+h('Supuestos del análisis estático')+plan.warnings.map(p).join('')+
  p('Los resultados de Connection y SAFE conservan sus métodos propios. La comparación numérica por sí sola no acredita equivalencia normativa.'));
 const sources=[...new Set(cases.map(c=>c.source||'Origen sin declarar'))];
 add('Acciones de cálculo',p('ETABS · '+cases.filter(x=>x.purpose==='strength').length+' combinaciones de resistencia y '+cases.filter(x=>x.purpose==='service').length+' de servicio.')+
  table(['Caso','Uso','Factores y casos de carga','Fuente'],cases.map(c=>[c.id,c.purpose==='strength'?'Resistencia':'Servicio',c.terms.map(x=>n(x.factor,6)+' × '+x.case).join(' + '),sources.indexOf(c.source||'Origen sin declarar')+1]))+
  sources.map((v,i)=>p((i+1)+' · '+v)).join('')+p('Se mantienen separados el extremo I de columna y la reacción global del nudo. Los máximos por control no forman un vector simultáneo.'));
 let results=table(['Nudo','Control de Nexo','Origen','Caso','D/C'],rows.map(({base,g})=>[base,names[g?.check]||g?.check,g?(g.source?'Nudo':'Columna'):'—',g?.combination,g?.ratio]));
 if(t){
  const safe=list[0].r4.safe,soil=safe.soil;
  results+=h('IDEA · utilización máxima por componente')+table(['Nudo','Pernos %','Soldadura %','Bloque %','Omitidos'],rows.map((x,i)=>[x.base,...list[i].r4.idea.critical.map(v=>v.percent),x.omitted.join(', ')||'Ninguno']))+
   h('SAFE '+safe.version+' · servicio y resistencia')+p(soil.source+' · admisible '+n(soil.allowable)+' kPa · balasto '+n(soil.modulus)+' kN/m³ · asiento límite '+n(soil.settlementLimit)+' mm.')+
   table(['Nudo','Máx. kPa','Máx. mm','Punzon. D/C','Corte D/C','Flexión D/C'],list.map(s=>{
    const {analysis,design:d}=s.r4.safe;
    return [s.base,Math.max(...analysis.map(x=>x.max)),Math.max(...analysis.map(x=>x.settlement)),d.punch.ratio,Math.max(d.X.shearRatio,d.Y.shearRatio),Math.max(d.X.flexRatio,d.Y.flexRatio)];
   }));
  const w=diff.worst;
  results+=w?p('Asiento diferencial inmediato · '+diff.checks.length+' cotejos por pares y caso. Gobierna '+w.bases.join(' / ')+' en '+w.id+' con '+n(w.delta)+' mm de '+n(w.limit)+' mm (L/'+diff.divisor+'). D/C '+n(w.ratio)+' · '+(diff.ok?'Cumple':'Incumple')+'.'):p('Sin pares comparables.') ;
  results+=p('Materiales del piloto · '+rows.filter(x=>x.material).length+' de '+rows.length+' apoyos satisfacen el filtro de resistencia y diámetros.')+
   p('FDB SHA-256')+'<code>'+esc(safe.sha256)+'</code>';
 }else results+=note('Sin lote R4 compatible. Quedan pendientes el contraste de IDEA, las cimentaciones, sus cantidades y las verificaciones de servicio.');
 add('Resultados y pendientes',results+h('Antes de adoptar los detalles')+p('Completar los controles omitidos, validar el estudio geotécnico y los anclajes, verificar acciones y combinaciones aplicables y revisar el sistema resistente global.')+p('Informe estático SHA-256')+'<code>'+esc(review.reportSha256)+'</code>');
 let qty=h('Barras del modelo · longitud entre nudos')+table(['Sección','Material','Barras','Área cm²','Long. m','Acero kg'],frames.map(g=>[g.section,g.material,g.count,g.area*10000,g.length,g.kg]))+
  p('Masa de perfiles de acero · '+n(frameKg,2)+' kg. Se excluyen de esta masa los perfiles de otros materiales.');
 if(t){
  const grid=(labels,keys)=>table(['Apoyo',...labels],[...rows.map(row=>[row.base,...keys.map(k=>row.q[k])]),['Total',...keys.map(k=>t[k])]]);
  qty+=h('Cimentación · hormigón en m³ y armado en kg')+
   grid(['Zapata','Pedestal','Parrillas','Verticales','Estribos','Armado'],['foot','ped','mats','vertical','ties','steel'])+
   p('Hormigón total · '+n(t.concrete,4)+' m³. El armado incluye parrillas, esperas y estribos con reservas de cierre.')+
   h('Conexiones · piezas y masas en kg')+grid(['Pernos ud.','Rig. ud.','Placas','Rigidiz.¹','Barras²','Acero'],['bolts','stiffeners','plate','ribs','rods','connection'])+
   p('¹ Masa de rigidizadores rectangulares. ² Vástagos con longitud de embebido más el espesor de placa.')+
   p('Acero contabilizado · '+n(frameKg+t.connection+t.steel,2)+' kg entre perfiles, conexiones y armado.');
 }
 add('Cantidades de materiales',qty+note('Estimación geométrica con 7 850 kg/m³ de acero. Sin descuentos por perforaciones, accesorios, aporte de soldadura, traslapos adicionales, mermas ni partidas ajenas al alcance. Los totales se calculan antes del redondeo.'));
 if(review.standard){
  const f=review.standard;
  add('Familias de fabricación · 2.7',note('Propuesta local sobre R4. Conserva cargas, placas y geometría de hormigón. SAFE aporta las demandas archivadas. Nexo vuelve a comprobar el armado propuesto.')+
   h('Tipos distintos y repetición')+
   table(['Alcance','Zapata','Pedestal','Placa','Parrillas','Jaula'],[f.before,f.after].map((v,i)=>[i?'Propuesta':'R4',v.Z,v.P,v.B,v.M,v.J]))+
   table(['Apoyo','Familias Z / P / B / M / J','Zapata m','Pedestal m','Placa mm','Esperas'],list.map(s=>{
    const d=s.r4.safe.design,b=s.r4.plate;
    return [s.base,Object.values(s.familyCodes).join(' / '),[d.side,d.thickness].map(x=>n(x)).join(' × '),
     s.r4.pedestal.map(x=>n(x)).join(' × '),[b.depth,b.width,b.thickness].join(' × '),d.cage.count+' Ø'+d.cage.diameter];
   }))+p('Zapata cuadrada indicada por lado y espesor. Las familias de geometría y de armado se cuentan por separado.')+
   h('Comparación con el armado R4')+
   p(n(f.initial,2)+' → '+n(f.steel,2)+' kg. Reducción de '+n(f.initial-f.steel,2)+' kg sin incrementar hormigón ni modificar los esfuerzos de origen.')+
   (f.changes.length?table(['Nudo','Antes','Propuesta','Ahorro kg'],f.changes.map(x=>[x.base,x.from.join(' Ø'),x.to.join(' Ø'),x.saved])):p('Se conservan las jaulas originales.'))+
   h('Verificación local del pedestal')+
   table(['Nudo','Biaxial D/C','Corte D/C','Libre perno','Libre estribo','Libre parrilla'],list.map(s=>{
    const c=s.r4.safe.design.cage;
    return [s.base,c.interaction.worst.ratio,c.ties.shear/c.ties.capacity,c.bolts.closest.clear,c.ties.clearance,c.gridClear];
   }))+p('Holguras en mm. Se mantienen las secciones verificadas y se revisan desarrollo, dobleces, cruces, montaje y resistencia por combinación.')+
   p('Referencias del piloto · NEC-SE-HM tabla 13, NEC-SE-GC tabla 7 y controles de acero de la base. No se redimensionan las placas sin una nueva verificación en Connection.')+
   p('Huella de la propuesta')+'<code>'+esc(f.digest)+'</code>');
  add('Plan de corte de barras',p('Parrillas y esperas · suministro supuesto de 12 m. Se combinan longitudes del mismo diámetro y resistencia sin empalmes. Estribos y trabas se contabilizan en la masa de armado, fuera de este plan de corte.')+
   h('Compra teórica por diámetro')+
   table(['Ø mm','Fy MPa','Piezas','Por longitud','Conjunto','Remanente m'],f.cuts.map(x=>[x.diameter,x.fy,x.pieces,x.separate,x.bars,x.offcut/1000]))+
   p('La comparación por longitud compra cada largo por separado. La columna conjunto comparte barras entre apoyos. El remanente es el sobrante del corte conjunto.')+
   h('Patrones · longitudes en mm')+
   table(['Ø mm','Barras de 12 m','Cortes por barra','Sobrante por barra'],f.cuts.flatMap(x=>x.patterns.map(y=>{
    const terms=[...new Set(y.cuts)].map(len=>y.cuts.filter(v=>v===len).length+' × '+len);
    return [x.diameter,y.count,terms.join(' + '),y.free];
   })))+
   note('Estimación de compra sin espesor de corte, daños ni tolerancias del proveedor. Confirmar longitudes comerciales y cierres antes de fabricar. La reducción de sobrantes no se descuenta del acero instalado.'));
 }
 annexes.forEach((arr,i)=>arr.forEach((page,j)=>pages.push({...page,anchor:j===0?'apoyo-'+i:null})));
 const css=`
 .cover{color:#155d62;font-size:1.55em;font-weight:600;line-height:1.2;margin:16px 0}
 .stats{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:18px 0}.stats div{padding:10px;background:#e5f3f1}
 .stats strong{font-size:1.8em;color:#125963;line-height:1}
 a{color:#075c74}nav{display:grid;grid-template-columns:1fr 1fr;gap:6px}footer span:last-child{white-space:nowrap}
 `;
 return '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Memoria integral · '+esc(project)+'</title><style>'+style+css+'</style><body>'+
  pages.map(({title,html,anchor,dense,base,member},i)=>'<section id="'+(anchor||'parte-'+i)+'" class="'+(dense?'dense':'')+'"><header><a href="#parte-0">NEXO / ESTRUCTURAS</a><span>'+esc(base?base+' · '+(member||'Apoyo'):'PROYECTO · '+review.revision)+'</span></header><h1>'+esc(title)+'</h1>'+html+
   '<footer><span>'+esc(project)+'</span><span>'+String(i+1).padStart(2,'0')+' / '+pages.length+'</span></footer></section>').join('')+'</body></html>';
}
module.exports={generate,consolidate,frameItems,takeoff,assess};
