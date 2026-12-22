'use strict';
const etabsDialog=$('#etabsDialog');let etabsToken=null,prepared=null,etabsJob=null,polling=false;
async function requestEtabs(route,body){if(!etabsToken){const r=await fetch('/api/session');if(!r.ok)throw new Error('No se pudo conectar al servicio local.');etabsToken=(await r.json()).token}const r=await fetch(route,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+etabsToken,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});const data=await r.json();if(!r.ok)throw new Error(data.error);return data}
function transferState(message){$('#etabsStatus').textContent=message}
function automaticEtabs(){return $('#etabsTarget').value!=='existing'}
function clearPrepared(){prepared=null;$('#etabsConfirm').checked=false;$('#etabsConfirm').disabled=true;$('#etabsTransfer').disabled=!automaticEtabs();$('#etabsPreview').textContent=''}
async function detectEtabs(){clearPrepared();$('#etabsReview').disabled=true;try{const data=await requestEtabs('/api/etabs/instances');$('#etabsInstance').replaceChildren(...data.instances.map(i=>{const o=document.createElement('option');o.value=i.id;o.textContent=`${i.id} · ${i.title||'ETABS'}`;return o}));$('#etabsReview').disabled=!data.instances.length;transferState(data.instances.length?'Selecciona una ventana y revisa el modelo.':'No hay ventanas; puedes usar el inicio automático.')}catch(e){transferState(e.message)}}
async function chooseEtabsTarget(){clearPrepared();$('#etabsManual').hidden=automaticEtabs();$('#etabsManualConfirm').hidden=automaticEtabs();if(automaticEtabs())transferState('Nexo usará una sola instancia de ETABS. Si la sesión contiene un modelo, Nexo guardará un respaldo y reiniciará ETABS. Si aparece un aviso de inicio, ciérralo con X u OK para continuar.');else await detectEtabs()}
$('#openEtabs').onclick=async()=>{if(!etabsJob&&model.project.site?.seismic?.analysis)$('#etabsMode').value='static';etabsDialog.showModal();if(etabsJob){if(!polling)pollEtabs()}else if(location.protocol==='file:'){transferState('Para transferir abre Nexo desde http://127.0.0.1:4173, después de iniciar el servidor local.');$('#etabsReview').disabled=true;$('#etabsTransfer').disabled=true}else{try{await chooseEtabsTarget();const previous=await requestEtabs('/api/etabs/latest');if(previous.job){etabsJob=previous.job.id;await pollEtabs()}}catch(e){transferState(e.message)}}};
$('#closeEtabs').onclick=()=>etabsDialog.close();$('#etabsDetect').onclick=()=>{if(!etabsJob)detectEtabs()};$('#etabsTarget').onchange=chooseEtabsTarget;$('#etabsInstance').onchange=clearPrepared;$('#etabsMode').onchange=()=>{clearPrepared();$('#etabsTransfer').textContent=$('#etabsMode').value==='static'?'Pasar modelo y analizar':'Pasar modelo a ETABS'};
async function prepareEtabs(){
 const snapshot=JSON.stringify(model),target=automaticEtabs()?'new':'existing',pid=target==='existing'?Number($('#etabsInstance').value):undefined,mode=$('#etabsMode').value;
 const p=await requestEtabs('/api/etabs/prepare',{target,...(pid===undefined?{}:{pid}),mode,model:JSON.parse(snapshot)});
 if(snapshot!==JSON.stringify(model)||mode!==$('#etabsMode').value||target!==(automaticEtabs()?'new':'existing')||target==='existing'&&pid!==Number($('#etabsInstance').value))throw new Error('El modelo o el destino cambió. Vuelve a transferir.');
 prepared={...p,snapshot,pid,mode,target};$('#etabsPreview').textContent=`${target==='new'?'Sesión automática':`Ventana ${pid}`} · revisión ${p.revision} · ${p.nodes} nodos · ${p.elements} barras\n\n${[...(p.restartsInstance?['ETABS se cerrará después de guardar el respaldo y volverá a abrirse para el nuevo modelo.']:[]),...p.warnings].join('\n\n')}`;
}
$('#etabsReview').onclick=async()=>{clearPrepared();$('#etabsReview').disabled=true;try{await prepareEtabs();$('#etabsConfirm').disabled=false;transferState('Revisión válida durante cinco minutos. Confirma el uso de la ventana vacía antes de transferir.')}catch(e){transferState(e.message)}finally{$('#etabsReview').disabled=false}};
$('#etabsConfirm').onchange=()=>{$('#etabsTransfer').disabled=!prepared||!$('#etabsConfirm').checked};
function lockEtabs(value){for(const id of ['etabsReview','etabsDetect','etabsInstance','etabsMode','etabsTarget','etabsConfirm'])$('#'+id).disabled=value;if(!value)$('#etabsConfirm').disabled=!prepared}
$('#etabsTransfer').onclick=async()=>{
 if(!automaticEtabs()&&(!prepared||!$('#etabsConfirm').checked))return;
 lockEtabs(true);$('#etabsTransfer').disabled=true;$('#etabsResult').hidden=true;
 try{
  if(automaticEtabs()){transferState('Revisando el modelo y la instalación de ETABS…');await prepareEtabs()}
  if(prepared.snapshot!==JSON.stringify(model)||prepared.target!==(automaticEtabs()?'new':'existing')||prepared.target==='existing'&&prepared.pid!==Number($('#etabsInstance').value)||prepared.mode!==$('#etabsMode').value)throw new Error('El modelo cambió. Vuelve a revisarlo.');
  const job=await requestEtabs('/api/etabs/transfer',{ticket:prepared.ticket,confirm:true});etabsJob=job.id;clearPrepared();$('#etabsTransfer').disabled=true;await pollEtabs();
 }catch(e){clearPrepared();lockEtabs(false);transferState(e.message)}
};
function rotationText(displacements){if(!displacements.length||displacements.some(d=>!Array.isArray(d.rotation)||d.rotation.length!==3||!d.rotation.every(Number.isFinite)))return 'sin datos de giros';return Math.max(...displacements.map(d=>Math.hypot(...d.rotation))).toFixed(7)+' rad'}
function regularitySummary(c){
 const lines=['Regularidad NEC · '+c.regularity+' · ΦP '+c.phiP.toFixed(2)+' · ΦE '+c.phiE.toFixed(2)+
  ' · mínimo dinámico '+(100*c.minimumRatio)+' %'];
 const labels={P1:'torsión',P2:'entrantes',P3:'discontinuidad de piso',P4:'ejes no paralelos',
  E1:'piso flexible',E2:'salto de masa',E3:'cambio geométrico'};
 for(const r of c.rows){
  const flags=Object.keys(labels).filter(k=>r[k]).map(k=>k+' '+labels[k]);
  lines.push(r.story+' · '+(flags.join(', ')||'sin indicadores detectados')+' · masa '+r.mass.toFixed(2)+' t');
  for(const [i,a] of r.axes.entries()){
   if(r.mechanics){
    const m=r.mechanics,x=m.axes?.[i];
    lines.push(a.axis+' · resistencia estimada '+m.strength[i].toFixed(2)+' kN'+
     (x?' · Vn/Vn superior '+x.ratio.toFixed(3)+(x.weak?' · PISO DÉBIL':' · ≥ 0,70'):'')+
     ' · rigidez en el plano '+m.k[i].toFixed(0)+' kN/m'+
     (x?' · variación '+(100*(x.stiffness-1)).toFixed(2)+' %'+(x.discontinuous?' · DISCONTINUIDAD':''):''));
   }
   const max=Math.max(...r.edges.slice(i*2,i*2+2).map(e=>e.ratio));
   lines.push(a.axis+' · deriva máxima / media de extremos '+max.toFixed(3)+' · K '+a.k.toFixed(1)+' kN/m'+
    (a.nextRatio!=null?' · K/Ksup '+a.nextRatio.toFixed(3):'')+
    (a.meanRatio!=null?' · K/media superior '+a.meanRatio.toFixed(3):'')+(a.weak&&!r.mechanics?' · PISO DÉBIL':''));
  }
 }
 for(const [i,s] of c.steps.entries())lines.push('Iteración '+(i+1)+' · ΦP / ΦE '+s.phiP+' / '+s.phiE+
  ' · T X/Y (s) '+s.periods.map(t=>t.toFixed(5)).join(' / ')+' · variación '+(s.change*100).toFixed(3)+' % · V X '+s.base.toFixed(3)+' kN');
 lines.push('Convergencia con secciones fijas. Verifica el sistema resistente y las excepciones normativas.');
 if(c.rows.some(r=>r.mechanics))lines.push('Estimación con ocho barras, axiales D + L, mecanismo de columnas y membranas equivalentes. Revisa el armado, las uniones y la continuidad del diafragma.');
 if(c.pending?.length)lines.push('Pendiente de verificar · '+c.pending.join(' · '));
 return lines;
}
function floorSummary(r){
 const lines=['Revisión por piso · P-Δ directo con D + L · derivas máximas con SRSS'];
 for(const p of r.periods)lines.push(p.axis+' · T₂ '+p.t2.toFixed(5)+' s · límite '+p.cap.toFixed(5)+
  ' s · V revisado '+p.baseKN.toFixed(3)+' kN'+(p.rescale?' · requiere nuevo escalamiento':''));
 for(const t of r.torsion)lines.push(t.story+' · '+t.name+' · e '+((t.dx||t.dy)*1000).toFixed(1)+
  ' mm · Ax '+t.ax.toFixed(3)+' · objetivo '+(t.target*1000).toFixed(1)+' mm'+
  (t.actual==null?'':' · ETABS '+(t.actual*1000).toFixed(1)+' mm'));
 for(const q of r.stories)lines.push(q.story+' · '+q.axis+' · Qi '+q.qi.toFixed(5)+
  (!q.withinLimit?' · posible inestabilidad':'')+' · ΔE '+(100*q.elastic).toFixed(4)+
  ' % · ΔM '+(100*q.inelastic).toFixed(4)+' % / '+100*q.limit+' % · '+
  (q.withinDrift?'dentro del límite':'EXCEDE')+' · '+q.critical);
 if(r.requiresAx)lines.push(r.appliedAx?'Ax contrastado en ETABS.':'Pendiente de amplificar Ax. Derivas preliminares.');
 if(r.requiresAx)lines.push('Confirma la irregularidad torsional y los factores de planta antes de aceptar el cortante.');
 lines.push('Revisa regularidad, rigideces y convergencia del período antes de adoptar el diseño.');
 return lines;
}
function modalSummary(s){
 const lines=s.classification?regularitySummary(s.classification):[];
 if(s.modes?.length){
  lines.push('Modo · T (s) · UX / UY / RZ (%) · acumulada X / Y (%)');
  for(const m of s.modes)lines.push(m.mode+' · '+m.period.toFixed(5)+' · '+
   [m.ux,m.uy,m.rz].map(v=>(100*v).toFixed(2)).join(' / ')+' · '+
   [m.sumX,m.sumY].map(v=>(100*v).toFixed(2)).join(' / '));
 }
 if(s.adjustments){
  for(const c of s.cases){
   const a=s.adjustments.find(v=>v.name===c.name);
   lines.push(c.name+(s.classification?' · T aplicado ':' · Ta método 1 ')+a.ta.toFixed(4)+' s · V estático '+a.static.toFixed(3)+
    ' kN · mínimo '+100*a.minimumRatio+' % = '+a.minimum.toFixed(3)+' kN · '+a.unscaled.toFixed(3)+
    ' × '+a.factor.toFixed(5)+' → '+Math.abs(c.reactions[0].values[c.axis]).toFixed(3)+' kN');
  }
 }else lines.push('Sin ajuste de cortante.');
 if(s.review)lines.push(...floorSummary(s.review));
 else lines.push('Sin torsión accidental.');
 return '\n'+lines.join('\n');
}
async function pollEtabs(){if(!etabsJob||polling)return;polling=true;try{const r=await requestEtabs('/api/etabs/jobs/'+etabsJob);if(r.status==='running'){lockEtabs(true);$('#etabsTransfer').disabled=true;transferState(r.progress?.phase==='backing_up_etabs'?'Guardando el respaldo antes de reiniciar ETABS…':r.progress?.phase==='waiting_notice'?'Esperando que cierres el aviso de ETABS con X u OK. Nexo continuará automáticamente.':r.progress?.phase==='starting_etabs'?'Esperando a ETABS. Si aparece un aviso de inicio, ciérralo con X u OK; Nexo continuará automáticamente.':r.progress?.phase==='preparing_model'?'Preparando el modelo vacío en ETABS…':'Transfiriendo y contrastando con ETABS… No cierres Nexo ni ETABS.');setTimeout(pollEtabs,1500);return}transferState(r.status==='passed'?`Transferencia comprobada · ${r.checks} comparaciones. ${r.analysis?'Análisis estático experimental terminado.':'Solo geometría.'} Sin diseño.`:r.status==='unverified'?'Resultado anterior sin verificación de integridad. '+r.error:'Transferencia fallida: '+r.error);if(r.analysis){$('#etabsPreview').textContent='RESULTADOS ESTÁTICOS EXPERIMENTALES · revisión '+r.revision+' · kN y m\n'+[...r.analysis.cases,...(r.analysis.combinations||[])].map(c=>c.case+': reacción X/Y/Z = '+c.reaction.map(v=>v.toFixed(5)).join(' / ')+'; máximo |desplazamiento| = '+Math.max(...c.displacements.map(d=>Math.hypot(...d.u))).toFixed(7)+' m; máximo |giro| = '+rotationText(c.displacements)).join('\n');}if(r.buildingSpectrum){const s=r.buildingSpectrum;$('#etabsPreview').textContent+='\n\nNEC · EDB reabierto · '+s.points+' ordenadas · W = '+s.weightKN.toFixed(3)+' kN · masa = '+s.mass.mass.toFixed(4)+' t\n'+s.cases.map(c=>c.name+' · cortante modal combinado '+Math.abs(c.reactions[0].values[c.axis]).toFixed(3)+' kN · participación '+(100*s.participation[c.axis]).toFixed(2)+' %').join('\n')+modalSummary(s)+'\nMantener separado de los vectores estáticos.'}if(r.review){$('#etabsPreview').textContent+='\n\nDerivas: '+r.review.drifts.length+' revisiones; '+r.review.drifts.filter(d=>d.status!=='unassessed').length+' con límite declarado; '+r.review.drifts.filter(d=>d.status==='unassessed').length+' sin evaluar; '+r.review.drifts.filter(d=>d.status==='exceeds_declared_limit').length+' superan el límite declarado. No es comprobación NEC.';}try{const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(model))),hash=[...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,'0')).join('');$('#etabsStatus').textContent+=' '+(hash===r.sourceHash?'Las entradas coinciden con el proyecto actual.':'El resultado pertenece a otras entradas; no valida el proyecto actual.')}catch{$('#etabsStatus').textContent+=' No se pudo cotejar con el proyecto actual.'}$('#etabsDownloadPrevious').hidden=!r.hasPreviousModel;$('#etabsResult').hidden=false;$('#etabsResult').dataset.job=etabsJob;$('#etabsDownloadModel').disabled=r.status!=='passed';etabsJob=null;lockEtabs(false);clearPreparedAfterResult()}catch(e){transferState('No se pudo consultar el resultado. Reabre el panel para reintentar. '+e.message)}finally{polling=false}}
function clearPreparedAfterResult(){prepared=null;$('#etabsConfirm').checked=false;$('#etabsConfirm').disabled=true;$('#etabsTransfer').disabled=!automaticEtabs()}
async function downloadEtabs(kind){try{const id=$('#etabsResult').dataset.job;if(!id)return;const r=await fetch(`/api/etabs/jobs/${id}/${kind}`,{headers:{Authorization:'Bearer '+etabsToken}});if(!r.ok){let message='El archivo no está disponible.';try{message=(await r.json()).error||message}catch{}if(kind==='model'){$('#etabsDownloadModel').disabled=true;transferState(message)}throw new Error(message)}const url=URL.createObjectURL(await r.blob()),a=document.createElement('a');a.href=url;a.download=kind==='previous-model'?'modelo-anterior.edb':kind==='model'?'nexo-geometria.edb':kind==='html'?'informe-estatico.html':'informe-etabs.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)}catch(e){transferState(e.message)}}
$('#etabsDownloadModel').onclick=()=>downloadEtabs('model');$('#etabsDownloadReport').onclick=()=>downloadEtabs('report');

$('#etabsDownloadHtml').onclick=()=>downloadEtabs('html');

$('#etabsDownloadPrevious').onclick=()=>downloadEtabs('previous-model');
