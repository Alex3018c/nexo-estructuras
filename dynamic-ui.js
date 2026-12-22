'use strict';
function dynamicTableRegion(table,heading){
 const region=document.createElement('div');
 region.className='table-scroll';
 region.tabIndex=0;
 region.setAttribute('role','region');
 region.setAttribute('aria-label',heading?.textContent||table.caption?.textContent||'Resultados de ETABS');
 region.append(table);
 return region;
}
const dynamicDialog=$('#dynamicDialog'),dynamicStatus=$('#dynamicStatus'),dynamicResults=$('#dynamicResults');
const dynamicInput=$('#dynamicInput'),modalViewer=NexoModalViewer.createViewer($('#modalViewer'));
let dynamicRunning=false,dynamicProject=null,modalConfirmed=false,steelDialogMode=false;
const dynamicNumber=(n,digits=4)=>n.toLocaleString('es-EC',{maximumFractionDigits:digits});

function readDynamicSpectrum(){
 if($('#dynamicFamily').value==='NEC')return {family:'NEC',zone:Number($('#dynamicZone').value),region:$('#dynamicRegion').value,profile:$('#dynamicSoil').value,z:$('#dynamicZ').valueAsNumber||null};
 return {family:'international',damping:$('#dynamicDamping').valueAsNumber/100,
  points:$('#dynamicPoints').value.trim().split(/\r?\n/).filter(line=>line.trim()).map(line=>line.trim().split(/\s+/).map(number=>Number(number.replace(',','.'))))};
}

const necValue=id=>$('#'+id).valueAsNumber;
const selectedPatterns=id=>Array.from($('#'+id).selectedOptions,option=>option.value);
function readNecDesign(){
 if($('#dynamicFamily').value!=='NEC'||!$('#enableNecDesign').checked)return null;
 const occupancy=$('#necOccupancy').value;
 return {occupancy,regularity:$('#necRegularity').value,dead:selectedPatterns('necDead'),
  ...($('#necPDelta').checked?{pDeltaLive:selectedPatterns('necPDeltaLive')}:{}),
  ...($('#necApplyAx').checked?{applyAx:true,driftClass:$('#necDriftClass').value||null}:{}),
  ...(!$('#necCrackedField').hidden&&$('#necCracked').checked?{cracked:true,driftClass:'masonry'}:{}),
  live:occupancy==='storage'?selectedPatterns('necLive'):[],r:necValue('necR'),phiP:necValue('necPhiP'),phiE:necValue('necPhiE'),taX:necValue('necTaX'),taY:necValue('necTaY')};
}

function loadNecPatterns(saved){
 const rows=(model.analysis?.etabsRebuild?.tables.find(t=>t.name==='LOAD PATTERNS')?.records||[]).map(row=>row.tokens);
 for(const [field,types,selected] of [['necDead',['Dead','SuperDead'],saved?.dead],['necLive',['Live','ReducibleLive'],saved?.live],['necPDeltaLive',['Live','ReducibleLive','RoofLive'],saved?.pDeltaLive]]){
  const choices=rows.filter(row=>row[0]==='LOADPATTERN'&&types.includes(JSON.parse(row[row.indexOf('TYPE')+1])));
  $('#'+field).replaceChildren(...choices.map(row=>{
   const name=JSON.parse(row[1]),self=Number(row[row.indexOf('SELFWEIGHT')+1]??0);
   return new Option(name+(self?' · peso propio '+self:''),name,false,!!selected?.includes(name));
  }));
 }
}

function showSpectrumCurve(curve){
 const preview=$('#dynamicCurvePreview');
 preview.hidden=!curve;
 if(!curve)return;
 const canvas=$('#dynamicCurve'),ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
 const end=curve.points.at(-1)[0],limit=curve.tc?Math.min(end,Math.max(3,curve.tc*4)):end;
 const peak=curve.points.reduce((max,p)=>Math.max(max,p[1]),0)*1.08;
 const x=t=>44+(w-62)*t/limit,y=a=>h-26-(h-41)*a/peak;
 ctx.clearRect(0,0,w,h);
 ctx.font='12px system-ui';ctx.fillStyle='#334862';ctx.strokeStyle='#cad7e5';ctx.lineWidth=1;
 for(let i=0;i<=4;i++){
  const t=limit*i/4,a=peak*i/4;
  ctx.beginPath();ctx.moveTo(44,y(a));ctx.lineTo(x(limit),y(a));ctx.stroke();
  ctx.fillText(dynamicNumber(a,2),5,y(a)+4);
  ctx.fillText(dynamicNumber(t,2),x(t)-6,h-9);
 }
 ctx.fillText('Sa/g',5,13);ctx.fillText('T (s)',w-49,h-1);
 ctx.save();ctx.beginPath();ctx.rect(x(0),y(peak)-1,x(limit)-x(0),y(0)-y(peak)+2);ctx.clip();
 ctx.beginPath();
 for(const [i,[period,sa]] of curve.points.entries()){
  if(i)ctx.lineTo(x(period),y(sa));else ctx.moveTo(x(period),y(sa));
  if(period>=limit)break;
 }
 ctx.strokeStyle='#265f9f';ctx.lineWidth=2.5;ctx.stroke();ctx.restore();
}

function refreshDynamicControls(){
 const nec=$('#dynamicFamily').value==='NEC';
 $('#dynamicNec').hidden=!nec;
 $('#dynamicManual').hidden=nec;
 $('#dynamicSiteZ').hidden=$('#dynamicZone').value!=='6';
 const description=$('#dynamicParameters');
 let curve=null;
 try{
  curve=NexoSpectrum.prepareSpectrum(readDynamicSpectrum());
  description.textContent=nec?`Z ${dynamicNumber(curve.z)} · Fa ${dynamicNumber(curve.fa)} · Fd ${dynamicNumber(curve.fd)} · Fs ${dynamicNumber(curve.fs)} · η ${dynamicNumber(curve.eta)} · T₀ ${dynamicNumber(curve.t0)} s · T꜀ ${dynamicNumber(curve.tc)} s · 5 % de amortiguamiento.`:`${curve.points.length} ordenadas · espectro manual.`;
 }catch{description.textContent=nec?'Selecciona parámetros del sitio. Para suelo F o microzonificación específica, usa las ordenadas del estudio en el modo manual.':'Ingresa el amortiguamiento y las ordenadas del espectro.'}
 showSpectrumCurve(curve);
 const modes=$('#dynamicModes').valueAsNumber;
 const validModes=Number.isInteger(modes)&&modes>=1&&modes<=200;
 const semirigid=model.analysis?.etabsRebuild?.kind==='semirigid';
 const prepared=!!model.analysis?.etabsRebuild&&!semirigid;
 $('#necCrackedField').hidden=model.analysis?.etabsRebuild?.referenceId!=='66cb132a-e3ea-4269-be19-aafe60e980a8';
 const design=readNecDesign();
 const validDesign=!design||design.dead.length&&design.occupancy&&design.regularity&&
  (!design.cracked||design.applyAx)&&
  (!design.applyAx||design.pDeltaLive!==undefined)&&
  (design.occupancy!=='storage'||design.live.length)&&[design.r,design.taX,design.taY,design.phiP,design.phiE].every(v=>Number.isFinite(v)&&v>0);
 $('#necDesignPanel').hidden=!nec||!prepared;
 $('#necDesignFields').hidden=!design;
 $('#necLiveField').hidden=design?.occupancy!=='storage';
 $('#necPDeltaField').hidden=!design||design.pDeltaLive===undefined;
 $('#necDriftClassField').hidden=!design?.applyAx;
 $('#dynamicMassNote').textContent=design?'La fuente de masa se crea con los patrones seleccionados. En cada eje se ensayan ambos signos de un desplazamiento transversal del 5 %.':'El ensayo elástico conserva la fuente de masa del EDB y calcula el espectro en X e Y.';
 $('#runModal').disabled=dynamicRunning||!validModes||!prepared||!validDesign;
 $('#runSpectrum').disabled=dynamicRunning||!validModes||!prepared||!curve||!validDesign||(!modalConfirmed&&!design?.applyAx);
 $('#runStability').hidden=!design;
 $('#runStability').disabled=dynamicRunning||!validModes||!prepared||!curve||!validDesign||design?.pDeltaLive===undefined;
 $('#runSemirigid').disabled=dynamicRunning;
 $('#runSemirigidEditable').hidden=!semirigid;
 $('#runSemirigidEditable').disabled=dynamicRunning;
 $('#runSemirigidNec').hidden=!semirigid||model.analysis.etabsRebuild.referenceId!=='398f8860-6fd5-479d-b4df-145176cc45d5';
 $('#runSemirigidNec').disabled=dynamicRunning;
 $('#runGalponSteelReview').hidden=!isGalponSteelReview();
 $('#runGalponSteelReview').textContent=model.project.name==='Galpón de dos pórticos · hastiales y viento completo'?'Revisar acero con segundo orden':'Revisar acero del galpón';
 $('#runGalponSteelReview').disabled=dynamicRunning;
 $('#runGalponConnections').hidden=model.project.name!=='Galpón de dos pórticos · hastiales y viento completo';
 $('#runGalponConnections').disabled=dynamicRunning;
 $('#runSteelGravity').hidden=$('#runSemirigidNec').hidden;
 $('#runSteelGravity').disabled=dynamicRunning;
 $('#runSteelSeismic').hidden=$('#runSteelGravity').hidden;
 $('#runSteelSeismic').disabled=dynamicRunning;
 $('#runSteelDirect').hidden=$('#runSteelGravity').hidden;
 $('#runSteelDirect').disabled=dynamicRunning;
 $('#runSteelDirectSeismic').hidden=$('#runSteelGravity').hidden;
 $('#runSteelDirectSeismic').disabled=dynamicRunning;
 $('#openSteelDirectReport').hidden=$('#runSteelGravity').hidden;
 $('#openSteelDirectReport').disabled=dynamicRunning;
 $('#pilotReferenceNotice').hidden=$('#runSemirigidNec').hidden;
 $('#saveDynamicSetup').disabled=dynamicRunning||!validModes||!curve||!validDesign;
 for(const field of dynamicInput.querySelectorAll('input,select,textarea'))field.disabled=dynamicRunning;
 if(nec&&model.project.site?.seismic){
  const p=NexoSpectrum.siteParameters(model.project.site);
  for(const id of ['dynamicRegion','dynamicZone','dynamicSoil','dynamicZ'])$('#'+id).disabled=true;
  if(model.project.site.seismic.structure)for(const id of ['necRegularity','necR','necPhiP','necPhiE'])$('#'+id).disabled=true;
  description.textContent+=' · '+model.project.site.city+' · I '+p.importance+' · Edita los datos en Parámetros sísmicos.';
 }
 const building=model.project.site?.seismic?.analysis;
 $('#buildingTransfer').hidden=!building||steelDialogMode;
 if(building){
  $('#buildingTransfer').disabled=dynamicRunning;
  $('#dynamicModes').value=building.modes;
  $('#dynamicModes').disabled=$('#dynamicFamily').disabled=$('#saveDynamicSetup').disabled=true;
  $('#dynamicMassNote').textContent='Fuente por patrones · '+(building.occupancy==='storage'?'D + 0,25 Li':'D')+' · '+building.modes+' modos solicitados. Edita el uso y los modos en Parámetros sísmicos.';
 }
 if(design?.cracked){$('#necDriftClass').value='masonry';$('#necDriftClass').disabled=true}
}

function openDynamicDialog(designOnly=false){
 if(dynamicRunning&&designOnly!==steelDialogMode){
  if(!dynamicDialog.open)dynamicDialog.showModal();
  return;
 }
 if(designOnly!==steelDialogMode){
  dynamicResults.replaceChildren();
  modalViewer.clear();
  dynamicStatus.textContent='';
 }
 steelDialogMode=designOnly;
 dynamicDialog.classList.toggle('design-mode',designOnly);
 $('#dynamicTitle').textContent=designOnly?'Comprobaciones de acero · NEC':'Análisis dinámico con ETABS';
 $('#closeDynamic').setAttribute('aria-label',designOnly?'Cerrar comprobaciones de acero':'Cerrar análisis dinámico');
 $('#dynamicAnalysisActions').hidden=designOnly;
 $('#steelDesignActions').hidden=!designOnly;
 dynamicInput.hidden=designOnly;
 if(dynamicProject!==model&&!dynamicRunning){
  dynamicProject=model;modalConfirmed=false;dynamicResults.replaceChildren();modalViewer.clear();dynamicInput.open=true;
  const saved=model.project.dynamicSetup,site=model.project.site;
  const configured=site?.seismic?NexoSpectrum.siteParameters(site):null;
  const curve=saved?.spectrum??configured?.spectrum;
  $('#dynamicModes').value=saved?.modes??30;
  $('#dynamicFamily').value=curve?.family??(configured?.requiresStudy?'international':'NEC');
  $('#dynamicRegion').value=configured?.region??curve?.region??'';
  $('#dynamicZone').value=configured?.zone??curve?.zone??'';
  $('#dynamicSoil').value=configured?.profile??curve?.profile??'';
  $('#dynamicZ').value=configured?.z??curve?.z??'';
  $('#dynamicDamping').value=curve?.damping!=null?100*curve.damping:5;
  $('#dynamicPoints').value=curve?.points?.map(pair=>pair.join(' ')).join('\n')??'';
  const design={...saved?.necDesign,...site?.seismic?.structure};
  $('#enableNecDesign').checked=!!saved?.necDesign;
  $('#necPDelta').checked=Array.isArray(design?.pDeltaLive);
  $('#necApplyAx').checked=!!design?.applyAx;
  $('#necCracked').checked=!!design?.cracked;
  $('#necDriftClass').value=design?.driftClass??'';
  $('#necOccupancy').value=design?.occupancy??'';
  $('#necRegularity').value=design?.regularity??'';
  for(const [field,key,fallback] of [['necR','r',''],['necPhiP','phiP',1],['necPhiE','phiE',1],['necTaX','taX',''],['necTaY','taY','']])$('#'+field).value=design?.[key]??fallback;
  loadNecPatterns(saved?.necDesign||null);
  dynamicStatus.textContent=site?.seismic?.analysis?'El espectro mostrado es elástico. ETABS aplica la escala de diseño al ejecutar la transferencia del edificio.':model.analysis?.etabsRebuild?'Ejecuta primero el análisis modal. El ensayo usa la fuente de masa del EDB.':'Abre un .estruct preparado con una referencia dinámica local para comparar con ETABS.';
 }
 if(designOnly&&!dynamicStatus.textContent.startsWith('ETABS devolvió')&&!dynamicRunning){
  dynamicStatus.textContent=isGalponSteelReview()?'Abre la revisión de las barras y los paños a partir del cálculo estático verificado.':model.analysis?.etabsRebuild?.referenceId==='398f8860-6fd5-479d-b4df-145176cc45d5'
   ?'Selecciona las cargas que quieres comprobar en el piloto de tres pisos.'
   :'Abre el ensayo semirrígido de tres pisos para ejecutar estas comprobaciones.';
 }
 $('#dynamicProject').textContent=model.project.name;
 refreshDynamicControls();dynamicDialog.showModal();
}
$('#buildingTransfer').onclick=()=>{dynamicDialog.close();$('#openEtabs').click()};
$('#openDynamic').onclick=()=>openDynamicDialog();
$('#openStrengthReview').onclick=()=>openDynamicDialog(true);
$('#closeDynamic').onclick=()=>dynamicDialog.close();
dynamicDialog.addEventListener('input',event=>{
 if(!dynamicInput.contains(event.target))return;
 if(['dynamicModes','dynamicFamily'].includes(event.target.id)||$('#necDesignPanel').contains(event.target))modalConfirmed=false;
 refreshDynamicControls();
});
$('#saveDynamicSetup').onclick=()=>{
 const spectrum=readDynamicSpectrum(),modes=$('#dynamicModes').valueAsNumber;
 try{
  NexoSpectrum.prepareSpectrum(spectrum);
  const necDesign=readNecDesign();
  if(!applyChange('Configuración dinámica',draft=>{draft.project.dynamicSetup={modes,spectrum,...(necDesign?{necDesign}:{})}}))return;
  dynamicProject=model;
  dynamicStatus.textContent='Configuración asignada. Guarda el .estruct para conservarla.';
 }catch(error){dynamicStatus.textContent=error.message}
};

function showDynamicReport(report){
 const detail=document.createElement('details'),summary=document.createElement('summary'),table=document.createElement('table');
 summary.textContent=`Períodos y participación · ${report.modes.length} modos`;
 const headings=['Modo','T (s)','f (Hz)','UX (%)','UY (%)','ΣUX (%)','ΣUY (%)'];
 const header=table.createTHead().insertRow();
 for(const heading of headings){const cell=document.createElement('th');cell.scope='col';cell.textContent=heading;header.append(cell)}
 const body=table.createTBody();
 for(const mode of report.modes){
  const row=body.insertRow();
  const button=document.createElement('button');
  button.textContent='Modo '+mode.mode;button.onclick=()=>modalViewer.choose(mode.mode);
  row.insertCell().append(button);
  const values=[mode.period,1/mode.period,...mode.ratios.slice(0,2).map(v=>100*v),...mode.cumulative.slice(0,2).map(v=>100*v)];
  values.forEach(v=>{row.insertCell().textContent=dynamicNumber(v,6)});
 }
 detail.append(summary,dynamicTableRegion(table,summary));dynamicResults.replaceChildren(detail);
 const exportReport=document.createElement('button');
 exportReport.textContent='Descargar informe dinámico (JSON)';
 exportReport.onclick=()=>{
  const {modalShapes,...record}=report;
  download(`nexo-dinamica-${record.id}.json`,JSON.stringify(record,null,2)+'\n','application/json');
 };
 dynamicResults.prepend(exportReport);
 if(report.weight!=null){
  const p=document.createElement('p');
  p.textContent='Peso sísmico W = '+dynamicNumber(report.weight,2)+' kN.';
  dynamicResults.append(p);
 }
 if(report.gravity?.length){
  const p=document.createElement('p');
  p.textContent='P–Δ · reacción gravitatoria '+dynamicNumber(report.gravity[0].reaction,2)+' kN · '+report.gravity.length+' casos iniciales terminados en ETABS.';
  dynamicResults.append(p);
 }
 if(report.crackingCounts?.beam){
  const p=document.createElement('p'),n=report.crackingCounts;
  p.textContent=`Inercias agrietadas verificadas · ${n.beam} vigas, ${n.column} columnas, ${n.wall} paños de hormigón y ${n.brick} paños de ladrillo con reducción.`;
  dynamicResults.append(p);
 }
 if(report.storyReview?.length){
  const panel=document.createElement('details'),caption=document.createElement('summary'),hint=document.createElement('p');
  caption.textContent='Torsión y derivas por piso';
  hint.className='muted';
  hint.textContent='El traslado objetivo se calcula por nivel con Aₓ × 5 %. Las derivas de este ensayo corresponden al traslado básico del 5 %.';
  const table=document.createElement('table'),head=table.createTHead().insertRow();
  for(const label of ['Piso','Caso','δ máx. (mm)','δ prom. (mm)','δ máx. / δ prom.','Aₓ','Traslado objetivo (%)','ΔE (%)','ΔM (%)']){
   const th=document.createElement('th');th.scope='col';th.textContent=label;head.append(th);
  }
  const body=table.createTBody();
  for(const row of report.storyReview){
   const line=body.insertRow(),variant=row.shift?(row.shift>0?' +5 %':' −5 %'):' centrado';
   const values=[row.story,row.axis+variant,dynamicNumber(row.maximum*1000,3),dynamicNumber(row.average*1000,3),
    row.ratio===null?'—':dynamicNumber(row.ratio,4),row.ax===null?'—':dynamicNumber(row.ax,4),
    row.targetShift===null?'—':dynamicNumber(row.targetShift*100,4),dynamicNumber(row.elasticDrift*100,4),dynamicNumber(row.inelasticDrift*100,4)];
   for(const value of values)line.insertCell().textContent=value;
  }
  panel.append(caption,hint,dynamicTableRegion(table,caption));dynamicResults.append(panel);
 }
 const directional=report.ax?.directional??report.directional;
 if(directional?.length){
  const panel=document.createElement('details'),caption=document.createElement('summary'),table=document.createElement('table');
  caption.textContent=report.ax?'Derivas combinadas X–Y · SRSS con Aₓ':'Derivas combinadas X–Y · SRSS';
  const head=table.createTHead().insertRow();
  for(const label of ['Piso','Excentricidades','Componente','ΔE (%)','ΔM (%)']){
   const th=document.createElement('th');th.scope='col';th.textContent=label;head.append(th);
  }
  const body=table.createTBody();
  for(const row of directional){
   const variant=row.case.replace(/^NEXO_(?:AX_)?SRSS_/,'').replace('_',' / ').replaceAll('POS','+').replaceAll('NEG','−');
   const line=body.insertRow();
   for(const value of [row.story,variant,row.axis,dynamicNumber(row.elasticDrift*100,4),dynamicNumber(row.inelasticDrift*100,4)])line.insertCell().textContent=value;
  }
  panel.append(caption,dynamicTableRegion(table,caption));dynamicResults.append(panel);
 }
 if(report.ax){
  const panel=document.createElement('details'),caption=document.createElement('summary'),table=document.createElement('table');
  caption.textContent='Traslados de masa Aₓ verificados en ETABS';
  const head=table.createTHead().insertRow();
  for(const label of ['Piso','Diafragma','Caso','Aₓ','Traslado X (m)','Traslado Y (m)']){
   const th=document.createElement('th');th.scope='col';th.textContent=label;head.append(th);
  }
  const body=table.createTBody();
  for(const row of report.ax.verified){
   const line=body.insertRow();
   for(const value of [row.story,row.diaphragm,row.suffix,dynamicNumber(row.ax),dynamicNumber(row.dx),dynamicNumber(row.dy)])line.insertCell().textContent=value;
  }
  panel.append(caption,dynamicTableRegion(table,caption));dynamicResults.append(panel);
 }
 if(report.driftLimit){
  const panel=document.createElement('details'),caption=document.createElement('summary'),table=document.createElement('table');
  const peak=report.driftLimit.rows.reduce((a,b)=>b.ratio>a.ratio?b:a);
  panel.open=!report.driftLimit.withinLimit;
  caption.textContent=`Tabla 7 NEC · ${report.driftLimit.withinLimit?'Dentro del límite':'Excede el límite'} · máxima ${dynamicNumber(peak.inelasticDrift*100,4)} % en ${peak.story} ${peak.axis} · límite ${dynamicNumber(report.driftLimit.limit*100)} %`;
  const head=table.createTHead().insertRow();
  for(const label of ['Piso','Componente','ΔM máxima (%)','Utilización (%)','Resultado']){
   const th=document.createElement('th');th.scope='col';th.textContent=label;head.append(th);
  }
  const body=table.createTBody();
  for(const row of report.driftLimit.rows){
   const line=body.insertRow();
   for(const value of [row.story,row.axis,dynamicNumber(row.inelasticDrift*100,4),dynamicNumber(row.ratio*100,2),row.withinLimit?'Dentro del límite':'Excede el límite'])line.insertCell().textContent=value;
  }
  const note=document.createElement('p');
  note.textContent=report.crackingCounts?.beam?'Criterio conservador de mampostería participante en EDIFICIO FINAL.':'Comparación con la rigidez del modelo analizado. La NEC exige comprobar las inercias agrietadas de los elementos de hormigón armado y mampostería.';
  panel.append(caption,dynamicTableRegion(table,caption),note);dynamicResults.append(panel);
 }
 if(report.stability?.length){
  const panel=document.createElement('details'),caption=document.createElement('summary'),table=document.createElement('table');
  panel.open=true;
  caption.textContent='Índice de estabilidad Qᵢ · NEC §6.3.8';
  const head=table.createTHead().insertRow();
  for(const label of ['Piso','Eje','Pᵢ (kN)','Vᵢ (kN)','Δᵢ (mm)','hᵢ (m)','Qᵢ','Factor P–Δ','Límite 0,30']){
   const th=document.createElement('th');th.scope='col';th.textContent=label;head.append(th);
  }
  const body=table.createTBody();
  for(const row of report.stability){
   const line=body.insertRow();
   for(const value of [row.story,row.axis,dynamicNumber(row.gravity,2),dynamicNumber(row.shear,2),dynamicNumber(row.drift*1000,3),dynamicNumber(row.height,3),dynamicNumber(row.qi,6),row.amplification===null?'—':dynamicNumber(row.amplification,4),row.withinLimit?'Dentro del límite':'Excede el límite'])line.insertCell().textContent=value;
  }
  const note=document.createElement('p');
  note.textContent='El factor de esta tabla corresponde al método aproximado de la NEC. El análisis espectral usa la rigidez P–Δ calculada directamente en ETABS.';
  panel.append(caption,dynamicTableRegion(table,caption),note);dynamicResults.append(panel);
 }
 for(const spectral of report.spectrum){
  const p=document.createElement('p'),i=spectral.axis,axis=i?'Y':'X';
  const shear=Math.max(...spectral.base.map(row=>Math.abs(row.values[i])));
  const shift=spectral.shift[1-i],label=shift?axis+' · '+(shift>0?'+':'−')+'5 % transversal':axis+' · masa centrada';
  const a=spectral.adjustment;
  p.textContent=a?`${label} · basal reducido ${dynamicNumber(a.unscaled,2)} kN · mínimo ${dynamicNumber(a.minimum,2)} kN · factor ${dynamicNumber(a.factor,5)} · basal final ${dynamicNumber(shear,2)} kN.`:`Espectro ${axis} · cortante basal ${dynamicNumber(shear)} kN · desplazamiento máximo en ${axis} ${dynamicNumber(spectral.peak[i]*1000)} mm.`;
  dynamicResults.append(p);
 }
}

async function runDynamic(withSpectrum,stabilityOnly=false){
 if(dynamicRunning)return;
 const input=model,modes=$('#dynamicModes').valueAsNumber;
 dynamicRunning=true;refreshDynamicControls();dynamicResults.replaceChildren();modalViewer.clear();
 dynamicStatus.textContent=stabilityOnly?'Calculando Qᵢ con casos de primer orden en ETABS…':withSpectrum?'Calculando y cotejando los casos espectrales X e Y en ETABS…':'Calculando y cotejando períodos y participación modal en ETABS…';
 try{
  const spectrum=withSpectrum||stabilityOnly?readDynamicSpectrum():null;
  const report=await requestEtabs('/api/etabs/rebuild-dynamic',{model:input,modes,spectrum,necDesign:readNecDesign(),stabilityOnly});
  if(model!==input){dynamicStatus.textContent='El resultado pertenece al proyecto anterior.';return}
  const warnings=report.warnings.reference.length+report.warnings.rebuilt.length;
  modalConfirmed=!report.mismatchCount&&!warnings&&$('#dynamicModes').valueAsNumber===modes;
  const [x,y]=report.accumulated.map(value=>dynamicNumber(value*100));
  dynamicStatus.textContent=`${report.mismatchCount?'Se encontraron diferencias':'Coincidencia con ETABS'} · ${dynamicNumber(report.checks,0)} valores cotejados · ${report.mismatchCount} fuera de tolerancia. Masa acumulada X ${x} % y Y ${y} %.`;
  if(warnings)dynamicStatus.textContent+=' ETABS reportó avisos.';
  if(report.driftLimit)dynamicStatus.textContent+=report.driftLimit.withinLimit?' Derivas dentro del límite evaluado.':' Se excede el límite de deriva evaluado.';
  else if(withSpectrum)dynamicStatus.textContent+=' Límite de deriva sin evaluar.';
  modalViewer.show(input,report.modalShapes,report.modes);
  dynamicInput.open=false;
  showDynamicReport(report);
 }catch(error){dynamicStatus.textContent='No se completó el ensayo: '+error.message}
 finally{dynamicRunning=false;refreshDynamicControls()}
}
$('#runModal').onclick=()=>runDynamic(false);
$('#runSpectrum').onclick=()=>runDynamic(true);
$('#runStability').onclick=()=>runDynamic(false,true);
async function runSemirigidComparison(editable,nec=false,steel=false,reopen=false){
 if(dynamicRunning)return;
 const seismicDirect=steel==='direct-seismic';
 const seismicSteel=seismicDirect||steel==='three-component-seismic';
 const directSteel=seismicDirect||steel==='direct-stability';
 const input=model;
 dynamicRunning=true;
 refreshDynamicControls();
 dynamicResults.replaceChildren();
 modalViewer.clear();
 dynamicStatus.textContent=reopen?'Buscando el análisis guardado de esta revisión…':directSteel?'Calculando estabilidad de segundo orden y cotejando el diseño con ETABS…':seismicSteel?'Calculando espectros con Aₓ y verificando las barras de acero en ETABS…':steel?'Comprobando resistencia gravitatoria de las barras de acero en ETABS…':nec?'Calculando y cotejando peso sísmico, cortantes, P–Δ, Qᵢ y derivas en ETABS…':editable?'Reconstruyendo el EDB a partir del .estruct y calculando Aₓ en ETABS…':'Ejecutando el piloto semirrígido de dos pisos en ETABS…';
 try{
  const report=await (reopen?requestEtabs('/api/etabs/direct-seismic-report',{model:input}):
   editable?requestEtabs('/api/etabs/rebuild-semirigid',{model:input,nec,steel}):requestEtabs('/api/etabs/semirigid-trial',{}));
  if(editable&&model!==input){dynamicStatus.textContent='El resultado pertenece al proyecto anterior.';return}
  const button=document.createElement('button');
  button.textContent=steel?'Descargar resistencia del acero (JSON)':'Descargar cotejo semirrígido (JSON)';
  button.onclick=()=>download(`nexo-${steel?'acero':'semirrigido'}-${report.id}.json`,JSON.stringify(report,null,2)+'\n','application/json');
  dynamicResults.append(button);
  if(report.compatibility?.status==='experimental'){
   const note=document.createElement('p');
   note.textContent=`Compatibilidad experimental: ETABS ${report.compatibility.executedVersion}. Referencia validada en ${report.compatibility.referenceVersion}.`;
   dynamicResults.append(note);
  }
  if(report.configuration?.source==='pilot_reference'){
   const {spectrum,design}=report.configuration;
   const note=document.createElement('p');
   note.textContent=`Configuración aplicada del piloto · ${spectrum.family}, ${spectrum.region}, zona ${spectrum.zone}, suelo ${spectrum.profile}${design?`, R = ${design.r}, ΦP = ${design.phiP}, ΦE = ${design.phiE}`:''}. La configuración dinámica del proyecto se aplica en Comparar análisis espectral.`;
   dynamicResults.append(note);
  }
  const table=(caption,headers,rows)=>{
   const panel=document.createElement('details'),title=document.createElement('summary'),list=document.createElement('table');
   title.textContent=caption;panel.open=true;
   const head=list.createTHead().insertRow();
   for(const label of headers){const th=document.createElement('th');th.scope='col';th.textContent=label;head.append(th)}
   const body=list.createTBody();
   for(const row of rows){const line=body.insertRow();for(const value of row)line.insertCell().textContent=value}
   panel.append(title,dynamicTableRegion(list,title));dynamicResults.append(panel);
  };
  if(steel){
   if(typeof loadSteelReview==='function'){
    loadSteelReview(input,report,steel);
    const map=document.createElement('button');
    map.className='primary';
    map.textContent='Ver mapa de cumplimiento';
    map.onclick=()=>{dynamicDialog.close();showSteelReview()};
    dynamicResults.prepend(map);
   }
   const heading=document.createElement('p');
   const formulas=[...new Set(report.combinations.map(c=>c.formula))].join(' · ');
   heading.textContent=seismicDirect
    ?'AISC 360-10 C2 · NEC-SE-CG y NEC-SE-DS · Segundo orden con rigidez reducida y carga nocional. Cada espectro usa el estado gravitatorio mayorado de su combinación.'
    :directSteel
    ?'AISC 360-10 C2 · LRFD · Método de análisis directo para combinaciones gravitatorias NEC-SE-CG. Reducción de rigidez, imperfecciones nocionales y segundo orden.'
    :seismicSteel
    ?`${report.code} · ${report.method} · NEC-SE-CG ${formulas}. Sismo horizontal SRSS con Aₓ y ajuste basal, más espectro vertical U3. Pendientes la estabilidad AISC y el detallado sísmico NEC-SE-AC.`
    :`${report.code} · ${report.method} · Combinaciones gravitatorias NEC-SE-CG ${formulas}. Análisis de primer orden.`;
   dynamicResults.append(heading);
   if(report.verification?.completion==='native_postprocessing_after_service_timeout'){
    const recovery=document.createElement('p');
    recovery.textContent='Cotejo recuperado del EDB de ensayo que terminó en ETABS después del límite de espera de Nexo.';
    dynamicResults.append(recovery);
   }
   if(directSteel){
    const d=report.stability,c=d.nativeComparison;
    table('Cotejo de estabilidad con ETABS',['Barras','Cocientes cotejados','Diferencia máxima','P–M solo en tabla','Rigidez','Carga nocional'],
     [[c.bars,c.values,dynamicNumber(c.maximumDifference,6),c.interactionTableOnly??0,d.stiffness.factor,dynamicNumber(d.notional*100,2)+' %']]);
    table('Equilibrio de cargas nocionales',['Caso','Carga vertical (kN)','Reacción esperada (kN)','Reacción ETABS (kN)'],
     d.reactionChecks.map(row=>[row.case,...[row.gravity,row.expected,row.actual].map(v=>dynamicNumber(v,4))]));
   }
   if(seismicSteel){
    const z=report.seismic.vertical;
    table('Cortantes basales horizontales',['Caso','Estático (kN)','Mínimo (kN)','Factor','Final ETABS (kN)'],
     report.seismic.basal.map(row=>[row.name,...[row.static,row.minimum,row.factor,row.final].map(v=>dynamicNumber(v,4))]));
    table('Componente sísmica vertical',['Dirección','Escala (m/s²)','Modos','Masa modal Z','Reacción vertical (kN)'],
     (z.cases??[z]).map(c=>[c.name??z.direction,dynamicNumber(z.scale),c.modes,dynamicNumber(c.massZ*100,2)+' %',dynamicNumber(c.baseReaction,2)]));
    table('Combinaciones de resistencia',['Combinación ETABS','Ecuación','Regla ortogonal','Casos y factores'],
     report.combinations.map(c=>[c.name,c.formula,c.directionalRule??'Gravedad',c.terms.map(t=>`${t.factor} × ${t.name??t.pattern}`).join(' + ')]));
   }
   const ratio=row=>Math.max(row.interactionFromNativeTable??row.interaction,row.shearMajor,row.shearMinor);
   const bars=[...report.bars].sort((a,b)=>ratio(b)-ratio(a));
   table('Resistencia de barras de acero',['Piso','Barra','Sección','Combinación P–M','P–M','Axial en P–M','Flexión mayor en P–M','Flexión menor en P–M','Corte mayor','Corte menor','Estado ETABS'],
    bars.map(row=>[row.story,row.label,row.section,row.combination,
     Number.isFinite(row.interactionFromNativeTable)?dynamicNumber(row.interactionFromNativeTable,4)+' (tabla)':dynamicNumber(row.interaction,4),
     ...[row.axialAtInteraction,row.momentMajorAtInteraction,row.momentMinorAtInteraction].map(v=>Number.isFinite(row.interactionFromNativeTable)?'—':dynamicNumber(v,4)),
     ...[row.shearMajor,row.shearMinor].map(v=>dynamicNumber(v,4)),row.status]));
   const service=report.service;
   table('Desplazamientos nodales máximos · '+service.formula+' · rigidez nominal',['Componente','Piso','Nudo ETABS','Desplazamiento (mm)'],
    ['UX','UY','UZ','Magnitud'].map(key=>{const row=service.maxima[key];return [key,row.story,row.joint,dynamicNumber(1000*row.value,3)]}));
   const label=document.createElement('label'),limit=document.createElement('input'),assessment=document.createElement('p');
   label.textContent='Límite vertical de servicio del proyecto (mm) ';
   limit.type='number';limit.min='0.001';limit.step='any';limit.placeholder='Sin límite asignado';
   label.append(limit);dynamicResults.append(label,assessment);
   globalThis.projectInputs?.verticalLimit(limit);
   limit.oninput=()=>{
    const max=Math.abs(service.maxima.UZ.value)*1000,allowed=limit.valueAsNumber;
    report.service.verticalCheck=Number.isFinite(allowed)&&allowed>0?{limitMm:allowed,withinLimit:max<=allowed}:null;
    assessment.textContent=report.service.verticalCheck?(max<=allowed?'Dentro del límite de desplazamiento vertical asignado.':'Excede el límite de desplazamiento vertical asignado.'):'Desplazamiento vertical de servicio pendiente de verificar.';
   };
   limit.oninput();
   const selectorLabel=document.createElement('label'),selector=document.createElement('select'),envelope=document.createElement('div');
   selectorLabel.textContent='Barra para consultar su envolvente ';
   for(const row of bars)selector.append(new Option(`${row.story} · ${row.label} · ${row.section}`,row.id));
   selectorLabel.append(selector);dynamicResults.append(selectorLabel,envelope);
   selector.onchange=()=>{
    const row=bars.find(item=>item.id===selector.value);
    if(!row)return;
    envelope.replaceChildren(renderSteelEnvelope(row));
   };
   selector.onchange();
   dynamicInput.open=false;
   const utilization=row=>Math.max(row.interaction,row.shearMajor,row.shearMinor);
   const exceeded=bars.filter(row=>utilization(row)>1).length;
   const messages=bars.filter(row=>row.status&&row.status!=='No Message');
   if(messages.length){
    const byStatus=new Map();
    for(const row of messages)byStatus.set(row.status,(byStatus.get(row.status)??0)+1);
    table('Observaciones de diseño de ETABS',['Barras','Observación'],[...byStatus].map(([message,count])=>[count,message]));
   }
   const tableExceeded=bars.filter(row=>row.interactionFromNativeTable>1).length;
   dynamicStatus.textContent=`ETABS devolvió ${bars.length} barras. ${exceeded} con D/C de la API mayor que 1. ${messages.length} con observaciones de diseño.`+
    (tableExceeded?` En ${tableExceeded} de esas observaciones, la tabla también indica P–M mayor que 1.`:'');
   return;
  }
  const shifts=editable?['Piso','Diafragma','Caso','Aₓ','Objetivo (m)','Reconstruido (m)','Referencia ETABS (m)','Masa (t)']:['Piso','Caso','Aₓ','Objetivo (m)','ETABS (m)','Masa (t)'];
  table('Traslados de masa por piso',shifts,report.targets.map(row=>[
   row.story,...(editable?[row.diaphragm]:[]),row.suffix,
   ...[row.ax,row.expected,row.actual,...(editable?[row.reference]:[]),row.mass].map(value=>dynamicNumber(value,6))
  ]));
  table('Derivas SRSS semirrígidas',['Piso','Combinación','Eje','Nexo (%)','Referencia ETABS (%)'],
   report.directional.map(row=>[row.story,row.case.replace('NEXO_AX_SRSS_',''),row.axis,dynamicNumber(row.values[0]*100,4),dynamicNumber(row.reference*100,4)]));
  if(report.nec){
   const {weight,assembledMass,basal,gravity,stability,driftLimit}=report.nec;
   const summary=document.createElement('p');
   summary.textContent=`Peso sísmico ${dynamicNumber(weight,3)} kN · Masa ensamblada ${dynamicNumber(assembledMass,3)} t`;
   dynamicResults.append(summary);
   table('Cortante basal',['Caso','Estático (kN)','Mínimo (kN)','Sin ajuste (kN)','Factor','Final (kN)'],
    basal.map(row=>[row.name.replace('NEXO_SPECTRAL_AX_',''),...[row.static,row.minimum,row.unscaled,row.factor,row.final].map(x=>dynamicNumber(x,4))]));
   table('Reacción gravitatoria P–Δ',['Caso','Reacción (kN)'],gravity.map(row=>[row.case.replace('NEXO_INICIAL_AX_',''),dynamicNumber(row.reaction,3)]));
   table('Índice de estabilidad Qᵢ',['Piso','Eje','Pᵢ (kN)','Vᵢ (kN)','Δᵢ (mm)','Qᵢ'],
    stability.map(row=>[row.story,row.axis,...[row.gravity,row.shear,1000*row.drift,row.qi].map(x=>dynamicNumber(x,6))]));
   table('Comprobación de deriva inelástica',['Piso','Eje','Combinación','Deriva (%)','Límite (%)','Resultado'],
    driftLimit.rows.map(row=>[row.story,row.axis,row.case.replace('NEXO_AX_SRSS_',''),dynamicNumber(100*row.inelastic),dynamicNumber(100*driftLimit.limit),row.withinLimit?'Cumple':'Excede']));
  }
  dynamicInput.open=false;
  const verdict=report.differences?.length?report.differences.length+' valores fuera de tolerancia':'Coincidencia con ETABS';
  const assignments=editable?' · '+report.frameAssignments.length+' barras verificadas en ETABS':'';
  dynamicStatus.textContent=`${verdict} · ${report.targets.length} traslados con Aₓ y ${report.directional.length} derivas SRSS${assignments}.`;
  if(report.nec)dynamicStatus.textContent+=' '+(report.nec.driftLimit.withinLimit?'Derivas dentro del límite.':'El modelo excede el límite de deriva.');
 }catch(error){dynamicStatus.textContent='No se completó el piloto: '+error.message}
 finally{dynamicRunning=false;refreshDynamicControls()}
}
$('#runSemirigid').onclick=()=>runSemirigidComparison(false);
$('#runSemirigidEditable').onclick=()=>runSemirigidComparison(true);
$('#runSemirigidNec').onclick=()=>runSemirigidComparison(true,true);
$('#runSteelGravity').onclick=()=>runSemirigidComparison(true,false,true);
$('#runSteelSeismic').onclick=()=>runSemirigidComparison(true,false,'three-component-seismic');
$('#runSteelDirect').onclick=()=>runSemirigidComparison(true,false,'direct-stability');
$('#runSteelDirectSeismic').onclick=()=>runSemirigidComparison(true,false,'direct-seismic');
$('#openSteelDirectReport').onclick=()=>runSemirigidComparison(true,false,'direct-seismic',true);

function isGalponSteelReview(){
 return ['Galpón metálico de dos pórticos con secundarios','Galpón de dos pórticos · hastiales y viento completo'].includes(model.project.name)&&model.loadSetup?.windPanels?.length>0;
}
async function runGalponSteelReview(){
 if(dynamicRunning)return;
 const input=model;
 dynamicRunning=true;refreshDynamicControls();dynamicResults.replaceChildren();
 dynamicStatus.textContent='Comprobando perfiles del galpón en ETABS…';
 try{
  const report=await requestEtabs('/api/etabs/steel-static-review',{model:input});
  if(input!==model){dynamicStatus.textContent='El resultado pertenece al modelo anterior.';return;}
  loadSteelReview(input,report,null);
  const button=document.createElement('button');
  button.textContent='Descargar comprobación del galpón (JSON)';
  button.onclick=()=>download('revision-galpon-'+report.id+'.json',JSON.stringify(report,null,2)+'\n','application/json');
  dynamicResults.append(button);
  dynamicStatus.textContent='ETABS devolvió '+report.bars.length+' barras. '+(report.scope==='galpon_direct_wind'
   ?'Se cotejaron '+report.comparison.count+' cocientes de diseño y '+report.stability.reactionChecks.length+' casos P–Δ.'
   :'Se cotejaron '+report.comparison.count+' extremos de esfuerzos.');
  dynamicDialog.close();
  showSteelReview();
 }catch(error){dynamicStatus.textContent='No se pudo abrir la revisión del galpón. '+error.message;}
 finally{dynamicRunning=false;refreshDynamicControls();}
}
$('#runGalponSteelReview').onclick=runGalponSteelReview;

function renderGalponConnections(report){
 const number=v=>v.toLocaleString('es-EC',{maximumFractionDigits:3});
 const paragraph=(parent,value)=>{const p=document.createElement('p');p.textContent=value;parent.append(p);};
 const section=(title,note)=>{
  const block=document.createElement('section'),heading=document.createElement('h3');
  heading.textContent=title;block.append(heading);paragraph(block,note);dynamicResults.append(block);
  return block;
 };
 const item=(parent,label,checks)=>{
  const entry=document.createElement('details'),summary=document.createElement('summary');
  const passed=checks.filter(row=>row.status==='pass').length;
  summary.textContent=`${label} · ${passed} de ${checks.length} controles calculados pasan · Revisión parcial`;
  entry.append(summary);parent.append(entry);
  for(const row of checks)paragraph(entry,`${row.label} · ${row.status==='pass'?'Dentro del límite':'Supera la capacidad'} · ${number(row.demand)} / ${number(row.capacity)} ${row.unit} · D/C ${number(row.ratio)} · ${row.case}`);
  return entry;
 };
 const d=report.details;
 const j=report.jointDetail;
 const members=section('Unión faldón–tirante y continuidad',`Detalle ficticio de dos niveles. El faldón llega arriba y el centro del tirante baja ${j.tieDrop} mm mediante un cajón nodal. Cada nivel de ala lleva un par de placas de ${j.continuityThickness} × ${j.continuityWidth} mm netos, con penetración completa a las alas de columna y filetes de ${j.continuityWeld} mm al alma. El alabeo se estima con restricción completa en ambos extremos a partir de ${report.torsionSamples} estaciones de torsión de ETABS. Quedan por verificar las chapas laterales y la rigidez real del cajón.`);
 for(const end of report.members){
  const entry=item(members,`${end.node} · ${end.member} (${end.end.toUpperCase()})`,end.checks);
  paragraph(entry,`${end.drop?'Llegada inferior del tirante.':'Llegada superior del faldón.'} Bimomento elástico máximo ${number(end.bimoment.value)} kN·m² · ${end.bimoment.case}.`);
 }
 const panels=section('Zonas de panel', 'Cortante del alma en el plano fuerte con demandas simultáneas trasladadas al detalle de dos niveles. Se suman magnitudes sin descontar el cortante de columna. El chequeo sísmico con momentos probables requiere definir el sistema resistente.');
 for(const panel of report.panels)item(panels,`${panel.node} · ${panel.member}`,panel.checks);
 const p=report.pedestal;
 const bases=section('Placas base, soldadura y anclajes',`Detalle ficticio para ensayo. Placa de ${d.plateSide} × ${d.plateSide} × ${d.plateThickness} mm, filete perimetral de ${j.baseWeld} mm y arandelas de ${j.washerWidth} mm con agujero de ${j.washerHole} mm. Pedestal de ${p.width} × ${p.width} × ${p.height} mm, hormigón fisurado f’c ${d.concreteFc} MPa y cuatro anclajes de cabeza de ¾″ con ${p.embedment} mm de empotramiento. Se supone ajuste que transmite todo el cortante y la torsión a los pernos sin contar fricción.`);
 for(const base of report.bases){
  const entry=item(bases,base.node,base.checks);
  paragraph(entry,`Contacto completo en ${base.fullContact} de ${report.caseCount} casos. Se resolvieron ${base.lossOfContact} con pérdida de contacto.`);
  paragraph(entry,`Levantamiento neto máximo ${number(base.netUplift.value)} kN. Cortante horizontal máximo ${number(base.shear.value)} kN. La flexión puede traccionar los pernos aunque la reacción vertical total sea de compresión.`);
  paragraph(entry,`Espesor requerido por la franja local bajo estos supuestos ${number(base.requiredThickness)} mm.`);
  item(entry,`Variante de ${base.variant.thickness} mm con las mismas demandas ETABS`,base.variant.checks);
  if(base.node==='P0BL'){
   const action=document.createElement('button'),output=document.createElement('div');
   action.textContent='Comparar placa flexible P0BL';
   output.setAttribute('aria-live','polite');
   action.onclick=()=>runFlexibleBaseReview(action,output,report.id);
   const solid=document.createElement('button'),solidOutput=document.createElement('div');
   solid.textContent='Comprobar contacto 3D de P0BL';
   solidOutput.setAttribute('aria-live','polite');
   solid.onclick=()=>runSolidBaseReview(solid,solidOutput,report.id);
   const fine=document.createElement('button');fine.textContent='Refinar contacto 3D de P0BL';
   fine.onclick=()=>runSolidBaseReview(fine,solidOutput,report.id,true);
   entry.append(action,output,solid,fine,solidOutput);
  }
 }
 const button=document.createElement('button');button.textContent='Descargar revisión de conexiones (JSON)';
 button.onclick=()=>download('revision-conexiones-'+report.id+'.json',JSON.stringify(report,null,2)+'\n','application/json');
 dynamicResults.prepend(button);
}

async function runSolidBaseReview(action,output,revision,refined=false){
 if(dynamicRunning)return;
 const input=model;
 dynamicRunning=true;action.disabled=true;refreshDynamicControls();
 output.textContent='Resolviendo la placa, las arandelas deformables y el asiento de los pernos…';
 try{
  const report=await requestEtabs('/api/etabs/steel-static-review',{model:input,connections:true,solidBase:refined?'refined':true});
  if(input!==model||report.id!==revision){output.textContent='La revisión cambió. Abre de nuevo los resultados de conexiones.';return;}
  const fmt=v=>v.toLocaleString('es-EC',{maximumFractionDigits:3}),last=report.meshes.at(-1);
  const line=text=>{const p=document.createElement('p');p.textContent=text;return p;};
  const table=document.createElement('table');table.createCaption().textContent='Convergencia de sólidos y contacto';
  const header=table.createTHead().insertRow();
  for(const label of ['Malla','Grados de libertad','Placa (MPa)','Arandela (MPa)','Presión del perno sobre placa (MPa)']){
   const cell=document.createElement('th');cell.scope='col';cell.textContent=label;header.append(cell);
  }
  const body=table.createTBody();
  report.meshes.forEach((mesh,i)=>{const row=body.insertRow();
   for(const v of [mesh.levels,mesh.dofs,mesh.peaks.p.value,mesh.peaks.w.value,mesh.bore.p])row.insertCell().textContent=fmt(v);
  });
  const message=(name,key)=>`${name} ${fmt(100*report.variation[key])} % · ${report.converged[key]?'estable según el criterio del ensayo':'convergencia pendiente'}`;
  const save=document.createElement('button');save.textContent='Descargar cotejo 3D de P0BL (JSON)';
  save.onclick=()=>download('placa-P0BL-3D-'+(refined?'refinada-':'')+report.id+'.json',JSON.stringify(report,null,2)+'\n','application/json');
  output.replaceChildren(line(`P0BL · placa de ${report.plateThickness} mm · ${report.case} · ETABS ${report.etabsVersion}.`),
   line(`Arandelas deformables de ${report.washerThickness} mm, agujero de Ø${report.washerBore} mm y holgura radial de ${fmt(last.clearance)} mm en la placa.`),dynamicTableRegion(table),
   line(`Dos mallas más finas · ${message('placa','plate')} · ${message('arandela','washer')} · ${message('presión','bore')}. Umbral del ensayo ${fmt(100*report.tolerance)} %.`),
   line(`Tracción máxima ${fmt(Math.max(...last.anchors))} kN. Modelo elástico con vástagos lateralmente fijos, sin fricción ni pretensado.`),save);
 }catch(error){output.textContent='No se completó el cotejo 3D. '+error.message;}
 finally{dynamicRunning=false;action.disabled=false;refreshDynamicControls();}
}

async function runFlexibleBaseReview(action,output,revision){
 if(dynamicRunning)return;
 const input=model;
 dynamicRunning=true;action.disabled=true;refreshDynamicControls();
 output.textContent='Resolviendo el contacto parcial y el refinamiento alrededor de los pernos…';
 try{
  const report=await requestEtabs('/api/etabs/steel-static-review',{model:input,connections:true,flexibleBase:true});
  if(input!==model||report.id!==revision){output.textContent='La revisión cambió. Abre de nuevo los resultados de conexiones.';return;}
  const n=(v,digits=3)=>v.toLocaleString('es-EC',{maximumFractionDigits:digits}),fine=report.meshes.at(-1);
  const lines=[
   `Placa flexible P0BL · ${report.plateThickness} mm · ${report.case} · ETABS ${report.etabsVersion}`,
   `Contacto ${n(100*fine.contactFraction,1)} % · presión máxima ${n(fine.peakPressure)} MPa · separación máxima ${n(fine.maximumGap)} mm · tracción máxima ${n(Math.max(...fine.anchors))} kN.`,
   `Franja neta del perno · demanda rígida ${n(report.strip.rigid)} y demanda con contacto flexible ${n(report.strip.flexible)} kN·m · capacidad ${n(report.strip.capacity)} kN·m.`,
   `Flexión junto a las arandelas · pico ${n(Math.max(...fine.boltStress,...fine.boreStress))} MPa en el perno ${report.peakBolt} · mayor promedio ${n(Math.max(...fine.averageStress))} MPa.`,
   `Cambio entre las dos mallas más finas · pico ${n(100*report.variation,1)} % · promedio ${n(100*report.averageVariation,2)} %. ${report.converged?'Converge dentro del criterio de este ensayo.':'El pico sigue pendiente de convergencia.'} Criterio ${n(100*report.tolerance)} % y mismo perno crítico.`,
   `Soldadura de 8 mm · grupo elástico bajo el mismo vector · ${n(report.weld.demand)} / ${n(report.weld.capacity)} MPa.`,
   'Revisión parcial · placa elástica, perforaciones circulares discretizadas, arandelas rígidas con contacto unilateral y huella rígida de columna.'
  ];
  const paragraphs=lines.map(line=>{const p=document.createElement('p');p.textContent=line;return p;});
  const table=document.createElement('table'),caption=table.createCaption();caption.textContent='Refinamiento junto a los pernos';
  const header=table.createTHead().insertRow();
  for(const label of ['Paso objetivo (mm)','Segmentos por agujero','Pico (MPa)']){
   const cell=document.createElement('th');cell.scope='col';cell.textContent=label;header.append(cell);
  }
  const body=table.createTBody();
  for(const mesh of report.meshes){
   const row=body.insertRow();
   for(const value of [mesh.localStep,mesh.holeSegments,Math.max(...mesh.boltStress,...mesh.boreStress)])row.insertCell().textContent=n(value);
  }
  const button=document.createElement('button');button.textContent='Descargar cotejo de placa flexible (JSON)';
  button.onclick=()=>download('placa-flexible-P0BL-'+report.id+'.json',JSON.stringify(report,null,2)+'\n','application/json');
  output.replaceChildren(...paragraphs,dynamicTableRegion(table),button);
 }catch(error){output.textContent='No se completó el cotejo de la placa flexible. '+error.message;}
 finally{dynamicRunning=false;action.disabled=false;refreshDynamicControls();}
}

$('#runGalponConnections').onclick=async()=>{
 if(dynamicRunning)return;
 const input=model;
 dynamicRunning=true;refreshDynamicControls();dynamicResults.replaceChildren();
 dynamicStatus.textContent='Leyendo las demandas de segundo orden para uniones y placas base…';
 try{
  const report=await requestEtabs('/api/etabs/steel-static-review',{model:input,connections:true});
  if(input!==model){dynamicStatus.textContent='El resultado pertenece al modelo anterior.';return;}
  renderGalponConnections(report);
  dynamicStatus.textContent=`ETABS · ${report.caseCount} casos · ${report.members.length} extremos de viga · ${report.panels.length} paneles · ${report.bases.length} placas base. Detalle por completar.`;
 }catch(error){dynamicStatus.textContent='No se completó la revisión de conexiones. '+error.message;}
 finally{dynamicRunning=false;refreshDynamicControls();}
};
