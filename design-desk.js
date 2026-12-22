'use strict';
// El espacio de trabajo conserva la navegación. Los formularios siguen siendo la fuente de las entradas.
globalThis.designDesk=(()=>{
 const desks={};
 const make=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node};
 for(const [id,selector] of [['idea','#ideaBaseDialog'],['safe','#safeDialog']]){
  const root=$(selector),find=q=>root.querySelector(q);
  const desk=desks[id]={id,root,find,body:find('.desk-body'),pick:find('.desk-pick'),items:[],positions:new Map()};
  for(const button of root.querySelectorAll('[data-go],[data-next]')){
   button.onclick=()=>go(id,button.dataset.go||button.dataset.next);
  }
  desk.pick.onchange=()=>choose(desk,desk.pick.value);
  find('.desk-switch').onclick=()=>switchDesk(desk);
 }
 const {idea,safe}=desks;
 const active=desk=>desk.items.find(x=>x.id===desk.pick.value);
 function unavailable(key){
  if(key==='reports'&&$('#ideaBaseBatchResults').hidden)
   return ['Genera el lote de placas para consultar los informes de cada columna.','export'];
  if(key==='proposal'&&$('#soilResults').hidden)
   return ['Activa el predimensionamiento, completa los parámetros y pulsa «Calcular zapatas».','soil'];
  if(key==='actions'&&$('#safeValues').hidden)
   return ['Crea y verifica el archivo FDB para ver los seis esfuerzos releídos por apoyo y combinación.','supports'];
  if(['service','strength','detail'].includes(key)){
   if($('#safeComparison').hidden)
    return ['Indica un límite de asiento, calcula las zapatas y ejecuta el análisis en SAFE desde el botón inferior.','soil'];
   if(key!=='service'&&$('#safeDesignResults').hidden)
    return [$('#safeLegacyNotice').textContent||'Activa el dimensionamiento de zapatas y pedestales y repite el análisis para consultar el armado.','soil'];
  }
 }
 function display(desk){
  const key=desk.key;
  if(!key)return;
  const reason=unavailable(key);
  for(const button of desk.root.querySelectorAll('[data-go]')){
   button.setAttribute('aria-pressed',String(button.dataset.go===key));
   button.classList.toggle('desk-pending',!!unavailable(button.dataset.go));
  }
  for(const section of desk.root.querySelectorAll('[data-page]'))section.hidden=!!reason||section.dataset.page!==key;
  const empty=desk.find('.desk-empty');
  empty.hidden=!reason;
  if(reason){
   empty.querySelector('h3').textContent=desk.find('[data-go="'+key+'"]').lastChild.textContent;
   empty.querySelector('p').textContent=reason[0];
   const button=empty.querySelector('button');
   button.textContent='Ir a '+desk.find('[data-go="'+reason[1]+'"]').lastChild.textContent;
   button.onclick=()=>go(desk.id,reason[1]);
  }
 }
 function go(id,key){
  const desk=desks[id];
  if(!desk.root.open)return;
  if(desk.key)desk.positions.set(desk.key,desk.body.scrollTop);
  desk.key=key;
  if(id==='idea'&&key==='catalog')$('#ideaCatalog').refresh();
  display(desk);
  desk.body.scrollTop=desk.positions.get(key)||0;
  desk.find('[data-go="'+key+'"]').scrollIntoView({block:'nearest',inline:'nearest'});
  highlight(desk);
 }
 function open(id){
  const desk=desks[id];
  desk.positions.clear();
  desk.key=null;
  desk.find('.desk-project').textContent=model.project.name+' · Rev. '+model.metadata.revision;
  if(id==='idea'){
   refreshColumns();
   ideaState($('#ideaBaseMember').value,idea.dirty,idea.busy);
   go(id,'assign');
  }else{
   const bar=model.elements.find(e=>e.id===selected&&e.type==='column');
   safe.preferred=bar?.start;
   if(safe.input!==model){safe.items=[];safe.pick.replaceChildren();safe.input=model}
   if(safe.items.length)setItems(safe,safe.items,safe.preferred);
   go(id,'supports');
  }
 }
 function setItems(desk,items,preferred){
  desk.items=items;
  desk.pick.replaceChildren(...items.map(item=>new Option(item.id,item.id)));
  desk.pick.disabled=!items.length;
  if(items.some(x=>x.id===preferred))desk.pick.value=preferred;
  const map=desk.find('.desk-map');
  map.replaceChildren();
  if(items.length){
   const xs=items.map(o=>o.x),ys=items.map(o=>o.y);
   const left=Math.min(...xs),bottom=Math.min(...ys);
   const width=Math.max(...xs)-left,height=Math.max(...ys)-bottom;
   const scale=78/Math.max(width,height,0.001);
   for(const item of items){
    const pin=make('button','');
    pin.type='button';
    pin.title=item.id;
    pin.setAttribute('aria-label','Seleccionar '+item.id);
    pin.style.left=(50+(item.x-left-width/2)*scale)+'%';
    pin.style.bottom=(50+(item.y-bottom-height/2)*scale)+'%';
    pin.onclick=()=>choose(desk,item.id);
    pin.dataset.point=item.id;
    map.append(pin);
   }
  }
  highlight(desk);
 }
 function highlight(desk){
  const item=active(desk);
  desk.find('.desk-location').textContent=item?'X '+item.x+' · Y '+item.y+' · Z '+item.z:'Sin selección';
  for(const pin of desk.root.querySelectorAll('[data-point]'))pin.setAttribute('aria-pressed',String(pin.dataset.point===item?.id));
  const info=desk.find('.desk-info');
  info.replaceChildren();
  const switcher=desk.find('.desk-switch');
  switcher.disabled=!item?.link||!!desk.busy||!!desk.dirty;
  switcher.title=desk.dirty?'Guarda los cambios antes de cambiar de espacio.':!item?.link?'No hay una correspondencia directa en el extremo I.':'';
  if(!item)return;
  const data=item.info();
  for(const [label,value] of data)info.append(make('small',label),make('strong',value));
  if(desk===safe){
   for(const tr of safe.root.querySelectorAll('tbody tr')){
    const index=tr.closest('#safeValues')?2:0;
    tr.classList.toggle('desk-hit',tr.cells[index]?.textContent===item.id);
   }
   if(!$('#safeComparison').hidden&&!$('#safeDesignResults').hidden){
    const select=$('#safeDetailSelect');
    const option=Array.from(select.options).find(o=>o.textContent===item.id);
    if(option&&option.value!==select.value){select.value=option.value;select.onchange()}
   }
  }else{
   for(const el of idea.root.querySelectorAll('[data-member]'))el.classList.toggle('desk-hit',el.dataset.member===item.id);
  }
 }
 function choose(desk,id){
  if(desk===idea){
   const field=$('#ideaBaseMember');
   if(field.disabled||field.value===id)return;
   field.value=id;
   field.onchange();
   desk.pick.value=field.value;
  }else{
   desk.pick.value=id;
   safe.preferred=id;
  }
  const column=desk===safe&&active(desk)?.link;
  if(column&&column!==selected)select(column);
  highlight(desk);
  if(desk.key==='detail'){desk.body.scrollTop=0;return}
  const match=desk.body.querySelector('[data-page]:not([hidden]) .desk-hit');
  match?.scrollIntoView({block:'nearest',inline:'nearest'});
 }
 function refreshColumns(){
  const nodes=new Map(model.nodes.map(n=>[n.id,n]));
  const columns=model.elements.filter(e=>e.type==='column');
  const assignments=new Map((model.basePlates||[]).map(a=>[a.member,a]));
  const rows=columns.map(e=>{
   const n=nodes.get(e.start),assignment=assignments.get(e.id);
   return {id:e.id,x:n.x,y:n.y,z:n.z,link:n.support!=='free'?n.id:null,info:()=>[
    ['Perfil',e.section],['Extremo I',e.start],['Placa',assignment?[assignment.family||'BP1',assignment.baseSeries].filter(Boolean).join(' '):'Sin asignar'],
    ['Pedestal guardado',assignment?[assignment.pedestalWidth,assignment.pedestalDepth,assignment.pedestalHeight].join(' × ')+' m':'—']
   ]};
  });
  setItems(idea,rows,$('#ideaBaseMember').value);
  const batch=$('#ideaBatchList');
  batch.replaceChildren();
  for(const {member} of model.basePlates||[]){
   const button=make('button',member+' · '+model.elements.find(e=>e.id===member)?.section);
   button.type='button';button.dataset.member=member;
   button.onclick=()=>choose(idea,member);
   batch.append(button);
  }
  idea.input=model;
  highlight(idea);
 }
 function ideaState(member,dirty,busy){
  idea.dirty=dirty;idea.busy=busy;
  if(!idea.root.open)return;
  if(idea.input!==model){
   refreshColumns();
   idea.find('.desk-project').textContent=model.project.name+' · Rev. '+model.metadata.revision;
  }
  idea.pick.value=member;
  idea.pick.disabled=busy||!idea.items.length;
  $('#ideaProgress').textContent=dirty?'Cambios sin aplicar · vuelve a Placas y pedestales':busy?'Procesando…':
   (model.basePlates?.length||0)+' de '+idea.items.length+' columnas con placa';
  display(idea);
  highlight(idea);
 }
 function supports(rows){
  const starts=new Map(model.elements.filter(e=>e.type==='column').map(e=>[e.id,e.start]));
  const items=rows.map(r=>({
   id:r.base,x:r.x,y:r.y,z:r.z,
   link:r.columns.find(id=>starts.get(id)===r.base),
   info:()=>[['Columnas',r.columns.join(', ')||'—'],['Placa',r.detail?(r.detail.family||'BP1'):'Sin asignar'],
    ['Zapata',!$('#soilResults').hidden&&r.footing?[r.footing.side,r.footing.side,r.footing.thickness].join(' × ')+' m':'Sin propuesta']]
  }));
  setItems(safe,items,safe.preferred);
  for(const [i,tr] of Array.from($('#safeSupports').tBodies[0].rows).entries()){
   const button=make('button',items[i].id);
   button.type='button';button.onclick=()=>choose(safe,items[i].id);
   tr.cells[0].replaceChildren(button);
  }
 }
 function switchDesk(desk){
  const id=active(desk)?.link;
  if(!id||desk.busy||desk.dirty)return;
  desk.root.close();
  if(desk===idea){
   $('#safeReview').click();
   safe.preferred=id;
   if(safe.items.some(r=>r.id===id))choose(safe,id);
  }else{
   $('#ideaBaseReview').click();
   choose(idea,id);
  }
 }
 $('#safeClose').onclick=()=>safe.root.close();


 const watcher=new MutationObserver(()=>{
  if(safe.root.open){display(safe);highlight(safe)}
 });
 for(const id of ['soilResults','safeValues','safeComparison','safeDesignResults']){
  watcher.observe($('#'+id),{attributes:true,attributeFilter:['hidden']});
 }
 function completed(result){
  supports(result.supports);
  go('safe',result.analysis?'service':'actions');
 }
 return {open,go,ideaState,supports,completed};
})();
