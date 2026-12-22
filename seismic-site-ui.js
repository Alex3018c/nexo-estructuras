'use strict';
(()=>{
 const form=$('#siteForm'),dlg=$('#siteDialog'),S=NexoSpectrum;
 const field=name=>$('#site'+name),province=field('Province'),town=field('Town'),zone=field('Zone'),z=field('Z');
 const lookup=()=>S.locations.find(row=>row[0]===province.value);
 const option=(label,value)=>new Option(label,value);
 province.add(option('Seleccionar',''));
 for(const [name] of S.locations)province.add(option(name,name));
 zone.add(option('Seleccionar',''));
 S.zoneValues.forEach((v,i)=>zone.add(option(['I','II','III','IV','V','VI'][i]+' · '+(i===5?'≥ ':'')+v.toFixed(2),String(i+1))));
 function towns(){
  town.replaceChildren(option('Seleccionar',''));
  for(const name of Object.keys(lookup()?.[2]||{}).sort((a,b)=>a.localeCompare(b,'es')))town.add(option(name,name));
  town.add(option('Otra ubicación · ingreso manual','manual'));
 }
 function readChecks(){
  if(field('Mechanics').checked){
   const floorMechanics=field('Bars').value.trim().split(/\r?\n/).map(line=>{
    const cells=line.trim().split(/\s+/);
    if(cells.length!==6)throw Error('Completa los cinco datos del armado después del ID de sección.');
    const [bar,tie,spacing,cover,fy]=cells.slice(1).map(x=>Number(x.replace(',','.')));
    return {section:cells[0],bar,tie,spacing,cover,fy};
   });
   const sections=new Set(model.elements.filter(e=>e.type==='column').map(e=>e.section));
   if(floorMechanics.length!==sections.size||floorMechanics.some(b=>!sections.has(b.section)))
    throw Error('Revisa el armado de las secciones '+[...sections].join(', '));
   return {floorMechanics};
  }
  const rows=field('Checks').value.trim();
  if(!rows)return {};
  const floorChecks=rows.split(/\r?\n/).map(line=>{
   const cells=line.trim().split(/\s+/);
   if(cells.length!==4)throw Error('Escribe el ID y tres valores o guiones por nivel.');
   return {id:cells[0],values:cells.slice(1).map(v=>v==='-'?null:Number(v.replace(',','.')))};
  });
  if(floorChecks.some(x=>!model.floorSystem?.diaphragms?.some(d=>d.id===x.id)))throw Error('Verifica los identificadores de diafragma.');
  return {floorChecks};
 }
 const overrides=['livePercent','timeX','timeY','driftPct'];
 const inputFor=k=>field(k[0].toUpperCase()+k.slice(1));
 function read(){
  const manual=town.value==='manual';
  const automatic=field('Run').checked&&!!field('AutoRegularity').value;
  const structure=field('HasStructure').checked?{system:field('System').value.trim(),r:field('R').valueAsNumber,
   ...(automatic?{regularity:'regular',phiP:1,phiE:1}:{regularity:field('Regular').value,
    phiP:field('PhiP').valueAsNumber,phiE:field('PhiE').valueAsNumber})}:null;
  return {...model.project.site,city:manual?field('Manual').value.trim():town.value,soilProfile:field('Profile').value,
   seismic:{edition:'NEC-SE-DS 2015',province:province.value,method:manual?'manual':'table',zone:Number(zone.value),z:z.valueAsNumber,
    category:field('Category').value,...(field('OwnI').value?{manualImportance:field('OwnI').valueAsNumber}:{}),reference:field('Reference').value.trim(),...(structure?{structure}:{}),...(field('Run').checked?{analysis:{occupancy:field('Use').value,...Object.fromEntries(overrides.filter(k=>inputFor(k).value!=='').map(k=>[k,inputFor(k).valueAsNumber])),modes:field('Modes').valueAsNumber,
      ...(field('AutoRegularity').value?{autoRegularity:field('AutoRegularity').value,...readChecks()}:{}),
      ...(field('DriftMaterial').value?{driftMaterial:field('DriftMaterial').value}:{}),
      ...(field('PeriodX').value||field('PeriodY').value?{periodSystems:[field('PeriodX').value,field('PeriodY').value]}:{})}}:{})}};
 }
 function refresh(event){
  const target=event?.target;
  if(target===province)towns();
  if(target===town||target===province){
   zone.value=lookup()?.[2][town.value]??'';
   field('Profile').value='';field('Reference').value='';field('Manual').value='';
  }
  if(target===zone||target===town||target===province)z.value=S.zoneValues[Number(zone.value)-1]??'';
  const manual=town.value==='manual';
  field('ManualField').hidden=!manual;zone.disabled=!manual;z.readOnly=!manual||zone.value!=='6';
  for(const id of ['Regular','PhiP','PhiE']){
   field(id).disabled=field('Run').checked&&!!field('AutoRegularity').value;
   field(id).closest?.('label')?.toggleAttribute('hidden',field(id).disabled);
  }
  field('MechanicsRow').hidden=!field('AutoRegularity').value;
  field('BarsRow').hidden=!field('Mechanics').checked;
  field('ChecksRow').hidden=!field('AutoRegularity').value||field('Mechanics').checked;
  field('Analysis').disabled=field('Analysis').hidden=!field('Run').checked;
  field('Structure').disabled=field('Structure').hidden=!field('HasStructure').checked;
  for(const id of ['PhiP','PhiE']){
   field(id).readOnly=field('Regular').value==='regular';
   if(field(id).readOnly)field(id).value=1;
  }
  const out=field('Preview');
  try{
   const site=read(),p=S.siteParameters(site);
   const region={coast:'Costa',sierra:'Sierra, Esmeraldas y Galápagos',east:'Oriente'}[p.region];
   const config=site.seismic.analysis,st=site.seismic.structure;
   if(config&&(!model.floorSystem||model.project.dynamicSetup?.spectrum.family==='international'))throw Error('Se requieren losas con diafragmas y una configuración NEC, sin curva manual.');
   const patterns=model.loadSetup?.patterns||[];
   const fraction=(config?.livePercent??(config?.occupancy==='storage'?25:0))/100;
   const terms=config?patterns.filter(a=>a.category==='dead'||fraction>0&&a.category==='live').map(a=>(a.category==='dead'?'1':fraction)+' × '+a.id):[];
   out.textContent=(site.seismic.manualImportance!==undefined||overrides.some(k=>config?.[k]!==undefined)?'Ensayo con valores manuales. Verifica su justificación.\n':'')+region+' · η '+p.eta+' · Z '+p.z+' · I '+p.importance+'\n'+
    (p.requiresStudy?'Suelo F. Se requiere estudio especial y espectro de sitio.':'Fa '+p.fa+' · Fd '+p.fd+' · Fs '+p.fs+' · T₀ '+p.t0.toFixed(3)+' s · Tc '+p.tc.toFixed(3)+' s · TL '+p.tl.toFixed(3)+' s · r '+p.r)+
    (config?'\nMasa por cargas · '+(terms.join(' + ')||'Faltan patrones')+' · Escala inicial X/Y '+(9.80665*p.importance/(st.r*st.phiP*st.phiE)).toFixed(5)+' m/s². Tras asignar, abre Transferencia y análisis estático.':'')+
    (config?.autoRegularity?'\nSe parte de ΦP = ΦE = 1. Se recalculan con derivas nodales, geometría, masas y rigideces de ETABS.':config?.periodSystems?'\nMínimo por dirección · '+(st.regularity==='regular'?80:85)+' % del cortante estático.':'')+
    (p.importance>1?'\nRevisa los requisitos de desempeño del apartado 4.3.':'')+
    (model.project.dynamicSetup?.spectrum.family==='international'?'\nSe conserva la curva manual. Revisa su vigencia.':'');
   field('Save').disabled=false;
  }catch(error){out.textContent=error.message;field('Save').disabled=true}
 }
 $('#openSite').onclick=()=>{
  form.reset();
  const site=model.project.site||{},s=site.seismic,st=s?.structure;
  field('OwnI').value=s?.manualImportance??'';
  for(const k of overrides)inputFor(k).value=s?.analysis?.[k]??'';
  field('Project').textContent=model.project.name;
  field('Run').checked=!!s?.analysis;field('Use').value=s?.analysis?.occupancy||'';field('Modes').value=s?.analysis?.modes??12;
  field('AutoRegularity').value=s?.analysis?.autoRegularity||'';
  field('Mechanics').checked=!!s?.analysis?.floorMechanics;
  field('Bars').value=(s?.analysis?.floorMechanics||[]).map(b=>[b.section,b.bar,b.tie,b.spacing,b.cover,b.fy].join(' ')).join('\n');
  field('Checks').value=(s?.analysis?.floorChecks||[]).map(r=>[r.id,...r.values.map(v=>v??'-')].join(' ')).join('\n');
  field('DriftMaterial').value=s?.analysis?.driftMaterial||'';
  ['X','Y'].forEach((axis,i)=>field('Period'+axis).value=s?.analysis?.periodSystems?.[i]||'');
  province.value=s?.province||'';towns();
  town.value=s?.method==='table'?site.city:site.city?'manual':'';
  field('Manual').value=site.city||'';zone.value=s?.zone??'';z.value=s?.z??'';
  field('Profile').value=site.soilProfile||'';field('Category').value=s?.category||'';
  field('Reference').value=s?.reference||'';field('HasStructure').checked=!!st;
  for(const [key,prop] of Object.entries({System:'system',Regular:'regularity',R:'r',PhiP:'phiP',PhiE:'phiE'}))field(key).value=st?.[prop]??'';
  refresh();dlg.showModal();
 };
 form.oninput=refresh;
 form.onsubmit=event=>{
  event.preventDefault();
  try{
   const project=structuredClone(model.project);S.assignSite(project,read());
   if(JSON.stringify(project)===JSON.stringify(model.project)){dlg.close();return}
   if(applyChange('Parámetros sísmicos NEC',draft=>{draft.project=project}))dlg.close();
  }catch(e){field('Preview').textContent=e.message}
 };
 $('#closeSite').onclick=field('Cancel').onclick=()=>dlg.close();
})();
