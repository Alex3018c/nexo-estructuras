'use strict';

const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const {jointDetail}=require('./galpon-details');
const g=[-1/Math.sqrt(3),1/Math.sqrt(3)];
const signs=[[-1,-1],[1,-1],[1,1],[-1,1]];
const sum=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const norm=a=>Math.sqrt(sum(a,a));
const seq=(n,f)=>Array.from({length:n},(_,i)=>f(i));
const add=(map,i,v)=>map.set(i,(map.get(i)||0)+v);
const washerThickness=8,washerBore=21;

function patch(x,y,w,r,cutX,cutY,layers){
 const perimeter=[...cutX.slice(0,-1).map(a=>[a,y-w]),...cutY.slice(0,-1).map(b=>[x+w,b]),
  ...cutX.slice(1).reverse().map(a=>[a,y+w]),...cutY.slice(1).reverse().map(b=>[x-w,b])];
 const rings=seq(layers+1,j=>perimeter.map(([a,b])=>{
  const d=Math.hypot(a-x,b-y),s=(r+(d-r)*j/layers)/d;
  return j===layers?[a,b]:[x+(a-x)*s,y+(b-y)*s];
 }));
 const cells=[];
 for(let j=0;j<layers;j++)for(let i=0;i<perimeter.length;i++){
  const k=(i+1)%perimeter.length;
  cells.push({xy:[rings[j+1][i],rings[j+1][k],rings[j][k],rings[j][i]],bore:j===0});
 }
 return {cells,bore:rings[0]};
}

function axis(values,step){
 const cuts=[...new Set(values)].sort((a,b)=>a-b);
 return cuts.slice(1).flatMap((a,i)=>{const n=Math.ceil((a-cuts[i])/step);return seq(n,j=>cuts[i]+(a-cuts[i])*j/n);}).concat(cuts.at(-1));
}

function integration(xy,dz,fn){
 for(const u of g)for(const v of g){
  const s=signs.map(([a,b])=>[(1+a*u)*(1+b*v)/4,a*(1+b*v)/4,b*(1+a*u)/4]);
  const deriv=k=>xy.reduce((d,p,i)=>[d[0]+p[0]*s[i][k],d[1]+p[1]*s[i][k]],[0,0]);
  const [xu,yu]=deriv(1),[xv,yv]=deriv(2),det=xu*yv-xv*yu;
  if(det<=0)throw Error('Elemento sólido invertido.');
  const face=s.map(([n,du,dv])=>[n,(yv*du-yu*dv)/det,(xu*dv-xv*du)/det]);
  for(const q of g){
   const d=[-1,1].flatMap(a=>face.map(([n,dx,dy])=>[dx*(1+a*q)/2,dy*(1+a*q)/2,a*n/dz]));
   const b=seq(6,()=>new Float64Array(24));
   d.forEach(([x,y,z],i)=>{const j=i*3;b[0][j]=x;b[1][j+1]=y;b[2][j+2]=z;
    b[3][j]=y;b[3][j+1]=x;b[4][j+1]=z;b[4][j+2]=y;b[5][j]=z;b[5][j+2]=x;});
   fn(b,det*dz/2,face.map(([n])=>n),q);
  }
 }
}

function stressMatrix(e,nu){
 const mu=e/(2*(1+nu)),lambda=e*nu/((1+nu)*(1-2*nu));
 return seq(6,i=>seq(6,j=>i<3&&j<3?lambda+(i===j?2*mu:0):i===j?mu:0));
}

function solve(rows,springs,load,initial){
 const n=rows.length,ix=new Int32Array(n+1),keys=[],values=[];
 rows.forEach((r,i)=>{ix[i]=keys.length;for(const [j,v] of r){keys.push(j);values.push(v);}});ix[n]=keys.length;
 const js=Int32Array.from(keys),ks=Float64Array.from(values),diagonal=Float64Array.from(rows,(r,i)=>r.get(i));
 const read=(b,a)=>b.reduce((s,[i,v])=>s+a[i]*v,0);
 const elastic=a=>Float64Array.from(rows,(_,i)=>{let v=0;for(let k=ix[i];k<ix[i+1];k++)v+=ks[k]*a[js[k]];return v;});
 function state(sp,u){
  if(!sp.cylinder)return {b:sp.b,closure:read(sp.b,u)-sp.gap};
  const {originX,originY,radius}=sp.cylinder,p=sp.point;
  const x=p.x+read(p.map[0],u)-originX,y=p.y+read(p.map[1],u)-originY,length=Math.hypot(x,y);
  if(length<1e-6)return {closure:radius,b:sp.b};
  return {closure:radius-length,b:sp.gradient(x/length,y/length)};
 }
 const closure=(sp,u)=>state(sp,u).closure;
 const residual=u=>{
  const r=elastic(u).map((v,i)=>load[i]-v);
  for(const sp of springs){const {b,closure}=state(sp,u),q=sp.k*Math.max(0,closure);if(q)for(const [i,v] of b)r[i]-=q*v;}
  return r;
 };
 const energy=u=>.5*sum(u,elastic(u))-sum(load,u)+springs.reduce((s,sp)=>s+.5*sp.k*Math.max(0,closure(sp,u))**2,0);
 let u=initial;
 for(let index=0;index<65;index++){
  const r=residual(u),error=norm(r);
  if(error<.02)return {u,closure,iterations:index,error};
  const active=[];
  for(const sp of springs){const current=state(sp,u);if(current.closure>=-1e-9)active.push({b:current.b,k:sp.k});}
  const damping=Math.max(.1,Math.min(100,error/100));
  const diag=diagonal.map(v=>v+damping);
  for(const {b,k} of active)for(const [i,v] of b)diag[i]+=k*v*v;
  const direction=new Float64Array(n),v=r.map((a,i)=>a/diag[i]),p=v.slice(),rr=r.slice();
  let prior=sum(rr,v),linear=false;
  for(let it=0;it<6500;it++){
   if(norm(rr)<Math.max(.0005,error*2e-7)){linear=true;break;}
   const ap=elastic(p);
   for(let i=0;i<n;i++)ap[i]+=damping*p[i];
   for(const {b,k} of active){const q=k*read(b,p);for(const [i,w] of b)ap[i]+=q*w;}
   const alpha=prior/sum(p,ap);
   if(!(alpha>0&&Number.isFinite(alpha)))break;
   for(let i=0;i<n;i++){direction[i]+=alpha*p[i];rr[i]-=alpha*ap[i];v[i]=rr[i]/diag[i];}
   const next=sum(rr,v),beta=next/prior;
   for(let i=0;i<n;i++)p[i]=v[i]+beta*p[i];
   prior=next;
  }
  if(!linear)throw Error('El equilibrio elástico 3D no convergió.');
  const before=energy(u),descent=sum(r,direction);let accepted=false;
  for(let s=1;s>=2**-28;s/=2){
   const next=u.map((a,i)=>a+s*direction[i]);
   if(energy(next)<=before-1e-4*s*descent||norm(residual(next))<error*.99){u=next;accepted=true;break;}
  }
  if(!accepted)break;
 }
 throw Error('El contacto 3D no alcanzó el equilibrio.');
}

function solidMesh(column,details,vector,divisions,radial,levels,headBands=1){
 const h=details.plateSide/2,t=details.plateThickness,w=jointDetail.washerWidth/2,r=jointDetail.washerHole/2;
 const pitch=details.anchorPitch/2,centers=[[-pitch,-pitch],[pitch,-pitch],[pitch,pitch],[-pitch,pitch]];
 const dx=column.depth*500,dy=column.width*500,fw=column.webThickness*500,tf=column.flangeThickness*1000;
 const cuts=[-pitch,pitch].flatMap(p=>seq(divisions+1,i=>p-w+2*w*i/divisions));
 const xs=axis([-h,h,-dx,-dx+tf,0,dx-tf,dx,...cuts],42),ys=axis([-h,h,-dy,-fw,0,fw,dy,...cuts],42);
 const cells=[],nodes=new Map(),rows=seq(10,()=>new Map()),springs=[],gauges=[];
 const material=stressMatrix(details.anchorE,.3);
 const footprint=(x,y)=>Math.abs(x)<=dx+1e-8&&(Math.abs(y)<=fw+1e-8||Math.abs(x)>=dx-tf-1e-8&&Math.abs(y)<=dy+1e-8);
 const node=(part,x,y,z)=>{
  const key=[part,x.toFixed(8),y.toFixed(8),z.toFixed(8)].join('/');
  if(!nodes.has(key)){
   const map=part==='p'&&z===t&&footprint(x,y)?[[[0,1],[5,-y/h]],[[1,1],[5,x/h]],[[2,1],[3,y/h],[4,-x/h]]]:seq(3,()=>{const i=rows.length;rows.push(new Map());return [[i,1]];});
   nodes.set(key,{part,x,y,z,map});
  }
  return nodes.get(key);
 };
 const coeff=(parts)=>{
  const result=new Map();
  for(const [map,factor] of parts)for(const [i,v] of map)add(result,i,v*factor);
  return [...result].filter(([,v])=>v);
 };
 const spring=(b,k,gap,kind,point,area,bolt)=>springs.push({b,k,gap,kind,point,area,bolt});
 function brick(part,xy,z0,z1,bolt){
  const maps=[z0,z1].flatMap(z=>xy.flatMap(([x,y])=>node(part,x,y,z).map));
  const ke=seq(24,()=>new Float64Array(24));
  integration(xy,z1-z0,(b,weight)=>{
   const db=material.map(row=>seq(24,j=>row.reduce((s,d,i)=>s+d*b[i][j],0)));
   for(let i=0;i<24;i++)for(let j=0;j<24;j++)for(let k=0;k<6;k++)ke[i][j]+=weight*b[k][i]*db[k][j];
  });
  maps.forEach((a,i)=>maps.forEach((b,j)=>{if(ke[i][j])for(const [p,u] of a)for(const [q,v] of b)add(rows[p],q,u*v*ke[i][j]);}));
  if(bolt>=0)cells.push({part,xy,z0,z1,maps,bolt});
 }
 const bed=new Map(),interfaces=centers.map(()=>new Map());
 function plate(xy,bolt){
  for(let z=0;z<levels;z++)brick('p',xy,t*z/levels,t*(z+1)/levels,bolt);
  integration(xy,1,(_,volume,shape)=>xy.forEach(([x,y],i)=>{
   add(bed,node('p',x,y,0),volume*shape[i]);
   if(bolt>=0)add(interfaces[bolt],node('p',x,y,t),volume*shape[i]);
  }));
 }
 for(let i=0;i<xs.length-1;i++)for(let j=0;j<ys.length-1;j++){
  const x=xs[i],xx=xs[i+1],y=ys[j],yy=ys[j+1];
  if(!centers.some(([p,q])=>Math.abs((x+xx)/2-p)<w&&Math.abs((y+yy)/2-q)<w))plate([[x,y],[xx,y],[xx,yy],[x,yy]],-1);
 }
 const pad=details.bearingE/details.bearingDepth,clearance=r-details.anchorDiameter/2;
 if(!(clearance>0&&washerBore>details.anchorDiameter&&washerBore<2*r))throw Error('Holgura del perno inválida.');
 centers.forEach(([x,y],bolt)=>{
  const inZone=(a,c)=>a>=c-w&&a<=c+w;
  const px=xs.filter(a=>inZone(a,x)),py=ys.filter(a=>inZone(a,y));
  const platePatch=patch(x,y,w,r,px,py,radial),washerPatch=patch(x,y,w,washerBore/2,px,py,radial);
  for(const {xy} of platePatch.cells)plate(xy,bolt);
  // Los nodos de interfaz de la arandela se crean con el anillo de la placa; se añade su voladizo interior.
  const inner=platePatch.bore;
  const washers=platePatch.cells.map(c=>({xy:c.xy,head:false}));
  const rings=seq(headBands+1,k=>inner.map(([a,b],i)=>{
   const [u,v]=washerPatch.bore[i];
   return k===0?[u,v]:k===headBands?[a,b]:[u+(a-u)*k/headBands,v+(b-v)*k/headBands];
  }));
  for(let k=0;k<headBands;k++)inner.forEach((_,i)=>{
   const j=(i+1)%inner.length;
   washers.push({xy:[rings[k+1][i],rings[k+1][j],rings[k][j],rings[k][i]],head:true});
  });
  const name='w'+bolt,top=t+washerThickness,head=new Map();
  for(const {xy,head:loaded} of washers){
   for(let i=0;i<Math.max(2,levels-1);i++){const n=Math.max(2,levels-1);brick(name,xy,t+washerThickness*i/n,t+washerThickness*(i+1)/n,bolt);}
   // La huella anular equivalente de la tuerca se conserva al dividirla en bandas.
   if(loaded)integration(xy,1,(_,vol,shape)=>xy.forEach(([a,b],i)=>add(head,node(name,a,b,top),vol*shape[i])));
  }
  for(const [p,area] of interfaces[bolt]){
   const q=node(name,p.x,p.y,t);
   spring(coeff([[p.map[2],1],[q.map[2],-1]]),details.anchorE/32*area,0,'washer',p,area,bolt);
  }
  for(const [p,area] of head)spring(coeff([[p.map[2],1],[[[6+bolt,1]],-1]]),details.anchorE/32*area,0,'head',p,area,bolt);
  spring([[6+bolt,1]],details.anchorE*details.anchorTensileArea/details.anchorStretchLength,0,'anchor',{x,y},1,bolt);
  function boreContact(points,part,z0,z1,subdivisions,gap){
   points.forEach(([a,b],i)=>{
    const chord=j=>Math.hypot(a-points[j][0],b-points[j][1]);
    const width=(chord((i+1)%points.length)+chord((i+points.length-1)%points.length))/2;
    const rn=Math.hypot(a-x,b-y),nx=(a-x)/rn,ny=(b-y)/rn;
    for(let j=0;j<=subdivisions;j++){
     const p=node(part,a,b,z0+(z1-z0)*j/subdivisions),area=width*(z1-z0)/subdivisions*(j===0||j===subdivisions?.5:1);
     const gradient=(u,v)=>coeff([[p.map[0],-u],[p.map[1],-v]]);
     spring(gradient(nx,ny),details.anchorE/32*area,gap,'bore',p,area,bolt);
     Object.assign(springs.at(-1),{gradient,cylinder:{originX:x,originY:y,radius:rn-gap}});
    }
   });
  }
  boreContact(inner,'p',0,t,levels,clearance);
  boreContact(washerPatch.bore,name,t,top,Math.max(2,levels-1),(washerBore-details.anchorDiameter)/2);
  for(const i of [0,Math.floor(inner.length/3),Math.floor(2*inner.length/3)]){
   const q=node(name,...inner[i],t);for(const [[d]] of q.map){add(rows[d],d,.001);gauges.push(d);}
  }
  add(rows[6+bolt],6+bolt,.001);gauges.push(6+bolt);
 });
 for(const [p,area] of bed)spring(coeff([[p.map[2],-1]]),pad*area,0,'bed',p,area);
 for(const d of [0,1,5]){add(rows[d],d,.001);gauges.push(d);}
 const load=new Float64Array(rows.length),initial=new Float64Array(rows.length);
 load.set(vector.map((v,i)=>-v*(i<3?1000:1e6/h)));
 const horiz=Math.hypot(vector[0],vector[1]);
 if(horiz){initial[0]=-vector[0]/horiz*(clearance+.20);initial[1]=-vector[1]/horiz*(clearance+.20);}
 for(const p of nodes.values())if(p.part==='p'&&p.map[0].length===1){
  // Solo los nodos de placa comparten el desplazamiento inicial de asiento.
  const key=p.map[0][0][0];initial[key]=initial[0];initial[p.map[1][0][0]]=initial[1];
 }
 const solved=solve(rows,springs,load,initial),{u,closure}=solved;
 const peaks={p:{value:0},w:{value:0}},bore={p:0,w:0};
 for(const c of cells){
  const d=c.maps.map(b=>b.reduce((s,[i,k])=>s+k*u[i],0)),kind=c.part==='p'?'p':'w';
  integration(c.xy,c.z1-c.z0,(b,_,shape,q)=>{
   const strain=b.map(row=>sum(row,d)),[x,y,z,xy,yz,xz]=material.map(row=>sum(row,strain));
   const vm=Math.sqrt(((x-y)**2+(y-z)**2+(z-x)**2)/2+3*(xy*xy+yz*yz+xz*xz));
   if(vm>peaks[kind].value)peaks[kind]={value:vm,bolt:c.bolt+1,
    point:[c.xy.reduce((s,p,i)=>s+p[0]*shape[i],0),c.xy.reduce((s,p,i)=>s+p[1]*shape[i],0),c.z0+(1+q)*(c.z1-c.z0)/2]};
  });
 }
 const anchors=Array(4).fill(0);let bedArea=0;
 for(const sp of springs){
  const force=sp.k*Math.max(0,closure(sp,u));
  if(sp.kind==='anchor')anchors[sp.bolt]=force/1000;
  if(sp.kind==='bore'){const kind=sp.point.part==='p'?'p':'w';bore[kind]=Math.max(bore[kind],force/sp.area);}
  if(sp.kind==='bed'&&force>0)bedArea+=sp.area;
 }
 const gaugeForce=gauges.reduce((s,i)=>s+Math.abs(.001*u[i]),0)/1000;
 if(gaugeForce>1e-4)throw Error('La estabilización numérica de la base supera la tolerancia.');
 return {divisions,radial,levels,headBands,dofs:rows.length,peaks,bore,anchors,bedArea,iterations:solved.iterations,residual:solved.error/1000,gaugeForce,clearance};
}

const refinements=[[2,2,2],[3,3,3],[4,4,4]];
const localRefinements=[[5,5,5,2],[6,6,6,3]];

function summarize(critical,meshes){
 const last=meshes.at(-1),previous=meshes.at(-2),tolerance=.05;
 const metric=(a,b)=>Math.abs(a-b)/Math.max(a,1e-9);
 const variation={plate:metric(last.peaks.p.value,previous.peaks.p.value),washer:metric(last.peaks.w.value,previous.peaks.w.value),bore:metric(last.bore.p,previous.bore.p)};
 return {case:critical.case,vector:critical.vector,meshes,variation,tolerance,washerThickness,washerBore,
  converged:{plate:variation.plate<=tolerance&&last.peaks.p.bolt===previous.peaks.p.bolt,
   washer:variation.washer<=tolerance&&last.peaks.w.bolt===previous.peaks.w.bolt,bore:variation.bore<=tolerance}};
}

async function runSolidBase(column,details,critical,{refined=false,reference=[]}={}){
 const selected=refined?[...(reference.length?[]:[refinements.at(-1)]),...localRefinements]:refinements;
 const meshes=await Promise.all(selected.map(mesh=>new Promise((resolve,reject)=>{
  const worker=new Worker(__filename,{workerData:{column,details,critical,mesh}});
  worker.once('message',resolve);worker.once('error',reject);
  worker.once('exit',code=>{if(code)reject(Error('El análisis 3D de la placa terminó sin resultados.'));});
 })));
 return summarize(critical,refined?[...reference,...meshes]:meshes);
}

if(!isMainThread){const {column,details,critical,mesh}=workerData;parentPort.postMessage(solidMesh(column,details,critical.vector,...mesh));}
module.exports={solidMesh,runSolidBase,integration};
