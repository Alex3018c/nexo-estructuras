'use strict';

const ideaExportButton = document.querySelector('#exportIdeaBase');
function ideaBaseFilename(member) {
 return 'Placa-' + member.replace(/[^a-z0-9_-]/gi, '_') + '-U1';
}
async function downloadIdeaResult(result, member) {
 const filename = ideaBaseFilename(member);
 if (result.manual) {
  download(filename + '-datos.json', JSON.stringify(result.manual, null, 2) + '\n', 'application/json');
  return;
 }
 const response = await fetch('/api/idea/base-u1/' + result.id, {headers: {Authorization: 'Bearer ' + etabsToken}});
 if (!response.ok) throw Error('El archivo se guardó en ' + result.file + '. No se pudo descargar la copia.');
 download(filename + '.ideaCon', await response.blob(), 'application/octet-stream');
}
async function exportIdeaColumn(member = selected, announce = toast) {
 const column = model.elements.find(bar => bar.id === member && bar.type === 'column');
 if (!column) {
  announce('Selecciona una columna para exportar su placa base.');
  return;
 }
 ideaExportButton.disabled = true;
 ideaExportButton.textContent = 'Generando .ideaCon…';
 try {
  const input = model;
  const result = await requestEtabs('/api/idea/base-u1', {model, member: column.id});
  if (input !== model) throw Error('El proyecto cambió durante la exportación. Vuelve a consultar la revisión actual.');
  await downloadIdeaResult(result, column.id);
  const preliminary = result.manual?.preliminary || result.evidence?.predimensionamiento;
  const warning = preliminary?.review?.status === 'requiere_ajuste' ? ' La placa requiere ajuste en la revisión de resistencia.' : '';
  announce((result.manual?.reason === 'familia_sin_plantilla' ? 'Datos JSON para modelado manual en Connection.' : result.manual ? 'IDEA no confirmó una plaza. Se descargaron los datos verificados de BP1/U1 para continuar en Connection.' :
   'Placa BP1 y U1 verificados. Descarga iniciada.') + warning + (preliminary?.sharedSupport ? (preliminary.review.jointCombinations?.length ? ' También se revisó la reacción del nudo. Pendiente el sistema sísmico.' : ' Solo columna. Revisar el nudo compartido.') : ''));
 } catch (error) {
  announce(error.message);
 } finally {
  ideaExportButton.textContent = 'Exportar esta columna';
  ideaExportButton.disabled = false;
 }
}
ideaExportButton.onclick = () => exportIdeaColumn();

const ideaBaseDialog = document.querySelector('#ideaBaseDialog');
if (ideaBaseDialog?.showModal) {
 const memberField = $('#ideaBaseMember'), family = $('#ideaFamily');
 const series = $('#ideaSeries');
 const fields = {pedestalWidth: $('#ideaPedestalWidth'), pedestalDepth: $('#ideaPedestalDepth'), pedestalHeight: $('#ideaPedestalHeight')};
 const concreteFields = {anchorTension: $('#ideaConcreteAnchorTension'), anchorShear: $('#ideaConcreteAnchorShear'),
  groupTension: $('#ideaConcreteGroupTension'), groupShear: $('#ideaConcreteGroupShear')};
 const concreteSource = $('#ideaConcreteSource');
 const remove = $('#ideaBaseRemove'), batch = $('#exportIdeaBatch');
 const status = $('#ideaBaseBatchStatus'), results = $('#ideaBaseBatchResults');
 const form = $('#ideaBaseForm');
 const formStatus = $('#ideaBaseFormStatus'), formSubmit = form.querySelector('[type="submit"]');
 const openEtabs = $('#ideaBaseOpenEtabs'), memberInfo = $('#ideaBaseMemberInfo');
 const concreteSummary = $('#ideaConcreteSummary');
 const pedestalStatus = $('#ideaPedestalSuggestion'), useSuggestion = $('#ideaPedestalUseSuggestion');
 const headFields = {diameter_mm: $('#ideaHeadDiameter'), thickness_mm: $('#ideaHeadThickness'),
  cover_mm: $('#ideaHeadCover'), source: $('#ideaHeadSource'), torqued: $('#ideaHeadTorque')};
 const tolerances = {rodTolerance_mm: $('#ideaRodTolerance'), cageTolerance_mm: $('#ideaCageTolerance')};
 const required=$('#ideaRequired');
 required.oninput=updateActions;
 const own={plateThickness_mm:$('#ideaPlateManual'),fillet_mm:$('#ideaLegManual'),projection_mm:$('#ideaProjectionManual')};
 for(const field of Object.values(own))field.oninput=()=>{clearConcrete();updateActions()};
 const assignmentFields = [family, series, required, ...Object.values(own), ...Object.values(tolerances), ...Object.values(headFields), ...Object.values(fields), ...Object.values(concreteFields), concreteSource];
 const checkNames = {bearing: 'Presión de apoyo', plateStrip: 'Flexión de placa', weld: 'Soldadura',
  stiffener: 'Rigidizador', anchorSteel: 'Acero de anclajes', pryingBoltLine: 'Flexión por palanca', anchorConcrete: 'Límite declarado', anchorJ3: 'Acero J3', anchorGeometry: 'Geometría de pernos', anchorCCD: 'Hormigón · bordes y grupo'};
 const ratioText = ratio => ratio.toLocaleString('es', {minimumFractionDigits: 2, maximumFractionDigits: 2});
 const formatPedestal = value => Object.keys(fields).map(key => ratioText(value[key])).join(' × ') + ' m';
 let suggestion = null, reviewedModel = null, member = '', initialFields = '', busy = false;
 const reviewedSuggestions = new Map();

 const fieldValues = () => JSON.stringify(assignmentFields.map(field => field.value));
 const hasDraft = () => initialFields !== fieldValues() || assignmentFields.some(field => field.validity.badInput);
 const allowDiscard = () => !hasDraft() || window.confirm('Hay cambios en la asignación. ¿Descartarlos?');

 function updateActions() {
  const assignments = model.basePlates || [];
  const assignment = assignments.find(item => item.member === member);
  const dirty = hasDraft();
  const count = assignments.length;
  memberField.disabled = busy || !memberField.options.length;
  for (const field of assignmentFields) field.disabled = busy || !member;
  useSuggestion.disabled = busy || !suggestion ||
   Object.entries(fields).every(([key, field]) => field.valueAsNumber === suggestion[key]);
  remove.disabled = busy || !assignment || dirty;
  formSubmit.disabled = busy || !member || Boolean(assignment && !dirty);
  formSubmit.textContent = assignment ? 'Guardar cambios' : 'Asignar ' + family.value;
  batch.disabled = busy || !count || dirty;
  batch.textContent = count ? 'Generar lote · ' + count + (count === 1 ? ' columna' : ' columnas') : 'Generar lote de placas · U1';
  ideaExportButton.disabled = busy || !member || dirty;
  openEtabs.disabled = busy || dirty;
  $('#ideaView3d').disabled = busy || dirty || !assignment;
  globalThis.designDesk?.ideaState(member,dirty,busy);
  formStatus.textContent = dirty ? 'Guarda los cambios de la asignación antes de calcular o exportar.' : '';
 }

 function clearConcrete() {
  for (const field of Object.values(concreteFields)) field.value = '';
  concreteSource.value = '';
 }

 function updateSuggestion() {
  const column = model.elements.find(bar => bar.id === memberField.value);
  const section = model.sections.find(item => item.id === column?.section);
  const current = model.basePlates?.find(p => p.member === member);
  const reinforced = NexoIdeaPedestal.reinforcedGeometry(family.value,series.value||undefined);
  $('#ideaSeriesField').hidden = !reinforced;
  $('#ideaProjectionField').hidden=!!reinforced;
  for(const option of series.options) option.disabled = ['D','E','M','L'].includes(option.value) && family.value !== 'BP8R';
  $('#ideaFamilyNote').hidden = !reinforced;
  const reviewed = series.value === (current?.baseSeries||'') && reviewedModel === model && family.value === (current?.family || 'BP1') ? reviewedSuggestions.get(member) : null;
  suggestion = reviewed || reinforced?.pedestal || NexoIdeaPedestal.suggest(section);
  pedestalStatus.textContent = suggestion ? `${reviewed ? 'Recomendación con las cargas revisadas' : 'Sugerencia por geometría'}: ${formatPedestal(suggestion)} (ancho × fondo × altura).` : '';
 }

 family.onchange = () => {
  own.projection_mm.value='';
  for (const field of [...Object.values(headFields),...Object.values(tolerances)]) field.value = '';
  series.value = '';
  series.onchange();
 };
 series.onchange = () => {
  clearConcrete();
  updateSuggestion();
  updateActions();
 };
 useSuggestion.onclick = () => {
  if (!suggestion) return;
  clearConcrete();
  for (const [key, field] of Object.entries(fields)) field.value = suggestion[key];
  updateActions();
 };
 for (const field of Object.values(fields)) field.oninput = () => {
  clearConcrete();
  updateActions();
 };
 for (const field of [...Object.values(tolerances), ...Object.values(headFields), ...Object.values(concreteFields), concreteSource]) field.oninput = updateActions;

 function updateAssignment() {
  const assignments = model.basePlates || [];
  member = memberField.value;
  const column = model.elements.find(bar => bar.id === member);
  const current = assignments.find(item => item.member === member);
  family.value = current?.family || 'BP1';
  series.value = current?.baseSeries || '';
  for(const [key,field] of Object.entries(own))field.value=current?.[key]??'';
  updateSuggestion();
  for (const [key, field] of Object.entries(fields)) field.value = current?.[key] ?? suggestion?.[key] ?? '';
  for (const [key, field] of Object.entries(concreteFields)) field.value = current?.concreteAnchorage?.[key] ?? '';
  concreteSource.value = current?.concreteAnchorage?.source ?? '';
  for (const [key,field] of Object.entries({...headFields,...tolerances})) field.value = current?.castInHead?.[key] ?? '';
  headFields.torqued.value = current?.castInHead ? (current.castInHead.torqued ? 'si' : 'no') : '';
  required.value=(current?.requiredBaseActions||[]).map(c=>[c.id,...c.values,c.source].join(' ')).join('\n');
  initialFields = fieldValues();
  memberInfo.textContent = column ? [column.section, column.start && 'Extremo I · ' + column.start,
   current ? family.value + ' asignada' : 'Sin asignar'].filter(Boolean).join(' · ') : 'El modelo no contiene columnas.';
  concreteSummary.textContent = current?.castInHead ? 'Anclaje al hormigón · cabeza preinstalada' : current?.concreteAnchorage ? 'Anclaje al hormigón · con resistencias guardadas' :
   'Anclaje al hormigón · sin resistencias guardadas';
  $('#ideaBaseAssigned').textContent = assignments.length ? 'Columnas asignadas: ' + assignments.map(item => item.member).join(', ') : 'Sin placas asignadas';
  updateActions();
 }

 function clearResults(message = '') {
  ticket++;catalog.selectEntry=null;catalog.replaceChildren();
  results.replaceChildren();
  results.hidden = true;
  status.textContent = message;
 }

 function refreshColumns(preferred = member) {
  const assigned = new Map((model.basePlates || []).map(item => [item.member,item.family || 'BP1']));
  const columns = model.elements.filter(bar => bar.type === 'column');
  memberField.replaceChildren(...columns.map(bar => new Option(bar.id + ' · ' + bar.section +
   (assigned.has(bar.id) ? ' · ' + assigned.get(bar.id) : ''), bar.id)));
  if (columns.some(bar => bar.id === preferred)) memberField.value = preferred;
  updateAssignment();
 }

 function openAssignments() {
  const preferred = model.elements.some(bar => bar.id === selected && bar.type === 'column') ? selected : member;
  if (!busy && reviewedModel !== model) clearResults();
  refreshColumns(preferred);
  ideaBaseDialog.showModal();
  designDesk.open('idea');
 }

 $('#ideaBaseAssignments').onclick = openAssignments;
 $('#ideaBaseReview').onclick = openAssignments;
 $('#ideaBaseClose').onclick = () => { if (allowDiscard()) ideaBaseDialog.close(); };
 ideaBaseDialog.addEventListener('cancel', event => { if (!allowDiscard()) event.preventDefault(); });
 memberField.onchange = () => {
  if (allowDiscard()) {
   updateAssignment();
   catalog.selectEntry?.();
   if (member && member !== selected) select(member);
  }
  else { memberField.value = member; updateActions(); }
 };
 openEtabs.onclick = () => {
  ideaBaseDialog.close();
  setWorkspaceStage('analysis');
  if (!etabsJob) {
   $('#etabsMode').value = 'static';
   $('#etabsMode').onchange();
  }
  $('#openEtabs').click();
 };
 ideaExportButton.onclick = async () => {
  busy = true;
  updateActions();
  status.textContent = 'Verificando U1 y preparando placa para ' + member + '…';
  try { await exportIdeaColumn(member, message => {status.textContent = message;}); }
  finally { busy = false; updateActions(); }
 };
 form.onsubmit = event => {
  event.preventDefault();
  const member = memberField.value;
  const dimensions = Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.valueAsNumber]));
  const source = concreteSource.value.trim();
  const capacities = Object.values(concreteFields);
  const hasConcrete = source || capacities.some(field => field.value !== '');
  if (hasConcrete && (!source || capacities.some(field => !Number.isFinite(field.valueAsNumber) || field.valueAsNumber <= 0))) {
   formStatus.textContent = 'Completa las cuatro resistencias de diseño del anclaje y su referencia.';
   return;
  }
  const minimum = NexoIdeaPedestal.reinforcedGeometry(family.value,series.value||undefined)?.pedestal;
  if (minimum && Object.keys(minimum).some(key => dimensions[key] < minimum[key])) {
   formStatus.textContent = 'Pedestal insuficiente. Usa la recomendación de la familia.';
   return;
  }
  const assignment = {member, ...dimensions};
  for(const [key,field] of Object.entries(own))if(field.value!=='')assignment[key]=field.valueAsNumber;
  if (family.value !== 'BP1') assignment.family = family.value;
  if (series.value) assignment.baseSeries = series.value;
  const hasReserve=Object.values(tolerances).some(f=>f.value || f.validity.badInput);
  if(hasReserve&&Object.values(tolerances).some(f=>!f.value || !f.validity.valid)){
   formStatus.textContent='Indica ambos desvíos radiales positivos en mm o deja ambos vacíos.';
   return;
  }
  if (hasReserve || Object.values(headFields).some(f=>f.value.trim() || f.validity.badInput)) {
   if (Object.values(headFields).some(f=>!f.value.trim() || !f.validity.valid) ||
       headFields.diameter_mm.valueAsNumber <= (family.value==='BP1'?19.05:31.75)) {
    formStatus.textContent = 'Completa los cinco datos del anclaje. La cabeza debe ser mayor que el perno.';
    return;
   }
   assignment.castInHead = {...(hasReserve?Object.fromEntries(Object.entries(tolerances).map(([k,f])=>[k,f.valueAsNumber])):{}),diameter_mm:headFields.diameter_mm.valueAsNumber,
    thickness_mm:headFields.thickness_mm.valueAsNumber,cover_mm:headFields.cover_mm.valueAsNumber,
    source:headFields.source.value.trim(),torqued:headFields.torqued.value==='si'};
  }
  if(required.value.trim()){
   const actions=required.value.trim().split(/\r?\n/).filter(v=>v.trim()).map(line=>{
    const [id,...tokens]=line.trim().split(/\s+/);
    return {id,values:tokens.slice(0,6).map(Number),source:tokens.slice(6).join(' ')};
   });
   if(actions.length>100||actions.some(c=>!/^[-a-z0-9_]{1,60}$/i.test(c.id)||!c.source||c.source.length>250||
     c.values.length!==6||!c.values.every(Number.isFinite))||new Set(actions.map(c=>c.id.toUpperCase())).size!==actions.length){
    formStatus.textContent='Revisa los estados requeridos. Cada fila necesita un ID único, seis números y la fuente.';
    return;
   }
   assignment.requiredBaseActions=actions;
  }
  if (hasConcrete) assignment.concreteAnchorage = {source,
   ...Object.fromEntries(Object.entries(concreteFields).map(([key, field]) => [key, field.valueAsNumber]))};
  if (applyChange('Asignar ' + family.value + ' a ' + member, draft => {
   const current = (draft.basePlates || []).filter(item => item.member !== member);
   draft.basePlates = [...current, assignment];
  })) {
   clearResults('Asignación guardada. Recalcula en ETABS para exportar esta revisión.');
   refreshColumns();
  }
 };
 remove.onclick = () => {
  if (applyChange('Quitar placa base de ' + memberField.value, draft => {
   const remaining = draft.basePlates.filter(item => item.member !== memberField.value);
   if (remaining.length) draft.basePlates = remaining;
   else delete draft.basePlates;
  })) {
   clearResults('Asignación quitada. Recalcula en ETABS antes de volver a exportar.');
   refreshColumns();
  }
 };
 batch.onclick = async () => {
  busy = true;
  updateActions();
  clearResults('Verificando U1 y preparando las placas asignadas…');
  try {
   const snapshot = model;
   const {exports} = await requestEtabs('/api/idea/base-u1/batch', {model: snapshot});
   if (snapshot !== model) {
    clearResults('El proyecto cambió durante la exportación. Vuelve a calcular y exportar la revisión actual.');
    return;
   }
   reviewedModel = snapshot;
   reviewedSuggestions.clear();
   for (const item of exports) {
    const {member, preliminary} = item.manual || {member: item.evidence.columna, preliminary: item.evidence.predimensionamiento};
    const row = document.createElement('li'), button = document.createElement('button');
    const heading = document.createElement('h3');
    heading.textContent = member + (preliminary.sourceCombination === 'V_U1' ? ' · U1 desde V_U1' : '') +
      (preliminary.sharedSupport ? (preliminary.review.jointCombinations?.length ? ' · Columna y reacción por separado. Nudo con ' : ' · Solo columna. Revisar nudo con ') + preliminary.sharedSupport.join(', ') : '');
    const dimensions = document.createElement('p');
    dimensions.textContent = `Placa ${preliminary.width_mm} × ${preliminary.depth_mm} × ${preliminary.thickness_mm} mm (ancho × fondo × espesor) · Filete ${preliminary.weld_mm} mm`;
    if (preliminary.family) dimensions.textContent = preliminary.family + ' · ' + dimensions.textContent +
     ' · ' + preliminary.anchors_mm.length + ' pernos ' + preliminary.anchorGrade + ' · ' +
     preliminary.stiffeners_mm.length + ' rigidizadores · Consulta el catálogo para preparar Connection.';
    if (preliminary.baseSeries) dimensions.textContent += ' Serie ' + preliminary.baseSeries +
     ' · Borde ' + Math.round(preliminary.edge_mm) + ' mm · Separación ' + Math.round(preliminary.spacing_mm) +
     ' mm.';
    const review = preliminary.review;
    row.dataset.review = review.status;
    reviewedSuggestions.set(member, review.recommendedPedestal);
    const state = {requiere_ajuste: 'Requiere ajuste', revision_incompleta: 'Revisión incompleta',
     dentro_del_modelo_de_revision: 'Dentro del alcance revisado'}[review.status];
    const badge = document.createElement('strong');
    badge.className = 'idea-base-result-state';
    badge.textContent = state;
    const summary = document.createElement('p'), report = document.createElement('button');
    summary.textContent = `Control gobernante: ${review.governing.source==='reaccion_nudo' ? 'Nudo · ' : ''}${review.governing.combination} · ${checkNames[review.governing.check]} · D/C ${ratioText(review.governing.ratio)}`;
    report.type = 'button';
    report.textContent = 'Descargar comprobaciones';
    report.onclick = () => download(ideaBaseFilename(member) + '-comprobaciones.json',
     JSON.stringify(item.manual || item.evidence, null, 2) + '\n', 'application/json');
    button.type = 'button';
    button.textContent = item.manual ? 'Descargar datos U1' : 'Descargar .ideaCon';
    button.onclick = () => downloadIdeaResult(item, member).catch(error => {status.textContent = error.message});
    const pedestal = document.createElement('p');
    pedestal.textContent = 'Pedestal recomendado (ancho × fondo × altura): ' + formatPedestal(review.recommendedPedestal) + '.';
    const details = document.createElement('details'), title = document.createElement('summary');
    title.textContent = 'Comprobaciones por combinación';
    details.append(title, comparisonTable(review));
    if (!review.additionalStrength) {
     const note = document.createElement('p');
     note.textContent = 'Solo se revisó U1. Declara las demás combinaciones de resistencia aplicables para incluirlas.';
     details.append(note);
    }
    const actions = document.createElement('div');
    actions.className = 'idea-base-actions';
    const editPedestal = document.createElement('button');
    editPedestal.type = 'button';
    editPedestal.textContent = 'Editar pedestal';
    editPedestal.onclick = () => {
     if (busy || !allowDiscard()) return;
     memberField.value = member;
     updateAssignment();
     if (selected !== member) select(member);
     designDesk.go('idea','assign');
     memberField.focus();
    };
    actions.append(button, report, editPedestal);
    row.dataset.member = member;
    row.append(heading, badge, dimensions, pedestal, summary);
    const origin = document.createElement('p');
    origin.textContent = review.concreteDesignResistance_kN ?
     'Resistencias declaradas · ' + review.concreteDesignResistance_kN.source :
     'Sin límites adicionales declarados.';
    const a = review.anchorage;
    if (a) {
     const geometry = document.createElement('p');
     geometry.textContent = 'Borde / mínimo (mm) ' + ratioText(a.edge_mm) + ' / ' + ratioText(a.minEdge_mm) +
      ' · Separación / mínima (mm) ' + ratioText(a.spacing_mm) + ' / ' + ratioText(a.minSpacing_mm);
     if (!a.head) geometry.textContent = 'Faltan datos de cabeza y montaje. Solo se filtra la separación mínima sin torque de ' + ratioText(a.minSpacing_mm) + ' mm.';
     if(a.mounting)geometry.textContent+=' · Con tolerancias, borde '+ratioText(a.mounting.edge_mm)+
      ' mm y separación '+ratioText(a.mounting.spacing_mm)+' mm · Juego radial restante '+ratioText(a.mounting.clearHole_mm)+' mm';
     else geometry.textContent+=' · Montaje sin tolerancias definidas.';
     row.append(geometry);
     const critical = review.combinations.concat(review.jointCombinations||[],review.requiredCombinations||[]).filter(c=>c.anchorage)
      .sort((a,b)=>b.anchorage.ratio-a.anchorage.ratio)[0];
     if (critical) {
      const note = document.createElement('p');
      const show = v => v.mode.replaceAll('_',' ') + ' ' + (v.face||'') + ' · pernos ' + v.anchors.join(', ') +
       ' · ' + ratioText(v.demand_kN) + ' / ' + ratioText(v.capacity_kN) + ' kN';
      note.textContent = 'Hormigón · ' + (critical.source==='reaccion_nudo'?'Nudo · ':'') + critical.combination +
       ' · D/C ' + ratioText(critical.anchorage.ratio) + ' · ' + show(critical.anchorage.tension) + ' · ' + show(critical.anchorage.shear);
      row.append(note);
     }
    }
    row.append(origin, details, actions);
    results.append(row);
   }
   updateSuggestion();
   results.hidden = false;
   if (ideaBaseDialog.open) designDesk.go('idea','reports');
   const files = exports.filter(item => !item.manual).length;
   const manual = exports.filter(item => item.manual?.reason === 'familia_sin_plantilla').length;
   const fallback = exports.length - files - manual;
   status.textContent = [manual ? manual + ' en JSON para modelado manual de familias reforzadas.' : '', files > 0 && (files === 1 ? '1 archivo .ideaCon verificado.' : files + ' archivos .ideaCon verificados.'),
    fallback > 0 && (fallback === 1 ? '1 columna disponible en JSON por falta de plaza de IDEA.' :
     fallback + ' columnas disponibles en JSON por falta de plaza de IDEA.')].filter(Boolean).join(' ');
  } catch (error) {
   status.textContent = error.message;
  } finally {
   busy = false;
   updateActions();
  }
 };

 // El catálogo usa el informe sellado del proyecto, sin iniciar IDEA.
 const weldLine=$('#weldLine');
 if(weldLine)weldLine.oninput=()=>{
  const inputs={};
  for(const field of weldLine.querySelectorAll('[data-line]'))inputs[field.dataset.line]=field.validity.badInput?NaN:field.value===''?null:Number(field.value);
  const r=window.NexoWeldScreen(inputs);
  weldLine.querySelector('[role=status]').textContent=!r?'Completa los valores positivos y revisa la demanda.':
   'Resistencia lineal '+r.capacity.toFixed(1)+' N/mm · cateto teórico para fluencia '+r.reference+' mm'+
   (r.demand===null?' · sin demanda': ' · D/C '+r.demandRatio.toFixed(3)+' · cateto por demanda '+r.byDemand+' mm')+
   (r.reference>r.thickness-2?' · comprobar límite de borde o cambiar detalle.':'.');
 };
 let weldProject;
 const catalog=$('#ideaCatalog');
 let ticket=0;
 function append(parent,tag,text){
  const element=document.createElement(tag);
  element.textContent=text;
  parent.append(element);
  return element;
 }
 function diagram(parent,c){
  const canvas=append(parent,'canvas','Planta de la placa y los pernos');
  canvas.width=640;canvas.height=640;canvas.className='catalog-plan';
  canvas.setAttribute('aria-label','Planta XY en mm de '+c.member+' con '+c.anchors.length+' pernos.');
  const ctx=canvas.getContext('2d'),s=c.section,p=c.plate,k=540/Math.max(p.depth,p.width);
  ctx.fillStyle='#f3f7fb';ctx.fillRect(0,0,640,640);
  ctx.translate(320,320);ctx.scale(k,-k);
  ctx.lineWidth=3/k;ctx.strokeStyle='#315579';
  ctx.strokeRect(-p.depth/2,-p.width/2,p.depth,p.width);
  ctx.fillStyle='#315579';
  for(const i of [-1,1])ctx.fillRect(i*s.depth*500,-s.width*500,-i*s.flangeThickness*1000,s.width*1000);
  ctx.fillRect(-s.depth*500,-s.webThickness*500,s.depth*1000,s.webThickness*1000);
  ctx.strokeStyle='#007969';
  for(const r of c.ribs){
   ctx.lineWidth=r.thickness;ctx.beginPath();ctx.moveTo(r.x0,r.y0);ctx.lineTo(r.x1,r.y1);ctx.stroke();
  }
  ctx.fillStyle='#b34d12';
  for(const a of c.anchors){ctx.beginPath();ctx.arc(a.x,a.y,a.diameter/2,0,2*Math.PI);ctx.fill()}
  ctx.resetTransform();ctx.fillStyle='#233956';ctx.font='22px sans-serif';ctx.textAlign='center';
  ctx.fillText('X · '+p.depth+' mm',320,626);
  ctx.translate(29,320);ctx.rotate(-Math.PI/2);ctx.fillText('Y · '+p.width+' mm',0,0);
 }
 function catalogTable(parent,caption,head,rows){
  const box=append(parent,'div','');box.className='table-scroll';box.tabIndex=0;
  box.setAttribute('role','region');box.setAttribute('aria-label',caption);
  const table=append(box,'table','');table.createCaption().textContent=caption;
  const header=table.createTHead().insertRow();
  for(const h of head)append(header,'th',h).scope='col';
  const body=table.createTBody();
  for(const row of rows){
   const tr=body.insertRow();
   for(const value of row)tr.insertCell().textContent=value;
  }
 }
 catalog.refresh=async()=>{
  if(weldLine&&weldProject!==model){
   weldProject=model;
   for(const input of weldLine.querySelectorAll('input'))input.value=input.defaultValue;
   weldLine.querySelector('select').selectedIndex=0;
   weldLine.querySelector('[role=status]').textContent='Introduce el espesor y el cateto.';
   globalThis.projectInputs?.fill('weld');
   if(globalThis.projectInputs)weldLine.oninput();
  }
  const id=++ticket,snapshot=model,generation=session.generation;
  const current=()=>id===ticket&&snapshot===model&&generation===session.generation&&!hasDraft();
  catalog.selectEntry=null;catalog.replaceChildren();
  if(hasDraft()||!model.basePlates?.length){
   catalog.textContent='Guarda las asignaciones de placa antes de consultar el catálogo.';return;
  }
  catalog.textContent='Comprobando resultados de ETABS…';
  try{
   const report=await requestEtabs('/api/idea/catalog',{model:snapshot});
   if(!current()){if(id===ticket)catalog.textContent='Cambió el proyecto. Vuelve a abrir el catálogo.';return}
   catalog.replaceChildren();
   const nav=append(catalog,'div','');nav.className='idea-base-actions';
   const view=append(catalog,'section','');
   const action=(parent,label,fn)=>{
    const button=append(parent,'button',label);button.type='button';
    button.onclick=async()=>{
     if(!current()){status.textContent='Cambió el proyecto. Actualiza el catálogo.';return}
     try{await fn()}catch(error){status.textContent=error.message}
    };
    return button;
   };
   const show=c=>{
    view.replaceChildren();
    for(const b of nav.children)b.setAttribute('aria-pressed',String(b.dataset.member===c.member));
    const panel=append(view,'div','');panel.className='catalog-panel';
    diagram(panel,c);
    const info=append(panel,'div',''),p=c.plate,g=c.governing;
    append(info,'h3',[c.member,c.node.id,c.family,c.series].filter(Boolean).join(' · '));
    append(info,'p','Perfil '+c.section.id+' · placa X × Y × espesor de '+[p.depth,p.width,p.thickness].join(' × ')+' mm · filete '+p.weld+' mm');
    append(info,'p',c.anchors.length+' pernos Ø'+c.anchors[0].diameter+' mm · empotramiento '+c.anchors[0].embedment+' mm · '+c.ribs.length+' rigidizadores');
    append(info,'p',c.head?'Cabeza Ø'+c.head.diameter_mm+' × '+c.head.thickness_mm+' mm · '+c.head.source:'Cabeza pendiente de definir.');
    append(info,'strong','Nexo · '+(checkNames[g.check]||g.check)+' · '+g.combination+' · D/C '+ratioText(g.ratio));
    append(info,'p',c.family==='BP1'?'Efecto crítico de referencia · '+g.combination:c.critical?'Efecto gobernante de columna en el archivo de inicio · '+c.critical:'Gobierna un estado externo a la columna. No está incluido en los efectos de columna.');
    append(info,'p',(c.reviewStatus==='requiere_ajuste'?'Requiere ajuste. ':'')+c.status+'. '+(c.shared.length?'Nudo compartido. Revisar su resultante por separado.':''));
    const screen=append(info,'details','');
    append(screen,'summary','Predimensionamiento · resistencia de soldaduras');
    append(screen,'p','Referencia por mm de longitud para doble filete continuo, Fy 345 MPa y E70 (490 MPa). Se compara con la fluencia en tracción de cada pieza, sin incremento direccional. El tamaño de proyecto corresponde a '+(c.ribs.length?'los rigidizadores.':'la columna.')+' Revisar bordes, longitudes, metal base y sismo. No sustituye el análisis de IDEA.');
    catalogTable(screen,'Cateto de referencia · mm',['Pieza','Espesor','Proyecto','Referencia','Revisión'],c.weldScreen.map(x=>{
     const applicable=c.ribs.length?x.part==='Rigidizador':x.part!=='Rigidizador';
     return [x.part,x.thickness,applicable?x.leg:'—',x.reference,x.reference>x.thickness-2?'Revisar borde o cambiar detalle':!applicable?'Sin asignar':x.ratio>1?'Revisar tamaño':'Contrastar grupo'];
    }));
    const work=append(view,'section','');work.className='idea-base-card';
    append(work,'h3','Carpeta de trabajo de Connection');
    append(work,'p','El lote crea una copia editable por columna. Las reforzadas se preparan sin placa. Completa la unión, calcula y guarda con el mismo nombre. Nexo lee el archivo cada 10 s con el catálogo abierto, sin API de IDEA. Para conservar los filetes usa Calcular, sin dimensionar soldaduras.');
    const native=append(work,'section','');native.dataset.ideaSaved=c.member;
    const resultNote=append(native,'p','Buscando cálculos guardados…');
    resultNote.setAttribute('role','status');
    const output=append(native,'div','');
    function renderSaved(data){
     output.replaceChildren();
     if(!data.ready){resultNote.textContent='Prepara el lote editable para iniciar la lectura automática.';return}
     const row=data.rows.find(x=>x.member===c.member);
     if(!row||row.sourceHash!==c.sourceHash||row.reportHash!==c.reportHash)throw Error('La revisión cambió. Vuelve a abrir el catálogo.');
     const r=row.saved;
     const labels={missing:'Sin resumen calculado',starter:'Sin placa modelada',review:'Calculado · revisar detalle',failed:'IDEA indica fallo',error:'Lectura pendiente'};
     resultNote.textContent='Connection · '+c.member+' · '+labels[r.state]+(r.message?' · '+r.message:'');
     for(const btn of nav.children){
      const item=data.rows.find(x=>x.member===btn.dataset.member);
      if(item)btn.title=labels[item.saved.state];
     }
     if(r.checks){
      append(output,'strong',r.modified?'Soldaduras modificadas en IDEA. El cálculo corresponde al archivo guardado.':'Comprobar el detalle guardado antes de adoptarlo.');
      append(output,'p',row.file+' · '+r.node+' · '+r.effects.length+(r.effects.length===1?' efecto cotejado · ':' efectos cotejados · ')+r.version+' · '+row.sha.slice(0,12));
      catalogTable(output,'Resumen de Connection',['Comprobación','Efecto','Resultado','Estado'],r.checks.map(x=>[x.name,x.effect,x.message,x.skipped==='true'?'Omitida':x.status==='true'?'OK':'Fallo']));
      catalogTable(output,'Cotejo parcial del catálogo · verificar geometría y materiales',['Dato','Nexo','IDEA','Cotejo'],r.comparison.map(([k,a,b])=>[k,a,b??'—',b==null?'Pendiente':Math.abs(a-b)<1e-5?'Coincide':'Difiere']));
      if(r.changes.length){
       append(output,'p','Modo registrado · '+r.mode+'. Cero es el valor del campo, sin confirmar ausencia de cordón.');
       catalogTable(output,'Propiedades de soldadura · mm',['Operación','Campo','Original','Guardado'],r.changes.map(x=>[x.operation,x.property,x.before??'—',x.mm]));
      }
      const detail=append(output,'details','');append(detail,'summary','Detalle por componente');
      catalogTable(detail,'Valores nativos de Connection',['Grupo','Elemento','Efecto','Uso %','MaxStress','MaxStrain'],r.details.map(x=>[x.group,x.name||x.id,x.effect,x.unity==null?'—':Number(x.unity).toFixed(2),x.stress??'—',x.strain??'—']));
     }
     catalogTable(output,'Seguimiento del lote',['Columna','Connection'],data.rows.map(x=>[x.member,labels[x.saved.state]]));
     action(output,'Guardar resultados del lote · JSON',()=>download('Resultados-Connection.json',JSON.stringify(data.rows,null,2),'application/json'));
    }
    let lastRead='';
    const active=()=>current()&&view.contains(work)&&ideaBaseDialog.open&&catalog.isConnected;
    async function refreshSaved(){
     if(!active())return;
     if(catalog.closest('[hidden]')){setTimeout(refreshSaved,2000);return}
     try{
      const data=await requestEtabs('/api/idea/workspace',{model:snapshot,action:'saved'});
      if(!active())return;
      const stamp=JSON.stringify(data.rows||[]);
      if(lastRead!==stamp){renderSaved(data);lastRead=stamp}
     }catch(e){if(active()){lastRead='';output.replaceChildren();resultNote.textContent='Sin lectura vigente · '+e.message}}
     if(active())setTimeout(refreshSaved,10000);
    }
    setTimeout(refreshSaved,500);
    const links=append(work,'div','');links.className='idea-base-actions';
    const log=append(work,'p','');log.setAttribute('role','status');
    const returned=append(work,'div','');
    let watching=0;
    async function runBulk(start){
     const run=++watching;
     const poll=async(launch=false)=>{
      if(!current()||!view.contains(work)||!ideaBaseDialog.open||run!==watching)return;
      try{
       const data=await requestEtabs('/api/idea/workspace',{model:snapshot,action:launch||'bulkRead'});
       if(!current()||!view.contains(work)||run!==watching)return;
       returned.replaceChildren();
       if(!data.ready){log.textContent='Prepara primero las copias editables.';return}
       const b=data.bulk;
       const skip=b.excluded.length?' Sin placa, fuera del cálculo · '+b.excluded.join(', ')+'.':'';
       const message={notStarted:'La herramienta no se inició. Vuelve a generar el lote.',none:'Sin lote iniciado.',stale:'Cambió un proyecto. Genera un lote nuevo.',empty:'No hay placas modeladas para calcular.',
        waiting:'En CalculationBulkTool selecciona la instalación de IDEA y la carpeta indicada. Pulsa Load Project Items y Calculate + Export. Nexo espera el CSV.',
        received:'CSV recibido. Comprueba los identificadores y las unidades.',failed:'IDEA notificó errores en el lote.'};
       log.textContent=message[b.status]+skip;
       if(b.dir){
        const location=append(returned,'input','');
        location.readOnly=true;location.value=b.dir;location.style.width='100%';location.setAttribute('aria-label','Carpeta para CalculationBulkTool');
        location.onclick=()=>location.select();
       }
       for(const f of b.failed||[])append(returned,'pre',f);
       for(const t of b.tables||[]){
        catalogTable(returned,t.file+' · primeras '+Math.min(t.rows.length,200)+' filas',['Columna Nexo',...t.head],t.rows.slice(0,200).map((r,i)=>[t.members[i]||'Sin asociar',...r]));
        if(t===b.tables[0])action(returned,'Guardar lectura del lote',()=>download('Resultados-IDEA.json',JSON.stringify(b,null,2),'application/json'));
       }
       if(b.status==='waiting')setTimeout(()=>poll(),10000);
      }catch(error){log.textContent=error.message}
      finally{if(run===watching)launchButton.disabled=prepareButton.disabled=false}
     };
     launchButton.disabled=prepareButton.disabled=true;
     log.textContent='Verificando las copias del lote…';
     await poll(start);
    }
    const optional=append(work,'details','');
    append(optional,'summary','Alternativa con API REST de IDEA · CalculationBulkTool');
    const launchButton=action(optional,'Iniciar cálculo por lotes',()=>runBulk('bulk'));
    const prepareButton=action(optional,'Usar herramienta abierta',()=>runBulk('bulkPrepare'));
    action(optional,'Recuperar último lote',()=>runBulk(false));
    const manage=async(operation,one=false)=>{
     watching++;
     links.querySelectorAll('button').forEach(b=>b.disabled=true);
     log.textContent=operation==='prepare'?'Preparando los proyectos locales…':'Verificando la revisión…';
     try{
      const response=await requestEtabs('/api/idea/workspace',{model:snapshot,action:operation,member:one?c.member:undefined});
      if(!current())return;
      returned.replaceChildren();
      if(!response.ready){log.textContent='Primero prepara la carpeta de esta revisión.';return}
      const row=response.rows.find(r=>r.member===c.member);
      log.textContent=response.folder+' · '+row.name+' · '+(row.changed?'Copia modificada. Cálculo sin verificar.':'Copia inicial sin modificar.');
      if(row.error)append(returned,'p',row.error);
      if(row.sheet)append(returned,'p','Tabla manual '+row.file+' · Completa únicamente los valores conocidos, en porcentaje y sin el signo %. Conserva las columnas de identificación.');
      if(row.results.length)catalogTable(returned,'Transcripción manual · sin validación nativa',response.fields.slice(1,-1),
       row.results.map(r=>[r.name,...r.values.map(v=>v??'—')]));
      if(response.csv?.length)for(const t of response.csv){
       const more=append(returned,'details','');
       append(more,'summary','CSV externo · '+t.name+' · '+t.rows.length+' de '+t.total+' filas · comprobar origen y unidades');
       catalogTable(more,'Lectura externa sin asignación automática',t.head,t.rows);
      }
     }catch(error){log.textContent=error.message}
     finally{links.querySelectorAll('button').forEach(b=>b.disabled=false)}
    };
    action(links,'Preparar lote editable',()=>manage('prepare'));
    action(links,'Abrir carpeta del lote',()=>manage('open'));
    action(links,'Abrir carpeta de '+c.member,()=>manage('open',true));
    action(links,'Leer CSV y tabla manual',()=>manage('read',true));
    action(links,'Preparar retorno manual',()=>manage('sheet',true));
    append(work,'p','Si tienes un CSV de resultados, guárdalo en la carpeta del lote o de la columna. Sin CSV puedes completar la tabla de retorno tras guardar el proyecto calculado.');
    const keys=['N','Vy','Vz','Mx','My','Mz'];
    catalogTable(view,'Extremo I · ejes de IDEA · kN y kN·m',['ETABS','Efecto',...keys],c.effects.map(e=>[e.id,e.name,...keys.map(k=>(e.forces[k]/1000).toFixed(4))]));
    const detail=append(view,'details','');append(detail,'summary','Coordenadas y detalle de fabricación preliminar · mm');
    catalogTable(detail,'Pernos · desde el centro de placa',['N.º','X','Y','Ø','Empotramiento'],c.anchors.map((a,i)=>[i+1,a.x,a.y,a.diameter,a.embedment]));
    if(c.ribs.length)catalogTable(detail,'Rigidizadores · coordenadas en planta',['N.º','X inicial','Y inicial','X final','Y final','Altura','Espesor'],c.ribs.map((r,i)=>[i+1,r.x0,r.y0,r.x1.toFixed(2),r.y1.toFixed(2),r.height,r.thickness]));
    const controls=append(view,'details','');append(controls,'summary','Comprobaciones de Nexo por estado');
    controls.append(comparisonTable({combinations:c.columnCases,jointCombinations:c.jointCases,requiredCombinations:c.requiredCases}));
    const actions=append(view,'div','');actions.className='idea-base-actions';
    const prefix=c.member.replace(/[^a-z0-9_-]/gi,'_')+'-';
    action(actions,'Catálogo completo · JSON',()=>download('Catalogo-Nexo.json',JSON.stringify(report,null,2),'application/json'));
    const files=append(actions,'select','');files.setAttribute('aria-label','Datos para Connection');
    c.files.forEach((f,i)=>files.add(new Option(f.name,i)));
    action(actions,'Descargar',()=>{const f=c.files[files.selectedIndex];download(prefix+f.name,f.data,f.name.endsWith('.dxf')?'application/dxf':'text/tab-separated-values')});
    append(view,'p','DXF en mm · solo contornos. Para XLS Import comprueba el orden y las unidades de la tabla antes de pegar el TSV sin cabecera.');
    if(c.family!=='BP1'){
     append(view,'p','El .ideaCon de inicio contiene únicamente perfil y cargas. Añade placa, pernos, cabeza, rigidizadores y soldaduras antes de calcular.');
     const start=action(actions,'Crear .ideaCon sin placa',async()=>{
      start.disabled=true;status.textContent='Generando y releyendo la columna en IDEA…';
      try{
       const data=await requestEtabs('/api/idea/catalog/project',{model:snapshot,member:c.member});
       if(!current()||data.evidence.informeSha256!==c.reportHash||data.evidence.modeloSha256!==c.sourceHash)throw Error('Cambió la referencia del catálogo.');
       const response=await fetch('/api/idea/base-u1/'+data.id,{headers:{Authorization:'Bearer '+etabsToken}});
       if(!response.ok)throw Error('No se pudo verificar el archivo de inicio.');
       const bytes=await response.blob();if(!current())return;
       download(prefix+'SIN-PLACA.ideaCon',bytes,'application/octet-stream');
       status.textContent=c.member+' · Perfil y '+c.effects.length+' efectos releídos. Conexión pendiente.';
      }finally{start.disabled=false}
     });
    }else append(view,'p','La exportación BP1 habitual incluye únicamente U1. En BP1 asignada, coteja la cabeza y el pedestal en Connection antes de calcular.');
   };
   for(const c of report.entries)action(nav,c.member+' · '+[c.family,c.series].filter(Boolean).join(' '),()=>{
    memberField.value=c.member;memberField.onchange();
   }).dataset.member=c.member;
   catalog.selectEntry=()=>{const c=report.entries.find(c=>c.member===member);if(c)show(c);else view.textContent='Columna sin placa asignada.'};
   if(report.entries.some(c=>c.member===member))catalog.selectEntry();else show(report.entries[0]);
  }catch(error){if(id===ticket)catalog.textContent=error.message}
 };
 function comparisonTable(review) {
  const table = document.createElement('table');
  table.createCaption().textContent = 'Demanda/capacidad (D/C). Un valor mayor que 1 requiere ajuste.';
  const header = table.createTHead().insertRow();
  for (const label of ['Combinación', ...Object.values(checkNames)]) {
   const cell = document.createElement('th');
   cell.scope = 'col';
   cell.textContent = label;
   header.append(cell);
  }
  const body = table.createTBody();
  for (const {combination, checks, source} of review.combinations.concat(review.jointCombinations || [],review.requiredCombinations||[])) {
   const row = body.insertRow(), name = document.createElement('th');
   name.scope = 'row';
   name.textContent = source==='reaccion_nudo' ? 'Nudo · ' + combination : combination;
   row.append(name);
   for (const key of Object.keys(checkNames)) {
    const cell = row.insertCell(), ratio = checks[key];
    cell.textContent = ratio === undefined ? (['stiffener','anchorJ3'].includes(key) ? 'No aplica' : key==='anchorCCD' ? 'Sin cabeza definida' : 'Sin resistencia declarada') : ratioText(ratio);
    if (ratio > 1) cell.className = 'idea-base-ratio-fail';
   }
  }
  const scroll = document.createElement('div');
  scroll.className = 'idea-base-table';
  scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', 'Demanda y capacidad por combinación');
  scroll.append(table);
  return scroll;
 }
}
