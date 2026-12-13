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
ideaExportButton.onclick = async () => {
 const column = model.elements.find(bar => bar.id === selected && bar.type === 'column');
 if (!column) {
  toast('Selecciona una columna para exportar su placa base.');
  return;
 }
 ideaExportButton.disabled = true;
 ideaExportButton.textContent = 'Generando .ideaCon…';
 try {
  const result = await requestEtabs('/api/idea/base-u1', {model, member: column.id});
  await downloadIdeaResult(result, column.id);
  const preliminary = result.manual?.preliminary || result.evidence?.predimensionamiento;
  const warning = preliminary?.review?.status === 'requiere_ajuste' ? ' La placa requiere ajuste en la revisión de resistencia.' : '';
  toast((result.manual ? 'IDEA no confirmó una plaza. Se descargaron los datos verificados de BP1/U1 para continuar en Connection.' :
   'Placa BP1 y U1 verificados. Descarga iniciada.') + warning);
 } catch (error) {
  toast(error.message);
 } finally {
  ideaExportButton.textContent = 'Exportar placa a IDEA · U1';
  ideaExportButton.disabled = false;
 }
};

const ideaBaseDialog = document.querySelector('#ideaBaseDialog');
if (ideaBaseDialog?.showModal) {
 const memberField = $('#ideaBaseMember');
 const fields = {pedestalWidth: $('#ideaPedestalWidth'), pedestalDepth: $('#ideaPedestalDepth'), pedestalHeight: $('#ideaPedestalHeight')};
 const concreteFields = {anchorTension: $('#ideaConcreteAnchorTension'), anchorShear: $('#ideaConcreteAnchorShear'),
  groupTension: $('#ideaConcreteGroupTension'), groupShear: $('#ideaConcreteGroupShear')};
 const concreteSource = $('#ideaConcreteSource');
 const remove = $('#ideaBaseRemove'), batch = $('#exportIdeaBatch');
 const status = $('#ideaBaseBatchStatus'), results = $('#ideaBaseBatchResults');
 const form = $('#ideaBaseForm');
 const pedestalStatus = $('#ideaPedestalSuggestion'), useSuggestion = $('#ideaPedestalUseSuggestion');
 const formatPedestal = value => Object.keys(fields).map(key => value[key].toFixed(2)).join(' × ') + ' m';
 let suggestion = null, reviewedModel = null;
 const reviewedSuggestions = new Map();

 function clearConcrete() {
  for (const field of Object.values(concreteFields)) field.value = '';
  concreteSource.value = '';
 }

 function updateSuggestion() {
  const column = model.elements.find(bar => bar.id === memberField.value);
  const section = model.sections.find(item => item.id === column?.section);
  const reviewed = reviewedModel === model ? reviewedSuggestions.get(memberField.value) : null;
  suggestion = reviewed || NexoIdeaPedestal.suggest(section);
  pedestalStatus.textContent = suggestion ? `${reviewed ? 'Recomendación con las cargas revisadas' : 'Sugerencia por geometría'}: ${formatPedestal(suggestion)} (ancho × fondo × altura).` : '';
  useSuggestion.disabled = !suggestion;
 }

 useSuggestion.onclick = () => {
  if (!suggestion) return;
  if (Object.entries(fields).some(([key, field]) => field.valueAsNumber !== suggestion[key])) clearConcrete();
  for (const [key, field] of Object.entries(fields)) field.value = suggestion[key];
 };
 for (const field of Object.values(fields)) field.oninput = clearConcrete;

 function updateAssignment() {
  const assignments = model.basePlates || [];
  const current = assignments.find(item => item.member === memberField.value);
  updateSuggestion();
  for (const [key, field] of Object.entries(fields)) field.value = current?.[key] ?? suggestion?.[key] ?? '';
  for (const [key, field] of Object.entries(concreteFields)) field.value = current?.concreteAnchorage?.[key] ?? '';
  concreteSource.value = current?.concreteAnchorage?.source ?? '';
  remove.disabled = !current;
  form.querySelector('[type="submit"]').disabled = !memberField.value;
  batch.disabled = !assignments.length;
  $('#ideaBaseAssigned').textContent = assignments.length ? 'Columnas asignadas: ' + assignments.map(item => item.member).join(', ') : 'Sin placas asignadas';
 }

 $('#ideaBaseAssignments').onclick = () => {
  memberField.replaceChildren(...model.elements.filter(bar => bar.type === 'column').map(bar => new Option(bar.id, bar.id)));
  if (model.elements.some(bar => bar.id === selected && bar.type === 'column')) memberField.value = selected;
  updateAssignment();
  status.textContent = '';
  results.hidden = true;
  ideaBaseDialog.showModal();
 };
 memberField.onchange = updateAssignment;
 form.onsubmit = event => {
  event.preventDefault();
  const member = memberField.value;
  const dimensions = Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.valueAsNumber]));
  const source = concreteSource.value.trim();
  const capacities = Object.values(concreteFields);
  const hasConcrete = source || capacities.some(field => field.value !== '');
  if (hasConcrete && (!source || capacities.some(field => !Number.isFinite(field.valueAsNumber) || field.valueAsNumber <= 0))) {
   status.textContent = 'Completa las cuatro resistencias de diseño del anclaje y su referencia.';
   return;
  }
  const assignment = {member, ...dimensions};
  if (hasConcrete) assignment.concreteAnchorage = {source,
   ...Object.fromEntries(Object.entries(concreteFields).map(([key, field]) => [key, field.valueAsNumber]))};
  if (applyChange('Asignar BP1 a ' + member, draft => {
   const current = (draft.basePlates || []).filter(item => item.member !== member);
   draft.basePlates = [...current, assignment];
  })) {
   status.textContent = 'Calcula las entradas actuales con ETABS antes de exportar.';
   results.hidden = true;
   updateAssignment();
  }
 };
 remove.onclick = () => {
  if (applyChange('Quitar placa base de ' + memberField.value, draft => {
   const remaining = draft.basePlates.filter(item => item.member !== memberField.value);
   if (remaining.length) draft.basePlates = remaining;
   else delete draft.basePlates;
  })) {
   status.textContent = 'Calcula las entradas actuales con ETABS antes de exportar.';
   results.hidden = true;
   updateAssignment();
  }
 };
 batch.onclick = async () => {
  batch.disabled = true;
  results.replaceChildren();
  results.hidden = true;
  status.textContent = 'Verificando y preparando las placas asignadas…';
  try {
   const snapshot = model;
   const {exports} = await requestEtabs('/api/idea/base-u1/batch', {model: snapshot});
   reviewedModel = snapshot;
   reviewedSuggestions.clear();
   for (const item of exports) {
    const {member, preliminary} = item.manual || {member: item.evidence.columna, preliminary: item.evidence.predimensionamiento};
    const row = document.createElement('li'), button = document.createElement('button');
    row.textContent = `${member} · ${preliminary.depth_mm} × ${preliminary.width_mm} × ${preliminary.thickness_mm} mm · filete ${preliminary.weld_mm} mm `;
    const review = preliminary.review;
    reviewedSuggestions.set(member, review.recommendedPedestal);
    const state = {requiere_ajuste: 'Requiere ajuste', revision_incompleta: 'Revisión incompleta',
     dentro_del_modelo_de_revision: 'Dentro del modelo de revisión'}[review.status];
    const check = {bearing: 'presión de apoyo', plateStrip: 'flexión de placa', weld: 'soldadura',
     anchorSteel: 'acero de anclajes', pryingBoltLine: 'flexión por palanca', anchorConcrete: 'anclaje al hormigón'}[review.governing.check];
    const summary = document.createElement('p'), report = document.createElement('button');
    summary.textContent = `${state} · ${review.governing.combination} · ${check} · D/C ${review.governing.ratio.toFixed(2)}${review.concreteDesignResistance_kN ? '' : ' · Anclaje al hormigón sin resistencias documentadas'}`;
    report.type = 'button';
    report.textContent = 'Descargar comprobaciones';
    report.onclick = () => download(ideaBaseFilename(member) + '-comprobaciones.json',
     JSON.stringify(item.manual || item.evidence, null, 2) + '\n', 'application/json');
    button.type = 'button';
    button.textContent = item.manual ? 'Descargar datos U1' : 'Descargar .ideaCon';
    button.onclick = () => downloadIdeaResult(item, member).catch(error => {status.textContent = error.message});
    const pedestal = document.createElement('p');
    pedestal.textContent = 'Pedestal recomendado (ancho × fondo × altura): ' + formatPedestal(review.recommendedPedestal) + '.';
    row.append(summary, pedestal, button, ' ', report);
    results.append(row);
   }
   updateSuggestion();
   results.hidden = false;
   status.textContent = exports.some(item => item.manual) ? 'IDEA no confirmó plaza. Los datos verificados están disponibles por columna.' :
    `${exports.length} archivos .ideaCon verificados. Descarga el de cada columna.`;
  } catch (error) {
   status.textContent = error.message;
  } finally {
   batch.disabled = !model.basePlates?.length;
  }
 };
}
