/**
 * Controlador del prototipo: eventos, estado en memoria y proyección del visor.
 * Persistencia: descarga explícita y copia de recuperación en este navegador.
 * El grosor de las líneas es visual y no representa dimensiones físicas.
 * Contratos y separación futura de responsabilidades: docs/arquitectura.md.
 */
'use strict';
const $=s=>document.querySelector(s),M=NexoModel;
// Separar en el futuro entradas de ingeniería, estado visual y resultados versionados.
const session=new NexoSession.Session(M.demo());
let model=session.current,selected=model.elements[0].id,view='3d',level=null,yaw=-.65,tilt=.52,zoom=1,segments=[],screenPanels=[],dirty=false;
let panX=0,panY=0,panMode=false;
let barSelection=new Set([selected]),barSelectionMode=false,currentGeneration=session.generation;let screenNodes=[],screenGeometry=null;
function syncSession(){const resetSelection=currentGeneration!==session.generation;currentGeneration=session.generation;if(typeof windPick!=='undefined'&&windPick)cancelWindPicking({redraw:false});model=session.current;dirty=session.dirty;if(resetSelection)globalThis.projectInputs?.restore();if($('#healthDialog')?.open)refreshProjectHealth();globalThis.supportCenter?.changed();barSelection=new Set([...barSelection].filter(id=>model.elements.some(e=>e.id===id)));if(resetSelection){resetViewerCamera();barSelection=new Set([model.elements[0]?.id]);if(typeof geometryPick!=='undefined'&&geometryPick)cancelGeometryPick({redraw:false});}if(!model.elements.some(e=>e.id===selected)&&!model.floorSystem?.panels.some(p=>p.id===selected))selected=model.elements[0]?.id;const levels=[...model.nodes.map(n=>n.z),...(model.levels||[]).map(l=>l.z)];if(level!==null&&!levels.includes(level))level=null;render();if(typeof updateSessionUI==='function')updateSessionUI();}
function storeRecovery(){try{NexoSession.persist(window.localStorage,session.fileModel(),session.dirty);$('#recoveryStatus').textContent='Copia local actualizada · revisión '+model.metadata.revision;}catch(e){$('#recoveryStatus').textContent='No se pudo guardar la copia local. Descarga el proyecto.';toast('Recuperación local no disponible: '+e.message);}}
function applyChange(label,fn){try{if(!session.change(label,fn)){toast('No hay cambios para aplicar.');return false;}syncSession();storeRecovery();toast(label+' · revisión '+model.metadata.revision);return true;}catch(e){toast('No se aplicó: '+e.message);return false;}}
const canvas=$('#canvas'),ctx=canvas.getContext('2d');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let toastTimer;function toast(s){$('#toast').textContent=s;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),5500)}
function download(name,content,type){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)}
function nodesMap(){return new Map(model.nodes.map(n=>[n.id,n]))}
function visible(e,n=nodesMap()){if(level===null)return true;return Math.abs(n.get(e.start).z-level)<1e-5&&Math.abs(n.get(e.end).z-level)<1e-5}
function select(id,{preserveList=false,additive=false,keepGroup=false}={}){const isBar=model.elements.some(e=>e.id===id);if(!keepGroup){if(additive&&isBar){if(barSelection.has(id))barSelection.delete(id);else barSelection.add(id);}else barSelection=new Set(isBar?[id]:[]);}selected=additive&&!barSelection.has(id)?[...barSelection].at(-1)||id:id;if(preserveList)$('#elements').querySelectorAll('[data-id]').forEach(b=>b.classList.toggle('active',barSelection.has(b.dataset.id)||b.dataset.id===selected&&!isBar));else renderList();renderProperties();if(typeof updateSteelReview==='function')updateSteelReview();if(typeof renderBarSelection==='function')renderBarSelection();if(typeof updateElementViewer==='function')updateElementViewer();draw()}
function selectContextBar(id){select(id,{keepGroup:barSelection.has(id)})}
function renderList(){const q=$('#search').value.toLowerCase(),type=$('#typeFilter').value;const filtered=model.elements.filter(e=>(type==='all'||e.type===type)&&`${e.id} ${M.types[e.type]} ${e.section}`.toLowerCase().includes(q));$('#elements').innerHTML=filtered.map(e=>`<button class="element ${barSelection.has(e.id)?'active':''}" data-id="${esc(e.id)}"><span class="icon">${e.type==='column'?'Ⅱ':e.type==='beam'?'═':'╱'}</span><span>${esc(e.id)}<small>${M.types[e.type]} · ${esc(e.section)}</small></span></button>`).join('')||'<div class="empty">No hay coincidencias.</div>';if(type==='all')$('#elements').innerHTML+=(model.floorSystem?.panels||[]).filter(p=>p.id.toLowerCase().includes(q)).map(p=>`<button class="element ${p.id===selected?'active':''}" data-id="${esc(p.id)}"><span class="icon">▱</span><span>${esc(p.id)}<small>Losa · ${esc(p.section)} · vano ${p.spanAxis}</small></span></button>`).join('')}
function renderProperties(){
 const selection=$('#findSelection');
 selection.disabled=!selected;
 selection.textContent=selected?'Localizar · '+selected:'Sin selección';
 $('#workspaceRevision').textContent='Revisión '+model.metadata.revision+(dirty?' · Sin guardar':'');
 if(typeof renderSlabInspector==='function'&&renderSlabInspector())return;if(typeof renderBarInspector==='function'&&renderBarInspector())return;const panel=model.floorSystem?.panels.find(p=>p.id===selected);if(panel){const s=model.floorSystem.sections.find(s=>s.id===panel.section),g=NexoSlabs.geometry(panel,model);$('#properties').innerHTML='<div class="eyebrow">LOSA SELECCIONADA</div><h3>'+esc(panel.id)+'</h3><p>'+esc(NexoSlabs.catalog[s.type].name)+'</p><p>Sección: '+esc(s.id)+' · Área: '+g.area.toFixed(2)+' m² · Cota: '+g.z.toFixed(2)+' m</p><p>Vano/nervios: '+panel.spanAxis+' · Diafragma: '+esc(panel.diaphragm)+'</p><p>'+esc(s.source)+'</p><p>Consulta Losas y steel deck para parámetros y cargas.</p>';return}const e=model.elements.find(e=>e.id===selected);if(!e){$('#properties').innerHTML='<p class="empty">Selecciona un elemento del modelo.</p>';return}const section=model.sections.find(s=>s.id===e.section),material=model.materials.find(m=>m.id===section.material),nodes=nodesMap(),a=nodes.get(e.start),b=nodes.get(e.end);
$('#properties').innerHTML=`<div class="eyebrow">ELEMENTO SELECCIONADO</div><h3 class="selection-title">${esc(e.id)}</h3><div class="selection-sub">${M.types[e.type]} · ${material.type==='steel'?'Acero':'Hormigón'}</div><div class="property-group">GEOMETRÍA</div><div class="property-row"><span>Longitud</span><b>${M.length(e,nodes).toFixed(3)} m</b></div><div class="property-row"><span>Nodo inicial</span><b>${esc(e.start)}</b></div><div class="property-row"><span>Nodo final</span><b>${esc(e.end)}</b></div><div class="property-row"><span>Cota inicial / final</span><b>${a.z.toFixed(2)} / ${b.z.toFixed(2)} m</b></div><div class="property-group">SECCIÓN Y MATERIAL</div><label class="field">Sección asignada<select id="sectionEdit">${model.sections.map(s=>`<option value="${esc(s.id)}" ${s.id===e.section?'selected':''}>${esc(s.id)} · ${esc(s.name)}</option>`).join('')}</select></label><div class="property-row"><span>Material</span><b>${esc(material.id)}</b></div><div class="property-row"><span>${material.type==='steel'?'fy':'f′c'}</span><b>${material.type==='steel'?material.fy:material.fc} MPa</b></div><div class="property-row"><span>Peralte × ancho</span><b>${(section.depth*1000).toFixed(0)} × ${(section.width*1000).toFixed(0)} mm</b></div><button class="full" id="applySection">Aplicar sección al elemento</button><div class="property-group">CONDICIONES EN LOS NODOS</div><div class="property-row"><span>${esc(a.id)}</span><b>${supportName(a.support)}</b></div><div class="property-row"><span>${esc(b.id)}</span><b>${supportName(b.support)}</b></div><div class="property-group">CONTINUIDAD DE EXTREMOS</div>${['i','j'].flatMap(end=>['m2','m3'].map(axis=>`<div class="property-row"><span>${end.toUpperCase()} · ${axis.toUpperCase()} local</span><b>${e.releases?.[end]?.[axis]?'Liberado':'Continuo'}</b></div>`)).join('')}<div class="note">Revisa la procedencia, hipótesis y propiedades de los datos. Una sección asignada todavía requiere análisis y comprobaciones de diseño.</div>`;
$('#applySection').onclick=()=>{const value=$('#sectionEdit').value;applyChange('Sección actualizada',m=>{const item=m.elements.find(item=>item.id===e.id);item.section=value;item.provenance={author:m.project.provenance?.author||'',reference:'Edición manual de sección',assumptions:'Asignación pendiente de cálculo',status:'pending'};});}}
function supportName(s){return {fixed:'Empotrado',pinned:'Articulado',free:'Libre',custom:'Personalizado'}[s]}
function renderAlerts(){const alerts=M.review(model);$('#alertCount').textContent=alerts.length;$('#workspaceAlertCount').textContent=alerts.length;$('#alerts').innerHTML='<div class="eyebrow">DATOS Y CONECTIVIDAD</div><p class="muted">Revisión preliminar. No incluye verificaciones de resistencia, derivas ni estabilidad.</p>'+alerts.map((a,i)=>`<div class="alert ${a.severity==='error'?'error':''}"><b>${esc(a.title)}</b>${esc(a.message)}${a.element?`<br><button data-alert="${i}">Ver elemento</button>`:''}</div>`).join('');$('#alerts').querySelectorAll('[data-alert]').forEach(b=>b.onclick=()=>{const id=alerts[Number(b.dataset.alert)].element;level=null;$('#levelFilter').value='all';select(id);activatePanel('properties')})}
function render(){if(typeof updateElementViewer==='function')updateElementViewer();const levels=[...new Set([...model.nodes.map(n=>n.z),...(model.levels||[]).map(l=>l.z)])].sort((a,b)=>a-b);$('#projectName').textContent=model.project.name+(dirty?' · Sin guardar':'');$('.pill').textContent=model.project.purpose==='demonstration'?'● Modelo de ejemplo':'● Modelo importado';$('#statElements').textContent=(model.elements.length+(model.floorSystem?.panels.length||0)).toString().padStart(2,'0');$('#elementCount').textContent=model.elements.length+(model.floorSystem?.panels.length||0);$('#statLevelLabel').textContent=model.levels?.length?'NIVELES':'COTAS';$('#statLevels').textContent=(model.levels?.length||levels.length).toString().padStart(2,'0');$('#statMaterials').textContent=new Set([...model.elements.map(e=>model.sections.find(s=>s.id===e.section).material),...(model.floorSystem?.sections||[]).map(s=>s.material)]).size.toString().padStart(2,'0');$('#levelFilter').innerHTML='<option value="all">Todas las cotas</option>'+levels.map(z=>`<option value="${z}">Cota ${z.toFixed(2)} m</option>`).join('');$('#levelFilter').value=level===null?'all':String(level);renderList();renderProperties();if(typeof updateSteelReview==='function')updateSteelReview();renderAlerts();if(typeof renderBarSelection==='function')renderBarSelection();draw()}
function draw(){const box=canvas.getBoundingClientRect();if(!box.width||!box.height)return;const dpr=window.devicePixelRatio||1;const bw=Math.round(box.width*dpr),bh=Math.round(box.height*dpr);if(canvas.width!==bw||canvas.height!==bh){canvas.width=bw;canvas.height=bh;}ctx.setTransform(dpr,0,0,dpr,0,0);const w=box.width,h=box.height;ctx.clearRect(0,0,w,h);const nodes=nodesMap(),sections=new Map(model.sections.map(s=>[s.id,s])),materials=new Map(model.materials.map(m=>[m.id,m])),xs=model.nodes.map(n=>n.x),ys=model.nodes.map(n=>n.y),zs=model.nodes.map(n=>n.z),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys),minZ=Math.min(...zs),maxZ=Math.max(...zs);const foundation=globalThis.foundationViewer?.current();
const isolated=foundation?.solo,basePoints=foundation?.items.flatMap(i=>i.bounds)||[];
let cx=(minX+maxX)/2,cy=(minY+maxY)/2,cz=(minZ+maxZ)/2;
if(basePoints.length){
 const center=(key,min,max)=>{
  let a=isolated?Infinity:min,b=isolated?-Infinity:max;
  for(const p of basePoints){a=Math.min(a,p[key]);b=Math.max(b,p[key])}
  return (a+b)/2;
 };
 cx=center('x',minX,maxX);cy=center('y',minY,maxY);cz=center('z',minZ,maxZ);
}
const raw=(n,azimuth=yaw,elevation=tilt)=>{const x=n.x-cx,y=n.y-cy,z=n.z-cz;if(view==='plan')return[x,-y];if(view==='front')return[x,-z];const u=x*Math.cos(azimuth)-y*Math.sin(azimuth),v=x*Math.sin(azimuth)+y*Math.cos(azimuth);return[u,v*Math.sin(elevation)-z*Math.cos(elevation)]};
const overlayNodes=typeof getViewerDeformedNodes==='function'?getViewerDeformedNodes():[],curvePoints=typeof getViewerCurvePoints==='function'?getViewerCurvePoints():[],placedElements=typeof NexoPlacement==='undefined'?[]:model.elements.filter(e=>NexoPlacement.effectivePlacement(model,e)),placedPoints=placedElements.flatMap(e=>Object.values(NexoPlacement.centerline(model,e)));
let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
for(const group of isolated?[basePoints]:[model.nodes,overlayNodes,curvePoints,placedPoints,basePoints]){
 for(const node of group){
  const [x,y]=isolated?raw(node):raw(node,-.65,.52);
  left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
 }
}
const designReview=typeof activeSteelReview==='function'?activeSteelReview():null;
const minSpan=isolated ? .1 : 1;
const scale=Math.min(Math.max(1,w-80)/Math.max(minSpan,view==='3d'?2*Math.max(Math.abs(left),Math.abs(right)):right-left),Math.max(1,h-(designReview?94:130))/Math.max(minSpan,view==='3d'?2*Math.max(Math.abs(top),Math.abs(bottom)):bottom-top))*zoom,ox=view==='3d'?0:(left+right)/2,oy=view==='3d'?0:(top+bottom)/2;
const project=n=>{const p=raw(n);return[w/2+panX+(p[0]-ox)*scale,h/2+panY+(p[1]-oy)*scale]};screenGeometry={project};screenNodes=model.nodes.filter(n=>level===null||Math.abs(n.z-level)<1e-5).map(n=>({id:n.id,point:project(n)}));
function line(a,b,color,width,dash=[]){ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();ctx.setLineDash([])}
function drawEtabsReference(nodes,project){
 const reference=model.analysis?.etabsImport;
 for(const area of reference?.areas||[]){
  const points=area.nodes.map(id=>nodes.get(id));
  if(level!==null&&(level<Math.min(...points.map(p=>p.z))-1e-5||level>Math.max(...points.map(p=>p.z))+1e-5))continue;
  ctx.beginPath();
  for(const [i,p] of points.entries()){if(i)ctx.lineTo(...project(p));else ctx.moveTo(...project(p))}
  ctx.closePath();ctx.fillStyle=area.orientation==='Wall'?'#ad755154':'#8fa9c525';ctx.fill();ctx.strokeStyle='#647f9a84';ctx.lineWidth=.75;ctx.stroke();
 }
 for(const auxiliary of reference?.nullLines||[]){
  const [a,b]=auxiliary.nodes.map(id=>nodes.get(id));
  if(level===null||level>=Math.min(a.z,b.z)-1e-5&&level<=Math.max(a.z,b.z)+1e-5)line(project(a),project(b),'#a86b35',1,[3,3]);
 }
}
if(isolated){
 segments=[];screenNodes=[];screenPanels=[];
 foundationViewer.render(foundation,{project,scale,panels:screenPanels});
 return;
}
// Guías de ejes en la cota visible; el modelo continúa definido por coordenadas de nodos.
const floor=level??minZ;const span=Math.max(maxX-minX,maxY-minY,1),step=Math.max(1,Math.ceil(span/16));if(view!=='front'){for(let x=Math.floor(minX/step)*step-step;x<=maxX+step;x+=step)line(project({x,y:minY-step,z:floor}),project({x,y:maxY+step,z:floor}),'#e9eef5',.7);for(let y=Math.floor(minY/step)*step-step;y<=maxY+step;y+=step)line(project({x:minX-step,y,z:floor}),project({x:maxX+step,y,z:floor}),'#e9eef5',.7)}
// Guías del proyecto: no generan barras ni se incluyen como entidades del DXF de ejes de barras.
if(view!=='front')for(const grid of model.grids||[]){const a=grid.axis==='x'?{x:grid.position,y:minY-1,z:floor}:{x:minX-1,y:grid.position,z:floor},b=grid.axis==='x'?{x:grid.position,y:maxY+1,z:floor}:{x:maxX+1,y:grid.position,z:floor};const pa=project(a);line(pa,project(b),'#c0cbd9',.8,[4,5]);ctx.font='10px Segoe UI';ctx.fillStyle='#5c8166';ctx.fillText(grid.name,pa[0]+4,pa[1]-5)}
const showReference=typeof showViewerReferenceGeometry!=='function'||showViewerReferenceGeometry();if(showReference)drawEtabsReference(nodes,project);screenPanels=[];for(const p of showReference?(model.floorSystem?.panels||[]):[]){const g=NexoSlabs.geometry(p,model);if(level!==null&&Math.abs(g.z-level)>1e-5)continue;const pts=p.nodes.map(id=>project(nodes.get(id)));screenPanels.push({id:p.id,points:pts});ctx.beginPath();ctx.moveTo(...pts[0]);for(const xy of pts.slice(1))ctx.lineTo(...xy);ctx.closePath();ctx.fillStyle=p.id===selected?'#2e74d855':'#88a8d415';ctx.fill();ctx.strokeStyle='#a0b7d645';ctx.lineWidth=.8;ctx.stroke();const c=g.centroid,a=p.spanAxis==='Y'?{x:c[0],y:c[1]-.3,z:c[2]}:{x:c[0]-.3,y:c[1],z:c[2]},b=p.spanAxis==='Y'?{x:c[0],y:c[1]+.3,z:c[2]}:{x:c[0]+.3,y:c[1],z:c[2]};for(const direction of (NexoSlabs.catalog[model.floorSystem.sections.find(s=>s.id===p.section).type].directions===2?['X','Y']:[p.spanAxis])){const half=Math.min(g.width,g.depth)*.23,pa=project({x:c[0]-(direction==='X'?half:0),y:c[1]-(direction==='Y'?half:0),z:c[2]}),pb=project({x:c[0]+(direction==='X'?half:0),y:c[1]+(direction==='Y'?half:0),z:c[2]}),d=Math.hypot(pb[0]-pa[0],pb[1]-pa[1]),ux=(pb[0]-pa[0])/(d||1),uy=(pb[1]-pa[1])/(d||1),color=p.id===selected?'#2e74d8':'#8ba1ba';line(pa,pb,color,1.2);for(const [q,sign]of [[pa,1],[pb,-1]]){line(q,[q[0]+sign*ux*5-uy*3,q[1]+sign*uy*5+ux*3],color,1.2);line(q,[q[0]+sign*ux*5+uy*3,q[1]+sign*uy*5-ux*3],color,1.2);}if(p.id===selected){ctx.font='10px Segoe UI';ctx.fillStyle=color;ctx.fillText(direction,pb[0]+4,pb[1]-4);}}}
if(showReference&&foundation)foundationViewer.render(foundation,{project,scale,panels:screenPanels});
if(showReference&&typeof drawWindPanels==='function')drawWindPanels(project,ctx,line);
segments=[];
const active=showReference?model.elements.filter(e=>visible(e,nodes)):[];
active.sort((a,b)=>(a.id===selected?1:0)-(b.id===selected?1:0));
for(const e of active){
 const a=project(nodes.get(e.start)),b=project(nodes.get(e.end)),s=sections.get(e.section),m=materials.get(s.material);
 const style=designReview?steelReviewStyle(designReview,e.id):null;
 if(style&&!style.matches){line(a,b,'#e1e7ee',1);continue;}
 const isSelected=barSelection.has(e.id),color=style?.color||(isSelected?'#2e74d8':m.type==='steel'?'#48617d':'#949fa8');
 if(style&&isSelected)line(a,b,'#233f69',7);
 else if(e.type!=='brace')line(a,b,'#e2e9f2',5.5);
 line(a,b,color,style?3.2:isSelected?4.2:e.type==='brace'?1.8:2.5);
 if(!style)line([a[0]+1,a[1]],[b[0]+1,b[1]],isSelected?'#a9ccff':'#9baec5',1);
 segments.push({id:e.id,a,b});
 if(e.id===selected&&isSelected){
  const x=(a[0]+b[0])/2,y=(a[1]+b[1])/2;
  ctx.font='bold 11px Segoe UI';const tw=ctx.measureText(e.id).width;
  ctx.fillStyle=style?color:'#244b7a';ctx.fillRect(x+8,y-14,tw+14,23);
  ctx.fillStyle='#fff';ctx.fillText(e.id,x+15,y+2);
 }
}
const renderedSupports=new Set(foundation?.items.filter(i=>foundation.solid||foundation.steel&&i.mesh||foundation.plate&&i.b).map(i=>i.base));
for(const n of showReference?model.nodes:[]){if(renderedSupports.has(n.id))continue;if(level!==null&&Math.abs(n.z-level)>1e-5)continue;const p=project(n);ctx.fillStyle='#ffffff';ctx.strokeStyle='#91a7c3';ctx.lineWidth=1;ctx.beginPath();ctx.arc(p[0],p[1],1.8,0,Math.PI*2);ctx.fill();ctx.stroke();if(n.support!=='free'){ctx.fillStyle='#e3eaf3';ctx.strokeStyle='#8fa4c1';ctx.beginPath();ctx.moveTo(p[0],p[1]+3);ctx.lineTo(p[0]-7,p[1]+12);ctx.lineTo(p[0]+7,p[1]+12);ctx.closePath();ctx.fill();ctx.stroke()}}
for(const e of placedElements.filter(e=>visible(e,nodes))){const axis=NexoPlacement.centerline(model,e),a=project(axis.i),b=project(axis.j),i=project(nodes.get(e.start)),j=project(nodes.get(e.end));line(i,a,'#b982a8',1,[2,3]);line(j,b,'#b982a8',1,[2,3]);line(a,b,barSelection.has(e.id)?'#b8468b':'#a77a9d',2.2,[7,3]);segments.push({id:e.id,a,b});}
if(typeof drawViewerDeformed==='function')drawViewerDeformed(project,line,ctx);
if(typeof drawGeometryPick==='function')drawGeometryPick(project,ctx);ctx.font='10px Segoe UI';ctx.fillStyle='#97a8be';ctx.fillText(view==='plan'?'X →    Y ↑':view==='front'?'X →    Z ↑':'X / Y / Z · Vista axonométrica',16,h-76);if(level!==null&&!active.length&&!foundation?.items.length)ctx.fillText('No hay elementos contenidos completamente en esta cota.',18,105);
}
function activatePanel(name){document.querySelectorAll('[data-panel]').forEach(b=>b.classList.toggle('active',b.dataset.panel===name));$('#properties').hidden=name!=='properties';$('#alerts').hidden=name!=='alerts'}
document.querySelectorAll('[data-panel]').forEach(b=>b.onclick=()=>activatePanel(b.dataset.panel));
$('#elements').onclick=e=>{const b=e.target.closest('[data-id]');if(b&&!(typeof chooseWindEdge==='function'&&chooseWindEdge(b.dataset.id)))select(b.dataset.id,{preserveList:true,additive:e.ctrlKey||e.metaKey||e.shiftKey||barSelectionMode})};
$('#search').oninput=renderList;$('#typeFilter').onchange=renderList;
$('#views').onclick=e=>{const b=e.target.closest('[data-view]');if(!b)return;if(view!==b.dataset.view){view=b.dataset.view;panX=panY=0;zoom=1;}document.querySelectorAll('[data-view]').forEach(t=>t.classList.toggle('active',t===b));$('#viewLabel').textContent=({'3d':'Modelo 3D',plan:'Planta',front:'Elevación'})[view];$('#dxfMode').textContent=view==='3d'?'3D':'2D';draw()};
$('#levelFilter').onchange=()=>{level=$('#levelFilter').value==='all'?null:Number($('#levelFilter').value);draw()};
function resetViewerCamera(){yaw=-.65;tilt=.52;zoom=1;panX=panY=0;}
$('#fit').onclick=()=>{resetViewerCamera();draw()};
$('#viewerPan').onclick=()=>{
 panMode=!panMode;
 $('#viewerPan').setAttribute('aria-pressed',String(panMode));
 canvas.classList.toggle('pan-mode',panMode);
};
$('#save').onclick=()=>{download(NexoSession.projectFilename(model),JSON.stringify(session.fileModel(),null,2),'application/json');session.markSaved();syncSession();storeRecovery();toast('Descarga solicitada. Comprueba y conserva el archivo; la copia local es adicional.')};
$('#dxf').onclick=()=>{download(`geometria-${view}.dxf`,M.dxf(model,view,level),'application/dxf');toast('DXF de ejes geométricos exportado. No incluye detalles constructivos.');};
const projectDialog=$('#openProjectDialog'),projectStatus=$('#openProjectStatus'),preparedProjects=$('#preparedProject');
let projectOpening=false;
async function openStructuralProject(read){
 if(projectOpening)return;
 projectOpening=true;projectStatus.textContent='Cargando proyecto…';
 try{
  const input=await read();
  if(dirty&&!window.confirm('Hay cambios sin descargar. ¿Reemplazar el modelo actual?')){projectStatus.textContent='Se conservó el proyecto actual.';return}
  session.reset(input);selected=session.current.elements[0]?.id;level=null;zoom=1;$('#search').value='';$('#typeFilter').value='all';syncSession();storeRecovery();
  projectDialog.close();toast('Modelo importado. Formato '+model.version+'.');
 }catch(e){projectStatus.textContent='No se importó: '+e.message}
 finally{projectOpening=false}
}
async function openStructuralFile(file){
 if(!file)return;
 await openStructuralProject(async()=>{
  if(file.size>10*1024*1024)throw Error('El archivo supera los 10 MB permitidos.');
  return JSON.parse((await file.text()).replace(/^\uFEFF/,''));
 });
}
$('#import').onclick=async()=>{
 projectDialog.showModal();projectStatus.textContent='';$('#preparedProjectSection').hidden=true;
 if(location.protocol==='file:')return;
 try{
  const {projects}=await requestEtabs('/api/etabs/rebuild-projects');
  preparedProjects.replaceChildren(...projects.map(({id,name})=>new Option(name,id)));
  $('#preparedProjectSection').hidden=!projects.length;
 }catch{if(projectDialog.open&&!projectOpening)projectStatus.textContent='Los ensayos locales no están disponibles. Puedes abrir o soltar un archivo.'}
};
$('#chooseProject').onclick=()=>$('#file').click();
$('#closeProjectDialog').onclick=()=>projectDialog.close();
$('#file').onchange=async()=>{try{await openStructuralFile($('#file').files[0])}finally{$('#file').value=''}};
$('#loadPreparedProject').onclick=()=>openStructuralProject(async()=>(await requestEtabs('/api/etabs/rebuild-projects/'+preparedProjects.value)).model);
const projectDrop=$('#projectDrop');
projectDrop.ondragover=e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()};
projectDrop.ondrop=e=>{e.preventDefault();if(e.dataTransfer.files.length===1)openStructuralFile(e.dataTransfer.files[0]);else projectStatus.textContent='Suelta un solo archivo .estruct.'};
$('#demo').onclick=()=>{if(dirty&&!window.confirm('Hay cambios sin descargar. ¿Cargar el ejemplo?'))return;session.reset(M.demo());selected=session.current.elements[0].id;level=null;zoom=1;$('#search').value='';$('#typeFilter').value='all';syncSession();storeRecovery();toast('Ejemplo cargado. Datos ilustrativos sin cálculo.')};
function pickViewerElement(event){const box=canvas.getBoundingClientRect();return NexoViewerResults.pick([event.clientX-box.left,event.clientY-box.top],segments,screenPanels)}
let drag=null,viewerFrame=null;
function queueViewerDraw(){
 if(viewerFrame!==null)return;
 viewerFrame=requestAnimationFrame(()=>{viewerFrame=null;draw()});
}
function zoomViewer(factor,x,y){
 const next=Math.max(.35,Math.min(5,zoom*factor)),ratio=next/zoom;
 panX=x-(x-panX)*ratio;
 panY=y-(y-panY)*ratio;
 zoom=next;
 queueViewerDraw();
}
function orbitViewer(dx,dy){
 yaw=(yaw+dx*.007)%(2*Math.PI);
 tilt=Math.max(.025,Math.min(1.54,tilt+dy*.006));
}
function clearViewerDrag(){
 drag=null;
 delete canvas.dataset.drag;
 $('#barSelectionBox').hidden=true;
}
canvas.onpointerdown=e=>{
 if((typeof geometryPick!=='undefined'&&geometryPick)||drag||e.button>1)return;
 if(typeof hideElementMenu==='function')hideElementMenu(false);
 const pan=e.button===1||e.altKey||panMode;
 const box=!pan&&!(typeof windPick!=='undefined'&&windPick)&&(barSelectionMode||e.shiftKey);
 const mode=box?'box':pan||view!=='3d'?'pan':'orbit';
 if(e.button===1)e.preventDefault();
 canvas.focus({preventScroll:true});
 drag={id:e.pointerId,button:e.button,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,
  moved:false,mode,additive:barSelectionMode||e.ctrlKey||e.metaKey||e.shiftKey,select:e.button===0&&!pan};
 canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove=e=>{
 if(typeof geometryPick!=='undefined'&&geometryPick){updateGeometryPointer(e);return;}
 if(drag?.id!==e.pointerId)return;
 if(!drag.moved&&Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)<4)return;
 drag.moved=true;
 canvas.dataset.drag=drag.mode;
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
 if(drag.mode==='box'){
  const box=canvas.getBoundingClientRect(),overlay=$('#barSelectionBox');
  overlay.hidden=false;
  overlay.style.left=Math.min(drag.startX-box.left,e.clientX-box.left)+'px';
  overlay.style.top=Math.min(drag.startY-box.top,e.clientY-box.top)+'px';
  overlay.style.width=Math.abs(e.clientX-drag.startX)+'px';
  overlay.style.height=Math.abs(e.clientY-drag.startY)+'px';
 }else{
  if(drag.mode==='pan'){panX+=dx;panY+=dy;}
  else orbitViewer(dx,dy);
  queueViewerDraw();
 }
 drag.x=e.clientX;drag.y=e.clientY;
};
canvas.onpointerup=e=>{
 if(e.button===0&&typeof geometryPick!=='undefined'&&geometryPick){handleGeometryPointer(e);return;}
 if(drag?.id!==e.pointerId||drag.button!==e.button)return;
 if(drag.mode==='box'&&drag.moved){
  const box=canvas.getBoundingClientRect();
  const ids=NexoBarProperties.capture(segments,[drag.startX-box.left,drag.startY-box.top],
   [e.clientX-box.left,e.clientY-box.top]).filter(id=>model.elements.some(e=>e.id===id));
  if(!drag.additive)barSelection.clear();
  ids.forEach(id=>barSelection.add(id));
  if(ids.length)selected=ids.at(-1);
  renderList();renderProperties();
  if(typeof updateSteelReview==='function')updateSteelReview();
  if(typeof renderBarSelection==='function')renderBarSelection();
  draw();
 }else if(!drag.moved&&drag.select){
  const best=pickViewerElement(e);
  if(!(typeof chooseWindEdge==='function'&&chooseWindEdge(best))&&best)select(best,{additive:drag.additive||e.ctrlKey||e.metaKey});
 }
 clearViewerDrag();
};
canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(drag?.id===e.pointerId)clearViewerDrag()};
canvas.addEventListener('auxclick',event=>{if(event.button===1)event.preventDefault()});
canvas.ondblclick=e=>{e.preventDefault();if(panMode||e.altKey||(typeof windPick!=='undefined'&&windPick)||$('#loadDialog')?.open)return;const best=pickViewerElement(e);if(barSelectionMode&&typeof openBarEditor==='function'){if(best&&!barSelection.has(best))select(best,{additive:true});openBarEditor();}else if(best){select(best);if(model.floorSystem?.panels.some(p=>p.id===best)&&typeof openSlabs==='function')openSlabs(best);else openElementDetails('results')}};
canvas.oncontextmenu=e=>{e.preventDefault();clearViewerDrag();const best=pickViewerElement(e);if(barSelectionMode&&barSelection.size&&typeof openBarEditor==='function'){openBarEditor();}else if(best){selectContextBar(best);showElementMenu(e.clientX,e.clientY)}else hideElementMenu(false)};
canvas.addEventListener('wheel',e=>{
 e.preventDefault();
 if(typeof hideElementMenu==='function')hideElementMenu(false);
 const box=canvas.getBoundingClientRect();
 const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?box.height:1);
 zoomViewer(Math.exp(-Math.max(-300,Math.min(300,pixels))*.0015),
  e.clientX-box.left-box.width/2,e.clientY-box.top-box.height/2);
},{passive:false});
canvas.addEventListener('keydown',e=>{
 if(typeof geometryPick!=='undefined'&&geometryPick)return;
 if(e.key==='Home'){e.preventDefault();resetViewerCamera();draw();return;}
 if(e.key==='+'||e.key==='-'||e.key==='='){e.preventDefault();zoomViewer(e.key==='-'?1/1.15:1.15,0,0);return;}
 const offset={ArrowLeft:[-24,0],ArrowRight:[24,0],ArrowUp:[0,-24],ArrowDown:[0,24]}[e.key];
 if(!offset)return;
 e.preventDefault();
 if(view==='3d'&&!panMode&&!e.shiftKey)orbitViewer(...offset);
 else{panX+=offset[0];panY+=offset[1];}
 queueViewerDraw();
});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});new ResizeObserver(draw).observe(canvas);M.assertModel(model);render();

async function loadStructuralExample(file){try{const response=await fetch(file);if(!response.ok)throw Error('No se pudo leer el ejemplo. Abre Nexo desde el servidor local.');const input=M.assertModel(await response.json());if(dirty&&!window.confirm('Hay cambios sin descargar. ¿Cargar el modelo de ejemplo?'))return;session.reset(input);selected=session.current.elements[0].id;level=null;zoom=1;$('#search').value='';$('#typeFilter').value='all';syncSession();storeRecovery();toast('Ejemplo cargado: '+input.elements.length+' barras'+(input.floorSystem?' y '+input.floorSystem.panels.length+' losas.':'.'))}catch(e){toast(e.message)}}
$('#houseDemo').onclick=()=>loadStructuralExample('examples/vivienda-deck-0.13.estruct');
$('#solidHouseDemo').onclick=()=>loadStructuralExample('examples/portico-maciza-0.19.estruct');
$('#demo-nervada').onclick=()=>loadStructuralExample('examples/losa-nervada.estruct');
$('#demo-casetonada').onclick=()=>loadStructuralExample('examples/losa-casetonada.estruct');
$('#demo-aligerada').onclick=()=>loadStructuralExample('examples/losa-aligerada.estruct');
$('#continua-nervada').onclick=()=>loadStructuralExample('examples/continua-nervada.estruct');
$('#continua-casetonada').onclick=()=>loadStructuralExample('examples/continua-casetonada.estruct');
$('#continua-aligerada').onclick=()=>loadStructuralExample('examples/continua-aligerada.estruct');
$('#mixedHouseDemo').onclick=()=>loadStructuralExample('examples/losas-mixtas-0.20.estruct');
$('#galponDemo').onclick=()=>loadStructuralExample('examples/galpon-dos-porticos-viento.estruct');
$('#galponNecWindDemo').onclick=()=>loadStructuralExample('examples/galpon-viento-nec.estruct');
$('#galponBasesDemo').onclick=()=>loadStructuralExample('examples/galpon-placas-base.estruct');
$('#galponFullWindDemo').onclick=()=>loadStructuralExample('examples/galpon-viento-completo.estruct');
