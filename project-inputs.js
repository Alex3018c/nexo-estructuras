'use strict';
// Se conservan valores de trabajo, nunca archivos externos, autorizaciones ni resultados.
(()=>{
 const groups=new Map(),defaults=new Map();
 const fields=selector=>Array.from(document.querySelectorAll(selector));
 const prop=el=>el.type==='checkbox'?'checked':'value';
 const key=el=>el.dataset.line||el.name||el.id;
 function register(name,controls){
  groups.set(name,controls);
  for(const el of controls){
   defaults.set(el,el[prop(el)]);
   const save=()=>capture(name);
   el.addEventListener('input',save);
   el.addEventListener('change',save);
  }
 }
 function changed(){
  dirty=session.dirty;
  $('#projectName').textContent=model.project.name+(dirty?' · Sin guardar':'');
  $('#workspaceRevision').textContent='Revisión '+model.metadata.revision+(dirty?' · Sin guardar':'');
  storeRecovery();
 }
 function capture(name){
  const values={};
  for(const el of groups.get(name)){
   if(el.id==='viewerScale'&&!elementView.manualScale)continue;
   values[key(el)]=el[prop(el)];
  }
  if(JSON.stringify(values)===JSON.stringify(session.inputs[name]))return;
  session.inputs[name]=values;
  changed();
 }
 function fill(name){
  const values=session.inputs[name]||{};
  for(const el of groups.get(name)){
   const v=values[key(el)],p=prop(el);
   if(!Object.hasOwn(values,key(el))||typeof v!==typeof el[p])continue;
   if(el.tagName==='SELECT'&&![...el.options].some(o=>o.value===v))continue;
   el[p]=v;
  }
 }
 function serviceKey(){
  return JSON.stringify(['service',$('#serviceReviewKind').value,$('#serviceReviewItem').value,$('#serviceReviewAxis').value]);
 }
 function service(save=false){
  const k=serviceKey(),v=$('#serviceReviewLimitValue'),s=$('#serviceReviewLimitSource');
  if(save){
   session.inputs[k]={limit:v.value,source:s.value};changed();
  }else{
   v.value=session.inputs[k]?.limit??'';s.value=session.inputs[k]?.source??'';
  }
 }
 register('safe',fields('#safeSoil input[id],#safeSoil select[id]'));
 register('steel',fields('#sizeForm input:not([type=file]):not(#sizeWarp),#sizeForm textarea,#sizeForm select'));
 register('slabDesign',fields('#slabDesign input:not(#solidExternal)'));
 register('flexure',fields('#rcFlex [name]:not([type=file])'));
 register('weld',fields('#weldLine [data-line]'));
 const speed=()=>{$('#speedField').hidden=$('#modalSpeed').value!=='manual'};
 $('#modalSpeed').addEventListener('change',speed);
 for(const id of ['modalAmplitude','modalPhase']){
  const range=$('#'+id),number=$('#'+id+'Value');
  number.addEventListener('input',()=>{
   if(number.value!==''&&number.validity.valid){range.value=number.value;range.dispatchEvent(new Event('input'))}
  });
  range.addEventListener('input',()=>{number.value=range.value;capture('display')});
 }
 register('display',fields('#geometryStep,#viewerScale,#elementOrientation,#elementChartStyle,#modalAmplitude,#modalProjection,#modalOriginal,#modalPhaseValue,#modalSpeed,#modalCustomSpeed'));
 for(const id of ['serviceReviewLimitValue','serviceReviewLimitSource'])$('#'+id).addEventListener('input',()=>service(true));
 $('#viewerAutoScale').addEventListener('click',()=>capture('display'));
 $('#elementScale').addEventListener('input',()=>capture('display'));
 for(const id of ['soilExample','soilReset'])$('#'+id).addEventListener('click',()=>capture('safe'));
 $('#rcFlex button[type=reset]').addEventListener('click',()=>queueMicrotask(()=>capture('flexure')));
 function restore(){
  for(const controls of groups.values())for(const el of controls)el[prop(el)]=defaults.get(el);
  for(const name of groups.keys())fill(name);
  for(const id of ['sizeCards','sizeWarp']){const el=$('#'+id);if(el.type==='file')el.value='';else el.checked=false}
  $('#rcFlex').elements.contrast.value='';
  elementView.manualScale=!!session.inputs.display?.viewerScale&&$('#viewerScale').valueAsNumber>=1&&$('#viewerScale').valueAsNumber<=1e6;
  $('#elementScale').value=$('#viewerScale').value;
  elementView.orientation=$('#elementOrientation').value;
  elementView.chartStyle=$('#elementChartStyle').value;
  speed();
  $('#modalAmplitudeValue').value=$('#modalAmplitude').value;
  $('#modalPhase').value=$('#modalPhaseValue').value;
  toggleDesign();
  $('#soilFields').hidden=!$('#sizeFootings').checked;
 }
 function verticalLimit(el){
  const generation=session.generation;
  el.value=session.inputs.vertical?.mm??'';
  el.addEventListener('input',()=>{
   if(generation!==session.generation)return;
   session.inputs.vertical={mm:el.value};changed();
  });
 }
 globalThis.projectInputs={restore,fill,capture,service,verticalLimit};
})();
