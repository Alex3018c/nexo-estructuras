'use strict';
// Sección corta, mm y MPa. P positivo a compresión. Bloque rectangular
// recortado por la recta n·x = k. Integrales por área orientada.
function block(corners,u,v,k){
 const polygon=[];
 for(let i=0;i<4;i++){
  const a=corners[i],b=corners[(i+1)%4],p=u*a.x+v*a.y-k,q=u*b.x+v*b.y-k;
  if(p>=0)polygon.push(a);
  if((p>=0)!==(q>=0))polygon.push({x:a.x+(b.x-a.x)*p/(p-q),y:a.y+(b.y-a.y)*p/(p-q)});
 }
 let area=0,x=0,y=0;
 for(let i=0;i<polygon.length;i++){
  const a=polygon[i],b=polygon[(i+1)%polygon.length],cross=a.x*b.y-b.x*a.y;
  area+=cross/2;x+=cross*(a.x+b.x)/6;y+=cross*(a.y+b.y)/6;
 }
 return {area,x,y};
}
// Área circular realmente incluida en el bloque. Evita saltos de fuerza
// al cruzar el eje de una barra durante la búsqueda de equilibrio axial.
function immersed(distance,r){
 if(distance>=r)return Math.PI*r*r;
 if(distance<=-r)return 0;
 return r*r*Math.acos(-distance/r)+distance*Math.sqrt(r*r-distance*distance);
}
function section(s,bars){
 const X=s.pedestal.depth*500,Y=s.pedestal.width*500,{fc,fy}=s,phi=.65;
 const corners=[{x:-X,y:-Y},{x:X,y:-Y},{x:X,y:Y},{x:-X,y:Y}];
 const area=Math.PI*bars[0].diameter**2/4,steel=area*bars.length;
 const maxP=.8*phi*(.85*fc*(4*X*Y-steel)+fy*steel)/1000,minP=-phi*fy*steel/1000;
 const beta=Math.max(.65,.85-.05*Math.max(0,fc-28)/7);
 const cache=new Map();
 function surface(P){
  if(cache.has(P))return cache.get(P);
  const curve=[];
  for(let j=0;j<48;j++){
   const angle=j*Math.PI/24,u=Math.cos(angle),v=Math.sin(angle),edge=X*Math.abs(u)+Y*Math.abs(v);
   let lo=0,hi=edge*20,point;
   for(let i=0;i<36;i++){
    const c=(lo+hi)/2,k=edge-beta*c,b=block(corners,u,v,k);
    let N=.85*fc*b.area,Mx=-.85*fc*b.y,My=.85*fc*b.x;
    for(const bar of bars){
     const t=bar.x*u+bar.y*v;
     const stress=Math.max(-fy,Math.min(fy,600*(1-(edge-t)/c)));
     const force=stress*area-.85*fc*immersed(t-k,bar.diameter/2);
     N+=force;Mx-=force*bar.y;My+=force*bar.x;
    }
    point={x:phi*Mx/1e6,y:phi*My/1e6,residual:phi*N/1000-P};
    if(phi*N/1000<P)lo=c;else hi=c;
   }
   curve.push(point);
  }
  cache.set(P,curve);
  return curve;
 }
 function check(P,mx,my){
  if(![P,mx,my].every(Number.isFinite))throw Error('Acciones de pedestal no válidas.');
  if(P>maxP||P<=minP)return {P,mx,my,ratio:null,ok:false};
  const curve=surface(P);
  let bending=0;
  for(let i=0;i<curve.length;i++){
   const a=curve[i],b=curve[(i+1)%curve.length],den=a.x*b.y-a.y*b.x;
   if(!(den>0)||Math.abs(a.residual)>.001)return {P,mx,my,ratio:null,ok:false};
   bending=Math.max(bending,(mx*(b.y-a.y)-my*(b.x-a.x))/den);
  }
  const ratio=Math.max(bending,P/(P>=0?maxP:minP));
  return {P,mx,my,bending,ratio,ok:ratio<=1};
 }
 return {check,maxP,minP,phi,steel};
}
module.exports={block,section};
