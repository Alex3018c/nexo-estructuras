'use strict';
(()=>{
 const dialog=$('#supportDialog'),body=$('#supportBody'),list=$('#supportList'),status=$('#supportStatus');
 const names={bearing:'Contacto',plateStrip:'Placa',weld:'Soldadura',stiffener:'Rigidizador',
  anchorSteel:'Acero de pernos',pryingBoltLine:'Palanca',anchorConcrete:'Límite declarado',
  anchorJ3:'Rosca · J3',anchorGeometry:'Geometría de pernos',anchorCCD:'Hormigón · grupo y bordes'};
 let ticket=0,current,record,base,combination,downloadable;
 const num=n=>Number.isFinite(n)?Number(n.toPrecision(6)).toLocaleString('es-EC',{maximumSignificantDigits:6}):'—';
 const dims=a=>a.map(num).join(' × ');
 function add(parent,tag,text,cls){
  const e=document.createElement(tag);
  if(text!=null)e.textContent=text;
  if(cls)e.className=cls;
  parent.append(e);
  return e;
 }
 const p=(value,cls)=>add(body,'p',value,cls);
 const heading=text=>add(body,'h4',text);
 function table(parent,title,headers,rows){
  const region=add(parent,'div',null,'sr-scroll');
  region.setAttribute('role','region');region.setAttribute('aria-label',title);region.tabIndex=0;
  const grid=add(region,'table');
  grid.setAttribute('aria-label',title);
  const header=grid.createTHead().insertRow();
  for(const h of headers)add(header,'th',h).scope='col';
  const tbody=grid.createTBody();
  for(const values of rows){
   const row=tbody.insertRow();
   for(const value of values)row.insertCell().textContent=typeof value==='number'?num(value):value;
   if(values.at(-1)==='Incumple')row.className='sr-fail';
  }
 }
 function safeFor(s){
  const key=record&&!record.invalid&&soilGeneration===session.generation?JSON.stringify(safeInput()):'';
  return linkSupportSafe(record,current,s,key,session.generation);
 }
 function reset(message){
  current=downloadable=null;
  body.replaceChildren();list.replaceChildren();
  $('#supportDrawings').disabled=$('#supportDxf').disabled=$('#supportProjectMemo').disabled=$('#supportMemo').disabled=$('#supportSave').disabled=true;
  status.textContent=message;
 }
 function showList(){
  list.replaceChildren();
  const filter=$('#supportFind').value.trim().toLowerCase();
  for(const s of current?.supports||[]){
   if(![s.base,...s.columns].some(v=>v.toLowerCase().includes(filter)))continue;
   const button=add(list,'button',[s.base,...s.columns].join(' · '));
   button.dataset.base=s.base;
   button.setAttribute('aria-current',String(s.base===base));
   const g=s.plate?.review.governing;
   add(button,'small',g?(s.plate.family||'BP1')+' · '+(g.ratio>1?'Incumple · ':'')+'D/C '+num(g.ratio):'Placa pendiente');
   if(s.r4)add(button,'small',(current.standard?'Familias 2.7 · ':'Propuesta R4 · ')+s.r4.family+' · SAFE '+s.r4.safe.status);
   button.onclick=()=>{base=s.base;combination=null;render();body.scrollTop=0;showList()};
  }
  if(!list.children.length)add(list,'p','Sin coincidencias');
 }
 function vectors(s,safe){
  heading('Acciones simultáneas');
  const label=add(body,'label','Combinación');
  const select=add(label,'select');
  select.id='supportCase';
  for(const c of s.states)select.add(new Option(c.id+' · '+(c.purpose==='service'?'Servicio':'Resistencia'),c.id));
  const state=s.states.find(c=>c.id===combination)||s.states.find(c=>c.id===s.plate?.review.governing.combination)||s.states[0];
  select.value=state.id;
  select.onchange=()=>{combination=select.value;render();$('#supportCase').focus({preventScroll:true})};
  const rows=[];
  if(state.endI)rows.push(['ETABS · extremo I','P, V2, V3, T, M2, M3',...state.endI]);
  if(state.idea)rows.push(['Transformación a IDEA','N, Vy, Vz, Mx, My, Mz',...state.idea]);
  const axes='X, Y, Z · MX, MY, MZ';
  rows.push(['ETABS · reacción de nudo',axes,...state.reaction]);
  rows.push(['Acción para SAFE',axes,...state.action]);
  const read=safe.rows?.find(r=>r.id===state.id);
  if(read&&safe.footing)rows.push(['Plano de contacto · factor '+num(read.weightFactor),axes,...read.action]);
  if(read)rows.push([read.implicitZero?'SAFE · cero implícito':'SAFE · releída',axes,...read.read]);
  table(body,'Seis componentes',['Origen','Orden','F1','F2','F3','M1','M2','M3'],rows);
  p('Fuerzas en kN · momentos en kN·m. Reacción y acción en ejes globales con signos opuestos. El extremo I se consulta por separado.');
  if(read&&safe.footing)p('En el contacto se incluye el brazo de pedestal y zapata y el peso factorizado del pedestal. El peso de la zapata se reparte sobre el área.');
  if(state.issue)p(state.issue,'sr-warn');
  if(s.plate)p('Origen del efecto U1 en IDEA · '+s.plate.sourceCombination+'. Transformación local, sin relectura de Connection. El selector solo cambia la consulta.');
  return state;
 }
 function plateChecks(s,state){
  if(s.issue){p(s.issue,'sr-warn');return}
  const a=s.plate,r=a.review,h=r.anchorage;
  heading('Placa, pernos y pedestal');
  p((a.family||'BP1')+' '+(a.baseSeries||'')+' · '+dims([a.width_mm,a.depth_mm,a.thickness_mm])+' mm · soldadura '+num(a.weld_mm)+' mm · '+(a.anchors_mm?.length||4)+' pernos Ø'+num(a.anchorDiameter_mm)+' mm · pedestal '+dims(a.pedestal_m)+' m');
  if(h)p('Borde '+num(h.edge_mm)+' mm · separación '+num(h.spacing_mm)+' mm · '+(h.head?.source||'Sin ficha de cabeza y montaje'));
  if(h?.mounting){
   const m=h.mounting;
   p('Montaje · perno ±'+m.rod_mm+' mm · armado ±'+m.cage_mm+' mm · reserva radial '+m.reserve_mm+
    ' mm · juego residual del agujero '+num(m.clearHole_mm)+' mm · borde mínimo '+num(m.edge_mm)+' mm · separación mínima '+num(m.spacing_mm)+' mm');
  }else p('Tolerancias de montaje pendientes.','sr-warn');
  if(r.weldDesign){
   const w=r.weldDesign;
   p('Filetes dobles E70 · D/C máxima por cateto · '+w.trials.map(t=>t.leg_mm+' mm → '+num(t.ratio)).join(' · ')+
    ' · objetivo de predimensionamiento '+num(w.target),w.ratio>w.target?'sr-warn':'');
   for(const c of r.combinations.concat(r.jointCombinations||[]).filter(c=>c.combination===state.id)){
    const v=c.weldDetail;
    if(v)p((c.source?'Nudo':'Columna')+' · Cartela '+v.rib+' / '+v.line+' · longitud útil '+num(v.effective_mm)+
     ' mm · demanda '+num(v.demand_N_mm)+' / '+num(v.capacity_N_mm)+' N/mm');
   }
  }
  const checks=r.combinations.concat(r.jointCombinations||[],r.requiredCombinations||[]);
  if(r.requiredCombinations?.length)for(const row of r.requiredCombinations)
   p(row.combination+' · '+row.reference+' · D/C máxima '+num(Math.max(...Object.values(row.checks))));
  else p('Sin acciones requeridas adicionales documentadas. Confirmar demanda del sistema resistente.','sr-warn');
  const critical=new Map();
  for(const c of checks)for(const [k,v] of Object.entries(c.checks)){
   if(!critical.has(k)||critical.get(k).ratio<v)critical.set(k,{ratio:v,c});
  }
  const rows=[];
  for(const [k,{ratio,c}] of critical){
   const val=checks.find(v=>v.combination===state.id&&v.source===c.source)?.checks[k];
   const geometric=k==='anchorGeometry';
   rows.push([names[k]||k,geometric?'Patrón':c.source==='requerida'?'Declarada':c.source?'Nudo':'Extremo I',geometric?'Todas':c.combination,
    ratio,geometric?ratio:val??'—',ratio>1?'Incumple':'≤ 1']);
  }
  table(body,'Controles de la base',['Control','Origen crítico','Gobierna','D/C máx.',state.id+' · mismo origen','Criterio'],rows);
  if(state.purpose==='service')p('Esta combinación de servicio no se utiliza para dimensionar la placa.');
  for(const c of checks.filter(v=>v.combination===state.id&&v.anchorage)){
   const describe=v=>v.mode.replaceAll('_',' ')+' '+(v.face||'')+' · pernos '+v.anchors.join(', ')+' · '+num(v.demand_kN)+' / '+num(v.capacity_kN)+' kN';
   p((c.source?'Nudo':'Extremo I')+' · '+describe(c.anchorage.tension)+' · '+describe(c.anchorage.shear));
  }
  const details=add(body,'details');
  add(details,'summary','Hipótesis y revisiones pendientes ('+a.pending.length+')');
  for(const note of a.pending)add(details,'p',note);
 }
 function optimized(r){
  if(current.standard){
   const f=current.standard;
   heading('Familias 2.7 · propuesta de fabricación');
   p('Armado del proyecto · '+num(f.initial)+' → '+num(f.steel)+' kg. Se mantienen la geometría y las demandas archivadas de R4.');
   table(body,'Familias por apoyo',['Apoyo','Zapata','Pedestal','Placa','Parrillas','Jaula','Esperas'],
    current.supports.map(x=>{const c=x.r4.safe.design.cage;return [x.base,...Object.values(x.familyCodes),c.count+' Ø'+c.diameter]}));
   p('Cortes de parrillas y esperas en barras de 12 m · '+f.cuts.map(c=>'Ø'+c.diameter+' de '+c.separate+' a '+c.bars).join(' · ')+'. Consulta los patrones en la memoria integral.');
  }
  heading('Base R4 · '+r.previous+' → '+r.family);
  p('Ensayo independiente con suelo archivado. La asignación del proyecto se conserva.');
  const g=r.governing,a=r.plate;
  p('Placa '+dims([a.depth,a.width,a.thickness])+' mm · soldadura '+num(a.weld)+' mm · '+r.anchors.length+
    ' anclajes · '+r.ribs.length+' rigidizadores'+(r.ribs.length?' de '+dims([r.ribs[0].height,r.ribs[0].thickness])+' mm (alto × espesor)':'')+
    ' · pedestal '+dims(r.pedestal)+' m');
  p('Nexo · '+(names[g.check]||g.check)+' · '+(g.source?'nudo':'columna')+' · '+g.combination+' · D/C '+num(g.ratio));
  p('IDEA · '+r.idea.effects.length+' efectos de columna · '+(r.idea.state==='failed'?'Incumple':'Revisar')+
    ' · omitidos en el cálculo '+(r.idea.checks.filter(c=>c.skipped==='true').map(c=>c.name).join(', ')||'ninguno'),'sr-warn');
  const checks=add(body,'details');
  add(checks,'summary','Resumen de Connection · placas y demás comprobaciones');
  table(checks,'Resultado nativo de IDEA',['Control','Efecto','Lectura de IDEA','Estado'],
   r.idea.checks.map(c=>[c.name,c.effect,c.message,c.skipped==='true'?'Omitido':c.status==='true'?'Cumple':'Incumple']));
  table(body,'Máximos por componente en IDEA',['Componente','Pieza','Efecto','Uso %'],
   r.idea.critical.map((c,i)=>[['Anclajes','Soldaduras','Hormigón'][i],c.name,c.effect,c.percent]));
  const comparison=(label,d)=>[label,d.side,d.thickness,Math.max(...d.analysis.map(x=>x.max)),
   Math.max(...d.analysis.map(x=>x.settlement)),d.punch];
  table(body,'Comparación SAFE',['Ensayo','Lado m','Espesor m','Máx. kPa','Máx. mm','Punzonamiento D/C'],
   [comparison('Anterior',r.reference),comparison('R4',{...r.safe.footing,analysis:r.safe.analysis,punch:r.safe.design.punch.ratio})]);
  foundation(r.safe);
  const sources=add(body,'details');
  add(sources,'summary','Huellas de R4 y referencia');
  for(const text of ['IDEA original '+r.original,'IDEA calculado '+r.saved,'SAFE anterior '+r.reference.sha256,'SAFE R4 '+r.safe.sha256])
   add(sources,'p',text);
  heading('Proyecto actual');
 }
 function foundation(safe){
  heading('Cimentación y armado · '+safe.status);
  p(safe.note,['Obsoleto','Revisar','Bloqueado'].includes(safe.status)?'sr-warn':'');
  const f=safe.footing,d=safe.design,l=d||safe.layout;
  if(f)p('Zapata '+dims([f.side,f.side,f.thickness])+' m · estimación rígida '+num(f.min)+' a '+num(f.max)+' kPa · máximo en '+f.maxCase);
  if(safe.analysis?.length)table(body,'Servicio SAFE',['Servicio','Mín. kPa','Máx. kPa','Asiento mm'],safe.analysis.map(a=>[a.id,a.min,a.max,a.settlement]));
  if(l?.detail?.layers)p('Parrillas · '+l.detail.layers.map(v=>(v.face==='top'?'Sup. ':'Inf. ')+v.axis+' '+v.positions.length+' Ø'+v.diameter).join(' · '));
  const cage=l?.cage;
  if(safe.version)p('SAFE '+safe.version+' · '+safe.rows.length+' vectores cotejados · tolerancia 0,000001 kN o kN·m.');
  if(safe.footing&&(safe.soil||safeInput().soil)){
   const soil=safe.soil||safeInput().soil;
   p('Suelo · '+soil.source+' · presión admisible '+num(soil.allowable)+' kPa · balasto '+num(soil.modulus)+' kN/m³');
  }
  if(cage?.legs?.length)p('Pedestal · '+cage.legs.length+' barras Ø'+cage.legs[0].diameter+' mm · libre a estribos '+num(cage.ties?.clearance)+' mm');
  if(cage?.bolts?.closest&&cage.ties?.reserve){
   const min=Math.min(cage.bolts.closest.clear,cage.ties.clearance);
   p('Montaje · libre nominal '+num(min+cage.ties.reserve)+' mm · residual '+num(min)+' mm · mínimo '+
    num(cage.bolts.minimum)+' mm · margen '+num(min-cage.bolts.minimum)+' mm',min<cage.bolts.minimum?'sr-fail':'');
  }
  if(l?.review)p('El armado preliminar requiere revisión.','sr-warn');
  if(d){
   if(safe.integral){
    const {title,meshes,rows}=safe.integral;
    heading(title);
    const grid=safe.integral.grids?.[0];
    const label=grid?'Divisiones por lado '+grid.initial+' → '+grid.divisions+' · paso final '+num(grid.stepMM)+' mm':
     'Mallas '+meshes.map(v=>Math.round(1000*v)).join(' → ')+' mm';
    p(label);
    table(body,label,
     ['Servicio','Δ presión %','Δ asiento %'],rows.map(r=>[r.id,100*r.pressure,100*r.settlement]));
    table(body,'Armado por cara · mm²/m',['Eje','Cara','SAFE · mayor de ambas mallas','Nexo · colocado'],
     d.steelComparison.map(r=>[r.axis,r.face==='top'?'Superior':'Inferior',r.required,r.provided]));
   }
   const rows=[];
   if(d.punch)rows.push(['Punzonamiento',d.punch.id,d.punch.ratio]);
   for(const axis of ['X','Y'])if(d[axis]){
    const a=d[axis];rows.push(['Cortante '+axis,a.shearCase,a.shearRatio],['Flexión '+axis,a.momentCase,a.flexRatio]);
   }
   for(const c of cage?.interaction?.checks||[])rows.push(['Flexocompresión · '+c.location,c.id,c.ratio??'Fuera de rango']);
   table(body,'Resistencia de la cimentación',['Control','Combinación','D/C'],rows);
   for(const w of d.warnings||[])p(w,'sr-warn');
  }
  if(!d)p('Comprobaciones de resistencia con SAFE pendientes.');
  else if(!safe.meshChecked)p('Falta contrastar la sensibilidad de malla.','sr-warn');
 }
 function render(){
  const s=current.supports.find(a=>a.base===base);
  const safe=safeFor(s),g=s.plate?.review.governing;
  body.replaceChildren();
  add(body,'h3',[s.base,...s.columns].join(' · '));
  p('XYZ ('+[s.x,s.y,s.z].map(num).join(', ')+') m · Perfil '+(s.section?.id||'sin definir')+' · Material '+(s.material?.id||'sin definir')+' · Barras '+s.connected.join(', '));
  const cards=add(body,'div',null,'sr-cards');
  const card=(label,value)=>add(add(cards,'div',label),'strong',value);
  card('ETABS · revisión '+current.revision,'Estática verificada');
  card(g?.check==='anchorGeometry'?'Base · todas las combinaciones':'Base · '+(g?.combination||'sin cálculo'),
   g?(names[g.check]||g.check)+' · '+num(g.ratio):'Pendiente');
  card('SAFE',safe.status);
  p(g?.ratio>1?'Incumplimiento en la base. Revisa el control gobernante.':'Revisión incompleta · falta confirmar el diseño de la columna, las uniones y los supuestos del proyecto.',g?.ratio>1?'sr-fail':'sr-warn');
  if(current.r4Issue)p(current.r4Issue,'sr-warn');
  if(s.r4)optimized(s.r4);
  const state=vectors(s,safe);
  plateChecks(s,state);foundation(safe);
  const meta=add(body,'details');
  add(meta,'summary','Procedencia y huellas de verificación');
  for(const v of ['ETABS '+current.etabsVersion+' · '+current.jobId,'Entradas '+current.sourceHash,'Informe '+current.reportSha256,
    safe.sha256&&'SAFE '+safe.version+' · FDB '+safe.sha256])if(v)add(meta,'p',v);
  const {supports,...origin}=current;
  const orders={endI:['P','V2','V3','T','M2','M3'],idea:['N','Vy','Vz','Mx','My','Mz'],
   reaction:origin.components,action:origin.components};
  downloadable={...origin,orders,forceUnit:'kN',momentUnit:'kN·m',project:model.project?.name||model.name,scope:'Revisión preliminar por apoyo',support:s,safe,
   soil:safe.footing?safeInput().soil:undefined,selected:state.id};
  $('#supportDrawings').disabled=$('#supportDxf').disabled=$('#supportProjectMemo').disabled=emitting;
  $('#supportMemo').disabled=$('#supportSave').disabled=false;
 }
 async function refresh(){
  const id=++ticket,snapshot=model,generation=session.generation;
  reset('Comprobando el sello de ETABS…');
  try{
   const result=await requestEtabs('/api/project/supports',{model:snapshot,standardize:$('#supportVariant').value==='families'});
   if(ticket!==id||!dialog.open||snapshot!==model||generation!==session.generation)return;
   current=result;
   status.textContent=result.supports.length+' apoyos · Revisión '+result.revision+' · '+result.sourceHash.slice(0,12);
   base=(result.supports.find(s=>s.base===base)||result.supports.find(s=>s.columns.includes(selected))||result.supports[0]).base;
   showList();render();
  }catch(e){if(ticket===id){
    reset('Sin resultados compatibles. '+e.message);
    if($('#supportVariant').value==='families')return;
    add(body,'h3','Revisión '+model.metadata.revision+' · resultados pendientes');
    p('No se reutilizan valores de revisiones anteriores.','sr-warn');
    const bases=model.nodes.filter(n=>n.support!=='free').map(n=>{
     const columns=model.elements.filter(b=>b.type==='column'&&(b.start===n.id||b.end===n.id));
     const assignment=model.basePlates?.find(a=>columns.some(b=>b.start===n.id&&b.id===a.member));
     return [n.id,columns.map(b=>b.id).join(', ')||'—',assignment?(assignment.family||'BP1'):'Sin asignar'];
    });
    if(bases.length)table(body,'Geometría del proyecto',['Apoyo','Columnas','Placa asignada'],bases);
   }}
 }
 $('#supportOpen').onclick=()=>{
  closeWorkspacePanels();base=combination=null;$('#supportFind').value='';
  dialog.showModal();refresh();
 };
 $('#supportClose').onclick=()=>dialog.close();
 dialog.onclose=()=>{ticket++;reset('')};
 $('#supportRefresh').onclick=refresh;
 $('#supportVariant').onchange=refresh;
 $('#supportFind').oninput=showList;
 let emitting=false;
 $('#supportProjectMemo').onclick=()=>exportProject();
 $('#supportDrawings').onclick=()=>exportProject('html');
 $('#supportDxf').onclick=()=>exportProject('dxf');
 async function exportProject(format){
  if(!current||emitting)return;
  const snapshot=model,id=ticket,generation=session.generation;
  const active=()=>id===ticket&&snapshot===model&&generation===session.generation&&dialog.open;
  emitting=$('#supportDrawings').disabled=$('#supportDxf').disabled=$('#supportProjectMemo').disabled=true;
  status.textContent='Verificando todos los apoyos y sus evidencias…';
  try{
   const report=await requestEtabs(format?'/api/project/drawings':'/api/project/memo',{model:snapshot,format,standardize:!!current.standard});
   if(!active())return;
   if(report.digest!==current.standard?.digest||['sourceHash','jobId','reportSha256'].some(k=>report[k]!==current[k]))
    throw Error('Cambió el informe de ETABS. Actualiza la revisión.');
   if(format){
    download(NexoSession.projectFilename(model,(current.standard?'-Planos-Familias-2.7.':'-Planos-R4.')+format),report.drawing,format==='dxf'?'application/dxf':'text/html;charset=utf-8');
    status.textContent=format==='dxf'?'DXF en milímetros · vistas separadas en espacio modelo.':'Planos preliminares · abre el HTML e imprime en A3 horizontal al 100 %.';
    return;
   }
   download(NexoSession.projectFilename(model,current.standard?'-Memoria-Familias-2.7.html':'-Memoria-integral.html'),report.html,'text/html;charset=utf-8');
   status.textContent='Memoria integral de '+current.supports.length+' apoyos. Abre el HTML e imprime en A4 para guardar el PDF.';
  }catch(e){if(active())status.textContent=(format?'Planos bloqueados. ':'Memoria bloqueada. ')+e.message}
  finally{emitting=false;$('#supportDrawings').disabled=$('#supportDxf').disabled=$('#supportProjectMemo').disabled=!current}
 }
 $('#supportMemo').onclick=async()=>{
  if(!current)return;
  const requested=base,id=ticket+1;
  // Comprobar de nuevo los archivos locales justo antes de emitir la memoria.
  await refresh();
  if(ticket!==id||!downloadable||base!==requested||!dialog.open)return;
  try{
   const html=NexoMemo.generate(downloadable);
   download(NexoSession.projectFilename(model,(current.standard?'-Memoria-Familias-2.7-':'-Memoria-')+base.replace(/[^a-z0-9_.-]/gi,'_')+'.html'),html,'text/html;charset=utf-8');
   status.textContent='Memoria de '+base+' generada. Abre el archivo y usa Imprimir para guardar un PDF.';
  }catch(e){status.textContent='Memoria bloqueada. '+e.message}
 };
 $('#supportSave').onclick=()=>{
  if(!current)return;
  render();
  download(NexoSession.projectFilename(model,(current.standard?'-Familias-2.7-':'-Apoyo-')+base.replace(/[^a-z0-9_.-]/gi,'_')+'.json'),JSON.stringify(downloadable,null,2),'application/json');
 };
 for(const [id,target] of [['Etabs','openEtabs'],['Idea','ideaBaseReview'],['Safe','safeReview']]){
  $('#support'+id).onclick=()=>{dialog.close();$('#'+target).click()};
 }
 globalThis.supportCenter={
  receive(data,native,key,generation){
   const {fdb,...saved}=data;
   record={data:saved,native,key,generation};
   if(dialog.open&&current)render();
  },
  invalidateSafe(){if(record)record.invalid=true;if(dialog.open&&current)render()},
  changed(){if(dialog.open){ticket++;reset('Proyecto modificado. Actualiza la revisión.')} }
 };
})();
