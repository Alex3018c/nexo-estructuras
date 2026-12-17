'use strict';
const VR=NexoViewerResults,elementDialog=$('#elementDialog'),elementMenu=$('#elementMenu');
const elementView={snapshot:null,hash:null,bundle:null,outputs:[],outputIndex:0,component:'M3',tab:'results',loading:false,request:0,deformed:false,deformedNodes:[],selection:null,orientation:'auto',chartStyle:'area',compare:true,preferCurves:true,curves:new Map(),curveErrors:new Map(),displayCurves:[],sceneField:'geometry',field:null,manualScale:false};
function reconstructedCurve(id){
 if(!hasCurrentResults()||!elementView.preferCurves||typeof NexoBeamCurvature==='undefined'||!elementView.bundle.mechanics)return null;
 if(elementView.curves.has(id))return elementView.curves.get(id);if(elementView.curveErrors.has(id))return null;
 try{const curve=NexoBeamCurvature.build(model,resultOutput(),id,elementView.bundle.mechanics);elementView.curves.set(id,curve);return curve}catch(e){elementView.curveErrors.set(id,e.message);return null}
}
function elementMessage(text){$('#elementMessage').textContent=text}
function currentElement(){return model.elements.find(e=>e.id===selected)||model.floorSystem?.panels.find(p=>p.id===selected)}
function viewerCalculationState(available){const state=$('#statResultsState');state.textContent=available?'Estática guardada':'Sin cargar';state.classList.toggle('amber',!available);state.classList.toggle('result-available',available)}
function hasCurrentResults(){return !!elementView.bundle&&elementView.snapshot===JSON.stringify(model)}
function resultOutput(){if(!hasCurrentResults())throw Error('Las entradas cambiaron; vuelve a consultar los resultados.');return elementView.outputs[elementView.outputIndex]}
function resetElementResults(message){
 elementView.request++;elementView.bundle=null;elementView.outputs=[];elementView.loading=false;elementView.deformed=false;elementView.deformedNodes=[];
 elementView.curves.clear();elementView.curveErrors.clear();elementView.displayCurves=[];elementView.field=null;elementView.sceneField='geometry';$('#viewerResultTools').hidden=true;$('#viewerFieldLegend').hidden=true;$('#viewerField').value='geometry';$('.legend').hidden=false;
 $('#viewerDeformed').setAttribute('aria-pressed','false');for(const selector of ['#viewerCase','#elementCase']){const option=document.createElement('option');option.textContent='Sin resultados';$(selector).replaceChildren(option);$(selector).disabled=true}$('#elementResultContent').hidden=true;$('#elementResultControls').hidden=true;$('#elementPlot').innerHTML='';$('#elementTable').innerHTML='';$('#viewerResultStatus').textContent=message;viewerCalculationState(false);
}
function updateElementViewer(){
 const e=currentElement();$('#viewerSelection').textContent=e?`${model.elements.includes(e)?M.types[e.type]:'Losa'} · ${e.id}`:'Selecciona un elemento';
 if(elementView.snapshot!==null&&elementView.snapshot!==JSON.stringify(model)){resetElementResults('Modelo modificado: vuelve a consultar sus resultados.');elementView.snapshot=null;hideElementMenu(false);if(elementDialog.open)elementMessage('El modelo cambió. Los gráficos anteriores se retiraron; vuelve a consultar los resultados.');}
 if(elementView.selection!==selected){elementView.selection=selected;hideElementMenu(false);if(elementDialog.open){renderElementProperties();if(hasCurrentResults())renderElementResults();}}
}
async function readElementResults(){
 const snapshot=JSON.stringify(model),serial=++elementView.request;elementView.loading=true;elementView.deformed=false;elementView.deformedNodes=[];elementView.bundle=null;
 elementView.curves.clear();elementView.curveErrors.clear();elementView.displayCurves=[];elementView.field=null;$('#viewerResultTools').hidden=true;$('#viewerFieldLegend').hidden=true;
 $('#viewerDeformed').setAttribute('aria-pressed','false');$('#viewerCase').disabled=true;viewerCalculationState(false);
 $('#elementResultControls').hidden=true;$('#elementResultContent').hidden=true;$('#elementPlot').innerHTML='';$('#elementTable').innerHTML='';$('#elementRefresh').disabled=true;elementMessage('Buscando resultados aprobados para este modelo…');$('#viewerResultStatus').textContent='Consultando resultados…';draw();
 try{
  if(model.analysis.etabsImport)throw Error('El modelo importado de ETABS es un borrador: todavía no se importan sus resultados.');
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(snapshot)),hash=[...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,'0')).join(''),data=await requestEtabs('/api/etabs/results?sourceHash='+hash);
  if(serial!==elementView.request)return;if(snapshot!==JSON.stringify(model))throw Error('El modelo cambió durante la consulta. Vuelve a abrir sus resultados.');
  if(data.status!=='passed')throw Error(data.message||'No hay resultados estáticos aprobados para el modelo actual.');
  const outputs=VR.outputs(data,hash);elementView.snapshot=snapshot;elementView.hash=hash;elementView.bundle=data;elementView.outputs=outputs;elementView.outputIndex=Math.min(elementView.outputIndex,outputs.length-1);
  for(const selector of ['#viewerCase','#elementCase']){const select=$(selector);select.replaceChildren(...outputs.map((o,i)=>{const option=document.createElement('option');option.value=String(i);option.textContent=(o.kind==='combination'?'Combinación · ':'Caso · ')+o.case;return option}));select.value=String(elementView.outputIndex);select.disabled=false;}
  $('#viewerResultStatus').textContent='Resultados guardados de ETABS · entradas coincidentes · sin diseño.';$('#viewerResultTools').hidden=false;$('#viewerCurvature').disabled=!data.mechanics;$('#viewerCurvature').checked=elementView.preferCurves;viewerCalculationState(true);renderElementResults();if(elementView.sceneField!=='geometry')updateDeformedNodes();
 }catch(e){if(serial!==elementView.request)return;resetElementResults(e.message);elementMessage(e.message)}finally{if(serial===elementView.request||!elementView.loading){elementView.loading=false;$('#elementRefresh').disabled=false;}}
}
function renderElementProperties(){
 const e=currentElement();if(!e)return;$('#elementTitle').textContent=e.id;
 const row=(key,value)=>`<div class="property-row"><span>${esc(key)}</span><b>${esc(value)}</b></div>`;
 if(model.elements.includes(e)){
  const s=model.sections.find(s=>s.id===e.section),material=model.materials.find(m=>m.id===s.material),nodes=nodesMap(),a=nodes.get(e.start),b=nodes.get(e.end);
  $('#elementSubtitle').textContent=`${M.types[e.type]} · ${material.type==='steel'?'Acero':material.type==='concrete'?'Hormigón':'Material sin diseño'} · ${VR.format(M.length(e,nodes))} m`;
  $('#elementProperties').innerHTML=row('Sección',s.name||s.id)+row('Material',material.id)+row('Extremo I',e.start)+row('Extremo J',e.end)+row('Coordenadas I (m)',[a.x,a.y,a.z].map(VR.format).join(' / '))+row('Coordenadas J (m)',[b.x,b.y,b.z].map(VR.format).join(' / '))+row('Peralte × ancho (mm)',s.depth===null?'Consultar en ETABS':`${VR.format(s.depth*1000)} × ${VR.format(s.width*1000)}`)+row('Módulo E (MPa)',VR.format(material.E))+(material.type==='etabs_no_design'?'':row(material.type==='steel'?'fy (MPa)':'fc (MPa)',VR.format(material.type==='steel'?material.fy:material.fc)))+['i','j'].flatMap(end=>['m2','m3'].map(axis=>row(end.toUpperCase()+' · '+axis.toUpperCase(),e.releases?.[end]?.[axis]?'Liberado':'Continuo'))).join('');
 }else{
  const s=model.floorSystem.sections.find(s=>s.id===e.section),g=NexoSlabs.geometry(e,model);$('#elementSubtitle').textContent='Losa · '+NexoSlabs.catalog[s.type].name;
  $('#elementProperties').innerHTML=row('Sección',s.id)+row('Área (m²)',VR.format(g.area))+row('Cota (m)',VR.format(g.z))+row('Vano/nervios',e.spanAxis)+row('Diafragma',e.diaphragm??'Sin diafragma')+row('Vértices',e.nodes.join(' / '))+row('Fuente',s.source);
 }
}
function deformationSketch(result,scale,curve=null){
 const e=result.element,map=nodesMap(),a=map.get(e.start),b=map.get(e.end),projection=(n,u=[0,0,0])=>[.8*(n.x+u[0]*scale)-.6*(n.y+u[1]*scale),.28*(n.x+u[0]*scale)+.38*(n.y+u[1]*scale)-(n.z+u[2]*scale)],points=[projection(a),projection(b),projection(a,result.i.u),projection(b,result.j.u),...(curve?curve.points.map(point=>projection(point,point.u)):[])];
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),spanX=Math.max(.2,Math.max(...xs)-Math.min(...xs)),spanY=Math.max(.2,Math.max(...ys)-Math.min(...ys)),fit=Math.min(600/spanX,150/spanY),cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2,p=points.map(v=>[380+(v[0]-cx)*fit,120+(v[1]-cy)*fit]);
 const xy=curve?curve.points.map(point=>{const v=projection(point,point.u);return [380+(v[0]-cx)*fit,120+(v[1]-cy)*fit]}):[p[2],p[3]];
 return `<svg viewBox="0 0 760 245" role="img" aria-label="${curve?'Curva elástica reconstruida':'Extremos de la barra con desplazamientos nodales'} amplificados ${scale} veces"><rect width="760" height="245" rx="5" fill="#f7f9fd"/><text x="20" y="25" fill="#536d83" font-size="12">Original: gris · ${curve?'curva reconstruida':'extremos desplazados'}: violeta · escala ×${scale}</text><line x1="${p[0][0]}" y1="${p[0][1]}" x2="${p[1][0]}" y2="${p[1][1]}" stroke="#8a9bb2" stroke-width="3" stroke-dasharray="6 5"/><polyline points="${xy.map(v=>v.join(',')).join(' ')}" fill="none" stroke="#7650ab" stroke-width="3"/>${[2,3].map((i)=>`<circle cx="${p[i][0]}" cy="${p[i][1]}" r="5" fill="#7650ab"/><text x="${p[i][0]+9}" y="${p[i][1]-8}" fill="#5b3975" font-size="12">${i===2?'I':'J'}</text>`).join('')}<text x="380" y="225" text-anchor="middle" fill="#677d98" font-size="12">${curve?'Integración elástica M/EI y V/GAs · 65 muestras':'Unión de extremos; no representa la curvatura interior'}</text></svg>`;
}
function renderElementResults(){
 $('#elementResultContent').hidden=true;$('#elementResultControls').hidden=true;if(!hasCurrentResults())return;
 if(!model.elements.some(e=>e.id===selected)){elementMessage('El conector todavía no entrega esfuerzos de placa ni deformada interior de losas. Puedes consultar las propiedades del paño.');return}
 try{
  const output=resultOutput(),result=VR.frame(model,output,selected),isDeformation=elementView.component==='deformation',isDof=['UX','UY','UZ','UMAG','RX','RY','RZ','RMAG'].includes(elementView.component),curve=isDeformation||isDof?reconstructedCurve(selected):null;
  const start=model.nodes.find(n=>n.id===result.element.start),end=model.nodes.find(n=>n.id===result.element.end),orientation=elementView.orientation==='auto'?(result.element.type==='column'?'column':'beam'):elementView.orientation;
  const chartOptions={orientation,style:elementView.chartStyle,reverse:orientation==='column'&&start.z>end.z};
  const canCompare=['V2','V3','M2','M3'].includes(elementView.component);$('#elementOrientation').value=elementView.orientation;$('#elementChartStyle').value=elementView.chartStyle;$('#elementCompare').checked=canCompare&&elementView.compare;$('#elementCompare').disabled=!canCompare;
  $('#elementForceOptions').hidden=isDeformation;$('#elementDeformationControls').hidden=!isDeformation;$('#elementExtrema').hidden=false;
  $('#elementCase').value=String(elementView.outputIndex);$('#elementComponent').value=elementView.component;$('#elementResultControls').hidden=false;$('#elementResultContent').hidden=false;
  elementMessage(`${output.kind==='combination'?'Combinación':'Caso'} ${output.case} · ${output.analysisType==='p_delta_static'?'P-Delta elástico':output.analysisType==='linear_static'?'Estático lineal':'Tipo no declarado'} · Ejes locales ${VR.format(result.stations[0].localAxesAngle)}° · Entradas coincidentes`);
  if(isDeformation){
   const scale=Number($('#elementScale').value)||VR.autoScale(model,output);VR.deformed(model,output,scale);$('#elementScale').value=String(scale);$('#elementPlot').innerHTML=deformationSketch(result,scale,curve);
   $('#elementExtrema').textContent=`|uI| = ${VR.format(Math.hypot(...result.i.u)*1000)} mm · |uJ| = ${VR.format(Math.hypot(...result.j.u)*1000)} mm`;
   $('#elementResultNote').textContent='Solo desplazamientos globales de extremos. La línea une ambos nodos: no mide la flecha máxima interior. Una viga puede flechar aunque sus extremos no se desplacen.';
   if(curve){$('#elementExtrema').textContent+=` · Máx. muestreado |u| = ${VR.format(curve.maxSampledDisplacement*1000)} mm · Flecha relativa a cuerda = ${VR.format(curve.maxSampledRelativeToChord*1000)} mm`;$('#elementResultNote').textContent='Curva elástica reconstruida con M/EI y V/GAs para barra prismática lineal. Se comprueban giros continuos y extensión axial contra ETABS. Valores interiores reconstruidos, no extraídos directamente del motor. Máximos muestreados; sin curva de placa.';}
   $('#elementTable').innerHTML='<table><caption>Desplazamientos nodales globales · valores reales sin amplificar</caption><thead><tr><th scope="col">Extremo</th><th scope="col">UX (mm)</th><th scope="col">UY (mm)</th><th scope="col">UZ (mm)</th><th scope="col">|u| (mm)</th></tr></thead><tbody>'+[['I',result.i],['J',result.j]].map(([end,v])=>'<tr><th scope="col">'+end+'</th>'+[...v.u,Math.hypot(...v.u)].map(n=>'<td>'+esc(VR.format(n*1000))+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  }else if(isDof){
   const s=VR.dofSeries(result,elementView.component,curve),nodal=s.scope==='end_nodes_only';$('#elementPlot').innerHTML='<section class="diagram-card single '+orientation+'">'+VR.chart(s,result.length,{...chartOptions,style:nodal?'bars':chartOptions.style})+'</section>';
   $('#elementExtrema').textContent=`Mínimo: ${VR.format(s.min)} ${s.unit} · Máximo: ${VR.format(s.max)} ${s.unit}`;$('#elementResultNote').textContent=nodal?'Valores globales de los nodos I/J. No representan el giro o desplazamiento interior de la barra.':'Perfil global obtenido de la curva elástica reconstruida. Valores sin amplificar; estaciones desde I.';
   $('#elementTable').innerHTML='<table><caption>'+esc(s.label)+' · '+s.unit+'</caption><thead><tr><th scope="col">Estación (m)</th><th scope="col">'+esc(s.label)+' ('+s.unit+')</th></tr></thead><tbody>'+s.points.map(p=>'<tr><td>'+VR.format(p.x)+'</td><td>'+VR.format(p.y)+'</td></tr>').join('')+'</tbody></table>';
  }else{
   const series=VR.series(result,elementView.component),comparison=elementView.compare?VR.comparison(result,elementView.component,chartOptions):null;
   $('#elementPlot').innerHTML=comparison||'<section class="diagram-card single '+orientation+'">'+VR.chart(series,result.length,chartOptions)+'</section>';$('#elementExtrema').hidden=!!comparison;$('#elementExtrema').textContent=`Mínimo muestreado: ${VR.format(series.min)} ${series.unit} · Máximo muestreado: ${VR.format(series.max)} ${series.unit}`;
   $('#elementResultNote').textContent='Esfuerzos en ejes locales de ETABS: P, V2, V3, T, M2, M3. Estación desde el extremo I. Las líneas unen muestras sin suavizado; los máximos son de las estaciones disponibles, no una envolvente continua. Sin comprobación de capacidad.';
   $('#elementTable').innerHTML='<table><caption>Esfuerzos locales por estación · datos de ETABS</caption><thead><tr><th scope="col">Estación (m)</th><th scope="col">P (kN)</th><th scope="col">V2 (kN)</th><th scope="col">V3 (kN)</th><th scope="col">T (kN·m)</th><th scope="col">M2 (kN·m)</th><th scope="col">M3 (kN·m)</th></tr></thead><tbody>'+result.stations.map(s=>'<tr>'+[s.station,...s.force].map(n=>'<td>'+esc(VR.format(n))+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  }
 }catch(e){$('#elementResultContent').hidden=true;$('#elementResultControls').hidden=true;elementMessage(e.message)}
}
function setElementTab(tab){
 elementView.tab=tab;$('#elementProperties').hidden=tab!=='properties';$('#elementResults').hidden=tab!=='results';
 for(const [selector,name]of [['#elementTabProperties','properties'],['#elementTabResults','results']]){$(selector).setAttribute('aria-selected',String(name===tab));$(selector).classList.toggle('active',name===tab)}
}
function openElementDetails(tab='results'){
 if(tab==='results'&&typeof openSteelMemberResults==='function'&&openSteelMemberResults())return;
 if(!currentElement())return;hideElementMenu(false);renderElementProperties();setElementTab(tab);if(!elementDialog.open)elementDialog.showModal();if(tab==='results')readElementResults();
}
function changeElementCase(value){
 const index=Number(value);if(!Number.isInteger(index)||index<0||index>=elementView.outputs.length)return;elementView.outputIndex=index;$('#viewerCase').value=String(index);$('#elementCase').value=String(index);
 elementView.curves.clear();elementView.curveErrors.clear();if(elementView.deformed||elementView.sceneField!=='geometry')try{updateDeformedNodes()}catch(e){resetElementResults(e.message)}renderElementResults();draw();
}
function updateDeformedNodes(){
 const out=resultOutput(),scale=Number($('#elementScale').value),nodal=VR.displacements(model,out);VR.deformed(model,out,scale);$('#viewerScale').value=String(scale);
 elementView.deformedNodes=elementView.deformed?VR.deformed(model,out,scale):[];elementView.displayCurves=[];
 for(const e of model.elements){const curve=reconstructedCurve(e.id);if(curve)elementView.displayCurves.push({...curve,drawPoints:curve.points.map(p=>({...p,x:p.x+(elementView.deformed?p.u[0]*scale:0),y:p.y+(elementView.deformed?p.u[1]*scale:0),z:p.z+(elementView.deformed?p.u[2]*scale:0)}))});}
 const all=[...nodal.values(),...elementView.displayCurves.flatMap(c=>c.points)],max=all.reduce((peak,p)=>Math.max(peak,Math.hypot(...p.u)),0),count=elementView.displayCurves.length;
 elementView.field=elementView.sceneField==='geometry'?null:VR.scalarField(all,elementView.sceneField);$('.legend').hidden=!!elementView.field;$('#viewerFieldLegend').hidden=!elementView.field;
 if(elementView.field){const f=elementView.field;$('#viewerFieldLegend').innerHTML=`<strong>${f.key==='UMAG'?'|u|':esc(f.key)} · mm</strong><span class="field-colorbar" style="background:${f.gradient}"></span><span>${VR.format(f.domain[0])} <b>${VR.format(f.domain[1])}</b></span>`;}
 $('#viewerMaxDisplacement').textContent='Máx. muestreado |u| '+VR.format(max*1000)+' mm';
 $('#viewerResultStatus').textContent=`${out.case} · ${elementView.deformed?'Deformada global ×'+VR.format(scale):'Geometría original'} · ${count?count+'/'+model.elements.length+' barras con curva elástica reconstruida':'Solo desplazamientos nodales'}${count<model.elements.length&&count?' · resto nodal':''}${elementView.field?' · mapa '+(elementView.sceneField==='UMAG'?'|u|':elementView.sceneField):''}. Losas sin curvatura.`;
}
function automaticSceneScale(){const out=resultOutput(),curves=model.elements.map(e=>reconstructedCurve(e.id)).filter(Boolean),max=Math.max(...curves.map(c=>c.maxSampledDisplacement),...[...VR.displacements(model,out).values()].map(p=>Math.hypot(...p.u))),span=Math.max(1,...['x','y','z'].map(k=>Math.max(...model.nodes.map(n=>n[k]))-Math.min(...model.nodes.map(n=>n[k]))));return max>1e-14?Math.max(1,Math.min(1e6,Math.round(.08*span/max))):1;}
async function showNodalDeformation(){
 if(!hasCurrentResults()){await readElementResults();if(!hasCurrentResults())return}
 try{if(!elementView.deformed&&!elementView.manualScale)$('#elementScale').value=String(automaticSceneScale());elementView.deformed=!elementView.deformed;updateDeformedNodes();$('#viewerDeformed').setAttribute('aria-pressed',String(elementView.deformed));renderElementResults();draw()}catch(e){resetElementResults(e.message);elementMessage(e.message)}
}
function getViewerDeformedNodes(){return hasCurrentResults()&&elementView.deformed?elementView.deformedNodes:[]}
function getViewerCurvePoints(){return hasCurrentResults()&&elementView.deformed?elementView.displayCurves.flatMap(c=>c.drawPoints):[]}
function showViewerReferenceGeometry(){return !hasCurrentResults()||!elementView.deformed||$('#viewerOriginal').checked!==false}
function drawViewerDeformed(project,line,context){
 if(!hasCurrentResults()||!elementView.deformed&&!elementView.field)return;
 const nodal=VR.displacements(model,resultOutput()),nodes=new Map((elementView.deformed?elementView.deformedNodes:model.nodes).map(n=>[n.id,n])),curves=new Map(elementView.displayCurves.map(c=>[c.frame,c])),field=elementView.field;
 const originalNodes=nodesMap();
 for(const e of model.elements.filter(e=>visible(e,originalNodes))){const points=curves.get(e.id)?.drawPoints||[e.start,e.end].map(id=>({...nodes.get(id),u:nodal.get(id).u}));for(let i=1;i<points.length;i++){const a=project(points[i-1]),b=project(points[i]),color=field?field.color((field.value(points[i-1])+field.value(points[i]))/2):'#7650ab';line(a,b,color,e.id===selected?3.5:2.5);if(elementView.deformed)segments.push({id:e.id,a,b});}}
 for(const n of nodes.values()){if(level!==null&&Math.abs(originalNodes.get(n.id).z-level)>1e-5)continue;const p=project(n);context.beginPath();context.fillStyle=field?field.color(field.value(nodal.get(n.id))):'#7650ab';context.arc(p[0],p[1],2.3,0,Math.PI*2);context.fill();}
}
function hideElementMenu(focus=false){elementMenu.hidden=true;if(focus)canvas.focus({preventScroll:true})}
function showElementMenu(x,y){
 if(!currentElement())return;$('#elementMenuTitle').textContent=selected;if(typeof updateGeometryMenu==='function')updateGeometryMenu();elementMenu.hidden=false;const box=elementMenu.getBoundingClientRect();elementMenu.style.left=Math.max(8,Math.min(x,window.innerWidth-box.width-8))+'px';elementMenu.style.top=Math.max(8,Math.min(y,window.innerHeight-box.height-8))+'px';$('#elementMenuProperties').focus();
}
$('#viewerResults').onclick=()=>openElementDetails('results');$('#viewerDeformed').onclick=showNodalDeformation;$('#viewerCase').onchange=e=>changeElementCase(e.target.value);
$('#closeElement').onclick=()=>elementDialog.close();$('#elementTabProperties').onclick=()=>setElementTab('properties');$('#elementTabResults').onclick=()=>{setElementTab('results');readElementResults()};$('#elementRefresh').onclick=readElementResults;
$('#elementCase').onchange=e=>changeElementCase(e.target.value);$('#elementComponent').onchange=e=>{elementView.component=e.target.value;renderElementResults()};
$('#elementOrientation').onchange=e=>{elementView.orientation=e.target.value;renderElementResults()};$('#elementChartStyle').onchange=e=>{elementView.chartStyle=e.target.value;renderElementResults()};$('#elementCompare').onchange=e=>{elementView.compare=e.target.checked;renderElementResults()};
function changeDeformationScale(value){const scale=Number(value);if(!Number.isFinite(scale)||scale<1||scale>1e6){elementMessage('La escala debe estar entre 1 y 1000000.');return}$('#elementScale').value=String(scale);$('#viewerScale').value=String(scale);elementView.manualScale=true;try{if(elementView.deformed||elementView.sceneField!=='geometry')updateDeformedNodes();renderElementResults();draw()}catch(e){elementMessage(e.message)}}
$('#elementScale').onchange=$('#elementScale').oninput=()=>changeDeformationScale($('#elementScale').value);
$('#viewerScale').onchange=$('#viewerScale').oninput=()=>changeDeformationScale($('#viewerScale').value);
$('#viewerAutoScale').onclick=()=>{try{elementView.manualScale=false;$('#elementScale').value=String(automaticSceneScale());updateDeformedNodes();renderElementResults();draw()}catch(e){$('#viewerResultStatus').textContent=e.message}};
$('#viewerField').onchange=async e=>{if(!hasCurrentResults()){await readElementResults();if(!hasCurrentResults())return}try{elementView.sceneField=e.target.value;updateDeformedNodes();draw()}catch(error){resetElementResults(error.message)}};
$('#viewerCurvature').onchange=e=>{elementView.preferCurves=e.target.checked;elementView.curves.clear();elementView.curveErrors.clear();if(hasCurrentResults()){updateDeformedNodes();renderElementResults();draw()}};$('#viewerOriginal').onchange=()=>draw();
$('#elementShowDeformed').onclick=showNodalDeformation;
$('#elementMenuProperties').onclick=()=>openElementDetails('properties');$('#elementMenuResults').onclick=()=>openElementDetails('results');$('#elementMenuDeformed').onclick=()=>{hideElementMenu(false);showNodalDeformation()};
elementMenu.onkeydown=e=>{const buttons=[...elementMenu.querySelectorAll('[role="menuitem"]')],i=buttons.indexOf(document.activeElement);if(e.key==='Escape'){e.preventDefault();hideElementMenu(true)}else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus()}};
document.addEventListener('pointerdown',e=>{if(!elementMenu.contains(e.target))hideElementMenu(false)});document.addEventListener('scroll',()=>hideElementMenu(false),true);window.addEventListener('resize',()=>hideElementMenu(false));
$('#elements').ondblclick=e=>{const item=e.target.closest('[data-id]');if(item){select(item.dataset.id);if(model.floorSystem?.panels.some(p=>p.id===item.dataset.id)&&typeof openSlabs==='function')openSlabs(item.dataset.id);else openElementDetails('results')}};$('#elements').oncontextmenu=e=>{const item=e.target.closest('[data-id]');if(item){e.preventDefault();typeof selectContextBar==='function'?selectContextBar(item.dataset.id):select(item.dataset.id);showElementMenu(e.clientX,e.clientY)}};
canvas.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();openElementDetails('results')}else if(e.key==='ContextMenu'||e.key==='F10'&&e.shiftKey){e.preventDefault();const box=canvas.getBoundingClientRect();showElementMenu(box.left+box.width/2,box.top+box.height/2)}else if(e.key==='Escape')hideElementMenu(true)};
elementDialog.addEventListener('close',()=>canvas.focus({preventScroll:true}));updateElementViewer();draw();
