'use strict';
(()=>{
 const dlg=$('#sizingDialog'),form=$('#sizeForm'),out=$('#sizeOutput'),status=$('#sizeStatus'),member=$('#sizeMember'),file=$('#sizeCards');
 const node=(parent,tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;parent.append(el);return el};
 let revision=0;
 function clear(){revision++;out.replaceChildren();status.textContent=''}
 form.oninput=file.onchange=clear;
 $('#sizeClear').onclick=()=>{file.value='';clear()};
 $('#sizeClose').onclick=()=>dlg.close();
 $('#openSizing').onclick=()=>{
  clear();$('#sizeLengths').value='';$('#sizeWarp').checked=false;member.replaceChildren(new Option('Todas las barras',''));
  for(const e of model.elements)member.add(new Option(e.id,e.id));
  if(model.elements.some(e=>e.id===selected))member.value=selected;
  const family=$('#sizeFamily');family.length=1;
  for(const shape of new Set([...model.sections,...NexoBarProperties.commercial].map(s=>s.shape)))family.add(new Option(shape,shape));
  globalThis.projectInputs?.fill('steel');
  dlg.showModal();
 };
 function download(label,data,name){
  node(out,'button',label).onclick=()=>{
   const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
   link.download=name+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  };
 }
 const ratio=x=>x.governing.ratio.toFixed(3);
 function show(result,snapshot){
  const {members,sourceHash,k}=result,items=[];
  status.textContent=result.mode+' · ETABS '+result.version+' · '+members.length+' barras · '+result.combinations.length+' combinaciones de resistencia';
  download('Guardar comparación',result,'dimensionamiento');
  download('Plantilla de capacidades',{sourceHash,items},'capacidades');
  const box=node(out,'div');box.className='table-scroll';box.tabIndex=0;box.setAttribute('role','region');box.setAttribute('aria-label','Comparación de perfiles');
  const table=node(box,'table');node(table,'caption','Índice por barra y alternativa de menor área');
  const head=node(node(table,'thead'),'tr');
  for(const h of ['Barra','Actual · índice','Propuesta · índice','Gobierna','Acción'])node(head,'th',h).scope='col';
  const body=node(table,'tbody');
  for(const x of members){
   const tr=node(body,'tr'),pick=x.alternatives.find(s=>s.id===x.pick),g=(pick||x.actual).governing;
   node(tr,'th',x.id).scope='row';
   node(tr,'td',x.actual.name+' · '+ratio(x.actual)+(x.actual.torsion?' · torsión pendiente':x.actual.warpPending?' · confirmar alabeo':'')+(result.stability&&!x.actual.stability?.capacity?' · solo bruto':''));
   node(tr,'td',pick?pick.name+' · '+ratio(pick):'Sin propuesta');
   node(tr,'td',g.combination+' · '+g.station.toFixed(3)+' m · '+g.name);
   const action=node(tr,'td');
   if(pick&&pick.id!==x.actual.id){
    if(pick.shape!==x.actual.shape||model.basePlates?.some(p=>p.member===x.id))action.textContent='Revisar ejes y unión en el editor';
    else node(action,'button','Ensayar en modelo').onclick=()=>{
     try{
      if(snapshot!==JSON.stringify(model))throw Error('El modelo cambió. Repite el análisis.');
      if(!confirm('¿Ensayar '+pick.name+' en '+x.id+' con '+x.material+'? Revisa grado y dimensiones. Los resultados quedarán desactualizados.'))return;
      const s=pick.section,spec=s.commercial?{sectionDraft:s}:{section:s.id};
      spec.provenance={author:'',reference:s.url||'Preselección ETABS',assumptions:'Recalcular y verificar capacidades',status:'pending'};
      const draft=NexoBarProperties.prepare(model,[x.id],spec);
      if(applyChange('Ensayo de perfil en '+x.id,m=>Object.assign(m,draft.next))){clear();status.textContent='Perfil actualizado. Repite la estática en ETABS antes de comparar de nuevo.'}
     }catch(e){status.textContent=e.message}
    };
   }else action.textContent=pick?'Conservar':x.actual.torsion?'Falta capacidad a torsión':'Revisar alternativas';
   const details=node(out,'details');
   node(details,'summary',x.id+' · '+x.material+' · Fy '+x.fy+' MPa · '+x.length.toFixed(3)+' m · '+x.cuts+' cortes');
   for(const r of x.patternMoments){
    node(details,'p',r.combination+(r.pending?' · Revisar alternancia': ' · M3 de análisis '+r.analysisM3.toFixed(3)+' kN·m · mínimo positivo '+r.Md.toFixed(3)+' + '+r.factor+' × '+r.Ml.toFixed(3)+' = '+r.M3.toFixed(3)+' kN·m'+(r.active?' · aplicado al diseño':' · no gobierna')));
   }
   for(const s of new Set([x.actual,...x.alternatives.filter(a=>a.id!==x.actual.id)])){
    const d=s.governing;
    items.push({member:x.id,section:s.id,material:x.material,length:x.length,k,cold:s.cold,reference:'',...(['C','Z'].includes(s.shape)?{dsm:null}:{}),Pt:null,Pc:null,V2:null,V3:null,T:null,M2p:null,M2n:null,M3p:null,M3n:null,...(s.cold?{M2t:null,M3t:null,M2o:null,M3o:null}:{})});
    node(details,'strong',s.id+' · '+s.name+' · '+s.area.toFixed(1)+' mm² · '+ratio(s)+(s.cold?' · Frío':'')+(s.card?' · '+s.card.reference:s.stability?.capacity?' · LRFD parcial':' · Bruta'));
    if(s.stability){
     const {lengths:l,lambda2,lambda3,mode,Fcr,Q,local,ltb,capacity:c}=s.stability;
     node(details,'p',(x.assumedLengths?'Hipótesis entre nudos':'Longitudes declaradas')+' · K2/K3 '+l.k2+' / '+l.k3+' · L2/L3/Lb/Lt (m) '+[l.L2,l.L3,l.Lb,l.Lt].map(v=>v.toFixed(3)).join(' / '));
     node(details,'p','KL/r (2, 3) '+lambda2.toFixed(1)+' / '+lambda3.toFixed(1)+' · '+mode+' · Q '+Q.toFixed(3)+' · Fcr '+Fcr.toFixed(1)+' MPa');
     node(details,'p',local.map(v=>v.part+' '+v.value.toFixed(2)+' · '+v.flexure+(v.slender?' · esbelto en compresión':'')).join(' | '));
     if(ltb)node(details,'p','Pandeo lateral · '+ltb.region+' · Cb 1 · Lp/Lr '+ltb.Lp.toFixed(3)+' / '+ltb.Lr.toFixed(3)+' m');
     node(details,'p',c?'Pc/Pt/V2/V3 (kN) '+[c.Pc,c.Pt,c.V2,c.V3].map(v=>v.toFixed(2)).join(' / ')+' · M2/M3 (kN·m) '+c.M2.toFixed(2)+' / '+c.M3.toFixed(2):'Fuera del alcance automático. Índice bruto orientativo.');
    }
    if(s.torsional){
     const t=s.torsional;
     node(details,'p',(t.kind==='I'?'I · cota con alabeo':'Tubo · H3')+' · Tc '+t.Tc.toFixed(3)+' kN·m · Fcr '+t.Fcr.toFixed(2)+' MPa'+(s.checks['Interacción · H3-6']?' · interacción activa':''));
    }
    if(s.card?.dsm)node(details,'p','DSM · Pc '+s.card.Pc.toFixed(2)+' kN · M2 (+/−) y M3 (+/−) '+['M2p','M2n','M3p','M3n'].map(k=>s.card[k].toFixed(2)).join(' / ')+' kN·m');
    node(details,'p',d.combination+' a '+d.station.toFixed(3)+' m · P, V2, V3 (kN), T, M2, M3 (kN·m) = '+d.force.map(n=>Number(n.toPrecision(5))).join(', '));
    for(const [key,v] of Object.entries(s.checks)){
     const cut=s.critical[key];
     node(details,'p',key+' '+v.toFixed(3)+' · '+cut.combination+' a '+cut.station.toFixed(3)+' m'+(cut.designM3!==undefined?' · M3 de diseño '+cut.designM3.toFixed(3)+' kN·m':''));
    }
    if(s.notes.length)node(details,'p',s.notes.join(' '));
   }
  }
 }
 form.onsubmit=async event=>{
  event.preventDefault();clear();const ticket=revision,snapshot=JSON.stringify(model);
  status.textContent='Verificando el análisis estático de ETABS…';
  try{
   const options={member:member.value,family:$('#sizeFamily').value,k:$('#sizeK').valueAsNumber,target:$('#sizeTarget').valueAsNumber,cold:$('#sizeCold').checked};
   options.stability=$('#sizeStability').checked;
   options.patternFactor=$('#sizePattern').valueAsNumber;
   options.confirmWarp=$('#sizeWarp').checked;
   options.restraints=Object.create(null);
   for(const line of $('#sizeLengths').value.split(/\r?\n/).filter(v=>v.trim())){
    const [id,...values]=line.trim().split(/\s+/);
    if(values.length!==6||Object.hasOwn(options.restraints,id))throw Error('Indica una vez por barra ID K2 K3 L2 L3 Lb Lt.');
    const [k2,k3,L2,L3,Lb,Lt]=values.map(Number);
    options.restraints[id]={k2,k3,L2,L3,Lb,Lt};
   }
   if(file.files.length)options.cards=JSON.parse(await file.files[0].text());
   const result=await requestEtabs('/api/project/steel-sizing',{model:JSON.parse(snapshot),options});
   if(ticket===revision)show(result,snapshot);
  }catch(e){if(ticket===revision)status.textContent=e.message}
 };
})();
