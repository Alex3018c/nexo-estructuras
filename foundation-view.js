'use strict';
// Coordenadas globales en m. El detalle de taller usa mm desde el centro del apoyo.
(function(root){
 const mm=1/1000;
 function build(s,d){
  const {x,y,z,base}=s,f=s.footing,p=f?.pedestal||s.detail?.pedestal,b=s.detail?.plate;
  if(!p)return null;
  // El nudo coincide con la coronación del pedestal. BP1 se representa sobre él.
  const joint=z-p.height,bottom=joint-(f?.thickness||0);
  const boxes=[],bars=[],bounds=[];
  const point=(u,v,h)=>({x:x+u,y:y+v,z:h});
  function box(kind,X,Y,low,high){
   const corners=[low,high].flatMap(h=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>point(i*X/2,j*Y/2,h)));
   bounds.push(...corners);
   boxes.push({kind,corners});
  }
  if(f)box('footing',f.side,f.side,bottom,joint);
  box('pedestal',p.depth,p.width,joint,joint+p.height);
  if(b)box('plate',b.depth,b.width,z,z+b.thickness);
  if(b)for(const r of s.detail.stiffeners||[]){
   const dx=(r.x1-r.x0)/r.length,dy=(r.y1-r.y0)/r.length;
   const corners=[0,r.height].flatMap(h=>[[0,-1],[r.length,-1],[r.length,1],[0,1]].map(([l,j])=>
    point((r.x0+dx*l-dy*j*r.thickness/2)*mm,(r.y0+dy*l+dx*j*r.thickness/2)*mm,z+b.thickness+h*mm)));
   boxes.push({kind:'plate',corners,dx,dy});
   bounds.push(...corners);
  }
  function bar(kind,diameter,points,face){
   if(diameter>0&&points.every(v=>[v.x,v.y,v.z].every(Number.isFinite)))bars.push({kind,diameter:diameter*mm,points,face});
  }
  if(b)for(const a of s.detail.anchors||[]){
   const anchor=h=>point(a.x*mm,a.y*mm,h);
   bar('anchor',a.diameter,[anchor(z-a.embedment*mm),anchor(z+b.thickness)]);
  }
  const item={base,x,y,z,family:s.detail?.family,member:s.detail?.member||s.columns?.[0],boxes,bars,bounds,p,b,f,bottom,joint,auxiliary:!!f?.assumed};
  if(!f||!d||d.base!==base||d.side!==f.side||d.thickness!==f.thickness||!d.detail?.layers)return item;
  for(const layer of d.detail.layers){
   const half=layer.cut*mm/2,h=bottom+layer.z*mm;
   for(const pos of layer.positions){
    const offset=pos*mm-f.side/2;
    bar(layer.axis,layer.diameter,[-half,half].map(a=>layer.axis==='X'?point(a,offset,h):point(offset,a,h)),layer.face);
   }
  }
  const c=d.cage,t=c?.ties;
  for(const leg of c?.legs||[]){
   const at=(offset,height)=>point((leg.x+(leg.dx||0)*offset)*mm,(leg.y+(leg.dy||0)*offset)*mm,joint+height*mm);
   const points=[at(0,leg.end),at(0,leg.start)];
   if((leg.dx||leg.dy)&&c.hook?.angle===90){
    const radius=(c.hook.inside+leg.diameter)/2;
    for(let i=1;i<=8;i++){
     const a=i*Math.PI/16;
     points.push(at(radius*(1-Math.cos(a)),leg.start-radius*Math.sin(a)));
    }
    points.push(at(radius+c.hook.tail,leg.start-radius));
   }
   bar('vertical',leg.diameter,points);
  }
  // Los informes antiguos sin distribución de diámetros no se completan por suposición.
  for(const row of t?.schedule||[]){
   const at=(a,b)=>point(a*mm,b*mm,joint+row.z*mm);
   bar('tie',row.diameter,[at(-t.a,-t.b),at(t.a,-t.b),at(t.a,t.b),at(-t.a,t.b),at(-t.a,-t.b)]);
   for(const u of t.xs)bar('link',row.diameter,[at(u,-t.b),at(u,t.b)]);
   for(const v of t.ys)bar('link',row.diameter,[at(-t.a,v),at(t.a,v)]);
  }
  item.mesh=bars.some(r=>r.kind==='X'||r.kind==='Y');
  item.partial=!t?.schedule?.length;
  item.review=d.review||d.ok===false||c?.ok===false||!b||item.partial;
  return item;
 }
 const colors={X:'#007e75',Y:'#b65127',vertical:'#6239a0',tie:'#074fa6',link:'#3271b1',anchor:'#c37b07'};
 const concrete={footing:['#c3d4e3','#94aec4','#e1eaf3'],pedestal:['#abc6da','#7294b4','#d5e6f6'],plate:['#234871','#162e50','#47678c']};
 const faces=[[1,2,6,5],[2,3,7,6],[4,5,6,7],[3,0,4,7],[0,1,5,4],[0,1,2,3]];
 function paint(items,{ctx,project,scale,yaw,tilt,view,panels,active,steel,solid,plate,solo,layer='all'}){
  const eye=view==='plan'?[0,0,1]:view==='front'?[0,1,0]:
   [Math.sin(yaw)*Math.cos(tilt),Math.cos(yaw)*Math.cos(tilt),Math.sin(tilt)];
  const depth=p=>eye[0]*p.x+eye[1]*p.y+eye[2]*p.z;
  const path=points=>{
   ctx.beginPath();
   points.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));
  };
  ctx.save();
  ctx.lineJoin='round';ctx.lineCap='round';
  for(const item of [...items].sort((a,b)=>depth(a)-depth(b))){
   const selected=item.base===active;
   const rods=item.bars.filter(r=>r.kind==='anchor'?plate:steel&&
    (layer==='all'||(layer==='cage'?!r.face:r.face===layer)));
   const boxes=item.boxes.filter(o=>o.kind==='plate'?plate:solid);
   const drawBox=({kind,corners,dx,dy})=>{
    const points=corners.map(project);
    const clear=kind!=='plate'&&steel&&item.mesh;
    const direction=dx===undefined?eye:[dx*eye[0]+dy*eye[1],-dy*eye[0]+dx*eye[1],eye[2]];
    direction.forEach((v,i)=>{
     if(Math.abs(v)<1e-6)return;
     const polygon=faces[i+(v<0?3:0)].map(j=>points[j]);
     path(polygon);ctx.closePath();
     ctx.globalAlpha=clear ? .32 : 1;
     ctx.fillStyle=concrete[kind][i];ctx.fill();
     ctx.globalAlpha=clear ? .75 : 1;ctx.strokeStyle=selected?'#1d61ab':'#637f9a';ctx.lineWidth=selected?1.35:.85;ctx.stroke();
     ctx.globalAlpha=1;
     if(item.member)panels.push({id:item.member,points:polygon,foundation:true});
    });
   };
   boxes.filter(o=>o.kind!=='plate').forEach(drawBox);
   rods.sort((a,b)=>depth(a.points[0])-depth(b.points[0]));
   for(const r of rods){
    const points=r.points.map(project);
    const dia=Math.max(solo?1.05:.65,r.diameter*scale);
    path(points);ctx.lineWidth=dia;ctx.strokeStyle=colors[r.kind];ctx.stroke();
    if(dia>3){ctx.lineWidth=dia*.32;ctx.strokeStyle='#ffffff55';ctx.stroke()}
   }
   boxes.filter(o=>o.kind==='plate').forEach(drawBox);
   if(plate)for(const r of rods.filter(b=>b.kind==='anchor')){
    const [x,y]=project(r.points[1]);
    ctx.beginPath();ctx.arc(x,y,Math.max(1,r.diameter*scale/2),0,2*Math.PI);ctx.fillStyle='#ffbd47';ctx.fill();
   }
  }
  ctx.restore();
 }
 const api={build,paint};
 if(typeof module==='object')module.exports=api;else root.NexoFoundations=api;
})(globalThis);
