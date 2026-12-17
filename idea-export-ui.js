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
 const assignmentFields = [family, series, ...Object.values(fields), ...Object.values(concreteFields), concreteSource];
 const checkNames = {bearing: 'Presión de apoyo', plateStrip: 'Flexión de placa', weld: 'Soldadura',
  stiffener: 'Rigidizador', anchorSteel: 'Acero de anclajes', pryingBoltLine: 'Flexión por palanca', anchorConcrete: 'Anclaje al hormigón'};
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
  for(const option of series.options) option.disabled = ['M','L'].includes(option.value) && family.value !== 'BP8R';
  $('#ideaFamilyNote').hidden = !reinforced;
  const reviewed = series.value === (current?.baseSeries||'') && reviewedModel === model && family.value === (current?.family || 'BP1') ? reviewedSuggestions.get(member) : null;
  suggestion = reviewed || reinforced?.pedestal || NexoIdeaPedestal.suggest(section);
  pedestalStatus.textContent = suggestion ? `${reviewed ? 'Recomendación con las cargas revisadas' : 'Sugerencia por geometría'}: ${formatPedestal(suggestion)} (ancho × fondo × altura).` : '';
 }

 family.onchange = () => {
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
 for (const field of [...Object.values(concreteFields), concreteSource]) field.oninput = updateActions;

 function updateAssignment() {
  const assignments = model.basePlates || [];
  member = memberField.value;
  const column = model.elements.find(bar => bar.id === member);
  const current = assignments.find(item => item.member === member);
  family.value = current?.family || 'BP1';
  series.value = current?.baseSeries || '';
  updateSuggestion();
  for (const [key, field] of Object.entries(fields)) field.value = current?.[key] ?? suggestion?.[key] ?? '';
  for (const [key, field] of Object.entries(concreteFields)) field.value = current?.concreteAnchorage?.[key] ?? '';
  concreteSource.value = current?.concreteAnchorage?.source ?? '';
  initialFields = fieldValues();
  memberInfo.textContent = column ? [column.section, column.start && 'Extremo I · ' + column.start,
   current ? family.value + ' asignada' : 'Sin asignar'].filter(Boolean).join(' · ') : 'El modelo no contiene columnas.';
  concreteSummary.textContent = current?.concreteAnchorage ? 'Anclaje al hormigón · con resistencias guardadas' :
   'Anclaje al hormigón · sin resistencias guardadas';
  $('#ideaBaseAssigned').textContent = assignments.length ? 'Columnas asignadas: ' + assignments.map(item => item.member).join(', ') : 'Sin placas asignadas';
  updateActions();
 }

 function clearResults(message = '') {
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
  if (family.value !== 'BP1') assignment.family = family.value;
  if (series.value) assignment.baseSeries = series.value;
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
     preliminary.stiffeners_mm.length + ' rigidizadores · Solo JSON, pendiente de modelado en Connection.';
    if (preliminary.baseSeries) dimensions.textContent += ' Serie ' + preliminary.baseSeries +
     ' · Borde ' + Math.round(preliminary.edge_mm) + ' mm · Separación ' + Math.round(preliminary.spacing_mm) +
     ' mm. Verificar rotura de hormigón y efecto de grupo para este patrón.';
    const review = preliminary.review;
    row.dataset.review = review.status;
    reviewedSuggestions.set(member, review.recommendedPedestal);
    const state = {requiere_ajuste: 'Requiere ajuste', revision_incompleta: 'Revisión incompleta',
     dentro_del_modelo_de_revision: 'Dentro del alcance revisado'}[review.status];
    const badge = document.createElement('strong');
    badge.className = 'idea-base-result-state';
    badge.textContent = state;
    const summary = document.createElement('p'), report = document.createElement('button');
    summary.textContent = `Control gobernante: ${review.governing.source ? 'Nudo · ' : ''}${review.governing.combination} · ${checkNames[review.governing.check]} · D/C ${ratioText(review.governing.ratio)}`;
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
     'Sin resistencias de anclaje al hormigón. Pendiente de comprobación.';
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
  for (const {combination, checks, source} of review.combinations.concat(review.jointCombinations || [])) {
   const row = body.insertRow(), name = document.createElement('th');
   name.scope = 'row';
   name.textContent = source ? 'Nudo · ' + combination : combination;
   row.append(name);
   for (const key of Object.keys(checkNames)) {
    const cell = row.insertCell(), ratio = checks[key];
    cell.textContent = ratio === undefined ? (key === 'stiffener' ? 'No aplica' : 'Sin resistencia declarada') : ratioText(ratio);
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
