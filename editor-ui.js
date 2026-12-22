/** Formularios del editor. Todas las mutaciones pasan por Session.change y assertModel. */
'use strict';
const editor=$('#editorDialog');let editorKind='project',recordId=null;
const entityNames={project:'Proyecto',levels:'Niveles',grids:'Ejes',nodes:'Nodos y apoyos',elements:'Elementos',materials:'Materiales',sections:'Secciones'};
const hints={project:'Normativa ecuatoriana. Unidades fijas: m, kN y MPa. Registrar una edición no verifica su cumplimiento.',levels:'Al cambiar una cota se mueven todos los nodos ubicados en la cota original. Añadir o eliminar una guía no crea ni borra nodos.',grids:'Al desplazar un eje se mueven los nodos de su coordenada original. No se permite cambiar la dirección de un eje existente.',nodes:'Coordenadas en metros. Cambiar un nodo afecta a todos los elementos conectados. No se fusionan nodos coincidentes.',elements:'Los extremos y la sección deben existir. No se permiten longitudes nulas. M2 y M3 corresponden a los ejes locales de cada barra. Continuo conserva rigidez; liberado anula ese momento de extremo. Los factores de rigidez se declaran por barra, requieren fuente y no cambian masa/peso. No se eligen factores NEC. Las uniones no están diseñadas.',materials:'E y resistencias en MPa. Los cambios afectan a todas las secciones que utilizan este material.',sections:'Todas las dimensiones se introducen en metros. Cambiar una sección afecta a todos los elementos que la utilizan.'};
const choices={support:[['free','Libre'],['fixed','Empotrado'],['pinned','Articulado']],type:[['column','Columna'],['beam','Viga'],['brace','Arriostramiento']],shape:[['I','Perfil I'],['RHS','Tubo rectangular'],['RECT','Rectángulo macizo'],['ROUND','Circular macizo'],['CHS','Tubo circular'],['U','Canal U sin labios'],['C','Canal C con labios (G)'],['L','Ángulo L'],['Z','Correa Z con labios'],['BUILT_I','I armada de tres placas']],status:[['pending','Pendiente'],['provided','Dato proporcionado'],['assumed','Supuesto'],['reviewed','Revisado por el autor']]};
const etabsSectionNames={CONCRETE_T:'T de hormigón',ETABS_GENERAL:'General de ETABS',ETABS_SD:'Section Designer'};
function field(name,label,value='',options=null,type='text',disabled=false){return `<label class="field">${esc(label)}${options?`<select name="${name}" ${disabled?'disabled':''}>${options.map(([v,l])=>`<option value="${esc(v)}" ${String(v)===String(value)?'selected':''}>${esc(l)}</option>`).join('')}</select>`:`<input name="${name}" type="${type}" ${type==='number'?'step="any"':''} value="${esc(value??'')}" ${disabled?'disabled':''}>`}</label>`}
function references(kind){return model[kind].map(v=>[v.id,`${v.id}${v.name?' · '+v.name:''}`])}
function editorRecord(){return editorKind==='project'?model.project:model[editorKind].find(v=>v.id===recordId)}
function renderEditor(){
  $('#editorNav').innerHTML=Object.entries(entityNames).map(([k,n])=>`<button type="button" data-editor-kind="${k}" class="${k===editorKind?'active':''}">${n}</button>`).join('');
  $('#editorHint').textContent=hints[editorKind];const isProject=editorKind==='project';document.querySelector('.record-toolbar').hidden=isProject;
  if(!isProject){const list=model[editorKind];$('#recordSelect').innerHTML='<option value="">Nuevo registro</option>'+list.map(v=>`<option value="${esc(v.id)}">${esc(v.id)}${v.name?' · '+esc(v.name):''}</option>`).join('');$('#recordSelect').value=recordId||'';$('#deleteRecord').disabled=!recordId;}
  const v=editorRecord()||{},existing=!!recordId;let fields='';
  if(isProject){fields+=field('name','Nombre del proyecto',v.name)+field('city','Ciudad / ubicación',v.site?.city)+field('soilProfile','Perfil de suelo (dato de estudio)',v.site?.soilProfile)+field('edition','Edición de la NEC (pendiente si se deja vacío)',v.code?.edition)+field('purpose','Propósito',v.purpose||'project',[['project','Proyecto'],['demonstration','Ejemplo ilustrativo'],['imported_draft','Borrador importado de ETABS']])+field('notes','Notas del proyecto',v.notes);}
  else{
    fields+=field('id','Identificador estable',v.id||'',null,'text',existing);
    if(['levels','grids','materials','sections'].includes(editorKind))fields+=field('name','Nombre',v.name||'');
    if(editorKind==='levels')fields+=field('z','Cota Z (m)',v.z??0,null,'number');
    if(editorKind==='grids')fields+=field('axis','Dirección',v.axis||'x',[['x','X'],['y','Y']], 'text',existing)+field('position','Posición (m)',v.position??0,null,'number');
    if(editorKind==='nodes')fields+=['x','y','z'].map(k=>field(k,k.toUpperCase()+' (m)',v[k]??0,null,'number')).join('')+field('support','Apoyo',v.support||'free',v.support==='custom'?[...choices.support,['custom','Personalizado · editar en Geometría']]:choices.support);
    if(editorKind==='elements')fields+=field('type','Tipo',v.type||'beam',choices.type)+field('start','Nodo inicial',v.start,references('nodes'))+field('end','Nodo final',v.end,references('nodes'))+field('section','Sección',v.section,references('sections'))+['i','j'].flatMap(end=>['m2','m3'].map(axis=>field('rel_'+end+'_'+axis,'Extremo '+end.toUpperCase()+' · '+axis.toUpperCase(),v.releases?.[end]?.[axis]?'yes':'no',[['no','Continuo'],['yes','Liberado']]))).join('');
    if(editorKind==='elements')fields+=field('mod_enabled','Reducir rigidez de esta barra',v.modifiers?'yes':'no',[['no','Sin reducción declarada'],['yes','Factores explícitos']])+['area','shear2','shear3','torsion','i2','i3'].map((k,i)=>field('mod_'+k,['Área axial A','Área de cortante local 2','Área de cortante local 3','Torsión J','Inercia I2','Inercia I3'][i]+' · factor (0, 1]',v.modifiers?.[k]??1,null,'number')).join('')+field('mod_source','Fuente y responsable de los factores (obligatorio al activarlos)',v.modifiers?.source||'');
    if(editorKind==='materials')fields+=v.type==='etabs_no_design'?`<p>Material sin diseño de ETABS · E = ${esc(v.E)} MPa. Propiedades de referencia de la captura.</p>`:field('type','Material',v.type||'steel',[['steel','Acero'],['concrete','Hormigón']])+field('E','Módulo E (MPa)',v.E??200000,null,'number')+field('fy','fy del acero (MPa)',v.fy??'',null,'number')+field('fc','f′c del hormigón (MPa)',v.fc??'',null,'number')+
      field('fu','Fu del acero (MPa) · opcional',v.fu??'',null,'number')+
      field('poisson','Poisson ν · opcional',v.poisson??'',null,'number')+
      field('thermal','Dilatación (µ/°C) · opcional',v.thermal===undefined?'':Number((v.thermal*1e6).toPrecision(14)),null,'number');
    if(editorKind==='sections')fields+=etabsSectionNames[v.shape]?`<p>${etabsSectionNames[v.shape]} · ${esc(v.material)}. Propiedades de referencia de ETABS.</p>${NexoBarProperties.sketch(v)}`:field('material','Material',v.material,references('materials'))+field('shape','Forma',v.shape||'I',choices.shape)+field('depth','Peralte o diámetro (m)',v.depth??.3,null,'number')+field('width','Ancho (m)',v.width??.15,null,'number')+field('webThickness','Alma I/U/L (m)',v.webThickness??.008,null,'number')+field('flangeThickness','Ala I/U/L (m)',v.flangeThickness??.012,null,'number')+field('thickness','Pared de tubo o perfil plegado (m)',v.thickness??.006,null,'number')+
      field('radius','Radio interior C/Z (m)',v.radius??.003,null,'number')+field('lip','Labio C/Z a 90° (m)',v.lip??.015,null,'number')+
      field('bottomWidth','Ancho inferior I armada (m)',v.bottomWidth??.18,null,'number')+field('bottomThickness','Espesor inferior I armada (m)',v.bottomThickness??.014,null,'number');
  }
  const p=v.provenance||{};fields+='<div class="field-group-title">PROCEDENCIA Y SUPUESTOS</div>'+field('author','Autor / responsable del dato',p.author||model.project.provenance?.author||'')+field('status','Estado declarado por el autor',p.status||'pending',choices.status)+field('reference','Plano, documento o fuente',p.reference||'')+field('assumptions','Supuestos y observaciones',p.assumptions||'');
  $('#editorFields').innerHTML=fields;$('#editorError').textContent='';
}
function openEditor(kind='project',id=null){editorKind=kind;recordId=id;renderEditor();editor.showModal()}
$('#editModel').onclick=()=>openEditor();$('#closeEditor').onclick=()=>editor.close();
$('#editorNav').onclick=e=>{const b=e.target.closest('[data-editor-kind]');if(b){editorKind=b.dataset.editorKind;recordId=editorKind==='project'?null:model[editorKind][0]?.id||null;renderEditor()}};
$('#recordSelect').onchange=()=>{recordId=$('#recordSelect').value||null;renderEditor()};$('#newRecord').onclick=()=>{recordId=null;renderEditor()};
$('#deleteRecord').onclick=()=>{if(!recordId)return;if(!window.confirm('¿Eliminar '+recordId+'? Podrás deshacer el cambio. Las referencias existentes bloquearán la eliminación.'))return;const id=recordId;if(applyChange('Registro eliminado',m=>NexoSession.remove(m,editorKind,id))){recordId=null;renderEditor()}};
$('#editForm').onsubmit=event=>{
  event.preventDefault();$('#editorError').textContent='';const data=new FormData(event.target),old=editorRecord();
  const str=k=>String(data.get(k)??'').trim();const num=k=>{if(!str(k))throw new Error('Completa el campo '+k+'.');const n=Number(str(k));if(!Number.isFinite(n))throw new Error('Número inválido en '+k+'.');return n};
  try{
    const provenance={author:str('author'),status:str('status'),reference:str('reference'),assumptions:str('assumptions')};
    if(provenance.status==='reviewed'&&!provenance.author)throw new Error('Indica quién revisó el dato.');
    let v={...(old||{}),provenance};
    if(editorKind==='project'){
      if(v.site?.seismic&&(str('city')!==v.site.city||str('soilProfile')!==v.site.soilProfile))throw Error('Edita la ubicación y el suelo en Cálculo → Parámetros sísmicos.');
      v={...v,name:str('name'),purpose:str('purpose'),notes:str('notes'),country:'EC',code:{...v.code,family:'NEC',edition:str('edition')||null},site:{...v.site,city:str('city')||null,soilProfile:str('soilProfile')||null}};}
    else{
      v.id=recordId||str('id');if(!v.id)throw new Error('Indica un identificador.');
      if(['levels','grids','materials','sections'].includes(editorKind)){v.name=str('name');if(!v.name)throw new Error('Indica un nombre.');}
      if(editorKind==='levels')v.z=num('z');
      if(editorKind==='grids'){v.axis=old?.axis||str('axis');v.position=num('position');}
      if(editorKind==='nodes'){for(const k of ['x','y','z'])v[k]=num(k);v.support=str('support');if(v.support!=='custom'){delete v.restraints;delete v.springs;}}
      if(editorKind==='elements'){for(const k of ['type','start','end','section'])v[k]=str(k);const r=Object.fromEntries(['i','j'].map(end=>[end,Object.fromEntries(['m2','m3'].map(axis=>[axis,str('rel_'+end+'_'+axis)==='yes']))]));if(old?.releases||Object.values(r).some(end=>end.m2||end.m3))v.releases=r;}
      if(editorKind==='elements'){if(str('mod_enabled')==='yes')v.modifiers={...Object.fromEntries(['area','shear2','shear3','torsion','i2','i3'].map(k=>[k,num('mod_'+k)])),source:str('mod_source')};else delete v.modifiers;}
      if(editorKind==='materials'&&old?.type!=='etabs_no_design'){v.type=str('type');v.E=num('E');
        for(const k of ['fu','poisson','thermal']){
          if(str(k))v[k]=num(k)/(k==='thermal'?1e6:1);else delete v[k];
        }
        if(v.type==='steel'){v.fy=num('fy');delete v.fc}else{v.fc=num('fc');delete v.fy;delete v.fu}v.source=provenance.status==='assumed'?'assumed':'user';}
      if(editorKind==='sections'&&!etabsSectionNames[old?.shape]){v.material=str('material');v.shape=str('shape');v.depth=num('depth');v.width=num('width');for(const k of Object.values(M.profileFields).flat())delete v[k];
        for(const key of M.profileFields[v.shape])v[key]=num(key);
        if(['ROUND','CHS'].includes(v.shape))v.width=v.depth;
        if(!['ROUND','RECT'].includes(v.shape)&&model.materials.find(a=>a.id===v.material)?.type==='concrete')throw Error('Para hormigón utiliza un perfil rectangular macizo.');
        if(v.shape==='RHS'&&4*v.thickness>=Math.min(v.width,v.depth))throw Error('El radio exterior 2t no cabe en el tubo.');
      }
      if(editorKind==='materials'&&v.type==='concrete'&&model.sections.some(s=>s.material===v.id&&Object.hasOwn(M.profileFields,s.shape)&&!['ROUND','RECT'].includes(s.shape)))
        throw Error('El material se utiliza en perfiles I o tubulares. Crea una definición independiente.');
    }
    // Prevalidar para mantener el error junto al formulario, sin alterar historial ni visor.
    const update=next=>{
      if(v.modifiers||v.releases)NexoLoading.ensureModelVersion(next,v.modifiers?'0.6':'0.4');
      if(editorKind==='project')next.project=v;
      else NexoSession.upsert(next,editorKind,v,recordId);
    };
    const next=NexoSession.clone(model);update(next);M.assertModel(next);
    if(applyChange('Cambios aplicados',update)){if(editorKind!=='project')recordId=v.id;renderEditor()}
  }catch(e){$('#editorError').textContent=e.message;}
};
function updateSessionUI(){$('#undo').disabled=!session.past.length;$('#redo').disabled=!session.future.length;$('#undo').title=session.past.length?'Deshacer: '+session.past.at(-1).label:'Sin cambios para deshacer';$('#redo').title=session.future.length?'Rehacer: '+session.future.at(-1).label:'Sin cambios para rehacer';}
function traverseHistory(direction){if(session[direction]()){syncSession();storeRecovery();if(editor.open)renderEditor();toast(direction==='undo'?'Cambio deshecho.':'Cambio rehecho.')}}
$('#undo').onclick=()=>traverseHistory('undo');$('#redo').onclick=()=>traverseHistory('redo');
document.addEventListener('keydown',e=>{if(e.target.closest('input,textarea,select')||editor.open||$('#recoveryDialog').open)return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();traverseHistory(e.shiftKey?'redo':'undo')}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();traverseHistory('redo')}});
updateSessionUI();
// La copia se ofrece antes de permitir ediciones, para evitar sobrescribir trabajo anterior.
try{
  const item=NexoSession.recover(window.localStorage);
  if(item){$('#recoveryDescription').textContent=`${item.model.project.name} · revisión ${item.model.metadata.revision} · ${new Date(item.savedAt).toLocaleString('es-EC')}${item.dirty?' · tenía cambios pendientes de descargar':''}`;$('#recoveryDialog').showModal();$('#recoveryDialog').oncancel=e=>e.preventDefault();$('#restoreRecovery').onclick=()=>{session.reset(item.model,{unsaved:true});selected=session.current.elements[0].id;syncSession();$('#recoveryDialog').close();storeRecovery();toast('Proyecto recuperado. Descárgalo para conservarlo fuera del navegador.')};$('#skipRecovery').onclick=()=>{$('#recoveryDialog').close();storeRecovery();};}
}catch(e){$('#recoveryStatus').textContent='No se pudo leer la copia local. Usa un archivo guardado; las nuevas ediciones intentarán reemplazar esa copia.';toast('Copia local no disponible: '+e.message)}
