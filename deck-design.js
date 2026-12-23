// Franja de 1 m, kN, m, MPa. Geometría de sección en mm.
(function(root){
'use strict';
const F=typeof module==='undefined'?root.NexoSlabs:require('./slabs');
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const max=(rows,k)=>rows.reduce((a,b)=>a[k]>=b[k]?a:b);
function strip(id,L,q,P,E,I){
 const M=q*L**2/8+P*L/4,V=q*L/2+P/2;
 const delta=(5*q*(L*1000)**4/384+P*1000*(L*1000)**3/48)/(E*I);
 check([L,q,E,I,M,V,delta].every(x=>Number.isFinite(x)&&x>0)&&P>=0,'Franja inválida');
 return {id,L,q,P,E,I,M,V,delta};
}
function loads(m,p,weight){
 const l=m.loadSetup,used=new Set(),served=new Set();
 check(l?.selfWeight==='from_materials','Se requiere peso propio por materiales.');
 const rows=l.combinations.map(c=>{
  let dead=0,extra=0,live=0;
  for(const t of c.terms){
   const k=l.cases.find(v=>v.id===t.case);
   check(k?.type==='linear_static'&&t.factor>=0,'Solo casos gravitatorios lineales.');
   for(const u of k.terms){
    const f=u.factor*t.factor,pat=l.patterns.find(v=>v.id===u.pattern);
    check(f>=0&&['dead','live','super_dead','superimposed_dead'].includes(pat.category),'Patrón no gravitatorio en '+c.id);
    check(!l.loads.some(x=>x.pattern===pat.id)&&!l.windPanels?.some(x=>x.pattern===pat.id),'Revisar cargas ajenas a la franja en '+c.id);
    dead+=f*pat.selfWeightMultiplier;
    for(const x of p.loads.filter(x=>x.pattern===pat.id)){
     check(x.value<0,'Solo presión descendente.');
     if(f&&c.purpose==='strength')used.add(pat.id);
     if(f&&c.purpose==='service')served.add(pat.id);
     if(pat.category==='live')live-=f*x.value;else extra-=f*x.value;
    }
   }
  }
  check(dead>0,'Falta peso propio en '+c.id);
  return {id:c.id,purpose:c.purpose,dead,live,extra,q:dead*weight+live+extra};
 });
 check(rows.some(x=>x.purpose==='strength')&&rows.some(x=>x.purpose==='service'&&x.dead===1)&&used.size===p.loads.length&&served.size===p.loads.length,'Revisar combinaciones de resistencia y servicio.');
 return rows;
}
// Chapa trapezoidal abierta idealizada, sin radios, solapes ni embuticiones.
function sheet(s,t){
 const h=1000*s.ribDepth,p=1000*s.ribSpacing,u=1000*s.ribWidthTop,b=1000*s.ribWidthBottom;
 check(p>u&&u>=b&&b>0&&h>t&&t>0,'Revisar la forma trapezoidal de la chapa.');
 const w=Math.hypot(h,(u-b)/2),top=p-u,length=top+b+2*w;
 const y=h*(b+w)/length;
 const I=1000/p*t*(top*y*y+b*(h-y)**2+2*w*(h*h/12+(y-h/2)**2));
 return {A:1000/p*t*length,y,I,S:I/Math.max(y,h-y)};
}
function construction(s,o,span,clear,concrete,steel,geo,maxSpan=Infinity){
 const q=1.6*concrete+1.2*s.deckWeight,wet=concrete+s.deckWeight;
 const I=o.effectiveI||geo.I,E=steel.E;
 const mr=o.formM||.9*steel.fy*geo.S/1e6;
 function trial(lines){
  const L=span/(lines+1),limit=Math.min(19,1000*(lines?L:clear)/180);
  const rows=[strip('C1',L,q+1.4*(o.work??.96),0,E,I),
   strip('C2',L,q,1.4*(o.point??2.19),E,I),
   strip('C3',L,1.2*s.deckWeight+1.4*(o.bare??2.4),0,E,I)];
  const service=strip('C0',L,wet,0,E,I);
  const M=max(rows,'M'),V=Math.max(max(rows,'V').V,rows[1].V+rows[1].P/2);
  const bearing=lines?2*V:V;
  const fit=L<=maxSpan+1e-9&&M.M<=mr&&service.delta<=limit&&(!o.formV||V<=o.formV)&&(!o.bearing||bearing<=o.bearing);
  return {lines,L,limit,rows,service,M:M.M,governing:M.id,V,bearing,fit};
 }
 const free=trial(0),proposal=Array.from({length:9},(_,i)=>trial(i)).find(a=>a.fit);
 const selected=o.lines==null?proposal||free:trial(o.lines);
 return {free,selected,proposal:proposal?.lines??null,mr,I,documented:!!(o.reference&&o.thickness&&o.formM&&o.formV&&o.bearing&&o.effectiveI)};
}
function transformed(E,Es,As,d,I,t){
 const nAs=Es/E*As,c=Math.sqrt((nAs/1000)**2+2*nAs*d/1000)-nAs/1000;
 // Se desprecia el hormigón traccionado y el de las grecas.
 if(c>t)return null;
 return 1000*c**3/3+Es/E*I+nAs*(d-c)**2;
}
function review(m,id){
 const r=F.classify(m).find(x=>x.id===id);
 check(r?.type==='filled_deck'&&!m.analysis?.etabsImport&&r.suggested===r.assigned&&r.spans[r.assigned]>0,'Selecciona deck con hormigón y vigas de apoyo verificables.');
 const p=m.floorSystem.panels.find(v=>v.id===id),o=p.deckDesign||{};
 const s=m.floorSystem.sections.find(v=>v.id===p.section).parameters;
 const steel=m.materials.find(x=>x.id===r.deckMaterial);
 const {fc,E,gamma}=r,L=r.assigned==='X'?r.geometry.width:r.geometry.depth;
 const t=s.topping*1000,H=t+s.ribDepth*1000;
 check(t>=50&&fc>=21&&fc<=55&&E>0&&gamma>=20&&gamma<=26&&steel.E>0&&steel.fy>0,'Revisar materiales y capa superior de al menos 50 mm.');
 const C=typeof module==='undefined'?root.NexoDeckEC:require('./deck-catalog');
 const entry=C.identify(m.floorSystem.sections.find(v=>v.id===p.section),steel);
 const geo=sheet(s,o.thickness??s.shearThickness*1000);
 if(entry){
  if(['effectiveI','formM','formV','bearing','thickness','compositeM','compositeV','bondM'].some(k=>o[k]!=null))throw Error('Usa la fuente manual para cambiar propiedades de catálogo.');
  const {I,S,A}=entry.product;
  Object.assign(geo,{I,S,A});
 }
 check(!o.effectiveI||o.effectiveI<=geo.I*1.05,'La inercia efectiva supera la geometría de referencia. Revisa las unidades.');
 const form=construction(s,o,L,r.spans[r.assigned],r.weight-s.deckWeight,steel,geo,entry?.row[3]);
 const rows=loads(m,p,r.weight);
 const d=t+geo.y,beta=Math.max(.65,.85-.05*Math.max(0,fc-28)/7);
 const T=geo.A*steel.fy/1000,a=T/(.85*fc),c=a/beta;
 const yieldOK=a<=t&&.003*(t-c)/c>=steel.fy/steel.E;
 const ideal=entry?entry.row[2]:yieldOK ? .9*T*(d-a/2)/1000:null;
 const I=transformed(E,steel.E,geo.A,d,geo.I,t);
 check(I,'Eje neutro fuera de la capa. Se requiere un análisis específico.');
 const strips=rows.map((v,i)=>({...strip('F'+i,L,v.q,0,E,I),source:v.id,purpose:v.purpose}));
 const ultimate=max(strips.filter(v=>v.purpose==='strength'),'M');
 const service=max(strips.filter(v=>v.purpose==='service'),'delta');
 const live=Math.max(...rows.filter(v=>v.purpose==='service').map(v=>v.live));
 const liveDelta=service.delta*live/service.q;
 const documented=!!(o.reference&&o.thickness&&o.compositeM&&o.compositeV&&o.bondM);
 const resistance=documented&&ideal?Math.min(ideal,o.compositeM,o.bondM):null;
 const early=form.selected.service.delta;
 const stagedDelta=early+service.delta*(form.selected.lines?1:Math.max(0,1-r.weight/service.q));
 const composite={T,a,d,I,ideal,documented,resistance,stagedDelta,liveDelta,liveLimit:L*1000/360,
  fit:resistance==null?null:ultimate.M<=resistance&&ultimate.V<=o.compositeV&&liveDelta<=L*1000/360};
 // Alternativa de hormigón armado sin crédito resistente de la chapa.
 const pitch=s.ribSpacing*1000,width=s.ribWidthBottom*1000,cover=o.cover??25;
 const options=[];
 for(const dia of [10,12,14,16,18,20,22,25]){
  const As=Math.PI*dia**2/4*1000/pitch,dBar=H-cover-dia/2,block=As*420/(.85*fc*1000);
  const phiM=.9*As*420*(dBar-block/2)/1e6,phiV=.75*.17*Math.sqrt(fc)*1000*width/pitch*dBar/1000;
  const min=Math.max(.0018*1000*H,Math.max(.25*Math.sqrt(fc),1.4)*width*1000/pitch*dBar/420);
  if(dia+2*cover>width||dBar<t+dia/2||block>t||As<min||.003*(beta*dBar/block-1)<.005||phiM<ultimate.M||phiV<ultimate.V)continue;
  const inertia=transformed(E,200000,As,dBar,0,t);
  if(inertia)options.push({dia,As,phiM,phiV,inertia,liveDelta:liveDelta*I/inertia});
 }
 const backup=options.find(v=>v.liveDelta<=L*1000/360)||null;
 const area=Math.PI*8**2/4,step=5*Math.floor(Math.min(300,3*t,area/(.0018*t))/5);
 const mesh=step>=75&&t>=2*cover+16?{dia:8,step,As:area*1000/step}:null;
 if(backup)backup.stagedDelta=early+(stagedDelta-early)*I/backup.inertia;
 const reference=[...form.free.rows,form.free.service,...strips];
 if(form.selected.lines)reference.push(...[...form.selected.rows,form.selected.service].map(x=>({...x,id:'P'+x.id})));
 const result={id,axis:r.assigned,L,clear:r.spans[r.assigned],weight:r.weight,geo,form,composite,ultimate,service,backup,mesh,reference,designReady:false};
 if(entry)result.catalog=C.check(entry,result,r,rows,o);
 return result;
}
function propose(m,id){
 if(review(m,id).catalog)return null;
 const original=m.floorSystem.sections.find(s=>s.id===m.floorSystem.panels.find(p=>p.id===id).section).parameters.topping;
 for(let mm=Math.ceil(original*100-1e-8)*10;mm<=200;mm+=10){
  const trial=JSON.parse(JSON.stringify(m)),panel=trial.floorSystem.panels.find(p=>p.id===id);
  const section=trial.floorSystem.sections.find(s=>s.id===panel.section);
  if(Math.abs(mm-original*1000)>1e-6&&panel.deckDesign){
   panel.deckDesign=Object.fromEntries(Object.entries(panel.deckDesign).filter(([k])=>['lines','cover','work','bare','point','thickness','reference','formM','formV','effectiveI','bearing'].includes(k)));
  }
  section.parameters.topping=mm/1000;
  const a=review(trial,id);
  if(a.form.selected.fit&&a.mesh&&a.backup)return {mm,review:a};
 }
 return null;
}
const api={review,sheet,strip,propose};
if(typeof module!=='undefined')module.exports=api;else root.NexoDeck=api;
})(typeof window!=='undefined'?window:globalThis);
