'use strict';
// NEC-SE-HM 3.3.4 y ACI 318-14 9.6.4, 9.7.5-6 y 22.7.
// Sección maciza normal, sin pretensado ni redistribución. θ = 45°.
const psi=.006894757293168,phi=.75;
function section({w,h,fc},{fy,cover,tie},native=false){
 // CSI, Concrete Frame Design ACI 318-14 §3.5.3. Solo para el contraste.
 const c=native?44.45:cover+tie/2;
 if(Math.min(w,h)<=2*c)throw Error('No cabe el núcleo del estribo cerrado.');
 const aoh=(w-2*c)*(h-2*c),ao=.85*aoh,ph=2*(w+h-4*c),acp=w*h;
 const f=Math.min(fy,native?60000*psi:420),root=Math.min(Math.sqrt(fc),native?100*Math.sqrt(psi):8.3);
 const factor=native?Math.sqrt(psi):.083;
 const threshold=phi*factor*root*acp**2/(2*(w+h))/1e6;
 function evaluate(row){
  const [p,v,,t]=row.force,tu=Math.abs(t),v2=Math.abs(v);
  // P local positivo en tracción. Sin bonificación por compresión en el proyecto.
  const axial=(native?p:Math.max(0,p))*1000/(acp*root*(native?4*factor:.33));
  const limit=threshold*Math.sqrt(Math.max(0,1-axial)),active=tu>0&&tu>=limit;
  const at=active?tu*1e9/(2*phi*ao*f):0;
  const alMin=(native?5*factor:.42)*root*acp/f-Math.max(at/1000,(native?25*psi:.175)*w/f)*ph;
  const al=active?Math.max(at*ph/1000,alMin):0;
  return {combination:row.combination,station:row.station,element:row.element,v2,tu,limit,active,at,al,axialOutside:axial>=1};
 }
 return {evaluate,geometry:{c,aoh,ao,ph,threshold,root}};
}
function design(s,cfg,rows,d,opts){
 const {geometry,evaluate}=section(s,cfg),{ph,aoh,root}=geometry;
 const points=rows.map(evaluate);
 if(opts.tu!=null){
  if(opts.vu==null)throw Error('Indica Vu simultáneo con Tu.');
  points.push(evaluate({combination:'Manual',force:[0,opts.vu,0,opts.tu]}));
 }
 for(const p of points){
  p.required=p.v2*1e6/(phi*cfg.fy*d)+2*p.at;
  p.ratio=Math.hypot(p.v2*1000/(s.w*d),p.active?p.tu*1e6*ph/(1.7*aoh**2):0)/(phi*.66*root);
 }
 const peak=k=>points.reduce((a,b)=>a[k]>=b[k]?a:b);
 const transverse=peak('at'),longitudinal=peak('al'),interaction=peak('ratio');
 const active=transverse.active;
 return {geometry,points,active,transverse,longitudinal,interaction,combined:peak('required'),
  ok:interaction.ratio<=1&&!points.some(p=>p.axialOutside),maxSpacing:active?Math.min(ph/8,300):null};
}
function compare(s,cfg,rows,external,benchmark,minAv,vc,d){
 const {evaluate,geometry}=section(s,cfg,true);
 const near=(a,b)=>Math.abs(a.station-b.station)<=1e-6;
 const points=external.map((r,i)=>{
  for(const key of ['av','tt','tl','avReq'])if((key==='av'||r[key]!==undefined)&&(!Number.isFinite(r[key])||r[key]<0))
   throw Error('Área de contraste inválida en '+r.beam);
  const group=external.filter(x=>near(x,r)),rank=external.slice(0,i).filter(x=>near(x,r)).length;
  function side(combo){
   // El resumen nativo recorre los subelementos de i a j. En un nudo interior
   // termina primero el elemento anterior y el siguiente comienza en cero.
   const same=rows.filter(c=>'NX_B_'+c.combination===combo&&near(c,r)).sort((a,b)=>b.elementStation-a.elementStation);
   if(!same.length||same.length!==group.length||same.length>1&&
     (same.length!==2||!(same[0].elementStation>1e-6)||Math.abs(same[1].elementStation)>1e-6||
      !Number.isFinite(same[1].elementStation)||!same[0].element||!same[1].element||same[0].element===same[1].element))
    throw Error('Contraste de estribos incompatible o corte ambiguo en '+r.beam);
   return {point:evaluate(same[rank]),max:Math.max(...same.map(x=>Math.abs(x.force[1])))};
  }
  const {point:p,max}=side(r.vc);
  const raw=Math.max(0,(p.v2/phi-vc)*1e6/(cfg.fy*d));
  const reference=p.active?Math.max(raw,minAv-2*p.at):benchmark(p.v2);
  const total=reference+2*p.at;
  const at=r.ttCombo?side(r.ttCombo).point.at:undefined,al=r.tlCombo?side(r.tlCombo).point.al:undefined;
  const delta=reference-r.av,totalDelta=r.avReq==null?null:total-r.avReq;
  const atDelta=at==null||r.tt==null?null:at-r.tt,alDelta=al==null||r.tl==null?null:al-r.tl;
  return {station:r.station,combo:r.vc,element:p.element,v2:p.v2,tu:p.tu,repeated:group.length>1,
   originalDelta:benchmark(max)-r.av,reference,av:r.av,delta,total,avReq:r.avReq,totalDelta,
   at,tt:r.tt,ttCombo:r.ttCombo,atDelta,al,tl:r.tl,tlCombo:r.tlCombo,alDelta};
 });
 return {points,geometry};
}
module.exports={design,compare};
