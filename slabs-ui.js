'use strict';
const slabDialog=$('#slabDialog');let slabSnapshot=null;
function slabSectionRecord(){return model.floorSystem?.sections.find(s=>s.id===$('#slabSection').value)}
function updateSlabDirectionField(){const field=$('#slabPanelFields').querySelector?.('[name="spanAxis"]');if(field)field.disabled=NexoSlabs.catalog[$('#slabType').value].directions===2;}
function showSlabSection(){
 const section=slabSectionRecord(),type=$('#slabType').value,spec=NexoSlabs.catalog[type];
 resetDeck();
 const rib=['ribbed','waffle'].includes(type);
 ribTicket++;$('#ribDesign').hidden=!rib;$('#ribResult').textContent='';
 $('#slabCapability').textContent=rib?'Predimensionamiento local por paño. Usa el contraste del edificio para analizar la continuidad en ETABS y SAFE.':type==='solid_two_way'?'Análisis estático lineal con losas macizas, vigas de borde y diafragmas rígidos. ETABS genera la malla.':spec.analysis?'Tipo con adaptador estático para el piloto. Un cambio requiere recalcular.':'Tipo configurable; cálculo aún no implementado. Su transferencia queda bloqueada.';
 $('#slabDirections').value=String(spec.directions);$('#slabDirections').querySelectorAll?.('option').forEach(o=>o.disabled=['filled_deck','unfilled_deck'].includes(type)&&o.value==='2');
 $('#slabParameters').innerHTML=spec.fields.map(k=>`<label class="field">${esc(NexoSlabs.labels[k])}<input name="${k}" type="number" step="any" value="${section?.parameters[k]!==undefined?esc(section.parameters[k]):''}" required></label>`).join('');
 $('#slabDirectionNote').textContent=spec.directions===2?'Trabaja en X e Y. La dirección única del paño no se usa para representar su comportamiento bidireccional.':['filled_deck','unfilled_deck'].includes(type)?'El steel deck de este modelo trabaja en una dirección. X/Y indica el vano y los nervios.':'Unidireccional: elige el sentido de vano/nervios X o Y.';
 updateSlabScope();updateSlabDirectionField();
}
function updateSlabScope(){const s=slabSectionRecord(),count=model.floorSystem?.panels.filter(p=>p.section===s?.id).length||0;$('#slabScopeNote').textContent=$('#slabScope').value==='shared'?`Definición compartida: editar este tipo afecta a ${count} paños que lo utilizan. Las cargas y el sentido se aplican solo al paño elegido.`:'Solo este paño: si cambias el tipo o sus parámetros se crea una sección independiente. Los otros paños mantienen su configuración.';}
function showSlabReview(panel){
 clearSolidReview();$('#solidExternal').value='';
 const target=$('#slabReview');
 if(!panel){target.innerHTML='';return}
 const rows=NexoSlabs.classify(model),r=rows.find(x=>x.id===panel.id);
 const dir=v=>v==='XY'?'Dos direcciones':v?'Una dirección · '+v:'Indeterminada';
 const fmt=v=>Number.isFinite(v)?Number(v.toFixed(3)):'—';
 const g=r.geometry;
 target.innerHTML=`<h3>Revisión del paño guardado · ${esc(r.id)}</h3>
 <p><strong>${dir(r.suggested)}</strong> · Estimación por apoyos y sistema</p>
 <p>Asignación actual · ${esc(NexoSlabs.catalog[r.type].name)} · ${dir(r.assigned)}</p>
 ${r.notes.map(n=>`<p class="bar-scope-note">${esc(n)}</p>`).join('')}
 <div class="field-grid">
 <div>Entre ejes X × Y<br><b>${fmt(g.width)} × ${fmt(g.depth)} m</b></div>
 <div>Luz libre X × Y<br><b>${fmt(r.spans.X)} × ${fmt(r.spans.Y)} m</b></div>
 <div>Área y cota<br><b>${fmt(g.area)} m² · Z ${fmt(g.z)} m</b></div>
 <div>Espesor total y peso propio<br><b>${fmt(1000*r.thickness)} mm · ${fmt(r.weight)} kN/m²</b></div>
 </div>
 <p>${esc(r.material)} · E ${fmt(r.E)} MPa${r.type==='unfilled_deck'?'':' · f′c '+fmt(r.fc)+' MPa · γ '+fmt(r.gamma)+' kN/m³'}${r.deckMaterial?' · Chapa '+esc(r.deckMaterial)+' · fy '+fmt(r.fy)+' MPa':''}</p>
 <details><summary>Vigas de borde y columnas en vértices</summary>
 ${r.edges.map(e=>`<p>${e.side} · ${esc(e.beam||'Sin viga única')}${e.neighbors.length?' · Compartida con '+e.neighbors.map(esc).join(', '):''}</p>`).join('')}
 ${r.corners.map(c=>`<p>${esc(c.node)} · ${c.columns.map(esc).join(', ')||'Sin columna directa'}</p>`).join('')}
 </details>
 <p class="muted">NEC-SE-HM §7 · Relación entre ejes ${fmt(r.ratio)}. En macizas con cuatro vigas, hasta 2 se considera posible trabajo en dos direcciones. Confirmar rigidez y continuidad. Los cambios se revisan al aplicar.</p>
 <details><summary>Resumen · ${rows.length} paños · ${rows.filter(x=>x.notes.length).length} con avisos</summary>
 ${rows.map(x=>`<p>${esc(x.id)} · ${esc(x.section)} · ${dir(x.suggested)}${x.notes.length?' · Revisar':''}</p>`).join('')}</details>`;
}
function showSlabPanel(){
 const panel=model.floorSystem?.panels.find(p=>p.id===$('#slabPanel').value);$('#slabPanelFields').innerHTML=panel?`<p class="muted">${esc(panel.id)} · ${NexoSlabs.geometry(panel,model).area.toFixed(2)} m² · nodos ${panel.nodes.map(esc).join(' / ')}</p><label class="field">Sentido de vano / nervios<select name="spanAxis" aria-label="Sentido de vano de la losa"><option value="X" ${panel.spanAxis==='X'?'selected':''}>X →</option><option value="Y" ${panel.spanAxis==='Y'?'selected':''}>Y ↑</option></select></label><label class="field">Diafragma<select name="diaphragm">${panel.diaphragm===null?'<option value="">Sin diafragma</option>':''}${model.floorSystem.diaphragms.map(d=>`<option value="${esc(d.id)}" ${d.id===panel.diaphragm?'selected':''}>${esc(d.id)} · Z ${d.z} m</option>`).join('')}</select></label>`+panel.loads.map((l,i)=>`<label class="field">${esc(l.pattern)} · presión Z (kN/m²; negativa hacia abajo)<input name="pressure_${i}" type="number" step="any" value="${l.value}" required></label><label class="field">Fuente de ${esc(l.pattern)}<input name="pressureSource_${i}" value="${esc(l.source)}" required></label>`).join(''):'<p>No hay paños. Carga la vivienda o un proyecto con losas para editar su geometría.</p>';updateSlabDirectionField();showSlabReview(panel);
}
function loadSlabDefinition(){const s=slabSectionRecord();if(!s)return;$('#slabType').value=s.type;$('#slabMaterial').value=s.material;$('#slabDeckMaterial').value=s.deckMaterial||'';$('#slabSource').value=s.source;$('#slabName').value=s.name;showSlabSection();}
function openSlabs(panelId=null){
 const system=model.floorSystem,p=system?.panels.find(p=>p.id===panelId)||system?.panels.find(p=>p.id===selected)||system?.panels[0];slabSnapshot=JSON.stringify(model);
 $('#floorMeshSize').value=system?.meshSize??'';
 $('#slabSection').innerHTML=(system?.sections||[]).map(s=>`<option value="${esc(s.id)}">${esc(s.id)} · ${esc(s.name)}</option>`).join('');$('#slabPanel').innerHTML=(system?.panels||[]).map(p=>`<option value="${esc(p.id)}">${esc(p.id)}</option>`).join('');$('#slabSection').value=p?.section||system?.sections[0]?.id||'';$('#slabPanel').value=p?.id||'';
 $('#slabType').innerHTML=Object.entries(NexoSlabs.catalog).map(([id,s])=>`<option value="${id}">${esc(s.name)}</option>`).join('');$('#slabMaterial').innerHTML=model.materials.map(m=>`<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');$('#slabDeckMaterial').innerHTML=model.materials.filter(m=>m.type==='steel').map(m=>`<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');$('#slabScope').value='panel';$('#slabApply').disabled=!system;$('#slabError').textContent='';
 if(system)loadSlabDefinition();else{$('#slabType').value='filled_deck';showSlabSection();}showSlabPanel();if(typeof showSlabStep==='function')showSlabStep('setup');slabDialog.showModal();
}
function rotateSelectedSlab(){const p=model.floorSystem?.panels.find(p=>p.id===selected);if(!p)return;const s=model.floorSystem.sections.find(s=>s.id===p.section);if(NexoSlabs.catalog[s.type].directions===2)return;applyChange('Sentido de losa '+p.id,m=>Object.assign(m,NexoSlabs.edit(m,{panelId:p.id,spanAxis:p.spanAxis==='X'?'Y':'X'})));}
function renderSlabInspector(){const panel=model.floorSystem?.panels.find(p=>p.id===selected);if(!panel)return false;const s=model.floorSystem.sections.find(s=>s.id===panel.section),spec=NexoSlabs.catalog[s.type],g=NexoSlabs.geometry(panel,model);$('#properties').innerHTML=`<div class="eyebrow">LOSA SELECCIONADA</div><h3 class="selection-title">${esc(panel.id)}</h3><div class="selection-sub">${esc(spec.name)}</div><button id="inspectSlabEdit" class="primary full">Editar losa y tipo</button><div class="slab-direction-card">${spec.directions===2?'↔ ↕':'X'===panel.spanAxis?'↔':'↕'}<small>${spec.directions===2?'Bidireccional · X + Y':'Unidireccional · '+panel.spanAxis}</small></div><button id="inspectSlabRotate" class="full" ${spec.directions===2?'disabled':''}>Alternar sentido X / Y</button><div class="property-row"><span>Sección</span><b>${esc(s.id)}</b></div><div class="property-row"><span>Área</span><b>${g.area.toFixed(2)} m²</b></div><div class="property-row"><span>Cota</span><b>${g.z.toFixed(2)} m</b></div><div class="property-row"><span>Diafragma</span><b>${esc(panel.diaphragm??'Sin diafragma')}</b></div><p class="note">La edición abre este paño. Los parámetros de tipo se aíslan por defecto; las cargas y el sentido pertenecen a este paño.</p>`;$('#inspectSlabEdit').onclick=()=>openSlabs(panel.id);$('#inspectSlabRotate').onclick=rotateSelectedSlab;return true;}
function reviewRibs(auto){
 const view=$('#ribResult');
 try{
  if(slabSnapshot!==JSON.stringify(model))throw Error('El proyecto cambió. Vuelve a abrir la losa.');
  const form=new FormData($('#slabForm')),type=$('#slabType').value;
  const p=model.floorSystem.panels.find(v=>v.id===$('#slabPanel').value);
  // Los datos provisionales solo se usan para clasificar la dirección antes de proponer dimensiones.
  const baseline=type==='ribbed'?{ribWidth:.14,ribSpacing:.5}:{ribWidthX:.14,ribWidthY:.14,spacingX:.5,spacingY:.5};
  const parameters=auto?{...baseline,topping:.08,ribDepth:.17}:
   Object.fromEntries(NexoSlabs.catalog[type].fields.map(k=>[k,Number(form.get(k))]));
  const loads=p.loads.map((l,i)=>({...l,value:Number(form.get('pressure_'+i))}));
  const draft=NexoSlabs.edit(model,{panelId:p.id,sectionId:$('#slabSection').value,loads,
   spanAxis:type==='waffle'?p.spanAxis:String(form.get('spanAxis')),
   definition:{type,material:$('#slabMaterial').value,parameters,source:'Vista previa de nervios',name:'Nervios'}});
  const a=NexoRibs.design(draft,p.id,{auto});
  if(auto){
   for(const [key,value] of Object.entries(a.params))$('#slabParameters').querySelector('[name="'+key+'"]').value=value;
   $('#slabName').value=NexoSlabs.catalog[type].name+' · '+Math.round(1000*a.h)+' mm';
   $('#slabSource').value='Nexo · predimensión por paño aislado, verificar continuidad y flecha';
   $('#slabScope').value='panel';updateSlabScope();
  }
  const fmt=x=>+x.toFixed(3),bars=b=>b.count+' Ø'+b.dia+' ('+Math.round(b.As)+' mm²)';
  view.innerHTML=`<h3>${esc(p.id)} · ${auto?'Propuesta sin guardar':'Revisión de los valores del formulario'}</h3>
   <p>Canto ${fmt(a.h*1000)} mm · Capa ${fmt(a.t*1000)} mm · Peso propio ${fmt(a.weight)} kN/m²</p>
   <p>${a.cases.map(c=>esc(c.id)+' · '+fmt(c.q)).join(' / ')} kN/m² · Gobierna <b>${esc(a.governing.id)}</b></p>
   ${a.ribs.map(b=>`<h4>Nervios ${b.axis} · ${fmt(b.b*1000)} mm cada ${fmt(b.pitch*1000)} mm</h4>
    <p>Inferior ${bars(b.bottom)} · Superior ${bars(b.top)}</p>
    <p>Mu ±${fmt(b.mu)} kN·m · φMn inferior / superior ${fmt(b.bottom.capacity)} / ${fmt(b.top.capacity)} kN·m<br>
    Vu ${fmt(b.vu)} kN · φVc ${fmt(b.vc)} kN</p>`).join('')}
   <p>Capa de compresión · Ø8 cada ${a.mesh.step} mm en X e Y · ${fmt(a.mesh.As)} mm²/m</p>
   <p>Paño aislado, carga uniforme por eje, acero 420 MPa. Malla centrada. Incluir el peso del aligerante permanente como presión y revisarlo si cambia la geometría. Revisar continuidad, flechas, anclajes, apoyos y cargas locales. Aplica los cambios para guardar la geometría.</p>`;
 }catch(error){view.textContent=error.message}
}
let deckTicket=0;
let deckChoice=null;
function clearDeckChoice(){
 deckChoice=null;
 $('#deckUseEC').disabled=true;
}
function commercialSummary(x){
 if(!x)return '';
 return '<h4>'+esc(x.profile)+' · Fy '+x.fy+' MPa · canto '+x.total+' mm</h4>'+
 '<p>Ficha a '+x.spanColumn.toFixed(1)+' m · demanda ajustada '+x.demand.toFixed(3)+' / capacidad '+x.limit.toFixed(3)+' kPa. Luz máxima de obra en vano simple '+x.maxSpan+' m. '+(x.fit?'Dentro del filtro comercial.':'Revisar '+esc(x.reasons.join(', '))+'.')+'</p>'+
 '<p>Trapecio equivalente por volumen. Confirmar sección suministrada, apoyos de 50 mm en extremos y 100 mm interiores, fijaciones y puntales. No incluye voladizos ni continuidad negativa.</p>';
}
$('#deckSelectEC').onclick=()=>{
 clearDeckChoice();
 const out=$('#deckResults'),id=$('#slabPanel').value,ticket=++deckTicket;
 try{
  if(slabSnapshot!==JSON.stringify(model))throw Error('Abre de nuevo el paño.');
  const data=new FormData($('#slabForm')),options=deckOptions(data)||{};
  const p=model.floorSystem.panels.find(x=>x.id===id);
  const draft=NexoSlabs.edit(model,{panelId:id,spanAxis:data.get('spanAxis'),loads:p.loads.map((x,i)=>({...x,
   value:Number(data.get('pressure_'+i)),source:String(data.get('pressureSource_'+i)||x.source)})),
   deckDesign:Object.fromEntries(Object.entries(options).filter(([k])=>['lines','cover','work','point','bare'].includes(k)))});
  const z=NexoDeckEC.select(draft,id,{code:$('#deckECProduct').value,h:Number($('#deckECHeight').value),
   lines:options.lines,priority:$('#deckECPriority').value});
  const valid=z.candidates.filter(c=>c.fit);
  out.innerHTML='<h4>'+valid.length+' alternativas preliminares de '+(z.candidates.length+z.errors.length)+'</h4>'+
   (z.best?'<p>Propuesta sin aplicar. Se sustituirá el perfil y su ficha solo en '+esc(id)+'. La selección incluye las presiones y el sentido indicados en el formulario.</p>'+deckSummary(z.review):
    '<p>No hay alternativa aplicable. Revisa las restricciones, la luz o las cargas.</p>')+
   '<details><summary>Comparar alternativas</summary><div class="deck-table" role="region" aria-label="Alternativas de steel deck" tabindex="0"><table><thead><tr><th scope="col">Perfil</th><th scope="col">Capa (mm)</th><th scope="col">Peso (kN/m²)</th><th scope="col">Líneas de puntales</th><th scope="col">Filtro preliminar</th></tr></thead><tbody>'+
   z.candidates.map(c=>'<tr><td>'+esc(c.profile)+'</td><td>'+c.h+'</td><td>'+c.weight.toFixed(2)+'</td><td>'+c.lines+'</td><td>'+(c.fit?'Admisible para revisión':esc(c.reasons.join(', ')))+'</td></tr>').join('')+'</tbody></table></div>'+
   [...new Set(z.errors)].map(m=>'<p>'+esc(m)+'</p>').join('')+'</details>';
  if(z.best){deckChoice={ticket,id,updated:z.applied};$('#deckUseEC').disabled=false}
 }catch(e){out.textContent=e.message}
};
$('#deckUseEC').onclick=()=>{
 const pick=deckChoice;
 if(!pick||pick.ticket!==deckTicket||pick.id!==$('#slabPanel').value||slabSnapshot!==JSON.stringify(model)){
  clearDeckChoice();$('#deckResults').textContent='La selección cambió. Vuelve a comparar.';return;
 }
 if(applyChange('Deck comercial '+pick.id,m=>Object.assign(m,pick.updated))){
  slabDialog.close();openSlabs(pick.id);if(typeof showSlabStep==='function')showSlabStep('design');
  $('#deckResults').innerHTML=deckSummary(NexoDeck.review(model,pick.id));
  $('#slabError').textContent='Selección aplicada. Guarda el proyecto y repite la estática en ETABS.';
 }
};
function resetDeck(){
 clearDeckChoice();
 if(typeof NexoDeckEC!=='undefined'){
  $('#deckECProduct').innerHTML='<option value="">Todos los perfiles</option>'+NexoDeckEC.products.map(v=>'<option value="'+v.code+'">'+esc(v.name)+'</option>').join('');
  $('#deckECHeight').innerHTML='<option value="">Automático</option>'+NexoDeckEC.products[0].rows.map(([h])=>'<option value="'+h+'">'+h+' mm</option>').join('');
 }
 deckTicket++;
 const active=$('#slabType').value==='filled_deck';
 $('#deckDesign').hidden=!active;
 $('#deckResults').textContent='';
 if(!active){$('#deckFields').innerHTML='';return}
 const p=model.floorSystem?.panels.find(x=>x.id===$('#slabPanel').value);
 const o=p?.deckDesign||{};
 $('#deckFields').innerHTML=Object.entries(NexoSlabs.deckFields).map(([k,[name,min]])=>
  '<label class="field">'+esc(name)+'<input type="number" step="'+(k==='lines'?'1':'any')+'" min="'+min+'" name="deck_'+k+'" placeholder="'+({work:0.96,bare:2.4,point:2.19,cover:25,lines:'Automático'}[k]??'Sin ficha')+'" value="'+(o[k]??'')+'"></label>').join('')+
  '<label class="field">Ficha técnica y ensayo aplicables<input name="deck_reference" maxlength="300" value="'+esc(o.reference||'')+'"></label>';
}
function deckOptions(data){
 const o={};
 for(const k of [...Object.keys(NexoSlabs.deckFields),'reference']){
  const v=String(data.get('deck_'+k)??'').trim();
  if(v)o[k]=k==='reference'?v:Number(v);
 }
 return Object.keys(o).length?o:null;
}
function deckSummary(v){
 const fmt=x=>x==null?'pendiente':Number(x.toFixed(2)),{form:f,composite:c,ultimate:u,backup:b,mesh:w}=v;
 return commercialSummary(v.catalog)+'<h4>'+esc(v.id)+' · '+v.axis+' · '+fmt(v.L)+' m entre ejes · '+fmt(v.weight)+' kN/m² propios</h4>'+
 '<p><b>Construcción</b> · Chapa sin puntales, flecha '+fmt(f.free.service.delta)+' mm frente a '+fmt(f.free.limit)+' mm. '+(f.free.fit?'Supera el filtro preliminar.':'Requiere revisión.')+'</p>'+
 '<p>Propuesta de líneas de apuntalamiento '+(f.proposal??'sin solución')+' · evaluadas '+f.selected.lines+' · vano '+fmt(f.selected.L)+' m. '+f.selected.governing+' gobierna flexión. Mu '+fmt(f.selected.M)+' / resistencia '+fmt(f.mr)+' kN·m/m. Vu '+fmt(f.selected.V)+' kN/m. Reacción de referencia '+fmt(f.selected.bearing)+' kN/m. Flecha '+fmt(f.selected.service.delta)+' / '+fmt(f.selected.limit)+' mm. '+(f.selected.fit?'':'Fuera del filtro. ')+(v.catalog?'Propiedades de catálogo. Revisar apoyo local.':f.documented?'Datos declarados.':'Falta ficha. Estimación geométrica sin verificar pandeo ni apoyo.')+'</p>'+
 '<p><b>Losa endurecida</b> · '+esc(u.source)+' · '+fmt(u.q)+' kN/m² · Mu '+fmt(u.M)+' kN·m/m · Vu '+fmt(u.V)+' kN/m. '+(v.catalog?'Flexión de ficha ':'Flexión ideal ')+fmt(c.ideal)+' kN·m/m. Flecha incremental de uso '+fmt(c.liveDelta)+' / '+fmt(c.liveLimit)+' mm. Flecha acumulada estimada '+fmt(c.stagedDelta)+' mm sin fluencia.</p>'+
 '<p>'+((c.ideal!=null&&u.M>c.ideal)||c.liveDelta>c.liveLimit?'No supera el filtro de acción compuesta. ':'')+(v.catalog?'Revisar condiciones de adherencia y cortante del producto.':c.fit===null?'Acción compuesta pendiente de ficha, adherencia o sección aplicable.':c.fit?'Dentro de las capacidades declaradas.':'Supera las capacidades declaradas.')+'</p>'+
 '<p><b>Alternativa sin crédito de chapa</b> · '+(b?'1 Ø'+b.dia+' por greca · '+fmt(b.As)+' mm²/m · flecha de uso '+fmt(b.liveDelta)+' mm · acumulada estimada '+fmt(b.stagedDelta)+' mm, revisar servicio total':'Sin solución de una barra por greca')+'. '+(w?'Malla Ø8 cada '+w.step+' mm en ambos sentidos.':'Revisar espacio para malla.')+'</p>';
}
function deckPreview(propose){
 clearDeckChoice();
 deckTicket++;
 const out=$('#deckResults');
 try{
  const id=$('#slabPanel').value;
  if(slabSnapshot!==JSON.stringify(model))throw Error('El proyecto cambió. Abre de nuevo la losa.');
  const data=new FormData($('#slabForm')),p=model.floorSystem.panels.find(p=>p.id===id);
  const parameters=Object.fromEntries(NexoSlabs.catalog.filled_deck.fields.map(k=>[k,Number(data.get(k))]));
  const draft=NexoSlabs.edit(model,{panelId:id,sectionId:$('#slabSection').value,spanAxis:data.get('spanAxis'),
   loads:p.loads.map((v,i)=>({...v,value:Number(data.get('pressure_'+i))})),deckDesign:deckOptions(data),
   definition:{type:'filled_deck',source:$('#slabSource').value||slabSectionRecord().source,material:$('#slabMaterial').value,deckMaterial:$('#slabDeckMaterial').value,parameters}});
  const a=NexoDeck.review(draft,id);
  if(!propose){out.innerHTML=deckSummary(a);return}
  if(a.catalog)throw Error('Usa Comparar catálogo para cambiar el producto.');
  const z=NexoDeck.propose(draft,id);
  if(!z)throw Error('No se encontró alternativa con barras hasta 200 mm sobre cresta.');
  $('#slabParameters').querySelector('[name="topping"]').value=z.mm/1000;
  $('#slabScope').value='panel';updateSlabScope();
  $('#slabName').value='Deck · '+z.mm+' mm sobre cresta';
  $('#slabSource').value='Propuesta preliminar de Nexo. Revisar ficha, apuntalamiento y repetir análisis.';
  out.innerHTML='<p>Propuesta sin guardar · '+z.mm+' mm sobre cresta. Aplica al paño y repite la estática.</p>'+deckSummary(z.review);
 }catch(e){out.textContent=e.message}
}
$('#deckCheck').onclick=()=>deckPreview(false);
$('#deckAuto').onclick=()=>deckPreview(true);
$('#deckNative').onclick=async()=>{
 clearDeckChoice();
 const ticket=++deckTicket,snapshot=JSON.stringify(model),id=$('#slabPanel').value,out=$('#deckResults');
 if(snapshot!==slabSnapshot){out.textContent='Abre la losa de nuevo.';return}
 if(!confirm('Se contrastarán franjas equivalentes del proyecto aplicado. Guarda y cierra ETABS y SAFE. Los cambios del formulario sin aplicar quedan fuera.'))return;
 $('#deckNative').disabled=true;out.textContent='Calculando franjas en ETABS y SAFE…';
 try{
  const x=await requestEtabs('/api/project/deck-strips',{model:JSON.parse(snapshot),id});
  if(ticket!==deckTicket)return;
  if(snapshot!==JSON.stringify(model))throw Error('La revisión cambió. Repite el ensayo.');
  out.innerHTML=deckSummary(x.original)+'<p>'+x.checks.filter(c=>c.pass).length+' de '+x.checks.length+' comparaciones de franjas dentro de tolerancia. Incluye la alternativa cuando existe. No comprueba adherencia ni resistencia del producto. Ensayo '+esc(x.job)+'</p>';
 }catch(e){if(ticket===deckTicket)out.textContent=e.message}
 finally{$('#deckNative').disabled=false}
};
let ribTicket=0;
$('#ribBuilding').onclick=async()=>{
 const snapshot=JSON.stringify(model),output=$('#ribResult'),ticket=++ribTicket;
 if(snapshot!==slabSnapshot){output.textContent='Abre de nuevo la losa.';return}
 if(!confirm('Se analizará el proyecto aplicado en copias nuevas de ETABS y SAFE. Los cambios pendientes del formulario no se incluyen. Guarda y cierra ambos programas antes de continuar.'))return;
 $('#ribBuilding').disabled=true;
 output.textContent='Transfiriendo el pórtico y los nervios a ETABS y SAFE. Puede tardar varios minutos…';
 try{
  const data=await requestEtabs('/api/project/rib-building',{model:JSON.parse(snapshot)});
  if(ticket!==ribTicket)return;
  if(JSON.stringify(model)!==snapshot)throw Error('El proyecto cambió. Repite el análisis.');
  const fmt=n=>n.toFixed(2),items=data.checks;
  const messages=new Set(items.flatMap(c=>[...c.etabs.issues,...c.safe.issues]));
  output.innerHTML='<h3>Edificio · ETABS y SAFE</h3><p>Versiones '+data.versions.map(esc).join(' / ')+
   ' · '+items.filter(c=>c.forcesOK).length+' de '+items.length+' nervios dentro de tolerancia. Ensayo '+esc(data.id)+'</p>'+
   '<p>Valores por nervio en orden ETABS / SAFE. Flechas calculadas por Nexo respecto a la cuerda. La flecha diferida considera solo G sostenida. Revisión preliminar.</p>'+
   [...messages].map(m=>'<p role="alert">'+esc(m)+'</p>').join('')+
   items.map(({etabs:a,safe:b,forcesOK,top,bottom})=>{
    const pair=k=>fmt(a[k])+' / '+fmt(b[k]);
    const ok=forcesOK&&[a,b].every(r=>r.capacity&&r.areaOK&&r.live<=r.liveLimit);
    return '<details><summary>'+esc(a.panel)+' · '+a.axis+a.rib+' · '+(ok?'Revisión preliminar':'Revisar')+'</summary>'+
     '<p>M+ '+pair('positive')+' · |M−| '+pair('negative')+' · |M−| compartido '+pair('joint')+' kN·m · V '+pair('shear')+' kN · T '+pair('torsion')+' kN·m</p>'+
     '<p>As superior '+pair('top')+' e inferior '+pair('bottom')+' mm². Nexo propone '+top.count+'Ø'+top.dia+' arriba y '+bottom.count+'Ø'+bottom.dia+' abajo, con '+fmt(a.providedTop)+' y '+fmt(a.providedBottom)+' mm² respectivamente. Áreas con avisos o datos incompletos pendientes de validar.</p>'+
     '<p>Flecha inmediata '+pair('immediate')+' mm · incremento de uso '+pair('live')+' mm frente a L/360 = '+fmt(a.liveLimit)+' mm · total estimado a largo plazo '+pair('longTerm')+' mm.</p></details>';
   }).join('');
 }catch(error){if(ticket===ribTicket)output.textContent=error.message}
 finally{$('#ribBuilding').disabled=false}
};
$('#ribAuto').onclick=()=>reviewRibs(true);
$('#ribCheck').onclick=()=>reviewRibs(false);
$('#slabForm').oninput=()=>{clearDeckChoice();deckTicket++;$('#deckResults').textContent='';ribTicket++;$('#ribResult').textContent=''};

$('#openSlabs').onclick=()=>openSlabs();$('#closeSlabs').onclick=()=>slabDialog.close();$('#slabType').onchange=()=>{const type=$('#slabType').value;$('#slabMaterial').value=model.materials.find(m=>m.type===(type==='unfilled_deck'?'steel':'concrete'))?.id||'';showSlabSection();};$('#slabPanel').onchange=()=>{const p=model.floorSystem.panels.find(p=>p.id===$('#slabPanel').value);$('#slabSection').value=p.section;loadSlabDefinition();showSlabPanel();};$('#slabSection').onchange=loadSlabDefinition;$('#slabScope').onchange=updateSlabScope;
$('#slabDirections').onchange=()=>{const type=$('#slabType').value,two=$('#slabDirections').value==='2';if(['filled_deck','unfilled_deck'].includes(type)){$('#slabDirections').value='1';return;}$('#slabType').value=['solid_one_way','solid_two_way'].includes(type)?two?'solid_two_way':'solid_one_way':two?'waffle':'ribbed';showSlabSection();};
$('#slabForm').onsubmit=e=>{e.preventDefault();try{
 if(slabSnapshot!==JSON.stringify(model))throw Error('El proyecto cambió. Cierra y vuelve a abrir la losa.');const data=new FormData(e.target),type=$('#slabType').value,parameters=Object.fromEntries(NexoSlabs.catalog[type].fields.map(k=>{const v=String(data.get(k)??'').trim();if(!v||!Number.isFinite(Number(v)))throw Error('Completa '+NexoSlabs.labels[k]);return [k,Number(v)];})),p=model.floorSystem.panels.find(p=>p.id===$('#slabPanel').value),definition={name:$('#slabName').value.trim(),type,material:$('#slabMaterial').value,parameters,source:$('#slabSource').value.trim()};if(['filled_deck','unfilled_deck'].includes(type))definition.deckMaterial=$('#slabDeckMaterial').value;
 const mesh=data.get('floorMeshSize');
 const spec={panelId:p.id,deckDesign:type==='filled_deck'?deckOptions(data):null,sectionId:$('#slabSection').value,scope:$('#slabScope').value,definition,spanAxis:NexoSlabs.catalog[type].directions===2?p.spanAxis:String(data.get('spanAxis')),diaphragm:data.get('diaphragm')||p.diaphragm,loads:p.loads.map((l,i)=>({...l,value:Number(data.get('pressure_'+i)),source:String(data.get('pressureSource_'+i)||'').trim()})),meshSize:mesh==null?undefined:mesh===''?null:Number(mesh)};const prepared=NexoSlabs.edit(model,spec);
 if(applyChange('Losa '+p.id+' actualizada',m=>Object.assign(m,prepared))){slabSnapshot=JSON.stringify(model);const current=model.floorSystem.panels.find(v=>v.id===p.id);$('#slabSection').innerHTML=model.floorSystem.sections.map(s=>`<option value="${esc(s.id)}">${esc(s.id)} · ${esc(s.name)}</option>`).join('');$('#slabSection').value=current.section;loadSlabDefinition();showSlabPanel();$('#slabError').textContent='Cambios guardados. Se requiere recalcular.';}
 }catch(error){$('#slabError').textContent=error.message;}};

// Revisión de macizas sobre el proyecto aplicado, independiente del borrador del formulario.
let slabDesignTicket=0;
function clearSolidReview(){
 slabDesignTicket++;
 $('#solidReview').innerHTML='';
}
$('#slabDesign').oninput=clearSolidReview;
function showStripComparison(panel){
 const fmt=v=>Number.isFinite(v)?v.toFixed(2):'—';
 const wrap=(headers,rows)=>'<div style="overflow:auto"><table><thead><tr>'+headers.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+
  rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(String(x))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 let html='';
 const rows=(panel.cases||[]).flatMap(c=>(c.strips||[]).map(t=>[c.combo,t.name,fmt(t.width),fmt(t.top),fmt(t.bottom)]));
 if(rows.length)html+='<details><summary>ETABS · momentos por franja</summary><p>A recorre X y B recorre Y. Bandas 1 y 3 laterales, 2 central. Se incluye la torsión dentro de cada corte.</p>'+
  wrap(['Caso','Franja','Ancho m','Sup.','Inf.'],rows)+'</details>';
 if(rows.length){
  const c=panel.contrast;
  html+=c?'<details><summary>ETABS · '+fmt(c.size*1000)+' y '+fmt(c.current*1000)+' mm · '+(c.converged?'Mallas compatibles':'Revisar malla')+'</summary>'+
   wrap(['Caso','Banda','Cara','Inicial','Fina','Δ máx.'],c.differences.map(t=>[t.combo,t.name,t.face==='top'?'Sup.':'Inf.',fmt(t.before),fmt(t.value),fmt(t.limit)+(t.ok?'':' · revisar')]))+'</details>':
   '<p>Sin contraste de malla ETABS. Analiza primero otra malla más gruesa del mismo proyecto con tamaño explícito.</p>';
 }
 const safe=panel.safe;
 if(!safe)return html;
 const [a,b]=safe.passes;
 html+='<h4>SAFE '+esc(b.version)+' · '+(safe.converged?'Mallas compatibles':'Revisar sensibilidad de malla')+'</h4>'+
  '<p>Pasos objetivo '+fmt(a.mesh)+' y '+fmt(b.mesh)+' m. Diferencias fuera de tolerancia · '+safe.differences.filter(t=>!t.ok).length+'.</p>'+
  '<p>Armado requerido por SAFE en la malla fina. Mu en kN·m/m y As en mm²/m.</p>'+
  wrap(['Franja','Mu sup.','Mu inf.','As sup.','As inf.','Estado'],b.bands.map(t=>[t.name,fmt(t.top.moment),fmt(t.bottom.moment),fmt(t.top.as),fmt(t.bottom.as),t.ok?'OK':'Revisar']))+
  (safe.centers?.length?'<details><summary>Centro del vano · flexión sin torsión (kN·m/m)</summary>'+
   wrap(['Caso','Franja','ETABS','SAFE','SAFE − ETABS'],safe.centers.map(t=>[t.combo,t.name,fmt(t.etabs),fmt(t.safe),fmt(t.delta)]))+'</details>':'')+
  '<details><summary>Contraste de armado y mallas</summary>'+
  wrap(['Cara','As Nexo','As SAFE máx.','Cubre As y Mu'],panel.bars.map(v=>[(v.face==='top'?'Sup. ':'Inf. ')+v.axis,fmt(v.provided),fmt(v.safeAs),v.covers?'Sí':'Revisar']))+
  wrap(['Franja','Magnitud','Inicial','Fina','Δ máx.'],safe.differences.map(t=>[t.name,t.key.replace('bottom','inf.').replace('top','sup.'),fmt(t.x),fmt(t.y),fmt(t.limit)+(t.ok?'':' · revisar')]))+'</details>';
 return html;
}
async function reviewSolidSlabs(read,safe=false){
 clearSolidReview();
 const output=$('#solidReview'),ticket=slabDesignTicket,snapshot=JSON.stringify(model);
 output.textContent=safe?'Ejecutando dos mallas en SAFE. Puede tardar varios minutos…':read?'Buscando resultados verificados…':'Calculando espesores…';
 try{
  const options={cover:Number($('#solidCover').value),sizes:$('#solidSizes').value.trim().split(/\s+/).map(Number),
   spacing:$('#solidStep').value?Number($('#solidStep').value):undefined,external:$('#solidExternal').value};
  const data=await requestEtabs('/api/project/rc-slabs'+(safe?'/safe':read?'':'/preview'),{model:JSON.parse(snapshot),options});
  if(ticket!==slabDesignTicket)return;
  if(JSON.stringify(model)!==snapshot)throw Error('El proyecto cambió. Repite la revisión.');
  const fmt=n=>n==null?'—':n.toFixed(2);
  const changes=data.panels.filter(p=>p.proposed>p.h&&!p.reason);
  output.innerHTML=(read?'<p>ETABS '+esc(data.version)+' · '+esc(data.sourceHash.slice(0,12))+'</p>':'')+
   data.panels.map(p=>`<section><h3>${esc(p.id)} · ${esc(p.assigned)} · ${p.h} mm</h3>
   <p>Predimensión · ${p.proposed??'—'} mm ${p.h<p.proposed?' · Revisar espesor y volver a analizar':''}</p>
   ${[p.reason,...p.notes].filter(Boolean).map(n=>'<p class="bar-scope-note">'+esc(n)+'</p>').join('')}
   ${p.bars?`<p>${p.cases.map(c=>esc(c.combo)+' · '+fmt(c.q)+' kN/m²').join(' | ')}</p>
    <div style="overflow:auto"><table><thead><tr><th>Cara</th><th>Origen</th><th>Mu</th><th>Ø / paso</th><th>As</th><th>φMn</th></tr></thead>
    <tbody>${p.bars.map(b=>`<tr><td>${b.face==='top'?'Sup.':'Inf.'} ${b.axis}</td><td>${esc(b.combo)}${b.mu>b.internal?' · gobierna externo':''}</td><td>${fmt(b.mu)}</td><td>${b.dia} / ${b.step}</td><td>${fmt(b.provided)}</td><td>${fmt(b.capacity)}</td></tr>`).join('')}</tbody></table></div>
    <details><summary>Cálculo por metro</summary>${p.bars.map(b=>`<p>${b.face==='top'?'Superior':'Inferior'} ${b.axis} · d ${fmt(b.d)} mm · Mu interno ${fmt(b.internal)} · externo ${fmt(b.external)} kN·m/m · As mín. ${fmt(b.min)} · requerida ${fmt(b.required)} mm²/m</p>`).join('')}</details>`:''}${showStripComparison(p)}</section>`).join('');
  if(changes.length){
   const button=document.createElement('button');
   button.type='button';
   button.textContent='Aumentar espesores y retirar resultados · '+changes.map(p=>p.id).join(', ');
   button.onclick=()=>{
    try{
     if(snapshot!==JSON.stringify(model)||ticket!==slabDesignTicket)throw Error('Repite la revisión de losas.');
     if(!confirm('Se actualizarán los espesores propuestos en el proyecto aplicado. Se descartarán ediciones pendientes del formulario y será necesario repetir el análisis.'))return;
     let updated=model;
     for(const p of changes)updated=NexoSlabs.edit(updated,{panelId:p.id,definition:{name:'Maciza '+p.assigned+' · '+p.proposed+' mm',parameters:{thickness:p.proposed/1000},source:'Predimensión de losa maciza · confirmar flechas y volver a calcular'}});
     if(applyChange('Predimensionar losas macizas',draft=>Object.assign(draft,updated))){
      slabDialog.close();openSlabs(changes[0].id);$('#slabError').textContent='Espesores actualizados. Repite la estática en ETABS.';
     }
    }catch(e){output.textContent=e.message}
   };
   output.append(button);
  }
 }catch(e){if(ticket===slabDesignTicket)output.textContent=e.message}
}
$('#solidPreview').onclick=()=>reviewSolidSlabs(false);
$('#solidSafe').onclick=()=>{
 if(confirm('Se crearán copias de cada paño macizo y se ejecutará SAFE. Guarda y cierra cualquier sesión de SAFE antes de continuar.'))reviewSolidSlabs(true,true);
};
$('#solidCalculate').onclick=()=>reviewSolidSlabs(true);
