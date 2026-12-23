'use strict';
// Paneles de trabajo; no cambia entradas ni resultados de ingeniería.
function setWorkspacePanel(panel,open){
 const body=document.body,flag=panel==='project'?'sidebar-open':'inspector-open';
 if(open){body.classList.remove(panel==='project'?'inspector-open':'sidebar-open')}
 body.classList.toggle(flag,open);$('#toggleProject').setAttribute('aria-expanded',String(body.classList.contains('sidebar-open')));$('#toggleInspector').setAttribute('aria-expanded',String(body.classList.contains('inspector-open')));$('#workspaceScrim').hidden=!(body.classList.contains('sidebar-open')||body.classList.contains('inspector-open'));
}
function closeWorkspacePanels(){setWorkspacePanel('project',false);setWorkspacePanel('inspector',false)}
$('#toggleProject').onclick=()=>{
 const open=!document.body.classList.contains('sidebar-open');
 expandWorkspace(false);
 setWorkspacePanel('project',open);
};$('#closeProject').onclick=()=>setWorkspacePanel('project',false);
$('#toggleInspector').onclick=()=>setWorkspacePanel('inspector',!document.body.classList.contains('inspector-open'));$('#closeInspector').onclick=()=>setWorkspacePanel('inspector',false);$('#workspaceScrim').onclick=closeWorkspacePanels;
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeWorkspacePanels()});
const stageTitles={
 project:['Proyecto','Vista general'],
 model:['Modelo','Edición del modelo'],
 analysis:['Cálculo','Cargas y análisis'],
 review:['Revisión y diseño','Resultados y diseño']
};
const focusWorkspace=$('#focusWorkspace');
function expandWorkspace(expand){
 closeWorkspacePanels();
 document.body.classList.toggle('viewer-expanded',expand);
 focusWorkspace.setAttribute('aria-pressed',String(expand));
 focusWorkspace.querySelector('span').textContent=expand?'Mostrar paneles':'Ampliar visor';
}
focusWorkspace.onclick=()=>expandWorkspace(!document.body.classList.contains('viewer-expanded'));
$('#workspaceAlerts').onclick=()=>{
 expandWorkspace(false);
 activatePanel('alerts');
 if(matchMedia('(max-width:1150px)').matches)setWorkspacePanel('inspector',true);
 $('#inspector [data-panel="alerts"]').focus();
};
$('#findSelection').onclick=()=>{
 expandWorkspace(false);
 if(matchMedia('(max-width:760px)').matches)setWorkspacePanel('project',true);
 const locate=()=>Array.from($('#elements').querySelectorAll('[data-id]')).find(el=>el.dataset.id===selected);
 if(!locate()){
  $('#search').value='';
  $('#typeFilter').value='all';
  renderList();
  toast('Se quitaron los filtros del explorador para localizar la selección.');
 }
 const item=locate();
 item?.scrollIntoView({block:'nearest'});
 item?.focus({preventScroll:true});
};
const stageNav=$('#workspaceStages');
function setWorkspaceStage(stage){
 const panel=document.querySelector(`[data-stage-panel="${stage}"]`);
 if(!panel)return;
 if(stage!=='analysis'&&typeof windPick!=='undefined'&&windPick)cancelWindPicking({redraw:false});
 if(stage!=='model'&&typeof geometryPick!=='undefined'&&geometryPick)cancelGeometryPick({redraw:false});
 if(stage!=='model'&&barSelectionMode){
  barSelectionMode=false;
  if(typeof renderBarSelection==='function')renderBarSelection();
 }
 document.body.dataset.workspaceStage=stage;
 $('#toolHeading').textContent=stageTitles[stage][0];
 $('#stageTitle').textContent=stageTitles[stage][1];
 for(const button of stageNav.querySelectorAll('[data-stage]')){
  button.setAttribute('aria-pressed',String(button.dataset.stage===stage));
 }
 for(const item of document.querySelectorAll('[data-stage-panel]'))item.hidden=item!==panel;
 if(typeof updateSteelReview==='function')updateSteelReview();
 draw();
}
stageNav.onclick=event=>{
 const button=event.target.closest('[data-stage]');
 if(!button)return;
 expandWorkspace(false);
 setWorkspaceStage(button.dataset.stage);
 if(matchMedia('(max-width:760px)').matches)setWorkspacePanel('project',true);
};
setWorkspaceStage('project');
$('#openSelectedReview').onclick=()=>openElementDetails('results');

/* Diagnóstico de solo lectura. Las acciones verifican sus entradas otra vez. */
let healthRequest=0;
const healthDialog=$('#healthDialog');
function healthRow(key,title,state,detail,action,stage,target,ready=false){
 const row=document.createElement('div');
 row.dataset.module=key;
 const label=document.createElement('strong'),badge=document.createElement('span');
 const note=document.createElement('p'),button=document.createElement('button');
 label.textContent=title;
 badge.textContent=state;
 badge.className=ready?'health-ready':'health-pending';
 note.textContent=detail;
 button.textContent=action;
 button.onclick=()=>{
  healthDialog.close();
  expandWorkspace(false);
  setWorkspaceStage(stage);
  $('#'+target).click();
 };
 row.append(label,badge,note,button);
 $('#healthRows').append(row);
}
function soilProgress(){
 const current=soilGeneration===session.generation;
 const key=JSON.stringify(model);
 const draft=current||soilModel===key||session.inputs?$('#sizeFootings').checked:soilDrafts.get(key)?.get('sizeFootings');
 if(current&&soilModel===key){
  if($('#safeRun').dataset.busy)return 'Operación en curso.';
  if(safeResultKey)return $('#safeComparison').hidden?'Transferencia verificada en esta pestaña.':'Análisis en esta pestaña. Consulta las comprobaciones.';
  if(safePreviewKey&&draft)return 'Predimensionamiento disponible en esta pestaña.';
 }
 return draft?'Borrador geotécnico pendiente de calcular.':'Sin predimensionamiento en esta pestaña.';
}
function renderHealth(data){
 const {static:result,idea,safe}=data;
 const origin=item=>item.jobId?' Trabajo '+item.jobId.slice(0,8)+'.':'';
 const loaded=hasCurrentResults();
 $('#healthRows').replaceChildren();
 healthRow('static','ETABS · Estática',result.available?(result.sealed?'Verificada':'Solo consulta'):data.running?'En curso':'Pendiente',
  result.detail+origin(result),'Abrir ETABS','analysis','openEtabs',result.sealed);
 healthRow('viewer','Visor',loaded?'En pantalla':result.available?'Disponible':'Pendiente',
  (loaded?'Consulta cargada para estas entradas. ':result.available?'Consulta los esfuerzos de la selección. ':'Requiere una estática coincidente. ')+
  (selected?'Selección actual · '+selected:'Selecciona una barra.'),
  result.available?'Ver resultados':'Ir a cálculo',result.available?'review':'analysis',result.available?'openSelectedReview':'openEtabs',loaded||result.available);
 const panels=model.floorSystem?.panels||[];
 if(panels.length){
  const types=new Set(panels.map(p=>model.floorSystem.sections.find(s=>s.id===p.section)?.type));
  healthRow('slabs','Losas',panels.length+' paños',
   [...types].map(t=>NexoSlabs.catalog[t]?.name||t).join(' · ')+'. Revisa el diseño por sistema.',
   'Diseñar losas','review','reviewSlabs');
 }
 if(model.rcBeams||model.materials.some(m=>m.type==='concrete')){
  healthRow('concrete','Hormigón armado',model.rcBeams?'Con parámetros':'Sin configurar',
   'Revisa materiales, vigas, columnas y nudos. La configuración por sí sola no acredita el diseño.',
   'Revisar','review','openRcBeams');
 }
 healthRow('idea','IDEA · Placas / U1',idea.available?'Datos listos':'Pendiente',
  idea.detail+origin(idea),'Ver placas','review','ideaBaseReview',idea.available);
 healthRow('safe','SAFE · Cimentaciones',safe.available?'Datos listos':'Pendiente',
  safe.detail+' '+soilProgress()+origin(safe),'Ver apoyos','review','safeReview',safe.available);
 const steel=steelReview?.input===model?steelReview:null;
 healthRow('steel','Acero',steel?'Con informe':'Sin informe',
  steel?steel.rows.size+' barras en el mapa. Consulta los avisos por barra.':'Revisión independiente de la estática del visor. Consulta los requisitos del modelo.',
  'Revisar acero','review','openStrengthReview',!!steel);
 const confirmed=dynamicProject===model&&modalConfirmed;
 healthRow('dynamic','Dinámica',confirmed?'Modal confirmado':'Sin confirmar',
  confirmed?'Modos contrastados para la configuración actual.':model.analysis?.etabsRebuild?'Consulta los requisitos del modelo reconstruido.':'El contraste modal requiere un modelo reconstruido de ETABS.',
  'Ver dinámica','analysis','openDynamic',confirmed);
}
async function refreshProjectHealth(){
 const serial=++healthRequest,input=model;
 const summary=$('#healthSummary');
 $('#healthProject').textContent=input.project.name+' · Revisión '+input.metadata.revision+(session.dirty?' · Sin guardar':'');
 $('#healthRows').replaceChildren();
 summary.textContent='Comprobando las entradas y los informes locales…';
 $('#healthUpdate').disabled=true;
 const current=()=>healthDialog.open&&serial===healthRequest&&input===model;
 try{
  const data=await requestEtabs('/api/project/status',{model:input});
  if(!current())return;
  summary.textContent='Entradas '+data.sourceHash.slice(0,12)+(data.running?' · ETABS en curso':'')+' · Consulta local';
  renderHealth(data);
 }catch(error){
  if(!current())return;
  summary.textContent='No se pudo verificar la estática. '+error.message;
  const pending={available:false,detail:'Sin verificar. Revisa el modelo y la conexión local.'};
  renderHealth({static:pending,idea:pending,safe:pending});
 }finally{if(serial===healthRequest)$('#healthUpdate').disabled=false}
}
$('#projectHealth').onclick=()=>{
 closeWorkspacePanels();
 healthDialog.showModal();
 return refreshProjectHealth();
};
$('#healthUpdate').onclick=refreshProjectHealth;
$('#healthClose').onclick=()=>healthDialog.close();

function showSafeSupports(supports){
 const body=$('#safeSupports').tBodies[0];
 body.replaceChildren();
 const mm=values=>values.map(v=>Number((v*1000).toFixed(4))).join(' × ');
 for(const {base,columns,x,y,z,detail} of supports){
  const tr=body.insertRow(),p=detail?.pedestal,b=detail?.plate;
  for(const value of [base,columns.join(', ')||'—',[x,y,z].join(', '),
    p?mm([p.width,p.depth,p.height]):'—',b?(detail.family ? detail.family+' · ' : '')+mm([b.width,b.depth,b.thickness]):p?'Pendiente':'Sin asignar']){
   tr.insertCell().textContent=value;
  }
 }
 globalThis.designDesk?.supports(supports);
 $('#safeSummary').textContent=supports.length+' apoyos · '+supports.filter(s=>s.detail).length+' placas asignadas';
}
let safePreviewKey='',safeResultKey='';
// El borrador no es un resultado. Una edición del mismo proyecto conserva el
// formulario. Al abrir otro archivo solo se recuperan entradas idénticas.
const soilDrafts=new Map();
let soilGeneration,soilModel;
function selectSoilDraft(){
 const form=$('#safeSoil'),key=JSON.stringify(model);
 if(soilGeneration!==session.generation){
  const fields=Array.from(form.elements).filter(el=>el.id&&['INPUT','SELECT'].includes(el.tagName));
  const prop=el=>el.type==='checkbox'?'checked':'value';
  if(!session.inputs&&soilModel)soilDrafts.set(soilModel,new Map(fields.map(el=>[el.id,el[prop(el)]])));
  const draft=session.inputs?new Map(Object.entries(session.inputs.safe||{})):soilDrafts.get(key);
  form.reset();
  for(const el of fields)if(draft?.has(el.id))el[prop(el)]=draft.get(el.id);
  soilDrafts.delete(key);
  soilGeneration=session.generation;
  invalidateSoil();
  $('#safeAlternatives').closest('details').open=false;
 }else if(soilModel!==key)invalidateSoil();
 soilModel=key;
 toggleDesign();
 $('#soilFields').hidden=!$('#sizeFootings').checked;
}
function safeInput(){
 if(!$('#sizeFootings').checked)return {model};
 const read=k=>Number($('#soil_'+k).value);
 return {model,soil:{source:$('#soilSource').value,
  ...($('#safeFixedPedestal').checked?{fixedPedestal:true}:{}),
  ...($('#soil_side').value?{fixedSide:read('side')}:{}),
  ...($('#safeReinforce').checked&&$('#safeFixed').checked?{fixedThickness:true}:{}),
  ...($('#safeReinforce').checked?{design:{aggregate:read('aggregate'),...($('#soil_divisor').value==='manual'?{manualDivisor:true,divisor:read('customDivisor')}:{divisor:read('divisor')||1000}),
   ...($('#soil_ultimate').value||$('#soil_removed').value?{bearing:{ultimate:read('ultimate'),
    removed:$('#soil_removed').value===''?null:read('removed')}}:{}),
   ...($('#safeUnitWeight').checked?{weightFactor:read('weightFactor')}:{deadCase:$('#safeDead').value.trim()})}}:{}),
  ...($('#soil_settlementLimit').value?{settlementLimit:read('settlementLimit')}:{}),allowable:read('allowable'),modulus:read('modulus'),
  gamma:read('gamma'),thickness:read('thickness'),fallback:{width:read('width'),depth:read('depth'),height:read('height')}}};
}
function showFootings(supports){
 const table=$('#soilResults');
 table.hidden=!supports[0]?.footing;
 if(table.hidden)return;
 const body=table.tBodies[0];
 body.replaceChildren();
 for(const {base,footing:f,detail} of supports){
  const tr=body.insertRow();
  for(const v of [base,f.assumed?'Auxiliar':(detail?.family||'BP1'),[f.side,f.side,f.thickness].join(' × '),
    f.min.toFixed(3)+' · '+f.minCase,f.max.toFixed(3)+' · '+f.maxCase])tr.insertCell().textContent=v;
 }
}
// Esquema de replanteo con coordenadas en mm. Los identificadores se muestran aparte.
function footingSketch(s){
 const {layers,cover,gap}=s.detail,w=s.side*1000,h=s.thickness*1000;
 const [x,,y]=layers,px=s.pedestal.depth*1000,py=s.pedestal.width*1000;
 const a=226/w,b=460/w,c=144/h,teal='#076856',red='#ad411d';
 const line=(x1,y1,x2,y2,color,weight=1)=>'<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="'+color+'" stroke-width="'+weight+'"/>';
 const note=(x,y,t,fill='#233c46')=>'<text x="'+x+'" y="'+y+'" fill="'+fill+'">'+t+'</text>';
 const left=328+(w-px)*b/2,right=328+(w+px)*b/2,start=328+cover*b;
 let svg='<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Planta y corte X de las dos parrillas" viewBox="0 0 820 326" style="display:block;width:100%;min-width:640px;background:#f4f7f6;font:14px system-ui">';
 svg+=note(32,25,'Planta · cara inferior')+note(328,25,'Corte X · altura ampliada');
 svg+='<rect x="32" y="46" width="226" height="226" fill="white" stroke="#586c74"/>';
 for(const v of x.positions)svg+=line(32+cover*a,272-v*a,258-cover*a,272-v*a,teal,1.8);
 for(const v of y.positions)svg+=line(32+v*a,46+cover*a,32+v*a,272-cover*a,red,1.8);
 svg+='<rect x="'+(145-px*a/2)+'" y="'+(159-py*a/2)+'" width="'+px*a+'" height="'+py*a+'" fill="#dde4e8" fill-opacity=".8" stroke="#293a41" stroke-dasharray="4 3"/>';
 svg+=note(32,298,Math.round(w)+' × '+Math.round(w)+' mm')+note(328,278,'X exterior · '+x.bars+' Ø16 por cara',teal)+note(562,278,'Y interior · '+y.bars+' Ø16 por cara',red);
 svg+='<path d="M328 232 V88 H'+left+' V47 H'+right+' V88 H788 V232 Z" fill="#dfe7e8" stroke="#586c74"/>';
 for(const l of layers){
  const z=232-l.z*c;
  if(l.axis==='X')svg+=line(start,z,788-cover*b,z,teal,l.diameter*c);
  else for(const v of l.positions)svg+='<circle cx="'+(328+v*b)+'" cy="'+z+'" r="'+l.diameter*c/2+'" fill="'+red+'"/>';
 }
 svg+=line(start,64,left,64,teal)+line(start,59,start,69,teal)+line(left,59,left,69,teal);
 svg+=note(328,53,'Anclaje X · '+Number(x.ends[0].available.toFixed(2))+' mm',teal);
 svg+=note(328,307,'Espesor '+Math.round(h)+' mm · Libre entre parrillas '+Math.round(gap)+' mm');
 return svg+'</svg>';
}
function renderFootingSketch(design){
 const pick=$('#safeDetailSelect');
 pick.innerHTML=design.map((s,i)=>'<option value="'+i+'">'+String(s.base).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'</option>').join('');
 pick.value='0';
 pick.onchange=()=>{
  const s=design[Number(pick.value)];
  $('#safeDetailSketch').innerHTML=footingSketch(s);
  const c=s.cage;
  const rows=$('#safePedestalRows');
  rows.replaceChildren();
  for(const v of c?.interaction?.checks||[]){
   const row=rows.insertRow();
   for(const value of [v.id,v.location,v.P.toFixed(2),v.mx.toFixed(2),v.my.toFixed(2),
    v.ratio==null?'Fuera de rango':v.ratio.toFixed(3),v.ok?'Dentro de capacidad':'Revisar'])
    row.insertCell().textContent=value;
  }
  if(c?.hook){
   const {hook:g,bolts:b,ties:t}=c;
   const ties=t?`<g stroke="#2953a0" stroke-width="6" fill="none"><rect x="${-t.a}" y="${-t.b}" width="${2*t.a}" height="${2*t.b}" rx="32"/>
    ${t.xs.map(x=>`<path d="M${x} ${-t.b}V${t.b}"/>`).join('')}${t.ys.map(y=>`<path d="M${-t.a} ${-y}H${t.a}"/>`).join('')}</g>`:'';
   const w=s.pedestal.depth*1000,h=s.pedestal.width*1000;
   const plan=c.legs.map(v=>`<g><title>${v.id} · ${v.x.toFixed(1)}, ${v.y.toFixed(1)} mm</title>
    ${v.dx==null?'':`<path d="M${v.x} ${-v.y} l${v.dx*(g.tail+g.inside/2+c.diameter/2)} ${-v.dy*(g.tail+g.inside/2+c.diameter/2)}" stroke="#067c80" stroke-width="4"/>`}
    <circle cx="${v.x}" cy="${-v.y}" r="${v.diameter/2}" fill="${v.dx==null?'#7551ac':'#067c80'}"/></g>`).join('');
   const bolts=b.verified?s.anchors.map((v,i)=>`<circle cx="${v.x}" cy="${-v.y}" r="${v.diameter/2}" fill="#c24b18"><title>Perno ${i+1}</title></circle>`).join(''):'';
   $('#safeDetailSketch').innerHTML+=`<h4>Pedestal · planta de esperas y pernos</h4>
    <svg width="100%" height="300" viewBox="${-w/2-200} ${-h/2-200} ${w+400} ${h+400}" role="img" aria-label="Armadura vertical y pernos nominales del pedestal">
    <rect x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" fill="#f0f4f6" stroke="#657585" stroke-width="3"/>${ties}${plan}${bolts}</svg>`;
  }
  $('#safeOffsets').textContent=s.detail.layers.map(r=>
   'Barras '+r.axis+(r.face==='bottom'?' inferiores':' superiores')+' desde el borde '+(r.axis==='X'?'−Y':'−X')+' · '+r.positions.join(', ')+' mm').join('\n');
  if(c?.hook){
   const {hook:g,lap:l,bolts:b,ties:t,interaction:pm}=c;
   const w=pm?.worst;
   $('#safeOffsets').textContent+='\n\n'+[
    c.count+' Ø'+c.diameter+' · '+(t?'Verticales continuas verdes, estribos azules':'Esperas verdes, verticales violetas')+' y pernos naranjas · +Y arriba · mm',
    'Acero de interfaz '+c.provided.toFixed(0)+' / mínimo '+Math.ceil(c.minimum)+' mm² · Libre a parrilla superior '+c.gridClear.toFixed(2),
    c.straight?'Anclaje recto · cota inferior '+g.z+' · corte teórico '+g.cut:'Gancho 90° · Ø interior '+g.inside+' · cola '+g.tail+' · cota '+g.z+' · corte teórico '+g.cut,
    'Disponible / requerido · Tracción '+g.available+' / '+g.ldh+' · Compresión recta '+g.straight+' / '+g.ldc,
    ...(t?[
     c.straight?'Sin empalmes ni dobleces · paso libre verificado en ambas parrillas':'Sin empalme · holgura del doblez '+c.bendClear.toFixed(1)+' · recubrimiento lateral '+c.sideCover.toFixed(1),
     'Vertical sobre la junta · disponible '+c.vertical.available+' · tracción '+c.vertical.ld+' · compresión '+c.vertical.ldc,
     Array.isArray(t.schedule)&&t.schedule.length
      ?'Estribos '+t.schedule.map(v=>'Ø'+v.diameter+' a '+v.z).join(', ')+' desde la junta · paso máximo '+t.pitch+' · grapas por nivel '+(t.xs.length+t.ys.length)
      :'Detalle de estribos no disponible en esta versión del resultado. Vuelve a generar el armado antes de usarlo.',
     'Cortante combinado / capacidad de estribos '+t.shear.toFixed(2)+' / '+t.capacity.toFixed(2)+' kN · libre a pernos tras reserva de '+(t.reserve||0)+' mm · '+(t.clearance==null?'sin verificar':t.clearance.toFixed(2)),
     'Flexocompresión biaxial · '+pm.checks.length+' comprobaciones · '+w.id+' · '+w.location+' · D/C '+(w.ratio==null?'fuera de rango':w.ratio.toFixed(3)),
     'P '+w.P.toFixed(2)+' kN · Mx '+w.mx.toFixed(2)+' · My '+w.my.toFixed(2)+' kN·m'
    ]:['Empalme en contacto · clase B '+l.tension+' · compresión '+l.compression+' · adoptar '+l.required+' de '+l.available+' disponibles']),
    b.verified?'Placa · Perno '+b.closest.bolt+' y '+b.closest.bar+' · libre mínimo '+b.closest.clear.toFixed(2)+' / '+b.minimum.toFixed(2)+' requerido':(s.anchors?.length===8 || s.anchors?.[0]?.diameter===31.75 ? 'Placa reforzada sin verificar' : 'BP1 sin verificar'),
    ...c.warnings].join('\n');
  }
 };
 pick.onchange();
}
function renderSafeDesign(design){
 $('#safeDesignResults').hidden=!design;
 if(!design)return;
 renderFootingSketch(design);
 const warnings=design.filter(s=>s.warnings.length).map(s=>s.base+' · '+s.warnings.join(' '));
 for(const s of design)if(s.cage?.ties&&!s.cage.ties.schedule?.length)
  warnings.push(s.base+' · Resultado anterior sin detalle de estribos. Regenera el armado.');
 $('#safeMeshNotice').textContent=warnings.length?'Revisión requerida. Tolerancia numérica del piloto del 5 %.\n'+warnings.join('\n'):
  'Dos mallas verificadas dentro de la tolerancia numérica del piloto (5 %). El detalle requiere revisión profesional.';
 const bars=$('#safeBars'),demands=$('#safeDemands'),native=$('#safeNative');
 const shear=$('#safeShear'),perimeters=$('#safePerimeters');
 for(const body of [bars,demands,native,shear,perimeters])body.replaceChildren();
 function add(body,cells){
  const tr=body.insertRow();
  for(const value of cells)tr.insertCell().textContent=value;
 }
 const details=$('#safeDetailRows'),failed=design.filter(s=>!s.detail.ok||s.cage?.ok===false);
 details.replaceChildren();
 $('#safeDetailSummary').textContent='Parrillas y pedestal · '+
  (failed.length?'Revisar '+failed.map(s=>s.base).join(', '):'Sin alertas de detalle')+
  ' · Árido '+design[0].detail.aggregate+' mm';
 for(const {base,detail} of design)for(const layer of detail.layers){
  const step=layer.minStep===layer.maxStep?layer.minStep:layer.minStep+'–'+layer.maxStep;
  const mm=v=>Number(v.toFixed(2));
  add(details,[base,layer.axis+(layer.face==='top'?' superior':' inferior'),mm(layer.z),mm(layer.cut),step,
   layer.clear,mm(detail.gap),layer.ld.required,layer.ends.map(e=>mm(e.available)).join(' / '),
   mm(Math.min(...layer.ends.map(e=>e.margin))),layer.ok?'Cumple':'Revisar']);
 }
 const label=value=>value.replace('Edge','Borde').replace('Corner','Esquina');
 for(const s of design){
  const alt=s.native.alternatives;
  for(const r of alt.cases){
   const status=r.ratio===null?'Sin cálculo':!r.ok?'Revisar':alt.matches.includes(r.mode)?'Coincide con automático':'Calculado';
   const delta=s.sensitivity.perimeters?.find(c=>c.mode===r.mode);
   const change=Number.isFinite(delta?.change)?' · Δ tras ajuste local '+(100*delta.change).toFixed(2)+' %':'';
   add(perimeters,[s.base,'SAFE · '+label(r.mode),r.perimeter?.toFixed(4)??'—',r.ratio?.toFixed(4)??'—',r.id||'—',status+change]);
  }
  for(const r of s.open)add(perimeters,[s.base,'Nexo · '+label(r.location),r.perimeter.toFixed(4),r.ratio.toFixed(4),r.id,
   r.ratio>1?'Revisar':'Máximo de cuatro orientaciones']);
 }
 for(const s of design)for(const axis of ['X','Y']){
  const a=s[axis];
  add(bars,[s.base,Math.round(100*s.thickness),s.punch.ratio.toFixed(3)+' · '+s.punch.id,axis,
   a.bars+' Ø'+a.diameter,a.spacing.toFixed(1),a.shearRatio.toFixed(3)+' · '+a.shearCase,a.flexRatio.toFixed(3)+' · '+a.momentCase]);
  const p=s.native.punch,n=s.native[axis],delta=s.sensitivity[axis];
  const location=({Interior:'Interior',Edge:'Borde',Corner:'Esquina'})[p.location]||p.location;
  add(native,[s.base,axis,p.ratio.toFixed(3)+' · '+p.id,location+' · '+p.perimeter.toFixed(4),
   n.shearRatio.toFixed(3)+' · '+n.shearCase,Math.round(n.top)+' / '+Math.round(n.bottom),
   ...[delta.M.change,delta.V.change,delta.V.rawChange].map(v=>(100*v).toFixed(2)+' %'),
   Number.isFinite(s.sensitivity.punch)?(100*s.sensitivity.punch).toFixed(2)+' %':'Sin dato']);
  add(shear,[s.base,axis,...[delta.V.net,delta.V.gradient,delta.V.raw].map(v=>v.toFixed(3)),
   (100*delta.V.difference).toFixed(2)+' %']);
  for(const c of s.cases){
   const format=values=>values.map(v=>v.toFixed(3)).join(' / ');
   const demand=(key,field)=>format([c.rigid[axis][key],c.safe[axis].net[field]/s.side,c.safe[axis].strip[field]/s.side]);
   add(demands,[s.base,c.id,format([c.rigid.punch.demand,c.safe.punch.demand]),axis,demand('shear','V'),demand('moment','M')]);
  }
 }
}
function showMaterials(result){
 const opt=result.optimization;
 $('#safeMaterials').hidden=!opt;
 if(!opt)return;
 const familyRows=$('#safeFamilyRows');
 familyRows.replaceChildren();
 $('#safeFamilyPanel').hidden=!result.families?.length;
 for(const item of result.families||[]){
  const row=familyRows.insertRow();
  const cells=[item.base,...['Z','P','B','M','J'].map(k=>item.codes[k]||'—'),
   item.side?item.side+' × '+item.thickness:'—',item.bars?item.bars+' Ø'+item.diameter:'—',
   item.assumed?'Pedestal supuesto':item.review?'Revisar':result.design?'Con análisis SAFE':'Preliminar'];
  for(const value of cells)row.insertCell().textContent=value;
 }
 const {baseline,selected,candidates,actual}=opt,values=actual||selected;
 const saving=key=>(100*(1-values[key]/baseline[key])).toFixed(1)+' %';
 $('#safeSavings').textContent=(actual?'Tras el análisis de SAFE':'Estimación previa')+' · '+values.concrete.toFixed(2)+' m³ y '+values.steel.toFixed(1)+' kg. Ahorro frente a '+baseline.cm+' cm · hormigón '+saving('concrete')+' · acero '+saving('steel');
 const table=$('#safeAlternatives');
 $('#safeSavings').textContent+=opt.bearing?' · Presión bruta limitada a '+opt.allowable.toFixed(2)+' kPa (FSI 3 y límite del estudio).':' · Sin capacidad última neta. Se usa la presión admisible indicada.';
 table.replaceChildren();
 function add(label,cm,r){
  const tr=table.insertRow();
  for(const x of [label,cm,r.concrete.toFixed(3),r.steel.toFixed(1)])tr.insertCell().textContent=x;
 }
 for(const [i,c] of candidates.entries())add((i?'Recta':'Referencia')+(c.cm===selected.cm&&c.straight===selected.straight?' · elegida':''),c.cm,c);
 if(actual)add('Final',Math.round(result.soil.thickness*100),actual);
 const d=result.differential,w=d?.worst;
 $('#safeDifferential').textContent=w?'Asiento diferencial inmediato · '+w.bases.join(' / ')+' · '+w.id+' · '+w.delta.toFixed(3)+' de '+w.limit.toFixed(3)+' mm (L/'+d.divisor+(d.manual?' manual':'')+') · '+(d.ok?'Dentro del límite':'Revisar'):'El asiento diferencial inmediato se compara entre centros de apoyos bajo la misma combinación.';
}
function showIntegral(result){
 const report=result.integral,button=$('#safeReport');
 $('#safeIntegral').hidden=!report;
 button.onclick=null;
 if(!report)return;
 const {meshes,limit,rows,pending,grids}=report;
 const gridLabel=grids?grids.map(g=>g.base+' '+g.initial+' → '+g.divisions+' divisiones por lado ('+g.stepMM.toFixed(2)+' mm)').join(' · '):
  meshes.map(m=>Math.round(m*1000)).join(' → ')+' mm';
 const peak=key=>Math.max(...result.balances.map(r=>Math.abs(r[key]))).toFixed(5);
 $('#safeBalance').textContent=(result.converged?'Cotejos dentro de los límites del ensayo. ':'Revisión pendiente. ')+
  'Geometría cotejada en ambas mallas · '+gridLabel+' · Umbral de servicio '+(limit*100)+' %. '+
  'Residuos máximos finales en '+result.balances.length+' combinaciones · FZ '+peak('FZ')+' kN · MX '+peak('MX')+' · MY '+peak('MY')+' kN·m.';
 $('#safePending').textContent=pending.map(v=>v.base+' · '+v.warnings.join(' ')).join(' ');
 const body=$('#safeSensitivity');
 body.replaceChildren();
 for(const r of rows){
  const tr=body.insertRow();
  for(const value of [r.base,r.id,...[r.pressure,r.settlement].map(v=>(v*100).toFixed(2)+' %'),r.stable?'Estable':'Revisar']){
   tr.insertCell().textContent=value;
  }
 }
 const generation=session.generation;
 button.onclick=()=>{
  const payload=safeInput();
  if(generation!==session.generation||safeResultKey!==JSON.stringify(payload))return;
  const json=JSON.stringify(result,(k,v)=>['file','proof','fdb'].includes(k)?undefined:v,2);
  download(NexoSession.projectFilename(payload.model,'-Validacion-SAFE.json'),json,'application/json');
 };
}
function showAnalysis(result){
 showIntegral(result);
 showMaterials(result);
 const incomplete=result.design?.some(s=>!s.detail?.layers||!s.native?.alternatives||!s.sensitivity);
 renderSafeDesign(!incomplete&&result.design?.length?result.design:null);
 $('#safeLegacyNotice').textContent=incomplete?'Informe anterior sin detalle completo de armado. Regenera el análisis para consultar resistencia y armado.':'';
 const box=$('#safeComparison');
 box.hidden=!result.analysis;
 if(box.hidden)return;
 const first=result.iterations[0].rows;
 const body=$('#safeComparisonRows');
 body.replaceChildren();
 const meshes=result.iterations.map(i=>i.localMesh?'local':Number.isFinite(i.mesh)?Math.round(i.mesh*1000):'—');
 const changes=result.iterations.flatMap((step,index)=>step.punchChanges?.length&&index?
  [(step.localMesh?'Comparación por apoyo':meshes[index-1]+' → '+meshes[index]+' mm')+' ('+step.punchChanges.map(p=>p.base+' '+(p.change*100).toFixed(2)+' %').join(', ')+')']:[]);
 $('#safeIterations').textContent=result.iterations.length+' análisis · Mallas en mm '+meshes.join(' → ')+
  ' · Límite de asiento '+result.soil.settlementLimit+' mm · '+result.soil.source+
  (changes.length?' · Variación de punzonamiento entre mallas · '+changes.join(' · '):'');
 for(const r of result.analysis){
  const start=first.find(a=>a.base===r.base).side;
  const label=start===r.side?String(start):start+' → '+r.side;
  const tr=body.insertRow();
  for(const v of [r.base,r.id,label,r.min,r.rigidMax,r.max,r.estimate,r.settlement]){
   tr.insertCell().textContent=typeof v==='number'?v.toFixed(3):v;
  }
 }
}
function invalidateSoil(){
 globalThis.supportCenter?.invalidateSafe();
 $('#baseProposal').hidden=true;
 globalThis.foundationViewer?.invalidate();
 $('#safeMaterials').hidden=true;
 $('#safeComparison').hidden=true;
 safeResultKey='';
 safePreviewKey='';
 $('#soilResults').hidden=true;
 $('#safeValues').hidden=true;
 $('#safeRun').disabled=true;
 $('#safeStatus').textContent='Actualiza el predimensionamiento antes de exportar.';
}
function toggleDesign(){
 const enable=$('#safeReinforce').checked;
 $('#safeStrengthFields').hidden=!enable;
 $('#weightNotice').hidden=enable;
 $('#soil_thickness').disabled=enable&&!$('#safeFixed').checked;
 $('#soil_customDivisor').hidden=$('#soil_divisor').value!=='manual';
 $('#soil_aggregate').disabled=!enable;
 $('#safeDead').disabled=$('#safeUnitWeight').checked;
 $('#safeWeightRow').hidden=!$('#safeUnitWeight').checked;
}
$('#soil_divisor').onchange=$('#safeFixed').onchange=$('#safeReinforce').onchange=toggleDesign;
$('#safeUnitWeight').onchange=toggleDesign;
$('#safeSoil').oninput=invalidateSoil;
$('#soilReset').onclick=()=>{
 if(!confirm('¿Restablecer los parámetros de SAFE del proyecto activo?'))return;
 $('#safeSoil').reset();
 $('#sizeFootings').checked=true;
 $('#soilFields').hidden=false;
 toggleDesign();
 invalidateSoil();
};
$('#sizeFootings').onchange=()=>{
 $('#soilFields').hidden=!$('#sizeFootings').checked;
 if($('#soilFields').hidden)previewSafe();
};
$('#soilExample').onclick=()=>{
 $('#soilSource').value='Ensayo ficticio sin estudio de suelo';
 for(const [k,v] of Object.entries({aggregate:19,settlementLimit:1.4,allowable:150,modulus:20000,gamma:24,thickness:.45,width:.65,depth:.65,height:.60}))$('#soil_'+k).value=v;
 invalidateSoil();
};
$('#safeSoil').onsubmit=event=>{event.preventDefault();previewSafe()};
$('#safeReview').onclick=()=>{
 closeWorkspacePanels();
 if($('#safeRun').dataset.busy&&(soilGeneration!==session.generation||soilModel!==JSON.stringify(model))){
  toast('SAFE sigue procesando el modelo anterior. Espera a que termine antes de abrir otro.');
  return;
 }
 $('#safeDialog').showModal();
 globalThis.designDesk?.open('safe');
 if($('#safeRun').dataset.busy)return;
 selectSoilDraft();
 if(safeResultKey===JSON.stringify(safeInput()))return;
 if($('#sizeFootings').checked&&!safePreviewKey){
  showLocalSupports();
  $('#safeStatus').textContent='Parámetros conservados. Pulsa «Calcular zapatas» para actualizar la vista previa.';
  return;
 }
 return previewSafe();
};
function showLocalSupports(){
 const supports=model.nodes.filter(n=>n.support!=='free').map(n=>{
  const columns=model.elements.filter(e=>e.type==='column'&&(e.start===n.id||e.end===n.id));
  const a=model.basePlates?.find(b=>columns.some(e=>e.start===n.id&&e.id===b.member));
  return {...n,base:n.id,columns:columns.map(e=>e.id),detail:a&&{family:a.family,pedestal:{width:a.pedestalWidth,depth:a.pedestalDepth,height:a.pedestalHeight}}};
 });
 showSafeSupports(supports);
}
async function previewSafe(){
 const button=$('#safeRun'),status=$('#safeStatus');
 if(button.dataset.busy)return;
 invalidateSoil();
 const generation=session.generation;
 button.dataset.busy='true';
 button.disabled=true;
 $('#safeValues').hidden=true;
 const payload=safeInput(),snapshot=JSON.stringify(payload);
 $('#safeComparison').hidden=true;
 button.textContent=payload.soil?.settlementLimit?'Analizar, ajustar y descargar FDB':'Crear, verificar y descargar FDB';
 $('#soilFields').disabled=true;
 $('#sizeFootings').disabled=true;
 showLocalSupports();
 status.textContent='Verificando resultados de ETABS y dimensiones de las placas…';
 try{
  const preview=await requestEtabs('/api/safe/preview',payload);
  if(generation!==session.generation||snapshot!==JSON.stringify(safeInput()))throw Error('El modelo cambió. Vuelve a abrir el panel.');
  showSafeSupports(preview.supports);
  showFootings(preview.supports);
  showMaterials(preview);
  safePreviewKey=snapshot;
  globalThis.supportCenter?.receive(preview,false,snapshot,generation);
  globalThis.foundationViewer?.receive(preview,false);
  if(payload.soil)globalThis.designDesk?.go('safe','proposal');
  status.textContent=preview.combinations+' combinaciones disponibles.'+(payload.soil?.design?' Espesor preliminar de '+Math.round(preview.supports[0].footing.thickness*100)+' cm. Se verificará con SAFE.':'');
  button.disabled=false;
 }catch(error){status.textContent=error.message}
 finally{delete button.dataset.busy;$('#soilFields').disabled=false;$('#sizeFootings').disabled=false}
};
$('#optimizeBases').onclick=async()=>{
 const compareFamilies=$('#compareBaseFamilies').checked;
 const payload=safeInput(),key=JSON.stringify(payload),generation=session.generation;
 const status=$('#safeStatus'),button=$('#optimizeBases'),apply=$('#applyBases');
 if($('#safeRun').dataset.busy||button.disabled)return;
 invalidateSoil();
 button.disabled=true;
 status.textContent='Comparando placas, anclajes y armado con las reacciones verificadas…';
 const stale=()=>compareFamilies!==$('#compareBaseFamilies').checked||generation!==session.generation||key!==JSON.stringify(safeInput());
 try{
  const data=await requestEtabs('/api/safe/optimize-bases',{...payload,compareFamilies});
  if(stale())throw Error('Entradas modificadas. Repite la comparación.');
  const r=data.selected;
  const summary=r.basePlates.filter(a=>a.baseSeries).map(a=>a.member+' · '+a.family+' '+a.baseSeries+' · '+
   [a.pedestalWidth,a.pedestalDepth,a.pedestalHeight].join(' × ')+' m').join(' | ');
  const removed=r.basePlates.filter(a=>!a.concreteAnchorage&&model.basePlates.find(b=>b.member===a.member)?.concreteAnchorage);
  $('#baseProposalText').textContent=summary+'. Espesor común '+r.cm+' cm. '+r.concrete.toFixed(2)+' m³ de hormigón y '+
   r.steel.toFixed(1)+' kg de acero estimado (armado y placas reforzadas). '+data.layouts.filter(x=>!x.reason).length+
   ' de '+data.layouts.length+' alternativas compatibles. '+(removed.length?'Se retirarán las resistencias de anclaje de '+
   removed.map(a=>a.member).join(', ')+'. ':'')+'Verifica borde, grupo, nudos compartidos y sismo. Al aplicar se debe recalcular en ETABS.';
  const original=data.current;
  $('#baseQuantities').textContent='Pedestales reforzados · '+original.pedestal.toFixed(3)+' → '+r.pedestal.toFixed(3)+' m³. '+
   (original.plateSteel!=null?'Placas, pernos y rigidizadores · '+original.plateSteel.toFixed(1)+' → '+r.plateSteel.toFixed(1)+' kg. ':'')+
   (original.reason?'Sin comparación global porque la referencia no superó el cálculo previo.':'Se limita cada material al consumo inicial.')+
   ' Orden de las series · '+data.members.join(', ')+(data.scope==='acotada'?' · Búsqueda parcial de combinaciones, sin garantía de mínimo global.':'')+
   ' '+data.pending.join(' ');
  $('#baseAlternatives').replaceChildren(...data.trials.filter(t=>t.reason).map(t=>{
   const li=document.createElement('li');
   li.textContent=t.member+' · '+t.family+' '+t.baseSeries+' descartada · '+t.reason;
   return li;
  }),...data.layouts.map(v=>{
   const li=document.createElement('li');
   li.textContent=v.key+' · '+(v.reason||v.cm+' cm · '+v.concrete.toFixed(2)+' m³ · '+v.steel.toFixed(1)+' kg');
   return li;
  }));
  apply.disabled=JSON.stringify(r.basePlates)===JSON.stringify(model.basePlates);
  $('#baseProposal').hidden=false;
  status.textContent=apply.disabled?'Ya está aplicada la alternativa seleccionada.':'Propuesta preliminar. El proyecto sigue intacto.';
  apply.onclick=()=>{
   if(stale()||$('#safeRun').dataset.busy){invalidateSoil();return;}
   if(applyChange('Optimizar placas y pedestales',draft=>{draft.basePlates=structuredClone(r.basePlates)})){
    invalidateSoil();showLocalSupports();
    status.textContent='Geometría actualizada. Recalcula en ETABS y revisa los anclajes antes de analizar en SAFE.';
   }
  };
 }catch(error){status.textContent=error.message}
 finally{button.disabled=false}
};
$('#safeRun').onclick=async()=>{
 const generation=session.generation;
 const button=$('#safeRun'),status=$('#safeStatus'),table=$('#safeValues'),payload=safeInput(),snapshot=JSON.stringify(payload);
 if(safePreviewKey!==snapshot){invalidateSoil();return}
 $('#soilFields').disabled=true;
 $('#sizeFootings').disabled=true;
 button.dataset.busy='true';
 button.disabled=true;
 globalThis.supportCenter?.invalidateSafe();
 safeResultKey='';
 table.hidden=true;
 $('#safeComparison').hidden=true;
 status.textContent=payload.soil?.settlementLimit?'Analizando y ajustando zapatas en SAFE. Puede tardar varios minutos…':'Creando y reabriendo el modelo en SAFE…';
 try{
  const result=await requestEtabs('/api/safe/reactions',payload);
  if(generation!==session.generation||JSON.stringify(safeInput())!==snapshot)throw Error('El modelo cambió. Repite la transferencia con las entradas actuales.');
  showAnalysis(result);
  showFootings(result.supports);
  const body=table.tBodies[0];
  body.replaceChildren();
  for(const row of result.rows){
   const tr=body.insertRow();
   const support=row.node+(row.implicitZero?' (sin carga)':'');
   for(const value of [row.purpose==='service'?'Servicio':'Resistencia',row.id,support,...row.read.map(v=>Number(v.toPrecision(8)))]){
    tr.insertCell().textContent=value;
   }
  }
  table.hidden=false;
  safeResultKey=snapshot;
  globalThis.supportCenter?.receive(result,true,snapshot,generation);
  globalThis.foundationViewer?.receive(result,true);
  globalThis.designDesk?.completed(result);
  status.textContent=(result.reviewRequired?'Armado preliminar pendiente de revisión. ':result.analysis?'Análisis vertical completado. ':'')+result.count+' componentes verificadas. Informe local en '+result.proof;
  download(NexoSession.projectFilename(payload.model,'-Cimentaciones.fdb'),Uint8Array.from(atob(result.fdb),c=>c.charCodeAt(0)),'application/octet-stream');
 }catch(error){status.textContent=error.message}
 finally{delete button.dataset.busy;button.disabled=generation!==session.generation||safePreviewKey!==JSON.stringify(safeInput());$('#soilFields').disabled=false;$('#sizeFootings').disabled=false}
};
for(const id of ['import','openSlabs','openNewNode','openNewBar','openNodeConnections','openSectionLibrary','openLoading','openEtabs','openEtabsImport','openSite','openDynamic','openStrengthReview','openSizing','openRcBeams','openServiceReview','openSelectedReview','toggleSteelReview','ideaBaseAssignments','ideaBaseReview','houseDemo','solidHouseDemo','mixedHouseDemo','placementDemo','demo','galponDemo','galponNecWindDemo','galponFullWindDemo','galponBasesDemo'])$('#'+id).addEventListener('click',closeWorkspacePanels);

// Accesos al mismo conjunto de acciones que usan los paneles laterales.
(()=>{
 const dialog=$('#finderDialog'),query=$('#finderQuery'),list=$('#finderList');
 const names={all:'Todo',project:'Proyecto',model:'Modelo',analysis:'Cálculo',review:'Diseño',examples:'Ejemplos'};
 const keywords={
  reviewSlabs:'nervada aligerada casetonada maciza unidireccional bidireccional chapa novalosa novacero catálogo apuntalamiento armado',
  openRcBeams:'nudos estribos torsión cortante flexión confinamiento pórticos armado',
  openSizing:'perfiles estabilidad comercial',openSectionLibrary:'perfiles catálogo acero hormigón',
  openSite:'NEC suelo espectro ubicación',openDynamic:'sismo modal derivas irregularidades masas',
  supportOpen:'planos memoria cantidades familias',safeReview:'suelo geotecnia cimentaciones pedestales punzonamiento',
  ideaBaseReview:'anclajes soldaduras conexiones',openEtabs:'resultados análisis',mixedHouseDemo:'losas mixtas steel deck'
 };
 const normalize=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 let filter;
 function render(){
  for(const button of $('#finderFilters').children)button.setAttribute('aria-pressed',String(button.dataset.key===filter));
  list.replaceChildren();
  const terms=normalize(query.value.trim()).split(/\s+/);
  const targets=document.querySelectorAll('#editModel,#save,#projectHealth,#workspaceAlerts,[data-stage-panel] button[id]');
  for(const key of Object.keys(names).slice(1)){
   if(filter!=='all'&&filter!==key)continue;
   let heading;
   for(const target of targets){
    const example=target.closest('.example-library');
    const stage=target.closest('[data-stage-panel]')?.dataset.stagePanel||'project';
    if((example?'examples':stage)!==key||target.hidden||target.id==='browseExamples')continue;
    const title=target.textContent.replace(target.querySelector('.nav-icon')?.textContent||'','').trim();
    const tags=keywords[target.id]||'';
    const matches=text=>terms.every(term=>normalize(text).includes(term));
    if(!matches(names[key]+' '+title+' '+tags))continue;
    if(!heading){
     heading=document.createElement('h3');heading.textContent=names[key];list.append(heading);
    }
    const action=document.createElement('button');
    action.textContent=title;
    action.disabled=target.disabled;
    if(!matches(names[key]+' '+title)){
     const hint=document.createElement('small');hint.textContent=tags;action.append(hint);
    }
    action.onclick=()=>{
     dialog.close();closeWorkspacePanels();
     if(target.closest('[data-stage-panel]')){expandWorkspace(false);setWorkspaceStage(stage)}
     target.click();
    };
    list.append(action);
   }
  }
  if(!list.children.length)list.textContent='Sin coincidencias. Prueba otra palabra o elige Todo.';
  list.scrollTop=0;
 }
 function open(key){
  filter=key;query.value='';
  $('#finderTitle').textContent=key==='examples'?'Biblioteca de ejemplos':'Buscar herramienta';
  render();dialog.showModal();query.focus();
 }
 for(const [key,label] of Object.entries(names)){
  const button=document.createElement('button');button.dataset.key=key;button.textContent=label;
  button.onclick=()=>{filter=key;render();query.focus()};
  $('#finderFilters').append(button);
 }
 $('#toolFinder').onclick=()=>open('all');
 $('#browseExamples').onclick=()=>open('examples');
 $('#finderClose').onclick=()=>dialog.close();
 query.oninput=render;
 dialog.onkeydown=e=>{
  const items=[...list.querySelectorAll('button:enabled')],i=items.indexOf(e.target);
  if(e.key==='Enter'&&e.target===query){e.preventDefault();items[0]?.focus();return}
  if((i>=0||e.target===query)&&['ArrowDown','ArrowUp'].includes(e.key)){
   e.preventDefault();
   (e.key==='ArrowDown'?items[i+1]||items[0]:i>0?items[i-1]:query)?.focus();
  }
 };
 document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){
   e.preventDefault();open('all');
  }
 });
 document.querySelectorAll('[data-stage-panel] button').forEach(b=>b.addEventListener('click',closeWorkspacePanels));
})();

// Mantiene un solo formulario y conserva los campos manuales al cambiar de tarea.
function showSlabStep(step){
 const type=$('#slabType').value,hasPanel=!!$('#slabPanel').value;
 const solid=['solid_one_way','solid_two_way'].includes(type);
 const label=solid?'Macizas':type==='filled_deck'?'Steel deck':['ribbed','waffle'].includes(type)?'Nervios':'';
 if(!hasPanel||(!label&&step==='design'))step='setup';
 for(const b of $('#slabSteps').children){
  const key=b.dataset.step;
  b.setAttribute('aria-pressed',String(key===step));
  b.disabled=!hasPanel&&key!=='setup';
  if(key==='design'){b.hidden=!label;b.textContent='Diseño · '+label}
 }
 $('#slabSetup').hidden=step!=='setup';
 $('#slabLoads').hidden=step!=='loads';
 $('#slabChecks').hidden=step!=='design'||solid;
 $('#slabDesign').hidden=step!=='design'||!solid;
 $('#slabGuide').hidden=step!=='setup';
 $('#slabCommit').hidden=step==='design'&&solid;
 $('#slabContext').hidden=!hasPanel;
 $('#slabApply').hidden=!hasPanel;
 $('#slabEmpty').hidden=hasPanel;
 $('#slabDialog').scrollTop=0;
}
$('#slabSteps').onclick=e=>{if(e.target.dataset.step)showSlabStep(e.target.dataset.step)};
$('#reviewSlabs').onclick=()=>{openSlabs();showSlabStep('design')};
$('#slabForm').addEventListener('change',e=>{
 if(['slabPanel','slabSection','slabType','slabDirections'].includes(e.target.id)){
  showSlabStep($('#slabSteps [aria-pressed="true"]').dataset.step);
 }
});
$('#slabForm').addEventListener('invalid',e=>{
 if(e.target.closest('[hidden]')){
  showSlabStep(e.target.closest('#slabLoads')?'loads':e.target.closest('#slabChecks')?'design':'setup');
 }
},true);

function addSectionLinks(id,sections){
 const root=$(id),nav=document.createElement('nav');
 nav.className='form-links';nav.setAttribute('aria-label','Ir a sección');
 for(const [label,selector] of sections){
  const target=root.querySelector(selector);
  const button=document.createElement('button');
  button.textContent=label;
  button.onclick=()=>{
   if(target.tagName==='DETAILS')target.open=true;
   target.tabIndex=-1;target.focus({preventScroll:true});target.scrollIntoView({block:'start'});
  };
  const sync=()=>{button.hidden=target.hidden};
  new MutationObserver(sync).observe(target,{attributes:true,attributeFilter:['hidden']});
  sync();nav.append(button);
 }
 root.querySelector('.dialog-heading').append(nav);
}
addSectionLinks('#rcDialog',[['Materiales','#rcForm'],['Vigas','#rcFlex'],['Columnas y nudos','#rcFlex details'],['Resultados','#rcStatus']]);
addSectionLinks('#siteDialog',[['Ubicación','#siteForm fieldset'],['Sistema','#siteStructure'],['Masas','#siteAnalysis'],['Rigidez','#siteMechanicsRow'],['Guardar','#siteSave']]);

// Al completar una consulta, mostrar el inicio del informe en el diálogo activo.
for(const output of document.querySelectorAll('#deckResults,#ribResult,#solidReview,#rcResult')){
 new MutationObserver(()=>{
  if(output.textContent&&output.getClientRects().length){
   output.scrollIntoView({block:'start'});
  }
 }).observe(output,{childList:true});
}
