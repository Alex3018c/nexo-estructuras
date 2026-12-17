'use strict';
globalThis.foundationViewer=(()=>{
 const picker=$('#foundationBase'),toggle=$('#foundationToggle'),isolate=$('#foundationSolo');
 const tools=$('#foundationTools'),steel=$('#foundationSteel'),solid=$('#foundationConcrete'),plate=$('#foundationPlate');
 const layer=$('#foundationLayer'),legend=$('#foundationLegend');
 let input,items=[],stage='',active='',enabled=false,solo=false,request=0,previousSelection;
 function assigned(){
  const nodes=nodesMap(),rows=[];
  for(const a of model.basePlates||[]){
   const column=model.elements.find(e=>e.id===a.member),n=nodes.get(column?.start);
   if(n)rows.push({base:n.id,x:n.x,y:n.y,z:n.z,columns:[column.id],detail:{member:column.id,family:a.family,
    pedestal:{width:a.pedestalWidth,depth:a.pedestalDepth,height:a.pedestalHeight}}});
  }
  return rows;
 }
 function update(rows,layout,origin){
  input=model;stage=origin;
  const byBase=new Map((layout||[]).map(d=>[d.base,d]));
  items=rows.map(s=>NexoFoundations.build(s,byBase.get(s.base))).filter(Boolean);
  active=items.find(i=>i.member===selected)?.base||items.find(i=>i.base===active)?.base||items[0]?.base;
  previousSelection=selected;
  picker.replaceChildren(...items.map(i=>new Option(i.base+(i.member?' · '+i.member:''),i.base)));
  picker.disabled=!items.length;
  if(!items.length)solo=false;
  if(enabled)draw();
 }
 function invalidate(){
  request++;
  active='';
  update(assigned(),[],'Asignación · Placa pendiente de cálculo');
 }
 function receive(data,analysis){
  request++;
  const hasFooting=data.supports.some(s=>s.footing);
  update(data.supports,analysis?data.design:data.layout,analysis&&data.analysis?'Nexo con resultados SAFE':hasFooting?'Predimensionamiento · sin verificar en SAFE':'Placa preliminar');
 }
 function show(value){
  enabled=value;
  toggle.setAttribute('aria-pressed',String(value));
  tools.hidden=!value;
  document.body.classList.toggle('foundation-mode',value);
  if(!value){solo=false;request++}
  resetViewerCamera();draw();
 }
 function current(){
  if(input!==model){
   request++;solo=false;active='';layer.value='all';
   const wasEnabled=enabled;
   enabled=false;
   update(assigned(),[],'Asignación · Placa pendiente de cálculo');
   enabled=wasEnabled;
  }
  if(!enabled)return null;
  if(selected!==previousSelection){
   const match=items.find(i=>i.member===selected);
   if(match)active=match.base;
   else solo=false;
   previousSelection=selected;
  }
  const item=items.find(i=>i.base===active);
  const pickMode=(typeof geometryPick!=='undefined'&&geometryPick)||(typeof windPick!=='undefined'&&windPick);
  const overlay=typeof elementView!=='undefined'&&elementView.deformed;
  if(pickMode||overlay||level!==null)solo=false;
  isolate.disabled=!item||!!pickMode||overlay||level!==null;
  isolate.setAttribute('aria-pressed',String(solo));
  isolate.textContent=solo?'Ver conjunto':'Aislar apoyo';
  if(item&&picker.value!==active)picker.value=active;
  const visible=overlay||pickMode?[]:items.filter(i=>level===null||Math.abs(i.z-level)<1e-5);
  steel.disabled=!visible.some(i=>i.mesh);
  plate.disabled=!visible.some(i=>i.b);
  layer.disabled=steel.disabled||!steel.checked;
  legend.hidden=layer.disabled&&(!plate.checked||plate.disabled);
  const mode=layer.value;
  const names=legend.children;
  names[0].hidden=names[1].hidden=layer.disabled||mode==='cage';
  names[2].hidden=layer.disabled||mode==='top'||mode==='bottom';
  names[3].hidden=names[2].hidden||!visible.some(i=>i.bars.some(r=>r.kind==='tie'));
  names[4].hidden=!plate.checked||plate.disabled;
  const info=[stage];
  if(item){
   const {p,b,f}=item;
   if(b)info.push((item.family||'BP1')+' '+[b.depth,b.width,b.thickness].map(n=>Math.round(n*1000)).join(' × ')+' mm');
   info.push((item.auxiliary?'Auxiliar ':'Pedestal ')+[p.depth,p.width,p.height].join(' × ')+' m');
   if(f)info.push('Zapata '+f.side+' × '+f.side+' × '+f.thickness+' m');
   if(!layer.disabled&&mode!=='all'){
    const subset=item.bars.filter(r=>mode==='cage'?r.kind==='vertical':r.face===mode);
    if(subset.length)info.push(subset.length+(mode==='cage'?' verticales':' barras')+' Ø'+Math.round(subset[0].diameter*1000));
   }
   if(item.partial)info.push('Sin distribución de estribos');
   if(f&&!item.mesh)info.push('Sin armado disponible');
   if(item.review)info.push('Revisión pendiente');
  }
  let note=info.join(' · ');
  if(!items.length)note='Abre SAFE y calcula las zapatas para visualizar la cimentación.';
  else if(!visible.length)note=overlay?'Cimentaciones ocultas en la deformada.':pickMode?'Cimentaciones ocultas durante la captura.':'Sin apoyos visibles en esta cota.';
  else if(!visible.includes(item))note='Selecciona un apoyo de la cota visible.';
  else if(!solid.checked&&(plate.disabled||!plate.checked)&&layer.disabled)note='Activa una capa para visualizar el apoyo.';
  const output=$('#foundationNote');
  if(output.textContent!==note)output.textContent=note;
  return {items:solo?[item]:visible,solo,active,layer:mode,steel:steel.checked,solid:solid.checked,plate:plate.checked};
 }
 function render(state,projection){
  NexoFoundations.paint(state.items,{...projection,...state,yaw,tilt,view,ctx});
 }
 async function loadPlates(){
  if(!enabled||items.some(i=>i.b||i.f)||!model.basePlates?.length)return;
  const token=++request,snapshot=model;
  try{
   const result=await requestEtabs('/api/safe/preview',{model:snapshot});
   if(token===request&&snapshot===model)receive(result,false);
  }catch(error){if(token===request&&snapshot===model)toast(error.message)}
 };
 toggle.onclick=()=>{show(!enabled);return loadPlates()};
 picker.onchange=()=>{
  active=picker.value;
  const item=items.find(i=>i.base===active);
  if(item?.member)select(item.member);
  else draw();
 };
 for(const el of [steel,plate,solid,layer])el.onchange=()=>draw();
 isolate.onclick=()=>{solo=!solo;resetViewerCamera();draw()};
 $('#foundationSafe').onclick=()=>$('#safeReview').click();
 function open3d(){
  solo=false;
  layer.value='all';solid.checked=true;plate.checked=true;steel.checked=true;
  level=null;$('#levelFilter').value='all';
  if(typeof elementView!=='undefined'&&elementView.deformed)$('#viewerDeformed').click();
  $('#views [data-view="3d"]').click();
  show(true);
 }
 $('#safeView3d').onclick=()=>{
  $('#safeDialog').close();
  open3d();
 };
 $('#ideaView3d').onclick=()=>{
  $('#ideaBaseDialog').close();
  open3d();
  return loadPlates();
 };
 return {current,render,receive,invalidate};
})();
