'use strict';
// La lectura solo prepara una vista previa; aceptar aplica una transacción deshacible.
let etabsImportPreview=null,etabsImportReading=false;
const importDialog=$('#etabsImportDialog');
function importStatus(message){$('#etabsImportStatus').textContent=message}
function drawImportedModel(m){
 const canvas=$('#etabsImportCanvas'),ctx=canvas.getContext('2d'),width=canvas.width,height=canvas.height;ctx.clearRect(0,0,width,height);ctx.fillStyle='#f4f6ef';ctx.fillRect(0,0,width,height);
 const points=m.nodes.map(n=>({id:n.id,x:.8*n.x-.6*n.y,y:.28*n.x+.38*n.y-n.z})),xs=points.map(p=>p.x),ys=points.map(p=>p.y),minX=Math.min(...xs),minY=Math.min(...ys),scale=Math.min((width-48)/Math.max(.1,Math.max(...xs)-minX),(height-48)/Math.max(.1,Math.max(...ys)-minY));
 const map=new Map(points.map(p=>[p.id,[24+(p.x-minX)*scale,24+(p.y-minY)*scale]]));
 const native=m.analysis?.etabsImport;
 for(const p of [...(m.floorSystem?.panels||[]),...(native?.areas||[])]){ctx.beginPath();p.nodes.forEach((name,i)=>{const xy=map.get(name);if(i)ctx.lineTo(...xy);else ctx.moveTo(...xy)});ctx.closePath();ctx.fillStyle=p.orientation==='Wall'?'#aa765d65':'#8b969b40';ctx.fill();ctx.strokeStyle='#637b8260';ctx.stroke()}
 ctx.lineWidth=2;ctx.strokeStyle='#397e6b';for(const e of m.elements){ctx.beginPath();ctx.moveTo(...map.get(e.start));ctx.lineTo(...map.get(e.end));ctx.stroke()}
 ctx.strokeStyle='#a66d37';for(const l of native?.nullLines||[]){ctx.beginPath();ctx.moveTo(...map.get(l.nodes[0]));ctx.lineTo(...map.get(l.nodes[1]));ctx.stroke()}
}
function showImportIssues(issues){
 const groups=new Map();
 for(const {severity,entity,message} of issues){
  const key=JSON.stringify([severity,message]);
  if(!groups.has(key))groups.set(key,{severity,message,entities:new Map(),count:0});
  const group=groups.get(key);
  group.count++;
  group.entities.set(entity,(group.entities.get(entity)||0)+1);
 }
 const entries=[...groups.values()];
 const blocking=entries.filter(group=>group.severity==='blocking');
 const pending=entries.filter(group=>group.severity!=='blocking');
 const description=[];
 if(blocking.length)description.push(blocking.length+' '+(blocking.length===1?'motivo de bloqueo':'motivos de bloqueo'));
 if(pending.length)description.push(pending.length+' '+(pending.length===1?'motivo pendiente':'motivos pendientes'));
 $('#etabsIssueCount').textContent=description.length?description.join(' · ')+' ('+issues.length+' '+(issues.length===1?'aviso':'avisos')+')':'Sin avisos de importación.';
 $('#etabsImportIssues').replaceChildren(...[...blocking,...pending].map(group=>{
  const li=document.createElement('li'),label=group.severity==='blocking'?'Bloqueo':'Pendiente';
  if(group.count===1){
   li.textContent=label+' · '+group.entities.keys().next().value+' · '+group.message;
   return li;
  }
  const details=document.createElement('details'),summary=document.createElement('summary'),entities=document.createElement('p');
  summary.textContent=label+' · '+group.message+' ('+group.count+' avisos)';
  entities.textContent='Elementos: '+[...group.entities].map(([entity,count])=>count===1?entity:entity+' (×'+count+')').join(', ');
  details.open=group.severity==='blocking';
  details.append(summary,entities);
  li.append(details);
  return li;
 }));
}
function showImportPreview(data,base){
 etabsImportPreview={...data,base};$('#etabsImportPreview').hidden=false;const c=data.review.counts;
 $('#etabsImportSummary').textContent=`${c.nodes} nodos · ${c.bars} barras · ${c.panels} paños${c.walls?' · '+c.walls+' muros':''}${c.nullLines?' · '+c.nullLines+' líneas auxiliares':''}\n${c.materials} materiales · ${c.sections} secciones · ${c.patterns} patrones\n${c.loads} componentes de carga · ${c.cases} casos · ${c.combinations} combinaciones\nPuntos auxiliares separados: ${data.review.auxiliaryPoints.length}\nOrigen: ${(data.source.file||'Sin título').split(/[\\/]/).pop()}\nUnidades de ETABS restauradas: ${data.source.originalUnits}`;
 showImportIssues(data.review.issues);
 $('#etabsImportCanvas').hidden=!data.model;if(data.model)drawImportedModel(data.model);
 $('#etabsImportApply').disabled=!data.model;$('#etabsImportDownloadModel').disabled=!data.model;
 $('#etabsImportRecoverInputs').hidden=!data.recovered;
 $('#etabsNativeTest').hidden=!data.nativeTest;
 $('#etabsNativeTest').disabled=false;
 $('#etabsNativeResult').textContent='';
 $('#etabsSemirigidImport').hidden=!data.semirigidTest;
 $('#etabsSemirigidDownload').hidden=true;
 $('#etabsSemirigidResult').textContent='';
 importStatus(data.recovered?'El EDB guardado coincide con un cálculo de Nexo. Puedes recuperar sus entradas originales para recalcular. Los cambios de ETABS sin guardar solo se reflejan en la captura del borrador.':data.model?'Vista previa lista. Puedes incorporar este borrador a Nexo; su cálculo y reenvío quedan bloqueados.':'No se puede representar este modelo sin perder geometría o propiedades esenciales. Consulta los bloqueos; el proyecto de Nexo se conserva.');
}
$('#openEtabsImport').onclick=()=>{
 importDialog.showModal();
 $('#etabsRebuildStatic').hidden=!model.analysis?.etabsRebuild||model.analysis.etabsRebuild.kind==='semirigid';
 if(!etabsImportPreview)importStatus('Abre el modelo que quieras traer en una sola sesión de ETABS y pulsa Leer modelo abierto.');
};
$('#closeEtabsImport').onclick=()=>importDialog.close();
$('#etabsImportRead').onclick=async()=>{
 if(etabsImportReading)return;etabsImportReading=true;etabsImportPreview=null;$('#etabsImportRead').disabled=true;$('#etabsImportPreview').hidden=true;$('#etabsImportApply').disabled=true;
 const base=JSON.stringify(model);importStatus('Leyendo geometría y asignaciones de ETABS… Mantén el modelo sin editar durante la lectura.');
 try{const data=await requestEtabs('/api/etabs/import',{});showImportPreview(data,base)}catch(e){importStatus('No se pudo importar: '+e.message)}finally{etabsImportReading=false;$('#etabsImportRead').disabled=false}
};
function applyImportedInput(recover){
 const p=etabsImportPreview,input=recover?p?.recovered?.model:p?.model;if(!input||etabsImportReading)return;
 if(p.base!==JSON.stringify(model)){importStatus('Nexo cambió después de preparar esta vista previa. Vuelve a leer ETABS antes de reemplazar el proyecto.');$('#etabsImportApply').disabled=true;return}
 const incoming=NexoSession.clone(input);
 if(applyChange(recover?'Entradas recuperadas del EDB guardado':'Modelo importado desde ETABS',draft=>{for(const key of Object.keys(draft))delete draft[key];Object.assign(draft,incoming)})){
  selected=model.elements[0]?.id;level=null;zoom=1;$('#search').value='';$('#typeFilter').value='all';syncSession();$('#etabsImportApply').disabled=true;$('#etabsImportRecoverInputs').hidden=true;
  importStatus(recover?'Entradas recuperadas. Puedes editarlas y ejecutar de nuevo el análisis estático.':'Borrador incorporado. Puedes deshacer la importación o guardar el archivo .estruct. El cálculo y reenvío siguen bloqueados.');
 }
}
$('#etabsImportApply').onclick=()=>applyImportedInput(false);
$('#etabsImportRecoverInputs').onclick=()=>applyImportedInput(true);
async function downloadEtabsImport(kind){
 try{if(!etabsImportPreview)return;const r=await fetch(`/api/etabs/imports/${etabsImportPreview.id}/${kind}`,{headers:{Authorization:'Bearer '+etabsToken}});if(!r.ok)throw Error((await r.json()).error);download(kind==='model'?'importado-etabs.estruct':'captura-etabs.json',await r.text(),'application/json');importStatus('Descarga solicitada. Conserva también la captura: contiene los valores leídos y el inventario de tablas, no una copia completa del archivo EDB.')}catch(e){importStatus('No se pudo descargar: '+e.message)}
}
$('#etabsImportDownloadSnapshot').onclick=()=>downloadEtabsImport('snapshot');$('#etabsImportDownloadModel').onclick=()=>downloadEtabsImport('model');
$('#etabsSemirigidImport').onclick=async()=>{
 const preview=etabsImportPreview;
 if(!preview?.semirigidTest||etabsImportReading)return;
 const button=$('#etabsSemirigidImport'),reportButton=$('#etabsSemirigidDownload'),status=$('#etabsSemirigidResult');
 etabsImportReading=true;
 button.disabled=$('#etabsImportRead').disabled=true;
 reportButton.hidden=true;
 status.textContent='ETABS está calculando los traslados de masa y las derivas en dos copias del modelo…';
 try{
  const report=await requestEtabs('/api/etabs/imports/'+preview.id+'/semirigid',{});
  const floors=new Set(report.targets.map(row=>row.story)).size;
  const groups=new Set(report.targets.map(row=>JSON.stringify([row.story,row.diaphragm]))).size;
  const conclusion=report.differences.length?report.differences.length+' valores fuera de tolerancia':'Coincidencia con ETABS';
  status.textContent=conclusion+' · '+floors+' pisos, '+groups+' grupos de diafragma, '+report.targets.length+' traslados con Aₓ, '+(report.checks.shift-report.targets.length)+' traslados básicos y '+report.checks.drift+' derivas SRSS.';
  reportButton.onclick=()=>download('nexo-ax-importado-'+report.id+'.json',JSON.stringify(report,null,2)+'\n','application/json');
  reportButton.hidden=false;
 }catch(error){status.textContent='El cotejo de Aₓ quedó incompleto. '+error.message}
 finally{etabsImportReading=false;button.disabled=$('#etabsImportRead').disabled=false}
};
$('#etabsNativeTest').onclick=async()=>{
 const preview=etabsImportPreview;
 if(!preview?.nativeTest||etabsImportReading)return;
 etabsImportReading=true;
 $('#etabsNativeTest').disabled=true;
 $('#etabsImportRead').disabled=true;
 const status=$('#etabsNativeResult');
 status.textContent='ETABS está recalculando la copia de ensayo con los datos de su EDB.';
 try{
  const data=await requestEtabs('/api/etabs/imports/'+preview.id+'/native-static',{});
  const count=Object.values(data.checks).reduce((a,b)=>a+b,0);
  const condition={matched:'Coincidencia numérica',partial:'Coincidencia en las salidas disponibles',different:'Se detectaron diferencias'}[data.comparison];
  status.textContent=condition+' · '+count.toLocaleString('es-EC')+' valores comparados.'
   +(data.unavailable.length?' Sin salida de ETABS: '+[...new Set(data.unavailable.map(row=>row.name))].join(', ')+'.':'')
   +(data.solverReviewRequired?' El solver emitió avisos. Revisa el registro de ETABS.':'');
 }catch(error){
  status.textContent='No se pudo completar el ensayo: '+error.message;
 }finally{
  etabsImportReading=false;
  $('#etabsImportRead').disabled=false;
 }
};
$('#etabsRebuildStatic').onclick=async()=>{
 if(etabsImportReading||!model.analysis?.etabsRebuild)return;
 etabsImportReading=true;
 const button=$('#etabsRebuildStatic'),status=$('#etabsRebuildStatus');
 button.disabled=true;
 $('#etabsImportRead').disabled=true;
 status.textContent='Reconstruyendo un EDB nuevo a partir del .estruct y ejecutando la estática en ETABS…';
 try{
  const report=await requestEtabs('/api/etabs/rebuild-static',{model});
  const count=Object.values(report.checks).reduce((total,n)=>total+n,0).toLocaleString('es-EC');
  const verdict={matched:'Coincidencia numérica',partial:'Coincidencia en las salidas disponibles',different:'Se encontraron diferencias'}[report.comparison];
  status.textContent=verdict+' · '+count+' valores comparados · '+report.mismatchCount+' fuera de tolerancia.'
   +(report.unavailable.length?' Salidas indisponibles: '+report.unavailable.join(', ')+'.':'')
   +(report.rebuildWarnings.length?' ETABS emitió avisos en la reconstrucción.':'');
 }catch(error){status.textContent='No se completó la reconstrucción: '+error.message}
 finally{etabsImportReading=false;button.disabled=false;$('#etabsImportRead').disabled=false}
};
