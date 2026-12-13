'use strict';

const {jointDetail,baseWeldGroup,baseLocalActions}=require('./galpon-details');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const gauss=[-1/Math.sqrt(3),1/Math.sqrt(3)];
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const norm=a=>Math.sqrt(dot(a,a));
const range=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));

function axis(side,breaks,step){
 const cuts=[...new Set([-side/2,...breaks,side/2])].sort((a,b)=>a-b);
 return cuts.slice(1).flatMap((x,i)=>{
  const n=Math.ceil((x-cuts[i])/step);
  return range(n,k=>cuts[i]+(x-cuts[i])*k/n);
 }).concat(side/2);
}

function geometry(u,v,corners){
 const shape=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>[
  (1+a*u)*(1+b*v)/4,a*(1+b*v)/4,b*(1+a*u)/4
 ]);
 let xu=0,yu=0,xv=0,yv=0;
 shape.forEach(([,du,dv],i)=>{const {x,y}=corners[i];xu+=x*du;yu+=y*du;xv+=x*dv;yv+=y*dv;});
 const det=xu*yv-xv*yu;
 if(det<=0)throw Error('La malla de placa contiene un elemento invertido.');
 return {shape,xu,yu,xv,yv,det};
}

function shearTies(corners,half){
 const tie=(u,v,axis)=>{
  const {shape,xu,yu,xv,yv}=geometry(u,v,corners);
  return shape.flatMap(([n,du,dv])=>axis===0?[du,-n*xu/half,-n*yu/half]:[dv,-n*xv/half,-n*yv/half]);
 };
 return [tie(0,-1,0),tie(0,1,0),tie(-1,0,1),tie(1,0,1)];
}

function elementFields(u,v,corners,half,ties){
 const {shape,xu,yu,xv,yv,det}=geometry(u,v,corners);
 const grads=shape.map(([,du,dv])=>[(yv*du-yu*dv)/det,(-xv*du+xu*dv)/det]);
 const bending=[grads.flatMap(([dx])=>[0,dx/half,0]),grads.flatMap(([,dy])=>[0,0,dy/half]),
  grads.flatMap(([dx,dy])=>[0,dy/half,dx/half])];
 // Los cortantes covariantes se interpolan desde los cuatro puntos medios MITC4.
 const gu=ties[0].map((a,i)=>((1-v)*a+(1+v)*ties[1][i])/2);
 const gv=ties[2].map((a,i)=>((1-u)*a+(1+u)*ties[3][i])/2);
 const shear=[gu.map((g,i)=>(yv*g-yu*gv[i])/det),gu.map((g,i)=>(xu*gv[i]-xv*g)/det)];
 return {bending,shear,det,shape};
}

function solveLinear(matrix,springs,active,rhs){
 const n=rhs.length,diagonal=matrix.diagonal.slice();
 const enabled=springs.filter((_,i)=>active[i]);
 for(const {b,k} of enabled)for(const [i,v] of b)diagonal[i]+=k*v*v;
 const apply=v=>{
  const out=matrix.apply(v);
  for(const {b,k} of enabled){let s=0;for(const [i,w] of b)s+=v[i]*w;for(const [i,w] of b)out[i]+=k*w*s;}
  return out;
 };
 const answer=new Float64Array(n),r=Float64Array.from(rhs),z=r.map((v,i)=>v/diagonal[i]),p=Float64Array.from(z);
 let previous=dot(r,z);
 const limit=Math.max(1e-6,norm(rhs)*2e-10);
 for(let iteration=0;iteration<10000;iteration++){
  if(norm(r)<limit)return answer;
  const ap=apply(p),alpha=previous/dot(p,ap);
  if(!Number.isFinite(alpha)||alpha<=0)break;
  for(let i=0;i<n;i++){answer[i]+=alpha*p[i];r[i]-=alpha*ap[i];z[i]=r[i]/diagonal[i];}
  const next=dot(r,z),beta=next/previous;
  for(let i=0;i<n;i++)p[i]=z[i]+beta*p[i];
  previous=next;
 }
 throw Error('No convergió la solución elástica de la placa.');
}

function deformation(rows,springs,rhs){
 const read=(b,d)=>{let sum=0;for(const [i,v] of b)sum+=v*d[i];return sum;};
 const offsets=new Int32Array(rows.length+1),indices=[],values=[];
 rows.forEach((row,i)=>{offsets[i]=indices.length;for(const [j,v] of row){indices.push(j);values.push(v);}});
 offsets[rows.length]=indices.length;
 const columns=Int32Array.from(indices),coefficients=Float64Array.from(values);
 const matrix={diagonal:Float64Array.from(rows,(row,i)=>row.get(i)||0),apply(d){
  return Float64Array.from(rows,(_,i)=>{let sum=0;for(let j=offsets[i];j<offsets[i+1];j++)sum+=coefficients[j]*d[columns[j]];return sum;});
 }};
 const active=springs.map(()=>true);
 let current=new Float64Array(rhs.length);
 function residual(d){
  const forces=matrix.apply(d);
  for(const {b,k,tension} of springs){
   const w=read(b,d),force=k*(tension?Math.min(0,w):Math.max(0,w));
   for(const [i,v] of b)forces[i]+=v*force;
  }
  return forces.map((v,i)=>rhs[i]-v);
 }
 function energy(d){
  let value=.5*dot(d,matrix.apply(d))-dot(d,rhs);
  for(const {b,k,tension} of springs){const w=read(b,d);if(tension?w<0:w>0)value+=.5*k*w*w;}
  return value;
 }
 for(let iteration=0;iteration<100;iteration++){
  const r=residual(current),error=norm(r);
  if(error<1e-4)return {current,read,iterations:iteration};
  const step=solveLinear(matrix,springs,active,r),initial=energy(current),descent=dot(r,step);
  let accepted=false;
  for(let scale=1;scale>=2**-25;scale/=2){
   const next=current.map((v,i)=>v+scale*step[i]);
   if(energy(next)<=initial-.0001*scale*descent||norm(residual(next))<error*.99){current=next;accepted=true;break;}
  }
  if(!accepted)break;
  springs.forEach(({b,tension},i)=>{const w=read(b,current);active[i]=tension?w<=0:w>=0;});
 }
 throw Error('No convergió el contacto unilateral de la placa flexible.');
}

function flexibleMesh(column,details,vector,step,localStep=step){
 const side=details.plateSide,half=side/2,pitch=details.anchorPitch/2;
 const h=jointDetail.washerHole/2,w=jointDetail.washerWidth/2;
 const depth=column.depth*500,width=column.width*500,web=column.webThickness*500,flange=column.flangeThickness*1000;
 const divisions=2*Math.ceil(w/localStep),radial=Math.ceil((Math.SQRT2*w-h)/localStep);
 const boltCuts=[-pitch,pitch].flatMap(p=>range(divisions+1,i=>p-w+2*w*i/divisions));
 const xs=axis(side,[-depth,-depth+flange,0,depth-flange,depth,...boltCuts],step);
 const ys=axis(side,[-width,-web,0,web,width,...boltCuts],step);
 const centers=[[-pitch,-pitch],[pitch,-pitch],[pitch,pitch],[-pitch,pitch]];
 const nearest=(x,y,offset)=>centers.findIndex(([a,b])=>Math.abs(x-a)<offset&&Math.abs(y-b)<offset);
 const footprint=(x,y)=>Math.abs(x)<=depth+1e-8&&(Math.abs(y)<=web+1e-8||Math.abs(x)>=depth-flange-1e-8&&Math.abs(y)<=width+1e-8);
 const nodes=new Map(),elements=[],rows=range(15,()=>new Map()),washer=centers.map(()=>({nodes:new Map(),area:0}));
 const springs=[];
 const areaByNode=new Map();
 const getNode=(key,x,y)=>{
  if(!nodes.has(key)){
   const map=footprint(x,y)?[[[0,1],[1,x/half],[2,y/half]],[[1,1]],[[2,1]]]:range(3,()=>{
    const id=rows.length;rows.push(new Map());return [[id,1]];
   });
   nodes.set(key,{x,y,map});
  }
  return nodes.get(key);
 };
 const grid=(i,j)=>getNode(i*ys.length+j,xs[i],ys[j]);
 const add=(row,i,value)=>row.set(i,(row.get(i)||0)+value);
 const nu=.30,e=details.anchorE,t=details.plateThickness;
 const d=e*t**3/(12*(1-nu**2)),s=5/6*e*t/(2*(1+nu));
 function addElement(corners,bolt=-1,bore=false){
  const maps=corners.flatMap(n=>n.map),ties=shearTies(corners,half);
  const gp=gauss.flatMap(u=>gauss.map(v=>elementFields(u,v,corners,half,ties)));
  elements.push({corners,maps,ties,gp:bolt>=0?gp:null,bolt,bore});
  const local=range(12,()=>new Float64Array(12));
  for(const {bending:[xx,yy,xy],shear:[sx,sy],det,shape} of gp){
   corners.forEach((node,i)=>{
    const area=det*shape[i][0];
    add(areaByNode,node,area);
    if(bolt>=0){add(washer[bolt].nodes,node,area);washer[bolt].area+=area;}
   });
   for(let a=0;a<12;a++)for(let b=0;b<12;b++)local[a][b]+=det*(
    d*(xx[a]*xx[b]+yy[a]*yy[b]+nu*(xx[a]*yy[b]+yy[a]*xx[b])+(1-nu)/2*xy[a]*xy[b])+s*(sx[a]*sx[b]+sy[a]*sy[b]));
  }
  maps.forEach((left,a)=>maps.forEach((right,b)=>{
   if(local[a][b]!==0)for(const [i,u] of left)for(const [j,v] of right)add(rows[i],j,u*v*local[a][b]);
  }));
 }
 for(let i=0;i<xs.length-1;i++)for(let j=0;j<ys.length-1;j++){
  if(nearest((xs[i]+xs[i+1])/2,(ys[j]+ys[j+1])/2,w)>=0)continue;
  addElement([grid(i,j),grid(i+1,j),grid(i+1,j+1),grid(i,j+1)]);
 }
 let holeSagitta=0,holeSegments=Infinity;
 centers.forEach(([x,y],bolt)=>{
  const i0=xs.indexOf(x-w),i1=xs.indexOf(x+w),j0=ys.indexOf(y-w),j1=ys.indexOf(y+w);
  if(Math.min(i0,i1,j0,j1)<0)throw Error('Faltan nodos en el borde de la arandela.');
  if(Math.min(i0,i1,j0,j1)<0)throw Error('Faltan nodos en el borde de la arandela.');
  const boundary=[...range(i1-i0,i=>grid(i0+i,j0)),...range(j1-j0,j=>grid(i1,j0+j)),
   ...range(i1-i0,i=>grid(i1-i,j1)),...range(j1-j0,j=>grid(i0,j1-j))];
  if(boundary.length<8)throw Error('La arandela no tiene un contorno de malla conforme.');
  holeSegments=Math.min(holeSegments,boundary.length);
  const rings=range(radial,layer=>boundary.map((node,i)=>{
   const radius=Math.hypot(node.x-x,node.y-y),factor=(h+(radius-h)*layer/radial)/radius;
   return getNode(`${bolt}/${layer}/${i}`,x+(node.x-x)*factor,y+(node.y-y)*factor);
  })).concat([boundary]);
  for(const [i,a] of rings[0].entries()){
   const b=rings[0][(i+1)%boundary.length];
   holeSagitta=Math.max(holeSagitta,h-Math.hypot((a.x+b.x)/2-x,(a.y+b.y)/2-y));
  }
  for(let layer=0;layer<radial;layer++)for(let i=0;i<boundary.length;i++){
   const j=(i+1)%boundary.length;
   addElement([rings[layer+1][i],rings[layer+1][j],rings[layer][j],rings[layer][i]],bolt,layer===0);
  }
 });
 const bedding=details.bearingE/details.bearingDepth;
 for(const [node,area] of areaByNode)springs.push({b:node.map[0],k:bedding*area,area,x:node.x,y:node.y,kind:'bed',tension:false});
 washer.forEach(({nodes},i)=>{
  const [x,y]=centers[i],z=3+3*i;
  const k=details.anchorE*details.anchorTensileArea/details.anchorStretchLength;
  springs.push({b:[[z,1]],k,kind:'anchor',tension:true});
  for(const [node,area] of nodes)springs.push({b:[[z,1],[z+1,(node.x-x)/w],[z+2,(node.y-y)/w],...node.map[0].map(([q,v])=>[q,-v])],
   k:bedding*area,kind:'washer',bolt:i,area,tension:false});
  // Regularización de los tres movimientos de la arandela cuando todos sus contactos están abiertos.
  for(let j=z;j<z+3;j++)add(rows[j],j,1e-5);
 });
 const [fx,fy,fz,mx,my]=vector;
 // De la cara analítica a la interfaz. La compresión es positiva hacia el hormigón.
 const planeMx=mx+fy*t/1000,planeMy=my-fx*t/1000;
 const rhs=new Float64Array(rows.length);
 rhs.set([1000*fz,-1e6*planeMy/half,1e6*planeMx/half]);
 const {current,read,iterations}=deformation(rows,springs,rhs);
 const contact=springs.filter(v=>v.kind==='bed').map(v=>({...v,force:v.k*Math.max(0,read(v.b,current))}));
 const anchors=springs.filter(v=>v.kind==='anchor').map(v=>v.k*Math.max(0,-read(v.b,current))/1000);
 const washerForces=centers.map(()=>0),washerAreas=centers.map(()=>0);
 for(const {b,k,kind,bolt,area} of springs){
  if(kind!=='washer')continue;
  const compression=Math.max(0,read(b,current));
  washerForces[bolt]+=k*compression/1000;
  if(compression>0)washerAreas[bolt]+=area;
 }
 const washerResidual=Math.max(...anchors.map((f,i)=>Math.abs(f-washerForces[i])));
 if(washerResidual>1e-6)throw Error('Una arandela no equilibra la tracción del perno.');
 const reactions=[0,0,0];let contactArea=0,peakPressure=0;
 for(const {area,force,x,y} of contact){
  reactions[0]+=force;reactions[1]+=force*x/half;reactions[2]+=force*y/half;
  if(force>0){contactArea+=area;peakPressure=Math.max(peakPressure,force/area);}
 }
 // El reparto de cada arandela es simétrico, por lo que su resultante pasa por el perno.
 anchors.forEach((force,i)=>{reactions[0]-=1000*force;reactions[1]-=1000*force*centers[i][0]/half;reactions[2]-=1000*force*centers[i][1]/half;});
 const equilibrium=norm(reactions.map((v,i)=>(v-rhs[i])/1000));
 if(equilibrium>1e-6)throw Error('La placa flexible no equilibra axial y momentos de la interfaz.');
 const boltStress=centers.map(()=>0),averageStress=centers.map(()=>0),boreStress=centers.map(()=>0);
 for(const el of elements){
  if(el.bolt<0)continue;
  const dis=el.maps.map(b=>read(b,current));
  const vonMises=({bending})=>{
   const [kx,ky,kxy]=bending.map(b=>dot(b,dis));
   const scale=6*d/t**2,sx=scale*(kx+nu*ky),sy=scale*(ky+nu*kx),tau=scale*(1-nu)*kxy/2;
   return Math.sqrt(sx*sx+sy*sy-sx*sy+3*tau*tau);
  };
  for(const point of el.gp){
   const stress=vonMises(point);
   boltStress[el.bolt]=Math.max(boltStress[el.bolt],stress);
   averageStress[el.bolt]+=stress*point.det/washer[el.bolt].area;
  }
  if(el.bore)for(const u of gauss)boreStress[el.bolt]=Math.max(boreStress[el.bolt],vonMises(elementFields(u,1,el.corners,half,el.ties)));
 }
 const plateArea=[...areaByNode.values()].reduce((a,b)=>a+b,0);
 return {step,localStep,holeSegments,holeSagitta,holeArea:(side**2-plateArea)/4,elements:elements.length,iterations,equilibrium,
  anchors,washerResidual,washerContact:washerAreas.map((a,i)=>a/washer[i].area),boltStress,boreStress,averageStress,peakPressure,
  contactFraction:contactArea/plateArea,maximumGap:Math.max(0,...[...nodes.values()].map(n=>-read(n.map[0],current)))};
}

function compareFlexibleBase(column,details,critical){
 const meshes=[15,10,7.5,5].map(step=>flexibleMesh(column,details,critical.vector,24,step));
 const fine=meshes.at(-1),previous=meshes.at(-2);
 const peak=m=>Math.max(...m.boltStress,...m.boreStress),variation=Math.abs(peak(fine)-peak(previous))/Math.max(peak(fine),1e-9);
 const controllingBolt=m=>m.boltStress.findIndex((p,i)=>Math.max(p,m.boreStress[i])===peak(m));
 const tolerance=.05;
 const averaged=m=>Math.max(...m.averageStress);
 const weld=baseLocalActions(column,details,baseWeldGroup(column,jointDetail.baseWeld),{
  vector:critical.vector,anchorTension:Math.max(...fine.anchors),maximumPressure:fine.peakPressure
 });
 return {case:critical.case,vector:critical.vector,meshes,stressLimit:.90*details.plateFy,variation,tolerance,
  converged:variation<=tolerance&&controllingBolt(fine)===controllingBolt(previous),peakBolt:controllingBolt(fine)+1,
  averageVariation:Math.abs(averaged(fine)-averaged(previous))/Math.max(averaged(fine),1e-9),
  weld:{demand:weld.weldStress,capacity:.75*.60*details.electrode},
  strip:{rigid:critical.demand,flexible:weld.plateMoment,capacity:critical.capacity}};
}

function runFlexibleBase(column,details,critical){
 return new Promise((resolve,reject)=>{
  const worker=new Worker(__filename,{workerData:{column,details,critical}});
  worker.once('message',resolve);
  worker.once('error',reject);
  worker.once('exit',code=>{if(code)reject(Error('El cálculo local de placa terminó sin resultados.'));});
 });
}

if(!isMainThread){
 const {column,details,critical}=workerData;
 parentPort.postMessage(compareFlexibleBase(column,details,critical));
}

module.exports={compareFlexibleBase,flexibleMesh,runFlexibleBase};
