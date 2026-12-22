'use strict';
// mm, origen en el centro de la cara superior de la zapata. Ejes de BP1 nominales.
function checkBolts(anchors,legs,height,minimum){
 if(!Array.isArray(anchors)||![4,8].includes(anchors.length)||
  anchors.some(a=>![a.x,a.y,a.diameter,a.embedment].every(Number.isFinite)||
   !Number.isFinite(a.reserve??0)||(a.reserve??0)<0||a.diameter<=0||a.embedment<=0||a.embedment+(a.headThickness??0)>height)||
  new Set(anchors.map(a=>a.x+','+a.y)).size!==anchors.length)
  return {verified:false,ok:false,pairs:[]};
 const pairs=anchors.flatMap(({x,y,diameter,embedment,headDiameter,headThickness,reserve=0},i)=>legs.map(b=>{
  const dz=Math.max(0,height-embedment-(headThickness??0)-b.end,b.start-height);
  const radial=Math.hypot(x-b.x,y-b.y)-((headDiameter??diameter)+b.diameter)/2-reserve;
  const clear=dz?Math.hypot(dz,Math.max(0,radial)):radial;
  return {bolt:i+1,bar:b.id,clear,collision:clear<=0,ok:clear>=minimum};
 }));
 const closest=pairs.reduce((a,b)=>a.clear<b.clear?a:b);
 return {verified:true,minimum,closest,pairs,ok:pairs.every(p=>p.ok)};
}
function starters(s,detail){
 const {fc,fy,anchors,pedestal:p}=s;
 const width=p.width*1000,depth=p.depth*1000,height=p.height*1000,h=s.thickness*1000;
 const warnings=[];
 if(!Number.isFinite(height)||height<=0||Math.min(width,depth)<300)
  return {ok:false,warnings:['Pedestal fuera de rango o sin altura para las esperas.']};
 const d=12,r=3.5*d,tail=12*d,area=Math.PI*d*d/4,minimum=.005*width*depth;
 // Cuatro lados con esquinas comunes. Reserva 50 de recubrimiento más estribo Ø10.
 const n=Math.max(2,Math.ceil(minimum/(4*area)));
 if(n>100)return {ok:false,warnings:['Demasiadas esperas para el detalle piloto.']};
 const clearMin=Math.max(40,detail.clearMin),grid=detail.layers.filter(l=>l.face==='top');
 const matTop=Math.max(...detail.layers.filter(l=>l.face==='bottom').map(l=>l.z+l.diameter/2));
 const z=Math.ceil(matTop+detail.clearMin+d/2);
 // Elegir un retranqueo común que permita atravesar las dos direcciones de la parrilla.
 let best;
 search: for(let inset=66;inset<=Math.min(135,Math.min(width,depth)/4);inset++)
 for(const shift of (n===5?[0,-2,2,-4,4,-6,6,-8,8,-10,10,12,14,16]:[0])){
  const a=depth/2-inset,b=width/2-inset,points=[];
  for(const sign of [-1,1])for(let i=0;i<n;i++){
   const inner=n===5?Math.max(0,Math.ceil(detail.clearMin+14)-Math.min(a,b)/5):0;
   const delta=i===1?-shift:i===4?shift:i===2?-inner:i===3?inner:0;
   points.push({x:sign*a,y:sign*(b*(2*i/n-1)+delta),dx:sign,dy:0},
    {x:sign*(a*(1-2*i/n)-delta),y:sign*b,dx:0,dy:sign});
  }
  const lapOffset=inset>=78?d:-d;
  const step=Math.min(...points.slice(2,2*n).map((v,i)=>Math.hypot(v.x-points[i].x,v.y-points[i].y)));
  let gridClear=Infinity;
  for(const l of grid)for(const v of l.positions)for(const bar of points)
   gridClear=Math.min(gridClear,Math.abs(v-s.side*500-(l.axis==='X'?bar.y:bar.x))-(d+l.diameter)/2);
  let boltClear=Infinity;
  for(const {x,y,dx,dy} of points)for(const bolt of Array.isArray(anchors)?anchors:[]){
   const X=x-bolt.x,Y=y-bolt.y;
   boltClear=Math.min(boltClear,Math.min(Math.hypot(X,Y),Math.hypot(X+lapOffset*dx,Y+lapOffset*dy))-(d+(bolt.headDiameter??bolt.diameter))/2-(bolt.reserve??0));
  }
  const score=Math.min(step-2*d-clearMin,gridClear-detail.clearMin,boltClear-detail.clearMin);
  if(!best||score>best.score)best={inset,points,step,gridClear,lapOffset,score};
  if(score>=0)break search;
 }
 const {inset,points,step,gridClear,lapOffset}=best;
 // Traslapo en contacto radial. Cota inferior conservadora de la distancia entre pares.
 const cb=Math.min(inset-Math.max(0,lapOffset),(step-d)/2);
 if(cb<=0)return {ok:false,warnings:['Sin espacio para los pares de esperas.']};
 const ld=fy*.8*d/(1.1*Math.sqrt(fc)*Math.min(2.5,cb/d));
 const tension=Math.ceil(Math.max(300,1.3*ld)),compression=Math.ceil(Math.max(300,.071*fy*d));
 const required=Math.max(tension,compression),available=height-50;
 const lap={tension,compression,required,available,ok:available>=required};
 const psiR=step>=6*d?1:1.6,psiO=s.side*500-Math.max(width,depth)/2+inset-d/2>=6*d?1:1.25;
 const psiC=Math.min(1,.6+fc/100);
 const ldh=Math.ceil(Math.max(150,8*d,fy*psiR*psiO*psiC*d**1.5/(23*Math.sqrt(fc))));
 const ldc=Math.ceil(Math.max(200,.24*fy*d/Math.sqrt(fc),.043*fy*d));
 const straight=h-z-r;
 const hook={angle:90,inside:6*d,tail,z,psiR,psiO,psiC,ldh,available:h-z+d/2,
  ldc,straight,cut:Math.ceil(straight+required+Math.PI*r/2+tail)};
 const legs=points.flatMap(({x,y,dx,dy},i)=>[
  {id:'E'+(i+1),x,y,start:-straight,end:required,diameter:d,dx,dy},
  {id:'V'+(i+1),x:x+dx*lapOffset,y:y+dy*lapOffset,start:0,end:available,diameter:d}
 ]);
 const bolts=checkBolts(anchors,legs,height,detail.clearMin);
 if(step-2*d<clearMin)warnings.push('Espacio insuficiente entre pares de esperas.');
 if(gridClear<detail.clearMin)warnings.push('Revisar cruce de esperas con parrilla superior.');
 if(z+r+d/2+detail.clearMin>Math.min(...grid.map(l=>l.z-l.diameter/2))||
    s.side*500-Math.max(width,depth)/2+inset-r-tail-d/2<s.cover)
  warnings.push('El doblez invade la reserva de la parrilla o el recubrimiento lateral.');
 if(hook.available<ldh)warnings.push('Gancho de espera sin desarrollo suficiente a tracción.');
 if(straight<ldc)warnings.push('Desarrollo recto insuficiente a compresión en la zapata. No se acredita el gancho.');
 if(!lap.ok)warnings.push('El empalme de las esperas no cabe en el pedestal.');
 if(!bolts.verified)warnings.push('Pernos BP1 sin geometría verificable en el pedestal.');
 else if(!bolts.ok)warnings.push('Interferencia o separación insuficiente entre pernos y barras del pedestal.');
 return {diameter:d,count:points.length,minimum,provided:area*points.length,inset,step,gridClear,
  legs,hook,lap,bolts,warnings,ok:!warnings.length};
}
module.exports={starters,checkBolts};
