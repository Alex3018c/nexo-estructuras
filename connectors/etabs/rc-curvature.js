'use strict';
// Flexión uniaxial pura, sección plana. z en mm desde la cara inferior.
// Hormigón sin tracción, parábola hasta 0,002 y meseta hasta 0,003.
// Se integra exactamente por franjas con dos puntos de Gauss por tramo.
function curve({w,h,fc,fy,Es,bars,flanges=[]},negative,factor=1){
 if(![w,h,fc,fy,Es,factor].every(x=>Number.isFinite(x)&&x>0)||!bars.length||
  bars.some(b=>!(b.z>0&&b.z<h&&b.area>0&&Number.isFinite(b.area)))||
  flanges.some(f=>!(f.width>0&&Number.isFinite(f.width)&&f.t>0&&f.t<h)))throw Error('Geometría de fibras inválida.');
 const strips=[{lo:0,hi:h,width:w},...flanges.map(f=>({lo:negative?h-f.t:0,hi:negative?h:f.t,width:f.width,deck:f.deck}))];
 const concrete=e=>e<=0?0:.85*fc*(1-Math.max(0,1-e/.002)**2);
 const points=[];
 for(let i=1;i<=30;i++){
  const strain=.003*i/30;
  function state(c){
   const k=strain/c;
   let p=0,m=0,tension=0,maxSteel=0,deckForce=0,sheetForce=0;
   function add(f,y,deck){if(deck)deckForce+=f;p+=f;m+=f*(h/2-y)}
   for(const s of strips){
    const hi=Math.min(c,s.hi);
    if(hi<=s.lo)continue;
    const split=Math.max(s.lo,Math.min(hi,c-.002/k));
    const integrate=(a,b)=>{
     if(b<=a)return;
     const mid=(a+b)/2,r=(b-a)/2;
     for(const y of [mid-r/Math.sqrt(3),mid+r/Math.sqrt(3)])add(concrete(strain-k*y)*s.width*r,y,s.deck);
    };
    integrate(s.lo,split);integrate(split,hi);
   }
   for(const b of bars){
    const y=negative?b.z:h-b.z,e=strain-k*y;
    const stress=b.sheet?Math.max(-(factor===1?b.fy:b.expected),Math.min(0,e*b.E)):Math.max(-factor*fy,Math.min(factor*fy,e*Es));
    if(b.sheet)sheetForce-=stress*b.area;
    add((stress-(b.sheet?0:concrete(e)))*b.area,y,b.deck);
    tension+=Math.max(0,-stress*b.area);
    maxSteel=Math.max(maxSteel,-e);
   }
   return {deckForce:deckForce/1000,sheetForce:sheetForce/1000,residual:p/1000,m:m/1e6,tension:tension/1000,maxSteel,c,k:k*1000,strain};
  }
  let lo=0,hi=h,r;
  for(let j=0;j<42;j++){
   r=state((lo+hi)/2);
   if(r.residual>0)hi=r.c;else lo=r.c;
  }
  if(!Number.isFinite(r.m)||Math.abs(r.residual)>1e-5)throw Error('No converge el equilibrio de la sección.');
  points.push(r);
 }
 const peak=points.reduce((a,b)=>a.m>b.m?a:b);
 return {points,peak,yield:points.find(p=>p.maxSteel>=factor*fy/Es)??null};
}
function section(plan,b,detail,slab={}){
 const {w,h,lines}=detail,{fy,Es,sections}=plan.rcBeams;
 const material=sections.find(x=>x.id===b.section);
 const bars=lines.flatMap(l=>l.positions.map(([,z])=>({z,area:Math.PI*l.dia**2/4})));
 const flanges=[],notes=[],floor=plan.floorSystem;
 for(const panel of floor?.panels||[]){
  const i=panel.nodes.indexOf(b.start),j=panel.nodes.indexOf(b.end);
  if(i<0||j<0||![1,panel.nodes.length-1].includes(Math.abs(i-j)))continue;
  const s=floor.sections.find(x=>x.id===panel.section);
  if(s.type==='filled_deck'&&slab.deck&&Object.values(slab.deck).some(v=>v!=null)){
   const {width,top,center,area,depth,fy:yieldDeck,expected,bond,transfer}=slab.deck;
   const t=s.parameters.topping*1000,full=t+1000*s.parameters.ribDepth;
   const steel=plan.materials?.find(m=>m.id===s.deckMaterial&&m.type==='steel');
   if(s.material!==material.material||!steel||!['X','Y'].includes(panel.spanAxis)||!Number.isFinite(panel.area)||![width,center,area,depth,yieldDeck,expected,bond,transfer,t,full,steel.E].every(v=>Number.isFinite(v)&&v>0)||
      !Number.isFinite(top)||top<0||expected<yieldDeck||center>=t||depth<t||depth>full||full>=h||
      width>(panel.area/b.length*1000-w)/2)throw Error('Datos de acción compuesta incompletos o incompatibles en '+panel.id);
   const n=plan.nodes.find(n=>n.id===b.start),z=plan.nodes.find(n=>n.id===b.end);
   const parallel=panel.spanAxis==='X'?Math.abs(n.y-z.y)<1e-7:panel.spanAxis==='Y'&&Math.abs(n.x-z.x)<1e-7;
   flanges.push({deck:true,parallel,panel:panel.id,width,t,top,bottom:0,center});
   if(top)bars.push({deck:true,z:h-center,area:top*width/1000});
   if(parallel)bars.push({deck:true,sheet:true,area:area*width/1000,z:h-depth,fy:yieldDeck,expected,E:steel.E/1000});
   continue;
  }
  if(!['solid_one_way','solid_two_way'].includes(s.type)||s.material!==material.material){
   notes.push(panel.id+' sin aporte. Verificar continuidad y acción compuesta.');continue;
  }
  const {width,top,bottom,center}=slab;
  if([width,top,bottom,center].every(x=>x==null)){notes.push(panel.id+' sin franja confirmada.');continue}
  const t=s.parameters.thickness*1000;
  if(![width,top,bottom,center].every(Number.isFinite)||width<=0||Math.min(top,bottom)<0||center<=0||2*center>=t||
     width>(panel.area/b.length*1000-w)/2)throw Error('Revisa franja efectiva, acero desarrollado y centro de barras en '+panel.id);
  flanges.push({panel:panel.id,width,t,top,bottom,center});
  for(const [area,z] of [[top,h-center],[bottom,h-t+center]])if(area)bars.push({area:area*width/1000,z});
 }
 const input={w,h,fc:material.fc,fy,Es,bars,flanges};
 const faces=[true,false].map(negative=>({nominal:curve(input,negative),probable:curve(input,negative,1.25)}));
 let composite;
 if(flanges.some(f=>f.deck)){
  const active=flanges.filter(f=>f.deck);
  if(active.length!==1)throw Error('Se requiere transferencia individual para deck a ambos lados de '+b.id);
  const points=faces.flatMap(f=>[...f.nominal.points,...f.probable.points]);
  const sheet=Math.max(...points.map(p=>p.sheetForce));
  const deck=Math.max(0,...points.map(p=>p.deckForce))-Math.min(0,...points.map(p=>p.deckForce));
  const {bond,transfer}=slab.deck;
  composite={panel:active[0].panel,parallel:active[0].parallel,sheet,deck,bond,transfer,ok:sheet<=bond&&deck<=transfer};
  if(!composite.ok)throw Error('Transferencia insuficiente en '+b.id+'. Chapa '+sheet.toFixed(2)+' / '+bond+' kN, interfaz '+deck.toFixed(2)+' / '+transfer+' kN.');
 }
 return {faces,flanges,notes,bars,composite};
}
module.exports={curve,section};
