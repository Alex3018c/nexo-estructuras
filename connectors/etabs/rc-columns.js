'use strict';
// NEC-SE-HM 4.3. ACI 318M-14 18.7, 18.8, 21.2 y 22. MPa, mm, kN y kN·m.
const {plane}=require('./rc-plane');
const seismicEngine=require('./rc-seismic');
const area=d=>Math.PI*d*d/4;
function compare(data,plan,report,columns){
 if(!data)return;
 if(data.sourceHash!==plan.sourceHash||!data.version||data.version!==report.etabsFileVersion||
    data.code!=='ACI 318-14'||!Array.isArray(data.rows)||!data.rows.length)
  throw Error('Contraste de columnas de otra revisión, versión o norma.');
 const rows=new Map(columns.map(c=>[c.id,[]]));
 for(const r of data.rows){
  if(!rows.has(r.column)||r.frame!==report.elementMap?.[r.column]||!r.frame||r.mode!==1||r.error||r.warning||
    !Number.isFinite(r.station)||![r.ratio,r.area,r.av2,r.av3].every(v=>Number.isFinite(v)&&v>=0))
   throw Error('Fila de columna ETABS incompatible, sin verificación o con avisos.');
  rows.get(r.column).push(r);
 }
 for(const c of columns){
  if(!c.available)continue;
  const external=rows.get(c.id);
  const near=(x,y)=>Math.abs(x.station-y.station)<1e-6;
  if(!external.length||c.checks.some(p=>external.filter(r=>near(p,r)).length!==1))
   throw Error('Estaciones incompletas o repetidas en '+c.id);
  const cage=data.cages?data.cages[c.id]:data.db;
  if(data.cages&&(cage?.nx!==c.g.nx||cage?.ny!==c.g.ny))
   throw Error('Distribución de barras incompatible en '+c.id);
  c.contrast=external.map(r=>{
   const same=c.checks.filter(p=>near(p,r)&&'NX_B_'+p.combo===r.combo);
   // CSI tabula cada barra métrica a 0,1 mm² antes de sumar la jaula.
   const tabulated=c.g.n*Math.round(area(c.g.dia)*10)/10;
   const sameArea=Math.abs(c.g.as-r.area)<=1||data.cages&&Math.abs(tabulated-r.area)<.005;
   if(same.length!==1||!sameArea||cage?.dia!==c.g.dia)
    throw Error('Corte, combinación o armado incompatible en '+c.id);
   const p=same[0];
   return {combo:r.combo,station:r.station,etabs:r.ratio,section:p.original,sectionDelta:p.original==null?null:p.original-r.ratio,nexo:p.ratio,delta:p.ratio==null?null:p.ratio-r.ratio,
    as:r.area,av2:r.av2,av3:r.av3};
  });
 }
 return {code:data.code,version:data.version,rows:data.rows.length,sha256:require('node:crypto').createHash('sha256').update(JSON.stringify(data.rows)).digest('hex')};
}
function design(plan,results,beams,inputs,targets=null,seismic){
 const cfg=plan.rcBeams,o=inputs.columns,columns=[],joints=[],models=new Map();
 const node=id=>plan.nodes.find(x=>x.id===id);
 const strength=plan.static.combinations.filter(c=>c.purpose==='strength');
 for(const b of plan.elements.filter(x=>x.type==='column')){
  const section=plan.sections.find(s=>s.id===b.section);
  if(!section||!plan.materials.some(m=>m.id===section.material&&m.type==='concrete'))continue;
  const col={...b,available:false};columns.push(col);
  const mat=cfg.sections.find(s=>s.material===section.material),a=node(b.start),z=node(b.end);
  if(!mat||!Number.isFinite(mat.E)||mat.E<=0||cfg.Es*.005<=cfg.fy||section.shape!=='RECT'||a.x!==z.x||a.y!==z.y||a.z>=z.z||b.angle||b.insertion||b.releases){
   col.reason='Se requiere columna rectangular vertical ascendente, centrada, sin giro ni liberaciones y hormigón verificado.';continue;
  }
  const s={w:section.width*1000,h:section.depth*1000,length:(z.z-a.z)*1000,fc:mat.fc,fy:cfg.fy,Es:cfg.Es};
  const {h,w,length}=s;
  if(Math.min(h,w)<300||Math.min(h,w)<.4*Math.max(h,w)){
   col.reason='Sección fuera de límites geométricos del pórtico especial.';continue;
  }
  const cuts=[];
  for(const combo of strength){
   const rows=results.combinations.find(c=>c.case===combo.id).frameForces.filter(r=>r.frame===b.id);
   if(![0,length/1000].every(x=>rows.some(r=>Math.abs(r.station-x)<1e-6))||
    rows.some(r=>r.localAxesAngle!==0||!Number.isFinite(r.station)||r.station<0||r.station>length/1000+1e-6||
     !Array.isArray(r.force)||r.force.length!==6||!r.force.every(Number.isFinite))){
    col.reason='Cortes incompletos o ejes locales incompatibles en '+combo.id;break;
   }
   for(const r of rows)cuts.push({combo:combo.id,station:r.station,force:r.force,element:r.element,seismic:r.seismic});
  }
  if(col.reason)continue;
  const directions=seismicEngine.column(plan,b,cuts,seismic);
  const priority=cuts.map((c,i)=>({i,demand:c.scp?.value??0})).sort((a,b)=>b.demand-a.demand);
  for(const g of arrangements(s,o,inputs)){
   const capacity=directions?seismicEngine.capacity(directions,surface({...s,...g,fy:1.25*s.fy}),o.short):undefined;
   const ties=confine(s,g,o,cuts,capacity);
   if(!ties.ok&&col.available)continue;
   const model=surface({...s,...g});
   // Solo se conserva completo el primer candidato fallido. Descartar los
   // siguientes en el primer corte incompatible evita resolver rayos innecesarios.
   const checks=[];
   for(const {i} of priority){
    const c=cuts[i];
    const p=-c.force[0],m2=c.force[4],m3=c.force[5];
    const actual=model.check(p,m2,m3);
    // Sensibilidad local P-δ con Cm=1 y EI=0,4 Ec Ig/(1+1), sin sustituir el análisis global.
    const pc=dim=>Math.PI**2*.2*mat.E*w*h*dim**2/12/(o.k*length)**2/1000;
    const magnify=dim=>1/Math.max(1e-9,1-Math.max(0,p)/(.75*pc(dim)));
    const d2=magnify(w),d3=magnify(h);
    const cases=[{...actual,case:'P–M2–M3'}];
    if(p>0){
     if(o.k*length*Math.sqrt(12)/Math.min(w,h)>22)
      cases.push({...model.check(p,d2*m2,d3*m3),case:'P–δ local'});
     cases.push({...model.check(p,p*(15+.03*w)/1000,0),case:'emin M2'});
     cases.push({...model.check(p,0,p*(15+.03*h)/1000),case:'emin M3'});
    }
    if(c.scp){
     const m2d=c.scp.m===4?Math.max(Math.abs(m2),c.scp.value):Math.abs(m2);
     const m3d=c.scp.m===5?Math.max(Math.abs(m3),c.scp.value):Math.abs(m3);
     const slender=o.k*length*Math.sqrt(12)/Math.min(w,h)>22;
     cases.push({...model.check(p,m2d*(slender?d2:1),m3d*(slender?d3:1)),case:'SCP'});
    }
    if(c.oblique?.length){
     // Envolvente de las proyecciones sin descontar la flexión transversal.
     let a2=Math.abs(m2),a3=Math.abs(m3);
     for(const q of c.oblique){
      const {x,y}=q.plane;
      a2=Math.max(a2,Math.abs(y*q.value)+Math.abs(x*q.projection.normal));
      a3=Math.max(a3,Math.abs(x*q.value)+Math.abs(y*q.projection.normal));
     }
     const slender=o.k*length*Math.sqrt(12)/Math.min(w,h)>22;
     cases.push({...model.check(p,a2*(slender?d2:1),a3*(slender?d3:1)),case:'SCP oblicuo',a2,a3});
    }
    const row={...c,d2,d3,original:actual.ratio,...cases.reduce((a,b)=>(a.ratio??Infinity)>=(b.ratio??Infinity)?a:b)};
    if(col.available&&(row.ratio==null||row.ratio>1||row.error>.005||Math.max(d2,d3)>=1e8))break;
    checks[i]=row;
   }
   if(checks.length!==cuts.length||checks.includes(undefined))continue;
   const critical=checks.reduce((a,b)=>(a.ratio??Infinity)>=(b.ratio??Infinity)?a:b);
   const hierarchy=(targets?.get(b.id)||[]).every(t=>checks.filter(r=>Math.abs(r.station-t.end)<1e-6)
    .every(r=>model.nominal(-r.force[0],t.axis)>=t.min));
   const valid=checks.every(c=>Math.max(c.d2,c.d3)<1e8)&&hierarchy&&ties.ok&&critical.ratio!=null&&critical.ratio<=1&&checks.every(c=>!(c.error>.005));
   if(!valid&&col.available)continue;
   const slender=o.k*length*Math.sqrt(12)/Math.min(h,w);
   Object.assign(col,{available:true,capacity,valid,s,g,ties,checks,critical,slender,cap:model.cap,tension:model.tension,
    secondOrder:slender>22,interaction:[0,Math.PI/4,Math.PI/2].map(angle=>Array.from({length:41},(_,i)=>model.point(angle,Math.max(w,h)*Math.pow(10,-1.5+i/20))))});
   models.set(b.id,model);
   if(valid)break;
  }
  if(col.available){
   col.torsionPending=cuts.some(r=>Math.abs(r.force[3])>1e-5);
   col.highAxial=cuts.some(r=>-r.force[0]*1000>.3*h*w*s.fc);
  }
  if(!col.available)col.reason='Sin distribución viable para cuantía, separación y diámetros indicados.';
 }
 for(const n of plan.nodes){
  const attached=columns.filter(c=>c.end===n.id||c.start===n.id);
  const framing=beams.filter(b=>b.start===n.id||b.end===n.id);
  if(!attached.length||!framing.length)continue;
  const joint={id:n.id,columns:attached.map(x=>x.id),beams:framing.map(x=>x.id),directions:[]};
  joints.push(joint);
  if(attached.some(c=>!c.available)||framing.some(b=>!b.detail.available)){
   joint.reason='Falta un detalle de viga o columna.';continue;
  }
  const frames=framing.map(b=>{
   const r=node(b.start===n.id?b.end:b.start),e=plan.elements.find(x=>x.id===b.id);
   const vector=plane(n,r);
   return {b,dir:vector.key,vector,sign:vector.sign,released:e.releases?.[b.start===n.id?'i':'j']?.m3};
  });
  const {h,w,fc}=attached[0].s;
  if(frames.some(f=>!f.dir)||attached.some(c=>c.s.h!==h||c.s.w!==w||c.s.fc!==fc)){
   joint.reason='Revisar dirección de vigas o transición de secciones.';continue;
  }
  const faces=new Set(frames.filter(f=>!f.released&&f.b.detail.w>=.75*(f.dir==='X'?w:h)).map(f=>f.dir+f.sign));
  const factor=frames.some(f=>f.vector.x&&f.vector.y)?1:faces.size===4?1.7:faces.size===3||faces.size===2&&[...faces][0][0]===[...faces][1][0]?1.2:1;
  joint.depth=Math.max(...framing.map(b=>b.detail.h));
  joint.pitch=Math.min(...attached.map(c=>c.ties.pitch));
  joint.hoops=Math.min(...attached.map(c=>c.ties.stations.filter(x=>x<=joint.depth).length));
  joint.pending=attached.some(c=>!c.valid||c.highAxial||c.torsionPending)||framing.some(b=>!b.detail.shear?.withinLimits||b.detail.hingeCheck?.ok===false);
  for(const dir of new Set(frames.map(f=>f.dir))){
   const sides=frames.filter(f=>f.dir===dir&&!f.released);
   if(!sides.length)continue;
   const axis=dir==='X'?3:dir==='Y'?2:sides[0].vector,depth=axis===3?h:axis===2?w:Math.min(h,w),width=axis===3?w:axis===2?h:Math.min(h,w);
   const aj=depth*Math.min(width,...sides.map(f=>f.b.detail.w+depth));
   const shearCapacity=.75*factor*Math.sqrt(fc)*aj/1000;
   const moments=strength.map(({id})=>{
    let sum=0;
    for(const c of attached){
     const end=c.end===n.id?c.s.length/1000:0;
     const vals=c.checks.filter(r=>r.combo===id&&Math.abs(r.station-end)<1e-6).map(r=>models.get(c.id).nominal(-r.force[0],axis));
     if(!vals.length||vals.includes(null))return {id,sum:null};
     sum+=Math.min(...vals);
    }
    return {id,sum};
   });
   const weak=moments.reduce((a,b)=>(a.sum??-1)<(b.sum??-1)?a:b);
   const demands=[-1,1].map(sign=>{
    let mn=0,force=0,probable=0;
    for(const f of sides){
     const d=f.b.detail,l=d.lines[f.sign===sign?0:1],t=l.n*area(l.dia)*cfg.fy;
     const face=d.curvature?.faces[f.sign===sign?0:1];
     if(face){
      mn+=face.nominal.peak.m;
      probable+=d.hingeCheck?.ends[f.b.start===n.id?0:1].face?.[f.sign===sign?0:1]??face.probable.peak.m;
      force+=face.probable.peak.tension;
      continue;
     }
     const concrete=cfg.sections.find(s=>s.id===f.b.section);
     mn+=t*(d.h-d.cover-d.tie-l.dia/2-t/(2*.85*concrete.fc*d.w))/1e6;
     probable+=1.25*t*(d.h-d.cover-d.tie-l.dia/2-1.25*t/(2*.85*concrete.fc*d.w))/1e6;
     force+=1.25*t/1000;
    }
    // Referencia CSI ACI 318-14 §3.6. Inflección a media altura, sin descuento en cubierta.
    const upper=attached.find(c=>c.start===n.id),lower=attached.find(c=>c.end===n.id);
    const vc=upper&&lower?probable*2000/(upper.s.length+lower.s.length):0;
    return {sign,mn,force,probable,vc};
   });
   const mb=Math.max(...demands.map(x=>x.mn)),vj=Math.max(...demands.map(x=>x.force));
   const csiFactor=(factor===1.7?20:factor===1.2?15:12)*Math.sqrt(.006894757293168);
   const referenceShear=Math.max(...demands.map(x=>Math.abs(x.force-x.vc)))/(.85*csiFactor*Math.sqrt(fc)*aj/1000);
   const ratio=weak.sum>0?1.2*mb/weak.sum:null;
   const anchorage=sides.every(f=>f.b.detail.lines.every(l=>{
    const end=l[f.b.start===n.id?'left':'right'];
    return end.type==='pasante'?depth>=20*l.dia:end.ok!==false&&end.reach+l.dia/2<=depth-o.cover-o.tie+1e-7;
   }));
   joint.directions.push({dir,axis,aj,factor,weak,demands,mb,ratio,referenceShear,shearCapacity,vj,shearRatio:vj/shearCapacity,anchorage});
  }
  if(!joint.directions.length)joint.reason='Sin vigas con continuidad de momento.';
 }
 if(!targets){
  const required=new Map();
  for(const j of joints)for(const d of j.directions){
   if(!(d.ratio>1))continue;
   for(const id of j.columns){
    const c=columns.find(x=>x.id===id);
    if(!required.has(id))required.set(id,[]);
    required.get(id).push({axis:d.axis,end:c.start===j.id?0:c.s.length/1000,min:1.2*d.mb/j.columns.length});
   }
  }
  if(required.size){
   const next=design(plan,results,beams,inputs,required,seismic);
   next.initialJoints=joints;
   return next;
  }
 }
 return {columns,joints,readyForFabrication:false};
}
module.exports={compare,settings,design,surface,arrangements,confine,block};
function settings(raw={},cfg){
 const {cover=cfg.cover,tie=cfg.tie,k=1,dia,count,spacing,short=false}=raw;
 if(!Number.isFinite(cover)||cover<cfg.min||!Number.isFinite(tie)||tie<10||tie>16||
  !Number.isFinite(k)||k<=0||k>10||typeof short!=='boolean'||
  dia!=null&&(!Number.isFinite(dia)||dia<12||dia>36)||
  count!=null&&(!Number.isInteger(count)||count<4||count>60||count%2)||
  spacing!=null&&(!Number.isFinite(spacing)||spacing<tie+25||spacing>500))
  throw Error('Revisa recubrimiento, diámetros, barras pares, paso y K de columnas.');
 return {cover,tie,k,dia,count,spacing,short};
}
// Recorte del bloque equivalente por la recta nx x + ny y = q.
// x paralelo a la dimensión asociada a M3, y a la de M2.
function block(h,w,nx,ny,q){
 const rect=[[h/2,w/2],[-h/2,w/2],[-h/2,-w/2],[h/2,-w/2]],poly=[];
 for(let i=0;i<4;i++){
  const [x,y]=rect[i],[u,v]=rect[(i+1)%4],a=nx*x+ny*y-q,b=nx*u+ny*v-q;
  if(a>=0)poly.push([x,y]);
  if((a>=0)!==(b>=0))poly.push([x+(u-x)*a/(a-b),y+(v-y)*a/(a-b)]);
 }
 let A=0,X=0,Y=0;
 for(let i=0;i<poly.length;i++){
  const [x,y]=poly[i],[u,v]=poly[(i+1)%poly.length],z=x*v-u*y;
  A+=z/2;X+=z*(x+u)/6;Y+=z*(y+v)/6;
 }
 return {A,X,Y};
}
function surface({h,w,fc,fy,Es,bars,dia}){
 const ab=area(dia),as=ab*bars.length,stress=.85*fc,beta=Math.max(.65,.85-.05*Math.max(fc-28,0)/7);
 const p0=(stress*(h*w-as)+fy*as)/1000,cap=.8*.65*p0,tension=.9*fy*as/1000;
 function point(angle,c){
  const nx=Math.cos(angle),ny=Math.sin(angle),max=(h*nx+w*ny)/2,q=max-beta*c;
  const {A,X,Y}=block(h,w,nx,ny,q);
  let p=A*stress,m3=X*stress,m2=Y*stress,et=0;
  for(const [x,y] of bars){
   const proj=nx*x+ny*y,e=.003*(1-(max-proj)/c);
   et=Math.max(et,-e);
   const f=ab*(Math.min(fy,Math.max(-fy,Es*e))-(proj>=q?stress:0));
   p+=f;m3+=f*x;m2+=f*y;
  }
  const phi=.65+.25*Math.max(0,Math.min(1,(et-fy/Es)/(.005-fy/Es)));
  return {p:p/1000,m2:m2/1e6,m3:m3/1e6,phi,c,angle};
 }
 // Intersección del rayo de carga con la superficie de deformaciones compatibles.
 function check(p,m2,m3){
  const m=Math.hypot(m2,m3),axial=p>=0?p/cap:-p/tension;
  if(m<1e-8)return {ratio:axial,axial};
  const u=Math.abs(m3)/m,v=Math.abs(m2)/m;
  let lo=0,hi=Math.PI/2,r,mr;
  for(let i=0;i<21;i++){
   const a=u<1e-10?Math.PI/2:v<1e-10?0:(lo+hi)/2;
   let l=1e-5,upper=4*(w+h);
   for(let j=0;j<40;j++){
    const c=(l+upper)/2;
    r=point(a,c);mr=r.m3*u+r.m2*v;
    if(r.p*m>mr*p)upper=c;else l=c;
   }
   if(r.m2*u>r.m3*v)hi=a;else lo=a;
   if(!a||a===Math.PI/2)break;
  }
  const error=Math.max(Math.abs(r.p*m-mr*p)/Math.max(1,Math.abs(r.p*m),Math.abs(mr*p)),
   Math.abs(r.m2*u-r.m3*v)/Math.max(1,Math.abs(mr)));
  return {...r,axial,ratio:mr>0?Math.max(axial,m/(r.phi*mr)):null,error};
 }

 function nominal(p,axis){
  if(typeof axis==='object'){
   // Interpolación lineal conservadora entre capacidades uniaxiales al mismo axial.
   const m2=nominal(p,2),m3=nominal(p,3);
   return m2&&m3?1/(Math.abs(axis.x)/m3+Math.abs(axis.y)/m2):null;
  }
  if(p>p0||p< -fy*as/1000)return null;
  let low=.00001,high=4*(h+w),r;
  for(let i=0;i<40;i++){
   const c=(low+high)/2;r=point(axis===3?0:Math.PI/2,c);
   if(r.p>p)high=c;else low=c;
  }
  return Math.max(0,axis===3?r.m3:r.m2);
 }
 return {cap,tension,point,check,nominal};
}
function arrangements(s,opt,inputs){
 const {w,h}=s,out=[];
 for(const dia of opt.dia?[opt.dia]:inputs.sizes.filter(d=>d>=12)){
  const edge=opt.cover+opt.tie+dia/2;
  for(let nx=2;nx<=16;nx++)for(let ny=2;ny<=16;ny++){
   const n=2*(nx+ny-2),as=n*area(dia),rho=as/(w*h);
   if(opt.count&&n!==opt.count||rho<.01||rho>.03)continue;
   const dx=(h-2*edge)/(nx-1),dy=(w-2*edge)/(ny-1);
   if(Math.min(dx,dy)-dia<Math.max(40,1.5*dia,4*inputs.aggregate/3)||Math.max(dx,dy)>350)continue;
   const bars=[];
   for(let x=0;x<nx;x++)for(let y=0;y<ny;y++)if(!x||!y||x===nx-1||y===ny-1)
    bars.push([edge-h/2+dx*x,edge-w/2+dy*y]);
   out.push({dia,n,as,rho,nx,ny,hx:Math.max(dx,dy),bars});
  }
 }
 return out.sort((a,b)=>a.as-b.as||a.hx-b.hx);
}
function confine(s,g,o,cuts,capacity){
 const {w,h,fy,fc,length}=s,{tie,cover}=o;
 const core=(h-2*cover)*(w-2*cover),coef=fc/fy*Math.max(.3*(h*w/core-1),.09);
 const limit=Math.min(100,Math.min(w,h)/4,(o.short?4:6)*g.dia);
 const axis=(dim,legs,breadth,k)=>{
  const bc=breadth-2*cover-tie,ash=area(tie)*legs,d=dim-cover-tie-g.dia/2;
  const vu=Math.max(...(capacity||[]).map(d=>(d.control?.required??0)*Math.abs(d.plane?d.plane[k===1?'x':'y']:+(d.v===k))),...cuts.map(c=>Math.abs(c.force[k])));
  const maxV=.75*.66*Math.sqrt(fc)*breadth*d/1000;
  return {bc,legs,ash,vu,maxV,limit:Math.min(ash/(coef*bc),vu? .75*ash*fy*d/(1000*vu):limit)};
 };
 const x=axis(h,g.ny,w,1),y=axis(w,g.nx,h,2);
 const max=Math.min(limit,x.limit,y.limit),step=o.spacing??5*Math.floor(max/5);
 const lo=Math.max(450,h,w,length/6);
 // Confinamiento integral, incluso sin punto de inflexión. Primer y último tramo ≤ s/2.
 const n=Math.ceil(length/Math.max(step,1)),pitch=length/n;
 const stations=n<=5000&&step>=tie+25?Array.from({length:n},(_,i)=>(i+.5)*pitch):[];
 const rhoV=(x.ash*(h-2*cover-tie)+y.ash*(w-2*cover-tie))/(core*pitch);
 const tail=Math.max(75,6*tie),radius=(tie<=16?2.5:3.5)*tie;
 const hoopLength=2*(h+w-4*cover-2*tie-4*radius)+3*Math.PI*radius+2*tail;
 const crossPerLevel=g.nx+g.ny-4;
 const totalCross=crossPerLevel*stations.length;
 const shortOK=!o.short||length>=4*Math.max(h,w)||(rhoV>=.01&&cuts.every(c=>-c.force[0]*1000<=.2*fc*w*h));
 x.required=coef*x.bc*pitch;y.required=coef*y.bc*pitch;
 return {x,y,lo,step,max,pitch,stations,rhoV,tail,hoopLength,crossPerLevel,totalCross,ok:!!stations.length&&shortOK&&step<=max&&pitch>=tie+25&&x.vu<=x.maxV&&y.vu<=y.maxV};
}
