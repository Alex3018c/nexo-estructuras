'use strict';
// Piloto de zapatas cuadradas, pedestal interior, hormigón normal, sin refuerzo transversal.
// Resistencias en MPa, dimensiones de geometría en m, acero y canto útil en mm.
const {records,number}=require('./analysis');
const {readDesign,checkCells}=require('./strips');
const {openPunching,punchCapacity}=require('./perimeters');
const {aggregateSize,detailFooting}=require('./detailing');
const fc=27.57,fy=413.68,cover=80,diameter=16;
const reduction=d=>Math.min(1,Math.sqrt(2/(1+.004*d)));
function reinforce(side,h,depth,moment,shear,required=0,even=false){
 const length=side*1000-2*cover-diameter;
 const minimum=Math.max(required,.0018*420/fy*h*1e6);
 for(let bars=Math.ceil(length/250)+1;bars<=Math.floor(length/100)+1;bars++){
  if(even&&bars%2)continue;
  const spacing=length/(bars-1);
  const steel=bars*Math.PI*diameter**2/4/side;
  const a=steel*fy/(.85*fc*1000);
  const strain=.003*(.85*depth/a-1);
  if(strain<fy/200000+.003||steel<minimum)continue;
  const phiM=.9*steel*fy*(depth-a/2)/1e6;
  const rho=steel/(1000*depth);
  const phiV=.75*Math.min(.42,.66*reduction(depth)*Math.cbrt(rho))*Math.sqrt(fc)*depth;
  if(phiM>=moment&&phiV>=shear)return {bars,diameter,spacing,steel,minimum,depth,phiM,phiV,
   flexRatio:moment/phiM,shearRatio:shear/phiV,moment,shear};
 }
 return null;
}
// Esfuerzos de una franja de un metro en las dos caras y ambos extremos transversales.
// q neta lineal, sin incluir el peso repartido de la propia zapata.
function strip(side,face,d,mean,slope,cross){
 let moment=0,shear=0;
 const l=side/2-face,k=l-d;
 if(k<=0)throw Error('Sección de cortante fuera de la zapata.');
 for(const i of [-1,1])for(const j of [-1,1]){
  const q=mean+i*slope*face+j*cross*side/2;
  moment=Math.max(moment,Math.abs(q*l*l/2+i*slope*l**3/3));
  shear=Math.max(shear,Math.abs((q+i*slope*d)*k+i*slope*k*k/2));
 }
 return {moment,shear};
}
// Perímetro interior a d/2. Envolvente elástica asignando el 100 % de ambos
// momentos residuales al flujo de cortante, sin reducción por transferencia flexional.
function punching(p,d,force,mx,my,inside){
 const x=p.depth+d,y=p.width+d,perimeter=2*(x+y);
 const ix=x*y*y/2+y**3/6,iy=y*x*x/2+x**3/6;
 const vu=force-inside.force,tx=mx+inside.y,ty=my-inside.x;
 const demand=(Math.abs(vu)/perimeter+Math.abs(tx)*y/(2*ix)+Math.abs(ty)*x/(2*iy))/(1000*d);
 const capacity=punchCapacity(p,d,perimeter,40,fc);
 return {vu,tx,ty,perimeter,demand,capacity,ratio:demand/capacity};
}
function rigid(f,action){
 const {side:b,pedestal:p,thickness:h}=f;
 const dx=h-(cover+diameter/2)/1000,dy=dx-diameter/1000;
 const [,,fz,mx,my]=action,mean=-fz/b**2,gx=12*my/b**4,gy=-12*mx/b**4;
 const x=p.depth+dy,y=p.width+dy;
 return {X:strip(b,p.depth/2,dx,mean,gx,gy),Y:strip(b,p.width/2,dy,mean,gy,gx),
  punch:punching(p,dy,-fz,mx,my,{force:mean*x*y,x:gx*y*x**3/12,y:gy*x*y**3/12})};
}
function select(f,cases,native){
 const peak=key=>cases.reduce((a,b)=>key(a)>=key(b)?a:b);
 const result={};
 for(const axis of ['X','Y']){
  const max=(r,key)=>Math.max(r.rigid[axis][key],r.safe?.[axis][key]??0);
  const m=peak(r=>max(r,'moment')),v=peak(r=>max(r,'shear'));
  const depth=f.thickness*1000-cover-(axis==='X' ? 0.5 : 1.5)*diameter;
  const bars=reinforce(f.side,f.thickness,depth,max(m,'moment'),max(v,'shear'),native?.[axis].steel,f.straight);
  result[axis]=bars&&{...bars,momentCase:m.id,shearCase:v.id};
 }
 const ratio=r=>Math.max(r.rigid.punch.ratio,r.safe?.punch.ratio??0);
 const critical=peak(ratio);
 result.punch={ratio:ratio(critical),id:critical.id};
 result.ok=Boolean(result.X&&result.Y&&result.punch.ratio<=1&&(!native||native.X.ok&&native.Y.ok&&native.punch.ok));
 return result;
}
// Intersección de la malla con el rectángulo de punzonamiento. Integración
// exacta de q, xq e yq sobre triángulos de presión interpolada linealmente.
function insidePressure(polygons,x,y,left=-x,bottom=-y){
 const sum={force:0,x:0,y:0,area:0};
 for(let poly of polygons){
  for(const [axis,bound] of [['x',x],['x',left],['y',y],['y',bottom]]){
   const out=[];
   for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length];
    const keep=p=>Math.sign(bound)*(p[axis]-bound)<=0;
    if(keep(a))out.push(a);
    if(keep(a)!==keep(b)){
     const t=(bound-a[axis])/(b[axis]-a[axis]);
     const v=k=>a[k]+t*(b[k]-a[k]);
     out.push({x:v('x'),y:v('y'),q:v('q')});
    }
   }
   poly=out;
  }
  for(let i=2;i<poly.length;i++){
   const a=poly[0],b=poly[i-1],c=poly[i];
   const area=Math.abs((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x))/2;
   const q=a.q+b.q+c.q;
   sum.area+=area;
   sum.force+=area*q/3;
   for(const k of ['x','y'])sum[k]+=area*((a[k]+b[k]+c[k])*q+a.q*a[k]+b.q*b[k]+c.q*c[k])/12;
  }
 }
 if(Math.abs(sum.area-(x-left)*(y-bottom))>1e-4)throw Error('Malla incompleta en el perímetro crítico.');
 return sum;
}
// Envolvente de cada lado de la sección. Los ejes locales 1 y 2 coinciden
// con X e Y en las zapatas horizontales creadas por este conector.
function cut(polygons,k,face,d){
 const mk=k==='x'?'M11':'M22',vk=k==='x'?'V13':'V23';
 let moment=0,shear=0;
 for(const sign of [-1,1])for(const offset of [0,d]){
  const line=sign*(face+offset);
  let found=false;
  for(const poly of polygons)for(let j=0;j<poly.length;j++){
   const a=poly[j],b=poly[(j+1)%poly.length];
   if(a[k]===b[k])continue;
   const t=(line-a[k])/(b[k]-a[k]);
   if(t<0||t>1)continue;
   found=true;
   const value=key=>Math.abs(a[key]+t*(b[key]-a[key]));
   if(offset===0)moment=Math.max(moment,value(mk)+value('M12'));
   else shear=Math.max(shear,value(vk));
  }
  if(!found)throw Error('Sin intersección del corte en '+k);
 }
 return {moment,shear};
}
function fromMesh(f,action,polygons,design,c){
 const p=f.pedestal,d=f.thickness-.104;
 checkCells(polygons,f.side,-action[2]);
 const inside=insidePressure(polygons,(p.depth+d)/2,(p.width+d)/2);
 return {X:design.demand(polygons,c,'X'),Y:design.demand(polygons,c,'Y'),
  open:openPunching(f,action,polygons,d,insidePressure,fc),
  punch:punching(p,d,-action[2],action[3],action[4],inside)};
}
function envelope(input,tables,geometry){
 const ultimate=input.combinations.filter(c=>c.purpose==='strength');
 if(!ultimate.length)throw Error('Sin resultados de resistencia.');
 if(tables){
  const concrete=records(tables.concrete).find(m=>m.Material==='4000Psi');
  const steel=records(tables.steel).find(m=>m.Material==='A615Gr60');
  if(Math.abs(number(concrete?.Fc)/1000-fc)>.02||concrete.LtWtConc!=='No'||Math.abs(number(steel?.Fy)/1000-fy)>.02)throw Error('Material de SAFE incompatible.');
 }
 const pressure=tables&&records(tables.pressure),read=tables&&readDesign(input,tables);
 return input.supports.map((s,i)=>{
  const strips=read?.(s,i);
  const f=s.footing,area=geometry?.find(g=>g.base===s.base).outlines.find(o=>o.property==='NX_ZAPATA').name;
  const cases=ultimate.map(c=>{
   const action=c.supports.find(r=>r.node===s.base).action;
   const item={id:c.id,factor:c.weightFactor,rigid:rigid(f,action)};
   if(tables){
    const match=r=>r.UniqueName===area&&r.OutputCase===c.pattern&&r.CaseType==='LinStatic';
    const loads=new Map(),cells=new Map();
    for(const r of pressure.filter(match)){
     const key=r.ShellElm+'/'+r.Joint;
     if(loads.has(key))throw Error('Presión repetida.');
     const v={x:number(r.GlobalX)-s.x,y:number(r.GlobalY)-s.y,q:-number(r.SoilPressure)-input.soil.uniform*c.weightFactor};
     loads.set(key,v);
     if(!cells.has(r.ShellElm))cells.set(r.ShellElm,[]);
     cells.get(r.ShellElm).push(v);
    }
    const polygons=[...cells.values()];
    if(!polygons.length||polygons.some(a=>a.length<3||a.length>4))throw Error('Malla de resistencia incompleta.');
    // El orden de filas de la tabla no define el borde del elemento.
    for(const poly of polygons){
     const x=poly.reduce((v,p)=>v+p.x,0)/poly.length,y=poly.reduce((v,p)=>v+p.y,0)/poly.length;
     poly.sort((a,b)=>Math.atan2(a.y-y,a.x-x)-Math.atan2(b.y-y,b.x-x));
    }
    item.safe=fromMesh(f,action,polygons,strips,c);
   }
   return item;
  });
  const native=strips?.native;
  const demands=ultimate.map(c=>{
   const {original:top,action}=c.supports.find(r=>r.node===s.base);
   if(!top||top.length!==6||!top.every(Number.isFinite))throw Error('Sin acciones de cabeza en '+s.base);
   const [fx,fy,,mx,my,mz]=top;
   return {id:c.id,top,base:[fx,fy,action[2],mx-f.pedestal.height*fy,my+f.pedestal.height*fx,mz]};
  });
  return {straight:f.straight,demands,base:s.base,side:f.side,thickness:f.thickness,pedestal:f.pedestal,anchors:s.detail?.anchors,
   aggregate:aggregateSize(input.soil.design?.aggregate),cover,fc,fy,cases,native,...select(f,cases,native)};
 });
}
// Criterio numérico del piloto. Una discrepancia exige revisión, no más acero por sí sola.
const limit=.05;
function finerSpacing(input,factor){
 const max=Math.floor(input.soil.mesh*1000*factor+1e-8);
 for(let mm=max;mm>=50;mm--){
  if(input.supports.every(s=>{
   const fraction=s.footing.side*1000/mm%2;
   return fraction>1.25||fraction<1e-7;
  }))return mm/1000;
 }
 return null;
}
function refineMesh(input){
 const mesh=finerSpacing(input,.7);
 if(mesh)return mesh;
 throw Error('Sin segunda malla compatible para verificar el armado. Revisa los tamaños de zapata.');
}
const punchWarning='Punzonamiento sensible a la malla.';
function onlyPunchSensitivity(design){
 // Solo si la estabilidad es la única objeción. No descartar alertas de resistencia.
 return design.some(s=>s.sensitivity?.punch>limit)&&
  design.every(s=>s.warnings.every(w=>w===punchWarning)&&(s.ok||s.warnings.includes(punchWarning)));
}
function additionalMesh(input,design){
 if(!onlyPunchSensitivity(design))return null;
 // Preferir 30 % de reducción y, si no hay paso común centrado, exigir al menos 15 %.
 return finerSpacing(input,.7)??finerSpacing(input,.85);
}
function shearSensitivity(a,s,axis){
 // Comparar cada combinación y cada vuelo sin mezclar los casos de las envolventes.
 const peak=(r,field)=>Math.max(...r.cases.map(c=>c.safe[axis][field].V));
 const firstNet=peak(a,'net'),net=peak(s,'net'),initial=peak(a,'gradient'),gradient=peak(s,'gradient');
 const rawInitial=peak(a,'strip'),raw=peak(s,'strip');
 let gradientDiff=0,netDiff=0,error=0,rawResidual=0;
 for(const c of a.cases){
  const x=c.safe[axis],y=s.cases.find(r=>r.id===c.id).safe[axis];
  for(const i of [0,1]){
   gradientDiff=Math.max(gradientDiff,Math.abs(x.gradient.sides[i]-y.gradient.sides[i]));
   netDiff=Math.max(netDiff,Math.abs(x.net.sides[i]-y.net.sides[i]));
   for(const r of [x,y]){
    error=Math.max(error,Math.abs(r.gradient.sides[i]-r.net.sides[i]));
    rawResidual=Math.max(rawResidual,Math.abs(r.strip.sides[i]-r.net.sides[i])-r.strip.bound);
   }
  }
 }
 return {initial,gradient,firstNet,net,rawInitial,raw,
  rawChange:Math.abs(rawInitial-raw)/Math.max(rawInitial,1e-6),
  rawDifference:Math.abs(net-raw)/Math.max(net,1e-6),rawResidual,
  change:Math.max(gradientDiff/Math.max(initial,1e-6),netDiff/Math.max(firstNet,1e-6)),
  difference:error/Math.max(net,firstNet,1e-6)};
}
function screenPerimeters(a,s,warnings){
 const alt=s.native.alternatives;
 if(!alt)throw Error('Falta el cotejo de perímetros de la malla fina.');
 const missing=alt.cases.filter(r=>r.ratio===null);
 if(missing.length)warnings.push('SAFE dejó '+missing.length+' perímetros sin calcular. Revisar el control independiente de Nexo.');
 if(!alt.matches.length)warnings.push('Ninguna alternativa reproduce la selección automática de SAFE.');
 if(alt.cases.some(r=>r.ratio!==null&&!r.ok))warnings.push('Una alternativa de SAFE no cumple sin refuerzo transversal.');
 const initial=a.native.punch,final=s.native.punch;
 if(initial.location!==final.location||Math.abs(initial.perimeter-initial.expectedPerimeter)>.001||
    Math.abs(final.perimeter-final.expectedPerimeter)>.001)
  warnings.push('Ubicación o longitud de punzonamiento inconsistente entre mallas.');
 const checks=[];
 for(const location of ['Edge','Corner']){
  let worst=null;
  for(const r of [a,s])for(const c of r.cases){
   const entries=c.safe.open.filter(p=>p.location===location);
   if(entries.length!==4)throw Error('Faltan orientaciones de punzonamiento en '+s.base);
   for(const p of entries)if(!worst||p.ratio>worst.ratio)worst={...p,id:c.id,mesh:r===a?'inicial':'fina'};
  }
  if(worst.ratio>1)warnings.push('El control elástico de '+(location==='Edge'?'borde':'esquina')+' supera la capacidad.');
  checks.push(worst);
 }
 return checks;
}
function compareMeshes(coarse,fine){
 const delta=(a,b)=>Math.abs(a-b)/Math.max(Math.abs(a),1e-6);
 if(coarse.length!==fine.length)throw Error('Inventario distinto entre mallas.');
 return fine.map(s=>{
  const a=coarse.find(r=>r.base===s.base);
  if(!a||a.straight!==s.straight||a.thickness!==s.thickness||a.side!==s.side||a.cases.length!==s.cases.length||
    a.pedestal?.depth!==s.pedestal?.depth||a.pedestal?.width!==s.pedestal?.width||
    JSON.stringify(a.demands)!==JSON.stringify(s.demands)||JSON.stringify(a.anchors)!==JSON.stringify(s.anchors)||a.pedestal.height!==s.pedestal.height||
    ['aggregate','cover','fc','fy'].some(key=>a[key]!==s[key])||
    s.cases.some(c=>!a.cases.some(r=>r.id===c.id)))throw Error('Geometría o combinaciones distintas entre mallas.');
  const warnings=[],sensitivity={};
  const open=screenPerimeters(a,s,warnings);
  sensitivity.punch=delta(a.native.punch.ratio,s.native.punch.ratio);
  if(sensitivity.punch>limit)warnings.push(punchWarning);
  const result={...s,warnings,sensitivity,open};
  for(const axis of ['X','Y']){
   const stats=sensitivity[axis]={};
   const vCheck=stats.V=shearSensitivity(a,s,axis);
   if(vCheck.rawResidual>.002)warnings.push('V2 de SAFE fuera del margen de una hilera de reacciones en '+axis+'.');
   if(vCheck.change>limit)warnings.push('Cortante '+axis+' · cambio entre mallas '+(100*vCheck.change).toFixed(1)+' %.');
   if(vCheck.difference>limit)warnings.push('Cortante '+axis+' · diferencia entre pendiente de M3 e integral '+(100*vCheck.difference).toFixed(1)+' %.');
   {
    const max=(r,method)=>Math.max(...r.cases.map(c=>c.safe[axis][method].M));
    const initial=max(a,'strip'),strip=max(s,'strip'),net=max(s,'net');
    const change=delta(initial,strip),difference=delta(net,strip);
    stats.M={initial,strip,net,change,difference};
    if(change>limit)warnings.push('Momento '+axis+' · variación entre mallas '+(100*change).toFixed(1)+' %.');
    if(difference>limit)warnings.push('Momento '+axis+' · diferencia entre franja y presión integrada '+(100*difference).toFixed(1)+' %.');
   }
   const x=a[axis],y=s[axis];
   const m=x.moment>y.moment?x:y,v=x.shear>y.shear?x:y;
   const bars=reinforce(s.side,s.thickness,y.depth,m.moment,v.shear,Math.max(x.minimum,y.minimum),s.straight);
   if(!bars)throw Error('Armado incompatible al envolver las mallas de '+s.base);
   result[axis]={...bars,momentCase:m.momentCase,shearCase:v.shearCase};
  }
  if(a.punch.ratio>s.punch.ratio)result.punch=a.punch;
  result.detail=detailFooting(result);
  result.cage=require('./pedestal').designPedestal(result,result.detail);
  if(result.cage.ties)result.materials=require('./optimization').quantities(result,result.detail,result.cage);
  warnings.push(...result.detail.warnings,...result.cage.warnings);
  result.ok=s.ok&&a.ok&&!warnings.length;
  return result;
 });
}
// Si el paso común se agota, dividir solo las zapatas sensibles. El paso
// objetivo se redondea hacia abajo y el número de divisiones al siguiente par.
function localRefinement(input,design,rows){
 const {soil,supports}=input;
 if(soil.localMesh||!soil.checkPerimeters||design.length!==supports.length||
    !onlyPunchSensitivity(design))return null;
 // Objetivo del piloto: reducir el paso nominal un 18 % (75 → 61 mm).
 const mm=Math.floor(soil.mesh*1000*.82+1e-8);
 if(mm<50)return null;
 const localMesh=[];
 for(const s of supports){
  const d=design.find(d=>d.base===s.base);
  if(!d||!Number.isFinite(d.sensitivity?.punch))return null;
  if(d.sensitivity.punch<=limit)continue;
  const side=s.footing.side,divisions=2*Math.ceil(side*1000/(2*mm)-1e-8);
  const initial=Math.sqrt(rows.find(r=>r.base===s.base)?.nodes)-1;
  if(!Number.isInteger(initial)||initial%2||initial>divisions*.85||side/divisions<.05-1e-8)return null;
  localMesh.push({base:s.base,initial,divisions});
 }
 return localMesh.length?localMesh:null;
}
module.exports={localRefinement,refineMesh,additionalMesh,compareMeshes,rigid,reinforce,punching,insidePressure,cut,envelope};
