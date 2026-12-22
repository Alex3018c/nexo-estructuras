/** Formularios de preparación: cada aplicación se valida y entra al historial del proyecto. */
'use strict';
const loadDialog=$('#loadDialog');let loadKind='patterns',loadId=null;
const loadGroups={patterns:'Patrones',loads:'Asignaciones',windSite:'Sitio de viento NEC',windPanels:'Paños de viento',cases:'Casos',windCombinations:'Combinaciones de viento',combinations:'Combinaciones',spectra:'Espectros',densities:'Pesos específicos',driftChecks:'Derivas',settings:'Peso propio y masas'};
const windCombinationFields=[['dead','Permanente D'],['roof','Sobrecarga de cubierta Lr'],['xPlus','Viento +X'],['xMinus','Viento −X'],['yPlus','Viento +Y'],['yMinus','Viento −Y']];
const singleLoadGroups=['settings','windSite','windCombinations'];
const loadOptions={category:[['dead','Permanente'],['live','Uso'],['wind','Viento'],['seismic','Sismo'],['other','Otra']],type:[['nodal','Fuerza nodal (kN)'],['uniform','Uniforme en barra (kN/m)']],direction:['X','Y','Z'].map(x=>[x,x]),caseType:[['linear_static','Estático lineal'],['p_delta_static','Estático P-Delta elástico'],['modal','Modal'],['response_spectrum','Espectral']],purpose:[['service','Servicio'],['strength','Resistencia'],['other','Otra']]};
function loadConfig(){return model.loadSetup||NexoLoading.defaults()}
function loadField(name,label,value='',options=null,type='text',readOnly=false){return `<label class="field">${esc(label)}${options?`<select name="${name}">${options.map(([v,l])=>`<option value="${esc(v)}" ${String(value)===String(v)?'selected':''}>${esc(l)}</option>`).join('')}</select>`:`<input name="${name}" value="${esc(value??'')}" type="${type}" ${type==='number'?'step="any"':''} ${readOnly?'readonly':''}>`}</label>`}
function loadRefs(key){return loadConfig()[key].map(v=>[v.id,v.id+(v.name?' · '+v.name:'')])}
function loadTerms(terms,key,collection){return `<div class="load-terms" data-key="${key}" data-collection="${collection}"><p>Factores explícitos (sin valores normativos automáticos)</p><div class="term-rows">${terms.map(t=>termRow(t,key,collection)).join('')}</div><button type="button" class="term-add">＋ Añadir término</button></div>`}
function termRow(t,key,collection){return `<div class="term-row"><select aria-label="Referencia del término">${loadRefs(collection).map(([id,label])=>`<option value="${esc(id)}" ${id===t[key]?'selected':''}>${esc(label)}</option>`).join('')}</select><input aria-label="Factor del término" type="number" step="any" value="${esc(t.factor??'')}"><button type="button" class="term-remove" aria-label="Quitar término">✕</button></div>`}
function loadSummary(){try{const r=NexoLoading.review(loadConfig(),model);$('#loadingSummary').textContent=(r.pending.length?'Pendientes:\n'+r.pending.join('\n'):'Datos completos para revisión de ingeniería. Análisis no habilitado.')+'\n\n'+r.warnings.join('\n')+'\n\nFuerzas explícitas por patrón (kN; signo en ejes globales):\n'+Object.entries(r.totals).map(([id,v])=>`${id}: X ${v.X.toFixed(3)} · Y ${v.Y.toFixed(3)} · Z ${v.Z.toFixed(3)}`).join('\n')}catch(e){$('#loadingSummary').textContent=e.message}}
function windPanelFrom(data){
 const get=key=>String(data.get(key)??'').trim();
 const number=(key,label)=>{if(!get(key))throw Error('Completa '+label+'.');return Number(get(key))};
 const panel={id:loadId||get('id')||'(borrador)',source:get('source'),pattern:get('pattern')};
 const shape=get('windShape');
 if(shape==='triangle'||shape==='rectangle'){
  panel.geometry={shape,vertices:Array.from({length:shape==='triangle'?3:4},(_,i)=>get('vertex'+i)),receivers:data.getAll('receiver')};
 }else Object.assign(panel,{edgeA:get('edgeA'),edgeB:get('edgeB')});
 if(get('pressureMode')==='nec'){
  panel.nec={name:get('zone'),height:number('height','la altura de referencia'),ce:number('ce','Ce'),cf:number('cf','Cf'),
   interiorPressure:number('interiorPressure','la presión interior'),outward:number('outward','la orientación exterior')};
 }else panel.pressure=number('pressure','la presión del paño');
 return panel;
}
function previewWindPanel(){
 if(loadKind!=='windPanels')return;
 const readout=$('#windPanelPreview'),figure=$('#windPanelDiagram');
 try{
  const data=new FormData($('#loadingForm')),isNec=data.get('pressureMode')==='nec',shape=data.get('windShape');
  $('#windManualFields').hidden=isNec;$('#windNecFields').hidden=!isNec;
  $('#windLegacyGeometry').hidden=shape!=='edges';$('#windPolygonGeometry').hidden=shape==='edges';
  $('#windFourthVertex').hidden=shape!=='rectangle';
  const panel=NexoLoading.compileWindPanel(windPanelFrom(data),model),calculation=panel.pressureCalculation;
  const fmt=value=>new Intl.NumberFormat('es',{maximumFractionDigits:4}).format(Math.abs(value)<1e-9?0:value);
  const components=v=>v.map((x,i)=>'XYZ'[i]+' '+fmt(x)).join(' · ');
  readout.textContent=[
   ...(calculation?[
    calculation.zone.name+' · '+calculation.site.location+' · NEC-SE-CG §3.2.4',
    'σ '+fmt(calculation.sigma)+' · Vb '+fmt(calculation.correctedSpeed)+' m/s · q '+fmt(calculation.velocityPressure)+' kN/m²',
    'Exterior '+fmt(calculation.exterior)+' · interior '+fmt(calculation.zone.interiorPressure)+' · neta '+fmt(calculation.net)+' kN/m² (positiva hacia dentro).'
   ]:[]),
   'Presión aplicada en la normal geométrica · '+fmt(panel.pressure)+' kN/m².',
   'Área '+fmt(panel.area)+' m² · '+panel.receivers.length+' barras receptoras.',
   'Normal positiva · '+components(panel.normal),
   ...panel.receivers.map(r=>r.bar+' · ancho equivalente '+fmt(r.width)+' m · '+components(r.q)+' kN/m.'),
   'Resultante · '+components(panel.force)+' kN.',
   'Momento respecto del origen · '+components(panel.moment)+' kN·m.'
  ].join('\n');
  const project=([x,y,z])=>[x-.65*y,.4*x+.45*y-z];
  const tip=panel.centroid,tipLength=Math.sqrt(panel.area)*Math.sign(panel.pressure)*.32;
  const tail=tip.map((x,i)=>x-panel.normal[i]*tipLength);
  const arrow=project(tip),start=project(tail),corners=panel.corners.map(project),dots=[...corners,start,arrow];
  const xs=dots.map(p=>p[0]),ys=dots.map(p=>p[1]),ranges=[Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)];
  const fit=Math.min(254/Math.max(.01,ranges[0]),111/Math.max(.01,ranges[1]));
  const coords=p=>[23+(p[0]-Math.min(...xs))*fit,23+(p[1]-Math.min(...ys))*fit];
  const line=(p,q,color,width=2)=>{const [x1,y1]=coords(p),[x2,y2]=coords(q);return '<line x1="'+x1+'" x2="'+x2+'" y1="'+y1+'" y2="'+y2+'" stroke="'+color+'" stroke-width="'+width+'"/>'};
  const nodes=new Map(model.nodes.map(n=>[n.id,project([n.x,n.y,n.z])]));
  const receivers=panel.receivers.map(({bar})=>{
   const e=model.elements.find(e=>e.id===bar);
   return line(nodes.get(e.start),nodes.get(e.end),'#19619a',3);
  }).join('');
  figure.innerHTML='<svg viewBox="0 0 300 155" width="300" height="155" role="img" aria-label="Paño, barras receptoras y sentido de presión"><defs><marker id="windArrow" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6 Z" fill="#a24618"/></marker></defs><polygon points="'+corners.map(p=>coords(p).join(',')).join(' ')+'" fill="#dcebf8" stroke="#829bb1"/>'+receivers+line(start,arrow,'#a24618',3).replace('/>',' marker-end="url(#windArrow)"/>')+'</svg>';
 }catch(error){readout.textContent=error.message;figure.replaceChildren()}
}
function renderLoading(){
 const c=loadConfig(),settings=loadKind==='settings',site=loadKind==='windSite',single=singleLoadGroups.includes(loadKind);
 const v=settings?c:site?c.windSite||{}:((c[loadKind]||[]).find(v=>v.id===loadId)||(loadKind==='windPanels'?windDraft:null)||{}),f=loadField;
 $('#loadingNav').innerHTML=Object.entries(loadGroups).map(([k,label])=>`<button type="button" data-load-kind="${k}" class="${k===loadKind?'active':''}">${label}</button>`).join('');
 $('#loadingRecords').hidden=single;$('#loadingRecord').innerHTML='<option value="">Nuevo registro</option>'+(!single?(c[loadKind]||[]).map(v=>`<option value="${esc(v.id)}">${esc(v.id)}</option>`).join(''):'');$('#loadingRecord').value=loadId||'';$('#loadingDelete').disabled=!loadId;
 let html=single?'':f('id','Identificador estable',v.id||'',null,'text',!!loadId);
 if(site)html+=f('location','Ubicación del proyecto',v.location)+f('source','Fuente de la velocidad de diseño',v.source)+
  f('speed','Velocidad de diseño V a 10 m (m/s)',v.speed,null,'number')+
  f('exposure','Exposición · tabla 5',v.exposure||'',[['','Selecciona'],['A','A · Sin obstrucción'],['B','B · Obstrucción baja'],['C','C · Zona edificada']])+
  f('density','Densidad del aire (kg/m³)',v.density??1.25,null,'number')+f('enclosure','Cerramiento y aberturas adoptados',v.enclosure)+
  '<p class="muted" style="grid-column:1/-1">NEC-SE-CG §3.2.4. Usa la velocidad del sitio con un mínimo de 21 m/s. En cada paño declara la altura de referencia, Ce, Cf y la presión interior aplicable.</p>';
 if(loadKind==='windCombinations'){
  const linear=loadRefs('cases').filter(([id])=>c.cases.find(a=>a.id===id).type==='linear_static');
  html+=windCombinationFields.map(([key,label])=>f(key,label,'',[['','Selecciona un caso'],...linear])).join('')+
   '<p class="muted" style="grid-column:1/-1">Añade 15 combinaciones de resistencia para D, Lr y W y 5 de servicio propuestas. Confirma la correspondencia de los cuatro sentidos con sus paños. Las demás acciones requieren combinaciones propias.</p>';
 }
 if(loadKind==='patterns')html+=f('name','Nombre',v.name)+f('category','Acción',v.category||'dead',loadOptions.category)+f('selfWeightMultiplier','Peso propio',[0,1].includes(v.selfWeightMultiplier??0)?v.selfWeightMultiplier??0:'manual',[[0,'No incluir en este patrón'],[1,'Incluir una vez en este patrón'],['manual','Multiplicador manual']])+f('ownWeight','Factor manual · solo si se selecciona Manual',[0,1].includes(v.selfWeightMultiplier??0)?'':v.selfWeightMultiplier,null,'number');
 if(loadKind==='loads')html+=f('pattern','Patrón',v.pattern,loadRefs('patterns'))+f('type','Asignación',v.type||'nodal',loadOptions.type)+f('target','ID del nodo o barra',v.target)+f('direction','Dirección global (Z positivo hacia arriba)',v.direction||'Z',loadOptions.direction)+f('value','Valor con signo: kN en nodo / kN/m en barra',v.value??'',null,'number')+f('includesSelfWeight','¿El valor ya contiene peso propio?',v.includesSelfWeight?'yes':'no',[['no','No'],['yes','Sí']]);
 if(loadKind==='windPanels'){
  const bars=[['','Selecciona una barra'],...model.elements.map(e=>[e.id,e.id+' · '+e.start+' → '+e.end])];
  const vertices=[['','Selecciona un vértice'],...model.nodes.map(n=>[n.id,n.id])];
  const vertex=i=>f('vertex'+i,'Vértice '+(i+1),v.geometry?.vertices[i],vertices);
  html+=f('pattern','Patrón de viento',v.pattern,loadRefs('patterns').filter(([id])=>c.patterns.find(p=>p.id===id).category==='wind'))+
   f('windShape','Geometría del paño',v.geometry?.shape||'edges',[['edges','Rectángulo entre dos barras'],['triangle','Triángulo por vértices'],['rectangle','Rectángulo por vértices y barras paralelas']])+
   '<div id="windLegacyGeometry" style="grid-column:1/-1" class="field-grid">'+
   f('edgeA','Primera barra receptora',v.edgeA,bars)+f('edgeB','Segunda barra receptora',v.edgeB,bars)+'</div>'+
   '<div id="windPolygonGeometry" style="grid-column:1/-1" hidden><div class="field-grid">'+
   [0,1,2].map(vertex).join('')+'<div id="windFourthVertex">'+vertex(3)+'</div></div>'+
   '<label class="field">Barras receptoras<select name="receiver" multiple size="6">'+bars.slice(1).map(([id,title])=>
    `<option value="${esc(id)}"${v.geometry?.receivers.includes(id)?' selected':''}>${esc(title)}</option>`).join('')+'</select></label>'+
   '<p class="muted">Ordena los vértices por el perímetro. Selecciona los tres lados completos en el triángulo o los dos bordes y las barras paralelas interiores en el rectángulo.</p></div>'+
   f('pressureMode','Método de presión',v.nec?'nec':'manual',[['manual','Manual · kN/m²'],['nec','NEC-SE-CG · a partir del sitio']])+
   '<div id="windManualFields" style="grid-column:1/-1">'+f('pressure','Presión en la normal geométrica (kN/m²)',v.pressure??'',null,'number')+'</div>'+
   '<div id="windNecFields" style="grid-column:1/-1" hidden><div class="field-grid">'+
   f('zone','Zona de fachada o cubierta',v.nec?.name)+f('height','Altura de referencia (m)',v.nec?.height,null,'number')+
   f('ce','Ce de entorno o altura',v.nec?.ce,null,'number')+f('cf','Cf exterior (+ presión, − succión)',v.nec?.cf,null,'number')+
   f('interiorPressure','Presión interior (kN/m², positiva hacia fuera)',v.nec?.interiorPressure,null,'number')+
   f('outward','Cara exterior respecto de la normal',v.nec?.outward??'',[['','Selecciona'],[1,'Sigue la normal'],[-1,'Opuesta a la normal']])+
   '</div><p class="muted">Indica la fuente de Ce, Cf y de la presión interior, incluido el supuesto si adoptas cero. La altura 5–150 m se evalúa en la tabla 5 con interpolación lineal entre filas.</p></div>'+
   '<div style="grid-column:1/-1"><p>La flecha muestra el sentido de la presión. Revisa la normal y las cargas en ejes globales.</p><div id="windPanelDiagram"></div><pre id="windPanelPreview" aria-live="polite"></pre></div>';
 }
 if(loadKind==='cases')html+=f('type','Tipo de caso',v.type||'linear_static',loadOptions.caseType)+f('referenceCase','Solo P-Delta: caso lineal con las mismas cargas',v.referenceCase,loadRefs('cases').filter(([id])=>c.cases.find(a=>a.id===id).type==='linear_static'))+f('maxSteps','Solo P-Delta: máximo de pasos',v.solution?.maxSteps??200,null,'number')+f('maxIterations','Solo P-Delta: iteraciones de Newton',v.solution?.maxIterations??40,null,'number')+f('tolerance','Solo P-Delta: tolerancia de convergencia',v.solution?.tolerance??1e-7,null,'number')+f('modes','Solo modal: número de modos',v.modes??'',null,'number')+f('modalCase','Solo espectral: caso modal',v.modalCase,loadRefs('cases').filter(([id])=>c.cases.find(a=>a.id===id).type==='modal'))+f('spectrum','Solo espectral: espectro',v.spectrum,loadRefs('spectra'))+f('direction','Solo espectral: dirección',v.direction||'X',loadOptions.direction)+f('scale','Solo espectral: escala explícita',v.scale??'',null,'number')+f('modalCombination','Solo espectral: combinación modal',v.modalCombination||'CQC',[['CQC','CQC'],['SRSS','SRSS']])+loadTerms(v.terms||[],'pattern','patterns');
 if(loadKind==='combinations')html+=f('name','Nombre',v.name)+f('purpose','Propósito',v.purpose||'other',loadOptions.purpose)+loadTerms(v.terms||[],'case','cases');
 if(loadKind==='driftChecks')html+=f('bottom','Nodo inferior (misma vertical)',v.bottom,model.nodes.map(n=>[n.id,n.id]))+f('top','Nodo superior',v.top,model.nodes.map(n=>[n.id,n.id]))+f('direction','Dirección horizontal',v.direction||'X',[['X','X'],['Y','Y']])+f('limit','Límite Δ/h declarado (fracción; vacío = sin evaluar)',v.limit??'',null,'number');
 if(loadKind==='densities')html=f('id','Material',v.id,model.materials.map(m=>[m.id,m.id]),'text')+f('gamma','Peso específico (kN/m³)',v.gamma??'',null,'number');
 if(loadKind==='spectra')html+=f('name','Nombre',v.name)+f('damping','Amortiguamiento como fracción (no %)',v.damping??'',null,'number')+`<label class="field">Puntos: una fila por periodo (s) y aceleración (m/s²), separados por espacio<textarea name="points" rows="5">${esc((v.points||[]).map(p=>p.period+' '+p.acceleration).join('\n'))}</textarea></label>`;
 if(settings)html=f('designSystem','Sistema resistente y criterio de modelación',model.analysis.designSystem||'')+f('selfWeight','Peso propio',c.selfWeight,[['pending','Pendiente de definir'],['disabled','Excluido explícitamente'],['from_materials','A partir de pesos específicos']])+f('includeSelfMass','Incluir masa propia de los elementos',c.mass.includeSelfMass?'yes':'no',[['no','No'],['yes','Sí']])+f('gravity','Gravedad para convertir peso a masa (m/s²)',c.mass.gravity,null,'number')+loadTerms(c.mass.terms,'pattern','patterns')+f('reference','Criterio, responsable y referencia de esta configuración',c.reference);
 else if(!single)html+=f('source','Fuente o supuesto de este dato (obligatorio)',v.source);
 $('#loadingFields').innerHTML=html;$('#loadingError').textContent='';loadSummary();previewWindPanel();
}
$('#openLoading').onclick=()=>{renderLoading();loadDialog.showModal()};$('#closeLoading').onclick=()=>loadDialog.close();
$('#loadingNav').onclick=e=>{const b=e.target.closest('[data-load-kind]');if(b){if(b.dataset.loadKind!=='windPanels')windDraft=null;loadKind=b.dataset.loadKind;loadId=singleLoadGroups.includes(loadKind)?null:(loadConfig()[loadKind]||[])[0]?.id||null;renderLoading()}};
$('#loadingRecord').onchange=()=>{windDraft=null;loadId=$('#loadingRecord').value||null;renderLoading()};$('#loadingNew').onclick=()=>{windDraft=null;loadId=null;renderLoading()};
$('#loadingFields').onclick=e=>{if(e.target.closest('.term-remove'))e.target.closest('.term-row').remove();if(e.target.closest('.term-add')){const group=e.target.closest('.load-terms');group.querySelector('.term-rows').insertAdjacentHTML('beforeend',termRow({},group.dataset.key,group.dataset.collection))}};
$('#loadingFields').oninput=previewWindPanel;
$('#loadingDelete').onclick=()=>{if(!loadId)return;const c=NexoSession.clone(loadConfig());c[loadKind]=c[loadKind].filter(v=>v.id!==loadId);try{NexoLoading.validate(c,model);if(applyChange('Configuración de cargas actualizada',m=>{if(c.version!=='0.1'){if(!['0.6','0.7','0.8'].includes(m.version))m.version='0.5'}else if(!['0.4','0.5','0.6','0.7','0.8'].includes(m.version))m.version='0.3';m.loadSetup=c})){loadId=null;renderLoading()}}catch(e){$('#loadingError').textContent=e.message}};
$('#loadingForm').onsubmit=e=>{e.preventDefault();try{const data=new FormData(e.target),str=k=>String(data.get(k)??'').trim(),num=k=>{if(!str(k))throw Error('Completa '+k+'.');return Number(str(k))},c=NexoSession.clone(loadConfig()),settings=loadKind==='settings',site=loadKind==='windSite';
  const terms=()=>[...$('#loadingFields').querySelectorAll('.term-row')].map(row=>{const value=row.querySelector('input').value;if(!value.trim())throw Error('Completa el factor.');return {[row.closest('.load-terms').dataset.key]:row.querySelector('select').value,factor:Number(value)}});
  let v={id:loadId||str('id'),source:str('source')};if(loadKind==='patterns')Object.assign(v,{name:str('name'),category:str('category'),selfWeightMultiplier:num(str('selfWeightMultiplier')==='manual'?'ownWeight':'selfWeightMultiplier')});
  if(loadKind==='loads')Object.assign(v,{pattern:str('pattern'),type:str('type'),target:str('target'),direction:str('direction'),value:num('value'),includesSelfWeight:str('includesSelfWeight')==='yes'});
  if(loadKind==='windPanels'){
   const panel=windPanelFrom(data);
   if(panel.geometry)c.version='0.5';
   else if(!['0.4','0.5'].includes(c.version))c.version='0.3';
   Object.assign(v,panel,{id:v.id});
  }
  if(loadKind==='cases'){v.type=str('type');if(['linear_static','p_delta_static'].includes(v.type))v.terms=terms();if(v.type==='p_delta_static'){if(c.version==='0.1')c.version='0.2';v.referenceCase=str('referenceCase');v.solution={maxSteps:num('maxSteps'),maxIterations:num('maxIterations'),tolerance:num('tolerance')}}if(v.type==='modal')v.modes=num('modes');if(v.type==='response_spectrum')Object.assign(v,{modalCase:str('modalCase'),spectrum:str('spectrum'),direction:str('direction'),scale:num('scale'),modalCombination:str('modalCombination')})}
  if(loadKind==='combinations')Object.assign(v,{name:str('name'),purpose:str('purpose'),terms:terms()});
  if(loadKind==='driftChecks'){if(c.version==='0.1')c.version='0.2';Object.assign(v,{bottom:str('bottom'),top:str('top'),direction:str('direction'),limit:str('limit')?num('limit'):null})}
  if(loadKind==='densities'){v.id=str('id');if(loadId&&v.id!==loadId)throw Error('Para otro material crea un registro nuevo.');v.gamma=num('gamma')}
  if(loadKind==='spectra'){v.name=str('name');v.units='m/s2';v.damping=num('damping');v.points=str('points').split(/\n/).filter(l=>l.trim()).map(l=>{const a=l.trim().split(/\s+/);if(a.length!==2)throw Error('Cada fila necesita periodo y aceleración.');return {period:Number(a[0]),acceleration:Number(a[1])}})}
  if(loadKind==='windCombinations'){
   const generated=NexoLoading.roofWindCombinations(c,Object.fromEntries(windCombinationFields.map(([key])=>[key,str(key)])));
   if(generated.some(combination=>c.combinations.some(old=>old.id.toLowerCase()===combination.id.toLowerCase())))throw Error('Ya existen combinaciones con identificador coincidente. Revísalas en Combinaciones.');
   if(c.cases.length+c.combinations.length+generated.length>30)throw Error('El conjunto superaría el límite de 30 casos y combinaciones del puente.');
   if(c.version!=='0.5')c.version='0.4';
   c.combinations.push(...generated);
  }else if(site){if(c.version!=='0.5')c.version='0.4';c.windSite={location:str('location'),speed:num('speed'),density:num('density'),exposure:str('exposure'),source:str('source'),enclosure:str('enclosure')}}
  else if(settings){c.selfWeight=str('selfWeight');c.mass={gravity:num('gravity'),includeSelfMass:str('includeSelfMass')==='yes',terms:terms()};c.reference=str('reference')}else{c[loadKind]??=[];const i=c[loadKind].findIndex(a=>a.id===v.id);if(!loadId&&i>=0)throw Error('Identificador repetido.');if(i<0)c[loadKind].push(v);else c[loadKind][i]=['cases','windPanels'].includes(loadKind)?v:{...c[loadKind][i],...v}}
  NexoLoading.validate(c,model);if(applyChange('Configuración de cargas actualizada',m=>{if(c.version!=='0.1'){if(!['0.6','0.7','0.8'].includes(m.version))m.version='0.5'}else if(!['0.4','0.5','0.6','0.7','0.8'].includes(m.version))m.version='0.3';m.loadSetup=c;if(settings)m.analysis.designSystem=str('designSystem')||null})){
   if(loadKind==='windCombinations'){loadKind='combinations';loadId='V_U1'}
   else if(!singleLoadGroups.includes(loadKind))loadId=v.id;
   if(loadKind==='windPanels'){windDraft=null;draw();}renderLoading()
  }
 }catch(error){$('#loadingError').textContent=error.message}};

// Escoge dos bordes completos con el visor. El proyecto cambia solo al aplicar el formulario.
let windPick=null,windDraft=null;
let windViewOptions='';
$('#windViewPattern').onchange=()=>draw();
function cancelWindPicking({redraw=true}={}){
 windPick=null;
 $('#drawWindPanel').setAttribute('aria-pressed','false');
 $('#windPickStatus').hidden=true;
 canvas.classList.remove('wind-picking');
 if(redraw)draw();
}
function startWindPicking(){
 if(windPick){cancelWindPicking();return;}
 const pattern=loadConfig().patterns.find(p=>p.category==='wind');
 if(!pattern){
  loadKind='patterns';loadId=null;renderLoading();
  $('#loadingError').textContent='Crea primero un patrón con la acción Viento para dibujar el paño.';
  loadDialog.showModal();
  $('#loadingFields select[name="category"]').value='wind';
  return;
 }
 if(typeof geometryPick!=='undefined'&&geometryPick)cancelGeometryPick({redraw:false});
 if(typeof closeWorkspacePanels==='function')closeWorkspacePanels();
 if(level!==null){level=null;$('#levelFilter').value='all';}
 if(view!=='3d')$('#views [data-view="3d"]').click();
 if(panMode)$('#viewerPan').click();
 if($('#viewerDeformed').getAttribute('aria-pressed')==='true')$('#viewerDeformed').click();
 windPick={pattern:pattern.id,edgeA:null};
 const status=$('#windPickStatus');
 status.hidden=false;status.textContent='Selecciona la primera barra receptora. Esc para cancelar.';
 $('#drawWindPanel').setAttribute('aria-pressed','true');
 canvas.classList.add('wind-picking');
 draw();
}
function chooseWindEdge(id){
 if(!windPick)return false;
 const status=$('#windPickStatus'),member=model.elements.find(e=>e.id===id);
 if(!member||member.placement){status.textContent='Selecciona una barra receptora centrada.';return true;}
 if(!windPick.edgeA){
  windPick.edgeA=id;
  status.textContent='Primera barra '+id+'. Selecciona el borde paralelo del lado opuesto.';
  draw();return true;
 }
 const draft={id:'(nuevo)',pattern:windPick.pattern,edgeA:windPick.edgeA,edgeB:id,pressure:1};
 try{NexoLoading.compileWindPanel(draft,model);}
 catch(error){status.textContent=error.message+' Elige otro borde o pulsa Esc.';return true;}
 const ids=new Set((loadConfig().windPanels||[]).map(p=>p.id));
 let next=1;while(ids.has('PV'+next))next++;
 windDraft={...draft,id:'PV'+next,pressure:''};
 cancelWindPicking({redraw:false});loadKind='windPanels';loadId=null;renderLoading();draw();
 loadDialog.showModal();
 return true;
}
function drawWindPanels(project,ctx,line){
 const review=typeof activeSteelReview==='function'?activeSteelReview():null;
 const analysis=document.body.dataset.workspaceStage==='analysis';
 if(!analysis&&!windPick&&!windDraft&&!review?.showWind)return;
 const saved=model.loadSetup?.windPanels||[],ids=new Set(saved.map(p=>p.pattern));
 const choices=(model.loadSetup?.patterns||[]).filter(p=>ids.has(p.id)).map(p=>[p.id,p.name]);
 const filter=$('#windViewPattern'),options=JSON.stringify(choices);
 if(options!==windViewOptions){
  const previous=filter.value;
  filter.replaceChildren(...choices.map(([id,name])=>new Option(name,id)));
  if(ids.has(previous))filter.value=previous;
  windViewOptions=options;
 }
 $('#windViewFilter').hidden=!choices.length;
 const panels=[...saved.filter(panel=>!analysis||panel.pattern===filter.value),...(windDraft?[{...windDraft,pressure:1,draft:true}]:[])];
 const point=([x,y,z])=>project({x,y,z});
 for(const panel of panels){
  const data=NexoLoading.compileWindPanel(panel,model),coords=data.corners.map(point);
  if(level!==null&&data.corners.every(n=>Math.abs(n[2]-level)>1e-5))continue;
  ctx.beginPath();ctx.moveTo(...coords[0]);for(const p of coords.slice(1))ctx.lineTo(...p);ctx.closePath();
  ctx.fillStyle=panel.draft?'#97c0f861':'#78adf440';ctx.fill();
  ctx.strokeStyle='#3977af';ctx.lineWidth=1;ctx.stroke();
  if(panel.draft)continue;
  const size=.18*Math.sqrt(data.area)*Math.sign(data.pressure);
  const [a,b]=data.corners;
  for(const t of data.shape==='triangle'?[0]:[-.25,0,.25]){
   const center=data.centroid.map((n,i)=>n+t*(b[i]-a[i]));
   const tail=point(center.map((value,i)=>value-size*data.normal[i])),head=point(center);
   const dx=head[0]-tail[0],dy=head[1]-tail[1],length=Math.hypot(dx,dy);
   if(length<2)continue;
   const x=dx/length,y=dy/length,color='#a24618';
   line(tail,head,color,1.6);
   for(const sign of [-1,1])line(head,[head[0]-7*x+sign*3*y,head[1]-7*y-sign*3*x],color,1.6);
  }
 }
 if(windPick?.edgeA){
  const member=model.elements.find(e=>e.id===windPick.edgeA),nodes=nodesMap();
  if(member)line(project(nodes.get(member.start)),project(nodes.get(member.end)),'#e38631',5);
 }
}
$('#drawWindPanel').onclick=startWindPicking;
loadDialog.addEventListener?.('close',()=>{if(windDraft){windDraft=null;draw();}});
if(typeof document!=='undefined')document.addEventListener('keydown',event=>{if(event.key==='Escape'&&windPick)cancelWindPicking();});
