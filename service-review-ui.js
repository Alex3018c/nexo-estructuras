'use strict';
const serviceReviewDialog=$('#serviceReviewDialog');
let serviceMovementReview=null;
const serviceEscape=NexoViewerResults.escape;
const serviceNumber=NexoViewerResults.format;
function serviceDescription(c){return c.name===c.id?c.id:c.id+' · '+c.name}
function serviceTable(headers,rows){
 return '<table><thead><tr>'+headers.map(h=>'<th scope="col">'+serviceEscape(h)+'</th>').join('')+'</tr></thead><tbody>'+
  rows.map(row=>'<tr>'+row.map(v=>'<td>'+serviceEscape(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}
function serviceReviewOptions(){
 const kind=$('#serviceReviewKind').value;
 const ids=kind==='bar'?model.elements.map(e=>e.id):kind==='node'?model.nodes.map(n=>n.id):
  [...new Set(elementView.outputs.flatMap(o=>(o.supportReactions||[]).map(r=>r.node)))];
 const items=$('#serviceReviewItem');
 items.replaceChildren(...ids.map(id=>new Option(id,id)));
 if(ids.includes(selected))items.value=selected;
 const axes=kind==='bar'?[[1,'Local 2'],[2,'Local 3']]:[[0,'Global X'],[1,'Global Y'],[2,'Global Z']];
 $('#serviceReviewAxis').replaceChildren(...axes.map(([id,label])=>new Option(label,id)));
 $('#serviceReviewDirection').hidden=kind==='support';
 if(kind==='node')$('#serviceReviewAxis').value='2';
 renderServiceReview();
}
function renderServiceReviewLimit(){
 const result=serviceMovementReview;
 $('#serviceReviewLimitStatus').textContent=result?NexoServiceReview.compareLimit(result,$('#serviceReviewLimitValue').valueAsNumber,$('#serviceReviewLimitSource').value):'';
}
function renderServiceReview(){
 const content=$('#serviceReviewContent'),summary=$('#serviceReviewSummary'),table=$('#serviceReviewTable'),status=$('#serviceReviewStatus');
 const kind=$('#serviceReviewKind').value,id=$('#serviceReviewItem').value;
 $('#serviceReviewLimit').hidden=true;
 $('#serviceReviewLimitValue').value='';$('#serviceReviewLimitSource').value='';
 globalThis.projectInputs?.service();
 serviceMovementReview=null;
 table.replaceChildren();summary.textContent='';status.textContent='';
 if(!hasCurrentResults()){content.hidden=true;status.textContent='El modelo cambió. Vuelve a consultar los resultados.';return}
 content.hidden=false;
 if(!id){summary.textContent='Esta corrida no contiene reacciones por apoyo. Ejecuta de nuevo la estática de barras en ETABS.';return}
 try{
  if(kind==='support'){
   const {rows,missing,compression,uplift}=NexoServiceReview.support(elementView.outputs,id,model.loadSetup);
   const definitions=new Map((model.loadSetup?.combinations||[]).map(c=>[c.id,c]));
   const label=r=>definitions.has(r.case)&&r.kind==='combination'?serviceDescription(definitions.get(r.case)):r.case;
   const description=(r,fallback)=>r?label(r)+' ('+serviceNumber(r.force[2])+' kN)':fallback;
   summary.textContent=missing.length?'Resultados incompletos. Levantamiento pendiente. Faltan '+missing.map(item=>item.id).join(', ')+'.':
    !rows.some(r=>r.kind==='combination')?'Levantamiento pendiente. Define y calcula las combinaciones del proyecto.':
    'Compresión máxima: '+description(compression,'sin combinación en compresión')+
    ' · Levantamiento: '+description(uplift,'sin combinación con levantamiento')+'. FZ positiva actúa hacia arriba sobre la estructura; FZ negativa indica demanda de levantamiento en el apoyo.';
   if(elementView.bundle.reportIntegrity==='legacy')status.textContent='Informe histórico. Recalcula para obtener el sello del informe y del plan.';
   table.innerHTML=serviceTable(['Tipo','Caso o combinación','FX (kN)','FY (kN)','FZ (kN)','MX (kN·m)','MY (kN·m)','MZ (kN·m)'],
    rows.map(r=>[r.kind==='case'?'Caso':'Combinación',label(r),...r.force.map(serviceNumber),...r.moment.map(serviceNumber)]));
   return;
  }
  const result=NexoServiceReview.movements(model,elementView.outputs,elementView.bundle.mechanics,{kind,id,axis:Number($('#serviceReviewAxis').value)});
  serviceMovementReview=result;
  const peak=result.governing;
  if(!peak&&!result.missing.length){summary.textContent='No hay combinaciones lineales de servicio calculadas para este modelo.';return}
  const method=kind==='bar'?'Flecha respecto de la recta entre extremos desplazados. Máximo muestreado en 257 puntos de la curva elástica reconstruida.':
   'Desplazamiento nodal global leído en ETABS respecto de la geometría inicial.';
  summary.textContent=method+(peak?' Gobierna '+serviceDescription(peak.combination)+' con '+serviceNumber(peak.value)+' mm.':'');
  const headers=['Combinación de servicio','Demanda (mm)'];
  if(kind==='bar')headers.push('Estación desde I (m)','Luz entre I y J (m)');
  headers.push('Estado');
  table.innerHTML=serviceTable(headers,[
   ...result.rows.map(r=>[serviceDescription(r.combination),serviceNumber(r.value),...(kind==='bar'?[serviceNumber(r.station),serviceNumber(r.length)]:[]),r===peak?'Gobierna':'Calculada']),
   ...result.missing.map(r=>[serviceDescription(r.combination),'—',...(kind==='bar'?['—','—']:[]),r.message])
  ]);
  $('#serviceReviewLimit').hidden=false;
  renderServiceReviewLimit();
 }catch(e){status.textContent=e.message}
}
$('#openServiceReview').onclick=async()=>{
 const status=$('#serviceReviewStatus');
 $('#serviceReviewContent').hidden=true;
 status.textContent='Buscando resultados aprobados del modelo actual…';
 serviceReviewDialog.showModal();
 if(!hasCurrentResults())await readElementResults();
 if(!serviceReviewDialog.open)return;
 if(!hasCurrentResults()){status.textContent=$('#viewerResultStatus').textContent;return}
 $('#serviceReviewKind').value=model.elements.some(e=>e.id===selected)?'bar':'support';
 serviceReviewOptions();
};
$('#closeServiceReview').onclick=()=>serviceReviewDialog.close();
$('#serviceReviewKind').onchange=serviceReviewOptions;
$('#serviceReviewItem').onchange=$('#serviceReviewAxis').onchange=renderServiceReview;
$('#serviceReviewLimitValue').oninput=$('#serviceReviewLimitSource').oninput=renderServiceReviewLimit;
