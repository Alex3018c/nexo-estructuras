'use strict';
// Selección visual independiente del proyecto; una aplicación = una transacción.
const BP=NexoBarProperties,barDialog=$('#barEditDialog');
let barEditState=null;
function selectedBars(){return model.elements.filter(e=>barSelection.has(e.id));}
function renderBarSelection(){
 const count=selectedBars().length,panel=model.floorSystem?.panels.find(p=>p.id===selected);$('#barEdit').textContent=panel?'Editar losa':'Sección y material';$('#viewerResults').disabled=!!panel;$('#barSelectionCount').textContent=panel?'Losa · '+panel.id:count+' barra'+(count===1?'':'s')+' seleccionada'+(count===1?'':'s');$('#barEdit').disabled=!count&&!panel;$('#barClear').disabled=!count;$('#barSelectMode').setAttribute('aria-pressed',String(barSelectionMode));
}
function renderBarInspector(){
 const bars=selectedBars();if(!bars.length){if(model.elements.some(e=>e.id===selected)){$('#properties').innerHTML='<p class="empty">Selecciona una barra o captura un grupo para editar sus propiedades.</p>';return true;}return false;}
 const sections=[...new Set(bars.map(e=>e.section))].map(id=>model.sections.find(s=>s.id===id)),materials=[...new Set(sections.map(s=>s.material))].map(id=>model.materials.find(m=>m.id===id)),types=[...new Set(bars.map(e=>M.types[e.type]))],e=bars.find(e=>e.id===selected)||bars[0],s=model.sections.find(s=>s.id===e.section),nodes=nodesMap();
 $('#properties').innerHTML=`<div class="eyebrow">${bars.length===1?'BARRA SELECCIONADA':'GRUPO DE BARRAS'}</div><h3 class="selection-title">${bars.length===1?esc(e.id):bars.length+' barras'}</h3><div class="selection-sub">${esc(types.join(' · '))}</div><button id="inspectorEditBars" class="primary full">Editar sección y material</button><div class="bar-inspector-preview">${sections.length===1?(typeof NexoPlacement!=='undefined'?NexoPlacement.mark(BP.sketch(s),s,e.placement):BP.sketch(s)):'<div class="mixed-profiles">'+sections.length+' secciones diferentes</div>'}</div><div class="property-row"><span>Sección</span><b>${sections.length===1?esc(s.id):'Varias ('+sections.length+')'}</b></div><div class="property-row"><span>Material</span><b>${materials.length===1?esc(materials[0].name||materials[0].id):'Varios ('+materials.length+')'}</b></div>${bars.length===1?`<div class="property-row"><span>Longitud entre nodos</span><b>${M.length(e,nodes).toFixed(3)} m</b></div><div class="property-row"><span>Extremos I / J</span><b>${esc(e.start)} / ${esc(e.end)}</b></div>`:''}<button id="inspectorSameProfile" class="full" ${sections.length!==1?'disabled':''}>Seleccionar mismo perfil en la vista</button><details class="bar-selection-detail"><summary>Barras de la selección (${bars.length})</summary><p>${bars.map(e=>esc(e.id)).join(' · ')}</p></details><p class="note">Ctrl o Mayús + clic añade o retira barras. Activa selección múltiple y arrastra para capturar un grupo. Las propiedades se aplican a toda la selección en un solo paso.</p>`;
 $('#inspectorEditBars').onclick=openBarEditor;$('#inspectorSameProfile').onclick=selectSameProfile;return true;
}
function selectSameProfile(){const e=model.elements.find(e=>e.id===selected);if(!e)return;barSelection=new Set(model.elements.filter(v=>v.section===e.section&&visible(v)).map(v=>v.id));refreshBarSelection();}
function refreshBarSelection(){renderList();renderProperties();renderBarSelection();draw();}
function barField(id){return $('#'+id).value;}
function barNumber(id){const text=barField(id).trim(),n=Number(text);if(!text||!Number.isFinite(n))throw Error('Completa los campos numéricos con valores válidos.');return n;}
function barProvenance(){return {author:barField('barAuthor').trim(),reference:barField('barReference').trim()||'Editor de barras',assumptions:'Propiedades asignadas por el autor; pendiente de recálculo y comprobación.',status:'pending'};}
const barDimensions={webThickness:'barWeb',flangeThickness:'barFlange',thickness:'barWall',radius:'radius',lip:'lip',bottomWidth:'bottomWidth',bottomThickness:'bottomThickness'};
const circular=shape=>['ROUND','CHS'].includes(shape);
function barSpecification(){
 const spec={provenance:barProvenance()},mode=barField('barSectionMode');
 if(mode==='existing')spec.section=barField('barSection');
 if(barField('barMaterialMode')==='new'){
  const type=barField('barNewMaterialType');spec.materialDraft={id:barField('barNewMaterialId').trim(),name:barField('barNewMaterialName').trim(),type,E:barNumber('barNewE'),...(type==='steel'?{fy:barNumber('barNewStrength')}:{fc:barNumber('barNewStrength')}),...(model.loadSetup||barField('barNewGamma')!==''?{gamma:barNumber('barNewGamma')}:{})};
  for(const [field,key] of [['barFu','fu'],['barPoisson','poisson'],['barThermal','thermal']]){
   if(barField(field)!==''&&(key!=='fu'||type==='steel'))spec.materialDraft[key]=barNumber(field)/(key==='thermal'?1e6:1);
  }
 }else if(barField('barMaterial'))spec.material=barField('barMaterial');
 if(mode==='new'){
  const shape=barField('barShape');spec.sectionDraft={id:barField('barNewSectionId').trim(),name:barField('barNewSectionName').trim(),shape,material:spec.material||barEditState.base.material,depth:barNumber('barDepth')/1000,width:barNumber(circular(shape)?'barDepth':'barWidth')/1000};
  for(const key of M.profileFields[shape]||[])spec.sectionDraft[key]=barNumber(barDimensions[key])/1000;
 }
 if(barField('barType'))spec.type=barField('barType');
 const releases={};for(const end of ['i','j'])for(const axis of ['m2','m3']){const value=barField('barRel_'+end+'_'+axis);if(value!==''){releases[end]??={};releases[end][axis]=value==='released';}}if(Object.keys(releases).length)spec.releases=releases;
 const modifiers=barField('barModifiersMode');if(modifiers==='reset')spec.modifiers=null;if(modifiers==='new')spec.modifiers={...Object.fromEntries(['area','shear2','shear3','torsion','i2','i3'].map(k=>[k,barNumber('barMod_'+k)])),source:barField('barModifiersSource').trim()};
 const placement=barField('barPlacementMode');if(placement==='reset')spec.placement=null;if(placement==='new')spec.placement={version:'0.1',point:barField('barInsertionPoint'),angle:barNumber('barPlacementAngle'),offsetI:[barNumber('barOffsetI2')/1000,barNumber('barOffsetI3')/1000],offsetJ:[barNumber('barOffsetJ2')/1000,barNumber('barOffsetJ3')/1000],source:barField('barPlacementSource').trim()};
 return spec;
}
function currentBarDraft(){
 if(barField('barSectionMode')!=='new')return model.sections.find(s=>s.id===barField('barSection'))||barEditState.base;
 const n=id=>Number(barField(id))/1000;return {shape:barField('barShape'),depth:n('barDepth'),width:n(circular(barField('barShape'))?'barDepth':'barWidth'),...Object.fromEntries(Object.entries(barDimensions).map(([k,id])=>[k,n(id)]))};
}
function updateBarPreview(){
 if(!barEditState)return;const custom=barField('barSectionMode')==='new',newMaterial=barField('barMaterialMode')==='new',shape=barField('barShape');$('#barSection').disabled=barField('barSectionMode')!=='existing';$('#barSectionFields').hidden=!custom;$('#barMaterialFields').hidden=!newMaterial;$('#barMaterial').disabled=newMaterial;$('#barIFields').hidden=!['I','U','L','BUILT_I'].includes(shape);
 $('#barWidthField').hidden=circular(shape);
 $('#barDepthTitle').textContent=circular(shape)?'Diámetro exterior (mm)':'Peralte h (mm)';
 $('#barWidthTitle').textContent=shape==='BUILT_I'?'Ancho de ala superior (mm)':shape==='Z'?'Ancho de cada ala (mm)':'Ancho b (mm)';
 $('#barBuilt').hidden=shape!=='BUILT_I';
 $('#barFold').hidden=!['C','Z'].includes(shape);
 $('#barRHSFields').hidden=!['RHS','CHS','C','Z'].includes(shape);$('#barModifierFields').hidden=barField('barModifiersMode')!=='new';$('#barNewGammaField').hidden=false;$('#barFuField').hidden=barField('barNewMaterialType')!=='steel';$('#profileReview').textContent='';$('#barNewStrengthLabel').textContent=barField('barNewMaterialType')==='steel'?'fy (MPa)':'f′c (MPa)';$('#barSectionPreview').innerHTML=BP.sketch(currentBarDraft());
 const disposition=barField('barPlacementMode');$('#barPlacementFields').hidden=disposition!=='new';if(disposition==='new'){$('#barSectionPreview').innerHTML=NexoPlacement.mark($('#barSectionPreview').innerHTML,currentBarDraft(),{point:barField('barInsertionPoint')});}
 try{
  if(barEditState.snapshot!==JSON.stringify(model))throw Error('El proyecto cambió mientras editabas. Cierra y vuelve a abrir la edición.');
  const spec=barSpecification();
  const prepared=barEditState.library&&spec.section&&!spec.materialDraft?
   {next:model,rows:[],changedBars:0,createdMaterials:[],createdSections:[]}:
   BP.prepare(model,barEditState.ids,spec);barEditState.prepared=prepared;
  const active=profileSelection(prepared);
  $('#profileReview').textContent=new Set(prepared.rows.map(r=>r.after.section)).size>1?'Selección con varias secciones. Revisa las asignaciones.':BP.describe(active.section,active.material,active.gamma);$('#barApply').disabled=!(prepared.changedBars||prepared.createdSections.length||prepared.createdMaterials.length);$('#barEditError').textContent='';
  $('#barChangeSummary').textContent=barEditState.library?`Biblioteca: ${prepared.createdSections.length} secciones y ${prepared.createdMaterials.length} materiales nuevos. Sin asignación a barras.`:prepared.changedBars?`${prepared.changedBars} de ${barEditState.ids.length} barras cambiarán · ${prepared.createdSections.length} secciones nuevas · ${prepared.createdMaterials.length} materiales nuevos. El resto del modelo conserva sus asignaciones.`:'Sin cambios. Elige una sección, material o propiedad para aplicar.';
  $('#barChangeRows').innerHTML=prepared.rows.map(r=>`<tr><th>${esc(r.id)}</th><td>${esc(r.before.section)}<small>${esc(r.before.material)}</small></td><td>${esc(r.after.section)}<small>${esc(r.after.material)}</small></td><td>${r.changed?'Cambiará':'Igual'}</td></tr>`).join('');
 }catch(e){barEditState.prepared=null;$('#barApply').disabled=true;$('#barEditError').textContent=e.message;$('#barChangeSummary').textContent='Corrige los datos antes de aplicar.';$('#barChangeRows').innerHTML='';}
}
function clearCommercial(){
 $('#ecProfile').value='';$('#ecProfileInfo').hidden=true;
 if(barField('barReference').startsWith('Catálogo EC · '))$('#barReference').value='Perfil personalizado · confirmar dimensiones';
}
$('#ecProfile').innerHTML+=BP.commercial.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('');
$('#ecProfile').onchange=()=>{
 const row=BP.commercial.find(p=>p.id===barField('ecProfile'));
 if(!row){clearCommercial();updateBarPreview();return}
 populateBarDraft(row);$('#ecProfile').value=row.id;
 $('#barNewSectionId').value=BP.uniqueId(model.sections,row.id);
 $('#barNewSectionName').value=row.name;
 $('#ecProfileInfo').hidden=false;$('#ecProfileSource').href=row.url;
 $('#barReference').value='Catálogo EC · '+row.name+' · '+row.url+(['C','Z'].includes(row.shape)?' · radio supuesto 1,5t y pliegues a 90°':'');
 updateBarPreview();
};
for(const id of ['barShape','barDepth','barWidth',...Object.values(barDimensions)]){
 $('#'+id).oninput=()=>{
  if(barField('ecProfile')){
   clearCommercial();$('#barNewSectionName').value='Perfil personalizado';
   $('#barNewSectionId').value=BP.uniqueId(model.sections,'PERFIL');
  }
 };
}
function populateBarDraft(section){
 clearCommercial();
 const set=(id,v)=>$('#'+id).value=String(v??'');$('#barShape').value=section.shape;set('barNewSectionId',BP.uniqueId(model.sections,section.id+'-copia'));set('barNewSectionName',section.name+' · edición');for(const [id,key,fallback]of [['barDepth','depth',.3],['barWidth','width',.15],['barWeb','webThickness',.008],['barFlange','flangeThickness',.012],['barWall','thickness',.006],['radius','radius',.003],['lip','lip',.015],['bottomWidth','bottomWidth',.18],['bottomThickness','bottomThickness',.014]])set(id,(section[key]??fallback)*1000);
}
function populateNewMaterial(){const material=model.materials.find(m=>m.id===(barField('barMaterial')||barEditState.base.material))||{id:'Material',type:'steel',E:'',fy:'',fc:''};$('#barNewMaterialId').value=BP.uniqueId(model.materials,material.id+'-copia');$('#barNewMaterialName').value=(material.name||material.id)+' · edición';$('#barMaterialPreset').value='';materialFields(material);$('#barNewE').value=material.E;$('#barNewStrength').value=material.fy||material.fc;$('#barNewGamma').value=model.loadSetup?.densities.find(d=>d.id===material.id)?.gamma??'';}
function renderUsedProfiles(){
 const query=barField('barProfileSearch').toLowerCase(),counts=new Map();for(const e of model.elements)counts.set(e.section,(counts.get(e.section)||0)+1);$('#barUsedProfiles').innerHTML=model.sections.filter(s=>`${s.id} ${s.name} ${s.material} ${s.shape}`.toLowerCase().includes(query)).map(s=>{const count=counts.get(s.id)||0;return `<button type="button" class="profile-card" data-profile="${esc(s.id)}"><span class="profile-symbol">${s.shape==='I'?'Ⅰ':s.shape==='RHS'?'▣':s.shape==='ROUND'?'●':s.shape==='CHS'?'○':s.shape==='RECT'?'■':esc(s.shape)}</span><span><strong>${esc(s.id)}</strong><small>${esc(s.name)}<br>${esc(s.material)} · ${count} barras</small></span></button>`;}).join('')||'<p class="muted">No hay perfiles coincidentes.</p>';
}
function openBarEditor({library=false}={}){
 const bars=library?[]:selectedBars();if(!library&&!bars.length){toast('Selecciona una o varias barras.');return;}if(typeof hideElementMenu==='function')hideElementMenu(false);if(typeof closeWorkspacePanels==='function')closeWorkspacePanels();
 const base=model.sections.find(s=>s.id===(bars[0]?.section||model.sections[0]?.id))||
  {id:'Perfil',name:'Perfil',material:model.materials[0]?.id,shape:'RECT'},same=bars.every(e=>e.section===base.id);barEditState={ids:bars.map(e=>e.id),snapshot:JSON.stringify(model),base,library};
 $('#barApply').textContent=library?'Guardar en el proyecto':'Aplicar a la selección';
 $('#barEditCount').textContent=library?'Biblioteca · crear sin asignar a barras':bars.length+' barra'+(bars.length===1?'':'s')+' · '+(same?'sección común '+base.id:'secciones diferentes');$('#barSectionMode').value=library?'new':same?'existing':'keep';$('#barSectionMode').disabled=library;$('#barSection').innerHTML=model.sections.map(s=>`<option value="${esc(s.id)}">${esc(s.id)} · ${esc(s.name)}</option>`).join('');$('#barSection').value=base.id;
 $('#barMaterialMode').value='existing';$('#barMaterial').innerHTML='<option value="">Conservar el material de cada sección</option>'+model.materials.map(m=>`<option value="${esc(m.id)}">${esc(m.id)} · ${esc(m.name||m.id)}</option>`).join('');$('#barMaterial').value='';$('#barType').value='';$('#barProfileSearch').value='';$('#barAuthor').value=model.project.provenance?.author||'';$('#barReference').value='Edición de sección y material';
 for(const end of ['i','j'])for(const axis of ['m2','m3'])$('#barRel_'+end+'_'+axis).value='';$('#barModifiersMode').value='keep';$('#barModifiersSource').value='';for(const k of ['area','shear2','shear3','torsion','i2','i3'])$('#barMod_'+k).value='1';$('#barAdvancedProperties').hidden=library;$('#barPlacementGroup').hidden=library;$('#barPlacementMode').value='keep';const placement=bars[0]?.placement;$('#barInsertionPoint').value=placement?.point||'center';$('#barPlacementAngle').value=placement?.angle||0;for(const end of ['I','J'])for(const [i,axis]of ['2','3'].entries())$('#barOffset'+end+axis).value=(placement?.['offset'+end]?.[i]||0)*1000;$('#barPlacementSource').value=placement?.source||'';populateBarDraft(base);populateNewMaterial();if(!model.materials.length)$('#barMaterialMode').value='new';renderUsedProfiles();updateBarPreview();barDialog.showModal();
}
function editGeometrySelection(){if(model.floorSystem?.panels.some(p=>p.id===selected))openSlabs(selected);else openBarEditor();}
function updateGeometryMenu(){const slab=model.floorSystem?.panels.find(p=>p.id===selected);$('#elementMenuResults').disabled=!!slab;$('#elementMenuEdit').textContent=slab?'Editar losa y tipo':'Editar sección y material';$('#elementMenuSameProfile').textContent=slab?'Alternar sentido X / Y':'Seleccionar mismo perfil';$('#elementMenuSameProfile').disabled=!!slab&&NexoSlabs.catalog[model.floorSystem.sections.find(s=>s.id===slab.section).type].directions===2;}
$('#barEdit').onclick=editGeometrySelection;$('#openSectionLibrary').onclick=()=>openBarEditor({library:true});$('#barSelectMode').onclick=()=>{barSelectionMode=!barSelectionMode;renderBarSelection();toast(barSelectionMode?'Selecciona barras con clic o captura. Clic derecho para editar el grupo.':'Modo de órbita. Ctrl + clic permite selección múltiple.');};
$('#barClear').onclick=()=>{barSelection.clear();refreshBarSelection();};$('#barSelectList').onclick=()=>{const q=$('#search').value.toLowerCase(),type=$('#typeFilter').value;barSelection=new Set(model.elements.filter(e=>visible(e)&&(type==='all'||e.type===type)&&`${e.id} ${M.types[e.type]} ${e.section}`.toLowerCase().includes(q)).map(e=>e.id));if(barSelection.size)selected=[...barSelection][0];refreshBarSelection();};
$('#barUsedProfiles').onclick=event=>{const button=event.target.closest('[data-profile]');if(!button)return;$('#barSectionMode').value='existing';$('#barSection').value=button.dataset.profile;$('#barMaterial').value='';$('#barMaterialMode').value='existing';populateBarDraft(model.sections.find(s=>s.id===button.dataset.profile));updateBarPreview();};$('#barProfileSearch').oninput=renderUsedProfiles;
$('#barDuplicateProfile').onclick=()=>{populateBarDraft(model.sections.find(s=>s.id===barField('barSection'))||barEditState.base);$('#barSectionMode').value='new';updateBarPreview();};$('#barSection').onchange=()=>{populateBarDraft(model.sections.find(s=>s.id===barField('barSection')));updateBarPreview();};$('#barMaterialMode').onchange=()=>{if(barField('barMaterialMode')==='new')populateNewMaterial();updateBarPreview();};
$('#barEditForm').oninput=$('#barEditForm').onchange=updateBarPreview;
function materialFields(m){
 $('#barNewMaterialType').value=m.type;
 $('#barNewE').value=m.E??'';
 $('#barNewStrength').value=m.fy??m.fc??'';
 $('#barNewGamma').value=m.gamma??'';
 $('#barFu').value=m.fu??'';
 $('#barPoisson').value=m.poisson??'';
 $('#barThermal').value=m.thermal===undefined?'':Number((m.thermal*1e6).toPrecision(14));
}
for(const field of ['barNewStrength','barFu']){
 $('#'+field).oninput=()=>{
  if(barField('barMaterialPreset')!=='A36')return;
  $('#barMaterialPreset').value='';
  $('#barNewMaterialName').value='Acero personalizado';
  $('#barNewMaterialId').value=BP.uniqueId(model.materials,'AC');
  $('#barReference').value='';
 };
}
$('#barNewMaterialType').onchange=()=>{
 $('#barMaterialPreset').value='';
 materialFields({type:barField('barNewMaterialType')});updateBarPreview();
};
$('#barMaterialPreset').onchange=()=>{
 const value=barField('barMaterialPreset');
 if(!value)return;
 const steel=value==='A36';
 materialFields(steel?{type:'steel',fy:248,fu:400,E:200000}:{type:'concrete'});
 $('#barNewMaterialId').value=BP.uniqueId(model.materials,steel?'A36':'HA');
 $('#barNewMaterialName').value=steel?'ASTM A36':'Hormigón normal';
 $('#barReference').value=steel?'NEC-SE-AC · A36 · confirmar producto, E y certificado':'NEC-SE-HM · confirmar dosificación y módulo';
 updateBarPreview();
};
function profileSelection(prepared){
 const next=prepared.next;
 const id=prepared.createdSections[0]||barField('barSection')||barEditState.base.id;
 const section=next.sections.find(s=>s.id===id);
 const material=next.materials.find(m=>m.id===(prepared.createdMaterials[0]||section?.material));
 const gamma=next.loadSetup?.densities.find(d=>d.id===material?.id)?.gamma;
 return {section,material,gamma};
}
$('#saveProfileCard').onclick=()=>{
 try{
  updateBarPreview();
  const prepared=barEditState.prepared;
  if(!prepared)return;
  if(prepared.createdMaterials.length&&!prepared.createdSections.length&&barEditState.library)
   throw Error('Duplica el perfil para vincular y exportar el nuevo material.');
  if(barField('barSectionMode')==='keep'&&new Set(prepared.rows.map(r=>r.after.section)).size>1)
   throw Error('Elige un solo perfil para exportar.');
  const {section,material,gamma}=profileSelection(prepared);
  const ref=prepared.createdMaterials.length||prepared.createdSections.length?barProvenance().reference:
   section.provenance?.reference||material.provenance?.reference||'Proyecto '+model.project.name;
  const card=BP.profileCard(section,material,gamma,ref);
  BP.readCard(model,card);
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(card,null,2)],{type:'application/json'}));
  a.download='Perfil-'+section.id.replace(/[^a-z0-9_-]/gi,'_')+'.json';
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 }catch(e){$('#barEditError').textContent=e.message}
};
$('#loadProfileCard').onclick=()=>$('#profileFile').click();
$('#profileFile').onchange=async event=>{
 const file=event.target.files[0],state=barEditState;
 event.target.value='';
 if(!file)return;
 try{
  if(file.size>65536)throw Error('La ficha supera 64 KiB.');
  const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
  if(!state||state!==barEditState||!barDialog.open)return;
  const card=BP.readCard(model,data),s=card.section,m=card.material;
  $('#barSectionMode').value='new';$('#barMaterialMode').value='new';
  $('#barMaterialPreset').value='';
  populateBarDraft(s);materialFields(m);
  $('#barNewSectionId').value=s.id;$('#barNewSectionName').value=s.name;
  $('#barNewMaterialId').value=m.id;$('#barNewMaterialName').value=m.name;
  $('#barReference').value=card.reference;
  updateBarPreview();
 }catch(e){if(state===barEditState)$('#barEditError').textContent=e.message}
};
$('#barEditForm').onsubmit=event=>{event.preventDefault();updateBarPreview();if(!barEditState.prepared||!barEditState.prepared.changedBars&&!barEditState.prepared.createdSections.length&&!barEditState.prepared.createdMaterials.length)return;const {ids,prepared}=barEditState;if(applyChange(barEditState.library?'Definición añadida a geometría':'Propiedades de '+ids.length+' barras',m=>Object.assign(m,prepared.next))){barDialog.close();barEditState=null;}};
$('#closeBarEdit').onclick=$('#barCancel').onclick=()=>barDialog.close();barDialog.addEventListener('close',()=>{barEditState=null;canvas.focus({preventScroll:true});});
$('#elementMenuEdit').onclick=editGeometrySelection;$('#elementMenuSameProfile').onclick=()=>{hideElementMenu(false);if(model.floorSystem?.panels.some(p=>p.id===selected))rotateSelectedSlab();else selectSameProfile();};
renderBarSelection();renderProperties();
