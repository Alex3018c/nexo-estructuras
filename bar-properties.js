/** Edición transaccional de barras. Materiales y secciones compartidos se conservan.
 * prepare devuelve una copia validada; el llamador la incorpora en Session.change.
 * Dimensiones internas en m; la conversión desde mm pertenece al formulario.
 */
(function(root){
 'use strict';
 const M=typeof module!=='undefined'?require('./model'):root.NexoModel;
 const clone=x=>JSON.parse(JSON.stringify(x));
 function uniqueId(list,base){const used=new Set(list.map(v=>v.id.toLowerCase()));let id=base,n=2;while(used.has(id.toLowerCase()))id=base+'-'+n++;return id;}
 function promote(model,version){
  const loading=typeof module!=='undefined'?require('./loading'):root.NexoLoading;
  loading.ensureModelVersion(model,version);
 }
 function prepare(input,ids,spec={}){
  M.assertModel(input);const availableIds=new Set(input.elements.map(e=>e.id));
  if(!Array.isArray(ids)||(!ids.length&&!spec.sectionDraft&&!spec.materialDraft)||new Set(ids).size!==ids.length||ids.some(id=>!availableIds.has(id)))throw Error('Selecciona barras existentes, sin identificadores repetidos.');
  const allowed=['section','sectionDraft','material','materialDraft','type','releases','modifiers','placement','provenance'];if(Object.keys(spec).some(k=>!allowed.includes(k)))throw Error('Propiedad de barra no admitida.');
  if(spec.section&&spec.sectionDraft||spec.material&&spec.materialDraft)throw Error('Elige una definición existente o una nueva.');
  const next=clone(input),selected=new Set(ids),createdSections=[],createdMaterials=[],rows=[],provenance=spec.provenance||{author:'',reference:'Edición de barras',assumptions:'Asignación pendiente de recálculo',status:'pending'};
  let materialId=spec.material,sectionId=spec.section;
  if(spec.materialDraft){const d=spec.materialDraft;if(!d.id?.trim()||!d.name?.trim()||next.materials.some(m=>m.id.toLowerCase()===d.id.toLowerCase()))throw Error('El nuevo material necesita nombre e identificador único.');const mat={id:d.id,name:d.name,type:d.type,E:d.E,source:'user',provenance:clone(provenance)};if(d.type==='steel')mat.fy=d.fy;else mat.fc=d.fc;next.materials.push(mat);createdMaterials.push(mat.id);materialId=mat.id;
   if(next.loadSetup){if(!Number.isFinite(d.gamma)||d.gamma<=0)throw Error('Indica el peso específico positivo del nuevo material (kN/m³).');next.loadSetup.densities.push({id:mat.id,gamma:d.gamma,source:provenance.reference||'Editor de barras'});}
  }
  if(materialId&&!next.materials.some(m=>m.id===materialId))throw Error('El material seleccionado no existe.');
  if(spec.sectionDraft){const d=spec.sectionDraft;if(!d.id?.trim()||!d.name?.trim()||next.sections.some(s=>s.id.toLowerCase()===d.id.toLowerCase()))throw Error('La nueva sección necesita nombre e identificador único.');const section={id:d.id,name:d.name,shape:d.shape,material:materialId||d.material,depth:d.depth,width:d.width,provenance:clone(provenance)};if(d.shape==='I'){section.webThickness=d.webThickness;section.flangeThickness=d.flangeThickness;}if(d.shape==='RHS')section.thickness=d.thickness;next.sections.push(section);createdSections.push(section.id);sectionId=section.id;}
  if(sectionId&&!next.sections.some(s=>s.id===sectionId))throw Error('La sección seleccionada no existe.');
  if(spec.type!==undefined&&!M.types[spec.type])throw Error('Tipo de barra no válido.');
  if(spec.releases){if(Object.keys(spec.releases).some(k=>!['i','j'].includes(k))||Object.values(spec.releases).some(v=>!v||Object.keys(v).some(k=>!['m2','m3'].includes(k))||Object.values(v).some(v=>typeof v!=='boolean')))throw Error('Liberaciones no válidas.');}
  const variants=new Map();
  const sections=new Map(next.sections.map(s=>[s.id,s]));
  const materials=new Map(next.materials.map(m=>[m.id,m]));
  for(const e of next.elements.filter(e=>selected.has(e.id))){const before=clone(e),originalSection=sections.get(e.section);let section=sections.get(sectionId||e.section);
   if(materialId&&materialId!==section.material){const key=JSON.stringify([section.id,materialId]);if(!variants.has(key)){const id=uniqueId(next.sections,section.id+'-'+materialId),variant={...clone(section),id,name:section.name+' · '+materialId,material:materialId,provenance:clone(provenance)};next.sections.push(variant);createdSections.push(id);variants.set(key,variant);}section=variants.get(key);}
   const mat=materials.get(section.material);if(mat?.type==='concrete'&&!['RECT','CONCRETE_T','ETABS_GENERAL','ETABS_SD'].includes(section.shape))throw Error('Para hormigón, define una sección compatible.');
   e.section=section.id;if(spec.type!==undefined)e.type=spec.type;
   if(spec.releases){const r=clone(e.releases||{i:{m2:false,m3:false},j:{m2:false,m3:false}});for(const end of ['i','j'])Object.assign(r[end],spec.releases[end]);if(e.releases||JSON.stringify(r)!==JSON.stringify({i:{m2:false,m3:false},j:{m2:false,m3:false}})){e.releases=r;promote(next,'0.4');}}
   if(spec.modifiers!==undefined){if(spec.modifiers===null)delete e.modifiers;else{e.modifiers=clone(spec.modifiers);promote(next,'0.6');}}
   if(spec.placement!==undefined){const P=typeof module!=='undefined'?require('./placement'):root.NexoPlacement;if(spec.placement===null||P.centered(P.validate(spec.placement)))delete e.placement;else{e.placement=clone(spec.placement);promote(next,'0.8');}}
   const changed=JSON.stringify(e)!==JSON.stringify(before);if(changed)e.provenance=clone(provenance);
   rows.push({id:e.id,changed,before:{section:originalSection.id,material:originalSection.material,type:before.type},after:{section:section.id,material:section.material,type:e.type}});
  }
  M.assertModel(next);return {next,rows,changedBars:rows.filter(r=>r.changed).length,createdSections,createdMaterials};
 }
 /** Captura cruzada: barras cuyo trazo visible toca el rectángulo, incluidas curvas. */
 function capture(segments,a,b){if(![...a,...b].every(Number.isFinite))throw Error('Captura no válida.');const xmin=Math.min(a[0],b[0]),xmax=Math.max(a[0],b[0]),ymin=Math.min(a[1],b[1]),ymax=Math.max(a[1],b[1]);return [...new Set(segments.filter(s=>{const [x,y]=s.a,dx=s.b[0]-x,dy=s.b[1]-y;let low=0,high=1;for(const [p,q]of [[-dx,x-xmin],[dx,xmax-x],[-dy,y-ymin],[dy,ymax-y]]){if(p===0){if(q<0)return false;}else{const r=q/p;if(p<0)low=Math.max(low,r);else high=Math.min(high,r);if(low>high)return false;}}return true;}).map(s=>s.id))];}
 function sketch(section){
  if(['ETABS_GENERAL','ETABS_SD'].includes(section.shape)){
   const p=section.etabsProperties;if(!p)return '<p class="muted">Propiedades de ETABS pendientes.</p>';
   const f=v=>Number.isFinite(v)?v.toLocaleString('es-EC',{maximumSignificantDigits:7}):'—';
   const name=section.etabsConcreteL?'Sección L de hormigón':section.shape==='ETABS_SD'?'Section Designer':'Sección General de ETABS';
   return `<dl class="reference-section"><dt>${name}</dt><dd>A ${f(p.area)} m² · J ${f(p.torsion)} m⁴</dd><dd>I₂₂ ${f(p.i22)} m⁴ · I₃₃ ${f(p.i33)} m⁴</dd></dl>`;
  }
  const tee=section.shape==='CONCRETE_T';
  const finite=['I','RHS','RECT','CONCRETE_T'].includes(section.shape)&&['depth','width',...(section.shape==='I'?['webThickness','flangeThickness']:section.shape==='RHS'?['thickness']:tee?['flangeThickness','webWidthAtFlange','webWidthAtTip']:[])].every(k=>Number.isFinite(section[k])&&section[k]>0);if(!finite)return '<p class="muted">Completa las dimensiones para ver la sección.</p>';
  const h=section.depth,w=section.width,scale=Math.min(220/w,210/h),x=160-w*scale/2,y=140-h*scale/2,ww=w*scale,hh=h*scale,fill='#4673a8',rect=(a,b,c,d,color=fill)=>`<rect x="${a}" y="${b}" width="${Math.max(0,c)}" height="${Math.max(0,d)}" fill="${color}"/>`;
  let shape=rect(x,y,ww,hh);if(section.shape==='I'){const tf=section.flangeThickness*scale,tw=section.webThickness*scale;shape=rect(x,y,ww,tf)+rect(160-tw/2,y+tf,tw,hh-2*tf)+rect(x,y+hh-tf,ww,tf);}if(section.shape==='RHS'){const t=section.thickness*scale;shape+=rect(x+t,y+t,ww-2*t,hh-2*t,'#f5f8fc');}
  if(tee){
   const flange=section.flangeThickness*scale,root=section.webWidthAtFlange*scale/2,tip=section.webWidthAtTip*scale/2;
   shape=rect(x,y,ww,flange)+`<path d="M${160-root} ${y+flange}H${160+root}L${160+tip} ${y+hh}H${160-tip}Z" fill="${fill}"/>`;
   if(section.mirrorAbout3)shape=`<g transform="translate(0 280) scale(1 -1)">${shape}</g>`;
  }
  const mm=v=>(v*1000).toLocaleString('es-EC',{maximumFractionDigits:2});return `<svg viewBox="0 0 350 290" role="img" aria-label="Croquis de sección ${section.shape}, peralte ${mm(h)} mm y ancho ${mm(w)} mm"><rect width="350" height="290" rx="8" fill="#f5f8fc"/><g stroke="#c8d5e6" stroke-dasharray="4 4"><path d="M30 140H300M160 20V260"/></g>${shape}<g fill="#607994" font-family="Segoe UI,sans-serif" font-size="12"><text x="160" y="276" text-anchor="middle">b = ${mm(w)} mm</text><text transform="translate(334 140) rotate(-90)" text-anchor="middle">h = ${mm(h)} mm</text></g></svg>`;
 }
 const api={prepare,capture,sketch,uniqueId,promote};if(typeof module!=='undefined')module.exports=api;else root.NexoBarProperties=api;
})(typeof window!=='undefined'?window:globalThis);
