'use strict';

const steelReviewStates={
 all:{label:'Todas'},
 fail:{label:'No pasa',color:'#bc3445'},
 review:{label:'Por revisar',color:'#a9610d'},
 pass:{label:'Pasa controles evaluados',color:'#16805c'},
 missing:{label:'Sin resultado',color:'#8b98ae'}
};
let steelReview=null;

function steelBarOutcome(row){
 if(!row)return 'missing';
 const ratios=[row.interaction,row.shearMajor,row.shearMinor];
 if(ratios.some(value=>Number.isFinite(value)&&value>1)||
    /not seismically compact|^\s*Lb\/ry\s*>/i.test(row.status||''))return 'fail';
 if(!ratios.every(value=>Number.isFinite(value)&&value>=0))return 'missing';
 if(!row.status||row.status!=='No Message')return 'review';
 return 'pass';
}

function steelBarReasons(row){
 const reasons=[];
 if(row.interaction>1){
  reasons.push(row.axialAtInteraction>1
   ?'La demanda axial supera la resistencia disponible en la combinación gobernante.'
   :'La interacción de fuerza axial y flexión supera el límite de 1.');
 }
 if(row.interactionFromNativeTable>1)reasons.push('La interacción axial–flexión de la tabla nativa también supera 1.');
 if(row.shearMajor>1)reasons.push('El cortante en el eje mayor supera su resistencia.');
 if(row.shearMinor>1)reasons.push('El cortante en el eje menor supera su resistencia.');
 if(/not seismically compact/i.test(row.status))reasons.push('La sección no cumple la compactación sísmica para miembros de alta ductilidad.');
 else if(/^\s*Lb\/ry\s*>/i.test(row.status))reasons.push('La longitud sin arriostrar excede el límite de esbeltez lateral.');
 else if(row.status&&row.status!=='No Message')reasons.push(row.status);
 if(!reasons.length&&steelBarOutcome(row)==='pass')reasons.push('La interacción axial–flexión y ambos controles de cortante quedan dentro de su capacidad. ETABS no reporta avisos para esta barra.');
 return reasons;
}

function activeSteelReview(){
 return document.body.dataset.workspaceStage==='review'&&steelReview?.enabled&&steelReview.input===model?steelReview:null;
}

function steelReviewStyle(review,id){
 const row=review.rows.get(id),outcome=steelBarOutcome(row);
 const matches=(review.filter==='all'||review.filter===outcome)&&(!review.story||review.story===row?.story);
 return {color:steelReviewStates[outcome].color,matches};
}

function updateSteelReview(){
 const current=steelReview?.input===model?steelReview:null,active=activeSteelReview();
 const toggle=$('#toggleSteelReview'),tools=$('#steelReviewTools'),details=$('#steelReviewDetail');
 toggle.hidden=!current;
 toggle.setAttribute('aria-pressed',String(Boolean(current?.enabled)));
 $('#statResultsState').hidden=Boolean(current);
 $('#statSteelState').hidden=!current;
 $('#statSteelState').textContent=current?`${current.rows.size} barras comprobadas`:'';
 tools.hidden=!active;
 $('#materialLegend').hidden=Boolean(active);
 details.hidden=true;
 if(!active)return;

 const counts={all:0,fail:0,review:0,pass:0,missing:0};
 for(const element of model.elements){
  const row=current.rows.get(element.id);
  if(current.story&&row?.story!==current.story)continue;
  counts.all++;
  counts[steelBarOutcome(row)]++;
 }
 for(const button of tools.querySelectorAll('[data-steel-state]')){
  const key=button.dataset.steelState;
  button.querySelector('span').textContent=steelReviewStates[key].label+' '+counts[key];
  button.setAttribute('aria-pressed',String(key===current.filter));
 }
 const wind=$('#toggleReviewWind');
 wind.hidden=!current.windPanels?.length;
 wind.setAttribute('aria-pressed',String(current.showWind===true));
 $('#steelReviewScope').textContent=current.scope==='galpon_direct_wind'?'Galpón · Acero LRFD · Análisis directo con gravedad y viento':current.scope==='galpon_first_order_wind'?'Galpón · Acero LRFD · Gravedad y viento · Primer orden':current.stability&&current.vertical?'NEC · Acero · Análisis directo con sismo horizontal y vertical'
  :current.stability?'NEC · Acero · Estabilidad con gravedad'
  :current.vertical?'NEC · Acero · Sismo horizontal y vertical':'NEC · Acero · Gravedad';
 const row=current.rows.get(selected);
 if(!row)return;
 details.hidden=false;
 const state=steelBarOutcome(row);
 const summary=$('#steelReviewMember');
 summary.textContent=`${row.story} · ${row.label} · ${row.section}`;
 $('#steelReviewOutcome').textContent=steelReviewStates[state].label;
 $('#steelReviewOutcome').dataset.steelState=state;
 const number=value=>Number.isFinite(value)&&value>=0?value.toLocaleString('es-EC',{maximumFractionDigits:3}):'—';
 $('#steelReviewRatios').textContent=`P–M ${number(row.interactionFromNativeTable??row.interaction)}${Number.isFinite(row.interactionFromNativeTable)?' (tabla ETABS)':''} · Corte mayor ${number(row.shearMajor)} · Corte menor ${number(row.shearMinor)}`;
 const caseId=row.combination?.replace(/\([CT]\)$/,'');
 const formula=current.formulas?.get(caseId);
 const axialState=caseId===row.combination?'':row.combination?.endsWith('(C)')?' · Compresión':' · Tracción';
 $('#steelReviewCase').textContent=row.combination?`Gobierna P–M · ${formula?formula+axialState:row.combination}`:'';
 const note=$('#steelReviewNote');
 note.textContent=steelBarReasons(row).join(' ');
 note.title=row.status==='No Message'?'':row.status||'';
 const d=row.stability;
 $('#steelReviewStability').textContent=d?`Pr/Py ${number(d.AlphaPrOPy)} · Pr/Pe ${number(d.AlphaPrOPe)} · τb ${number(d.Taub)} · EA y EI ×${number(d.EAFactor)}`:'';
}

function loadSteelReview(input,report,mode){
 const rows=new Map(report.bars.map(row=>[row.id,row]));
 steelReview={input,rows,mode,scope:report.scope,windPanels:report.windPanels,showWind:false,stability:Boolean(report.stability),vertical:Boolean(report.seismic?.vertical),filter:'all',story:'',enabled:false};
 if(report.scope==='galpon_direct_wind')steelReview.formulas=new Map(report.combinations.map(c=>[c.name,c.formula]));
 const stories=[...new Set(report.bars.map(row=>row.story))];
 $('#steelReviewStory').replaceChildren(new Option('Todos los pisos',''),...stories.map(story=>new Option(story,story)));
 updateSteelReview();
}

function showSteelReview(){
 if(steelReview?.input!==model)return;
 steelReview.enabled=true;
 setWorkspaceStage('review');
 if($('#viewerDeformed').getAttribute('aria-pressed')==='true')$('#viewerDeformed').click();
 barSelectionMode=false;
 if(typeof renderBarSelection==='function')renderBarSelection();
 updateSteelReview();
 draw();
}

function renderSteelEnvelope(row){
 const format=value=>value.toLocaleString('es-EC',{maximumFractionDigits:3});
 const table=document.createElement('table'),head=table.createTHead().insertRow();
 for(const label of ['Esfuerzo','Mínimo','Combinación mínima','Estación (m)','Máximo','Combinación máxima','Estación (m)']){
  const th=document.createElement('th');th.scope='col';th.textContent=label;head.append(th);
 }
 const body=table.createTBody();
 for(const key of ['P','V2','V3','T','M2','M3']){
  const {min,max}=row.envelope[key],line=body.insertRow(),units=['P','V2','V3'].includes(key)?'kN':'kN·m';
  for(const value of [key+' ('+units+')',format(min.value),min.case,format(min.station),format(max.value),max.case,format(max.station)])line.insertCell().textContent=value;
 }
 return table;
}

function steelSectionMeasures(section){
 const {depth:h,width:b}=section;
 if(section.shape==='I'){
  const {webThickness:tw,flangeThickness:tf}=section,web=h-2*tf;
  return {area:2*b*tf+web*tw,iMajor:(b*h**3-(b-tw)*web**3)/12,
   iMinor:(2*tf*b**3+web*tw**3)/12,tMajor:tw*web,tMinor:2*b*tf,slender:[b/(2*tf),web/tw]};
 }
 if(section.shape==='RHS'){
  const t=section.thickness,innerH=h-2*t,innerB=b-2*t;
  return {area:b*h-innerB*innerH,iMajor:(b*h**3-innerB*innerH**3)/12,
   iMinor:(h*b**3-innerH*innerB**3)/12,tMajor:2*t*innerH,tMinor:2*t*innerB,slender:[b/t,h/t]};
 }
 return null;
}

function steelReviewRemedy(row){
 const status=row.status||'';
 if(/not seismically compact/i.test(status))return {kind:'compact',text:'Busca menores relaciones ancho/espesor de ala y alma o de las paredes del tubo. Aumentar solo el peralte o el ancho puede empeorar la compactación.'};
 if(/^\s*Lb\/ry\s*>/i.test(status))return {kind:'bracing',text:'Primero revisa la longitud sin arriostrar y el detalle de arriostramiento. Una sección con mayor radio de giro menor también puede reducir Lb/ry.'};
 if(row.interaction>1)return {kind:'interaction',text:'Revisa una sección con mayor área e inercias, conservando material, orientación y familia. Comprueba de nuevo el pandeo y la interacción axial–flexión.'};
 if(row.shearMajor>1||row.shearMinor>1)return {kind:'shear',text:'Busca mayor área resistente al cortante en el eje que gobierna. Recalcula la interacción axial–flexión con la sección nueva.'};
 if(steelBarOutcome(row)!=='pass')return {kind:null,text:'Revisa la observación de ETABS y las hipótesis de la barra antes de modificarla.'};
 return {kind:null,text:''};
}

function proposeCompatibleSteelSection(sections,current,row){
 const remedy=steelReviewRemedy(row).kind,base=current&&steelSectionMeasures(current);
 if(!base||!remedy)return null;
 const square=section=>Math.abs(section.depth-section.width)<1e-6;
 const radius=m=>Math.sqrt(m.iMinor/m.area);
 return sections.filter(s=>s.id!==current.id&&s.shape===current.shape&&s.material===current.material&&
  (s.shape!=='RHS'||square(s)===square(current))).map(section=>({section,m:steelSectionMeasures(section)}))
  .filter(({m})=>{
   if(m.area<base.area||m.iMajor<base.iMajor||m.iMinor<base.iMinor)return false;
   if(remedy==='compact')return m.slender.every((value,i)=>value<=base.slender[i])&&m.slender.some((value,i)=>value<base.slender[i]);
   if(m.slender.some((value,i)=>value>base.slender[i]))return false;
   if(remedy==='bracing')return radius(m)>radius(base);
   if(remedy==='shear')return (row.shearMajor<=1||m.tMajor>base.tMajor)&&(row.shearMinor<=1||m.tMinor>base.tMinor);
   return m.area>base.area&&Math.min(m.iMajor,m.iMinor)/m.area>=Math.min(base.iMajor,base.iMinor)/base.area;
  }).sort((a,b)=>a.m.area-b.m.area||a.section.id.localeCompare(b.section.id))[0]?.section??null;
}

function describeSteelCandidate(current,candidate,kind){
 const before=steelSectionMeasures(current),after=steelSectionMeasures(candidate);
 const format=(value,digits=1)=>value.toLocaleString('es-EC',{maximumFractionDigits:digits});
 const size=section=>`${format(section.depth*1000)} × ${format(section.width*1000)} mm`;
 const change=kind==='compact'
  ?`Relaciones de esbeltez geométrica de ${before.slender.map(v=>format(v)).join(' / ')} a ${after.slender.map(v=>format(v)).join(' / ')}.`
  :kind==='bracing'? `Radio de giro menor de ${format(Math.sqrt(before.iMinor/before.area)*1000)} a ${format(Math.sqrt(after.iMinor/after.area)*1000)} mm.`
  :`Área de ${format(before.area*1e4)} a ${format(after.area*1e4)} cm².`;
 return `Candidato ${candidate.id} · ${size(current)} → ${size(candidate)}. ${change} ETABS debe comprobar el cambio con un nuevo análisis.`;
}

function renderSteelMemberChecks(row){
 const table=document.createElement('table'),head=table.createTHead().insertRow();
 for(const label of ['Comprobación','Demanda / capacidad','Límite','Combinación gobernante','Resultado']){
  const th=document.createElement('th');th.scope='col';th.textContent=label;head.append(th);
 }
 const body=table.createTBody();
 for(const [label,demand,combo] of [
  ['Axial y flexión (P–M)',row.interactionFromNativeTable??row.interaction,row.combination],
  ['Cortante mayor',row.shearMajor,row.shearMajorCombination],
  ['Cortante menor',row.shearMinor,row.shearMinorCombination]
 ]){
  const valid=Number.isFinite(demand)&&demand>=0,line=body.insertRow();
  const tableOnly=label==='Axial y flexión (P–M)'&&Number.isFinite(row.interactionFromNativeTable);
  const uncertain=valid&&demand===0&&/not seismically compact|^\s*Lb\/ry\s*>/i.test(row.status||'');
  for(const value of [label,valid?demand.toLocaleString('es-EC',{maximumFractionDigits:4}):'—','1,00',combo||'—',
   !valid||uncertain?'Sin comprobación concluyente':tableOnly?'Referencia de la tabla ETABS. Diseño bloqueado por detallado.':
    demand>1?'Demanda supera la capacidad':'Dentro del límite'])line.insertCell().textContent=value;
 }
 const note=document.createElement('p');
 note.textContent='ETABS entrega los cocientes de diseño con capacidad normalizada a 1. La envolvente de abajo muestra las demandas en kN y kN·m. Los extremos de esfuerzos pueden pertenecer a estaciones o combinaciones diferentes.';
 const contributions=document.createElement('p');
 const format=value=>Number.isFinite(value)&&value>=0?value.toLocaleString('es-EC',{maximumFractionDigits:4}):'—';
 contributions.textContent=`Desglose P–M de ETABS en la combinación que gobierna · axial ${format(row.axialAtInteraction)}, flexión mayor ${format(row.momentMajorAtInteraction)}, flexión menor ${format(row.momentMinorAtInteraction)}.`;
 if(Number.isFinite(row.interactionFromNativeTable)){
  contributions.textContent='ETABS bloqueó el diseño por detallado sísmico. Se muestra el cociente P–M de su tabla como referencia. La API no proporciona un desglose válido en este estado.';
 }
 const details=[table,contributions,note];
 if(row.stability){
  const d=row.stability,stability=document.createElement('p');
  stability.textContent=`Estabilidad del miembro · Pr/Py ${format(d.AlphaPrOPy)}, Pr/Pe ${format(d.AlphaPrOPe)}, τb ${format(d.Taub)}, EA ×${format(d.EAFactor)} y EI ×${format(d.EIFactor)}.`;
  details.splice(2,0,stability);
 }
 return details;
}

function openSteelMemberResults(){
 const review=activeSteelReview(),row=review?.rows.get(selected);
 if(!row)return false;
 const dialog=$('#steelMemberDialog');
 $('#steelMemberTitle').textContent=`${row.story} · ${row.label} · ${row.section}`;
 $('#steelMemberSummary').textContent=`${$('#steelReviewScope').textContent} · ${steelReviewStates[steelBarOutcome(row)].label}. ${$('#steelReviewRatios').textContent}. ${$('#steelReviewCase').textContent}`;
 $('#steelMemberReasons').textContent=steelBarReasons(row).join(' ');
 $('#steelMemberChecks').replaceChildren(...renderSteelMemberChecks(row));
 $('#steelMemberRecommendation').textContent=steelReviewRemedy(row).text;
 $('#steelMemberEnvelope').replaceChildren(renderSteelEnvelope(row));
 renderSteelWindLinks(review,row.id);
 $('#steelOptimizationStatus').textContent='';
 const propose=$('#proposeSteelSection'),apply=$('#applySteelSection');
 propose.hidden=steelBarOutcome(row)==='pass'||!review.mode;
 apply.hidden=true;
 propose.onclick=()=>{
  if(activeSteelReview()!==review||selected!==row.id||dynamicRunning)return;
  const member=model.elements.find(e=>e.id===row.id);
  const current=model.sections.find(s=>s.id===member?.section);
  const candidate=proposeCompatibleSteelSection(model.sections,current,row);
  apply.hidden=!candidate;
  $('#steelOptimizationStatus').textContent=candidate
   ?describeSteelCandidate(current,candidate,steelReviewRemedy(row).kind)
   :'El catálogo actual no contiene un candidato de la misma familia y material que mejore la comprobación que gobierna.';
  if(!candidate)return;
  apply.onclick=()=>{
   if(activeSteelReview()!==review||selected!==row.id||dynamicRunning)return;
   if(!applyChange('Cambiar sección de '+row.label,draft=>{draft.elements.find(e=>e.id===row.id).section=candidate.id}))return;
   dialog.close();
   openDynamicDialog(true);
   runSemirigidComparison(true,false,review.mode);
  };
 };
 if(!dialog.open)dialog.showModal();
 return true;
}

$('#closeSteelMember').onclick=()=>$('#steelMemberDialog').close();

$('#toggleSteelReview').onclick=()=>{
 if(activeSteelReview()){
  steelReview.enabled=false;
  updateSteelReview();
  draw();
 }else showSteelReview();
};
$('#steelReviewStates').onclick=event=>{
 const button=event.target.closest('[data-steel-state]');
 const current=activeSteelReview();
 if(!button||!current)return;
 current.filter=button.dataset.steelState;
 updateSteelReview();
 draw();
};
$('#steelReviewStory').onchange=event=>{
 const current=activeSteelReview();
 if(!current)return;
 current.story=event.target.value;
 updateSteelReview();
 draw();
};

function renderSteelWindLinks(review,bar){
 const items=(review.windPanels??[]).flatMap(panel=>{
  const q=panel.receivers?.find(r=>r.bar===bar)?.q??(panel.edgeA===bar||panel.edgeB===bar?panel.q:null);
  return q?[{panel,q}]:[];
 });
 const section=$('#steelMemberWind'),list=$('#steelMemberWindList');
 section.hidden=!items.length;
 list.replaceChildren();
 for(const {panel,q} of items){
  const item=document.createElement('li');
  const components=q.map((value,i)=>'XYZ'[i]+' '+value.toLocaleString('es-EC',{maximumFractionDigits:3}));
  item.textContent=panel.id+' · '+panel.pattern+' · '+components.join(' / ')+' kN/m sobre la barra.';
  list.append(item);
 }
}
$('#toggleReviewWind').onclick=()=>{
 const current=activeSteelReview();
 if(!current?.windPanels?.length)return;
 current.showWind=!current.showWind;
 updateSteelReview();draw();
};
