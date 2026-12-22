'use strict';
// Orientación canónica módulo π. El signo describe la semirrecta que sale del nudo.
function plane(a,b){
 const dx=b.x-a.x,dy=b.y-a.y,L=Math.hypot(dx,dy);
 if(!(L>1e-8))throw Error('Eje horizontal de viga indefinido.');
 const sign=Math.sign(Math.abs(dx)>1e-9*L?dx:dy);
 const x=sign*dx/L,y=sign*dy/L;
 if(Math.abs(y)<1e-9)return {key:'X',x:1,y:0,sign};
 if(Math.abs(x)<1e-9)return {key:'Y',x:0,y:1,sign};
 return {key:(Math.atan2(y,x)*180/Math.PI).toFixed(7)+'°',x,y,sign};
}
function project(f,{x,y}){
 return {v:x*f[1]+y*f[2],transverse:-y*f[1]+x*f[2],
  m:x*f[5]+y*f[4],normal:-y*f[5]+x*f[4]};
}
function chord(w,h,{x,y}){
 return Math.min(h/Math.abs(x),w/Math.abs(y));
}
function planesAt(plan,n,beams){
 const groups=new Map();
 for(const b of beams){
  if(b.start!==n.id&&b.end!==n.id)continue;
  const start=b.start===n.id;
  const dir=plane(n,plan.nodes.find(x=>x.id===(start?b.end:b.start)));
  if(!groups.has(dir.key))groups.set(dir.key,{...dir,beams:[]});
  groups.get(dir.key).beams.push({b,start,sign:dir.sign});
 }
 return [...groups.values()];
}
module.exports={plane,project,chord,planesAt};
