'use strict';
const {records,number}=require('./analysis');
const {readPunch,verifyAlternatives}=require('./perimeters');
const abs=Math.abs;
const peak=(rows,fn)=>rows.reduce((a,b)=>fn(a)>=fn(b)?a:b);
function only(rows,label){
 if(rows.length!==1)throw Error('Registro ausente o ambiguo en SAFE · '+label);
 return rows[0];
}
// SAFE puede desplazar vértices interiores hasta las esquinas del pedestal.
// Usar cuatro triángulos con presión media en el centro evita elegir una diagonal.
function rectangular(poly){
 return poly.every((a,i)=>{const b=poly[(i+1)%4];return a.x===b.x||a.y===b.y});
}
function integrateCell(poly,k='x',sign=1,cut=-Infinity){
 const center={};
 for(const key of ['x','y','q'])center[key]=poly.reduce((sum,p)=>sum+p[key],0)/4;
 let area=0,force=0,moment=0;
 for(let i=0;i<4;i++){
  const triangle=[center,poly[i],poly[(i+1)%4]],points=[];
  for(let j=0;j<3;j++){
   const a=triangle[j],b=triangle[(j+1)%3];
   const x=sign*a[k]-cut,y=sign*b[k]-cut;
   if(x>=0)points.push(a);
   if((x>0&&y<0)||(x<0&&y>0)){
    const point={};
    for(const key of ['x','y','q'])point[key]=a[key]+x/(x-y)*(b[key]-a[key]);
    points.push(point);
   }
  }
  for(let j=2;j<points.length;j++){
   const a=points[0],b=points[j-1],c=points[j];
   const A=abs((b.x-a.x)*(c.y-a.y)-(c.x-a.x)*(b.y-a.y))/2;
   const q=a.q+b.q+c.q;
   area+=A;
   force+=A*q/3;
   if(Number.isFinite(cut)){
    const x=sign*a[k]-cut,y=sign*b[k]-cut,z=sign*c[k]-cut;
    moment+=A*((x+y+z)*q+x*a.q+y*b.q+z*c.q)/12;
   }
  }
 }
 return {area,force,moment};
}
// Integral de la presión neta bilineal de cada rectángulo en ambos vuelos.
// M a la cara y V a d, resultantes totales de todo el ancho.
function cantilever(polys,k,face,d){
 const cross=k==='x'?'y':'x';
 let M=0,V=0;
 const sides=[];
 for(const sign of [-1,1]){
  let m=0,v=0;
  for(const poly of polys){
   if(!rectangular(poly)){
    m+=integrateCell(poly,k,sign,face).moment;
    v+=integrateCell(poly,k,sign,face+d).force;
    continue;
   }
   const a=poly.slice().sort((a,b)=>sign*(a[k]-b[k]));
   const x0=sign*a[0][k]-face,x1=sign*a[3][k]-face;
   if(x1<=0)continue;
   const width=abs(a[0][cross]-a[1][cross]);
   const q0=(a[0].q+a[1].q)/2,q1=(a[2].q+a[3].q)/2;
   const slope=(q1-q0)/(x1-x0),intercept=q0-slope*x0;
   const l=Math.max(0,x0),b=Math.max(x0,d);
   m+=width*(intercept*(x1*x1-l*l)/2+slope*(x1**3-l**3)/3);
   if(x1>b)v+=width*(intercept*(x1-b)+slope*(x1**2-b**2)/2);
  }
  M=Math.max(M,abs(m));
  V=Math.max(V,abs(v));
  sides.push(abs(v));
 }
 return {M,V,sides};
}

function sectionSides(rows,w,offset,field){
 const sides=[];
 for(const sign of [-1,1]){
  const x=w/2+sign*offset;
  const at=rows.filter(r=>abs(r.station-x)<1e-5);
  if(at.length){
   sides.push(Math.max(...at.map(r=>abs(r[field]))));
  }else{
   const a=rows.filter(r=>r.station<x).at(-1),b=rows.find(r=>r.station>x);
   if(!a||!b)throw Error('Franja incompleta en el corte de SAFE.');
   sides.push(a[field]+(b[field]-a[field])*(x-a.station)/(b.station-a.station));
  }
 }
 return sides.map(abs);
}
function section(rows,w,offset,field){
 return Math.max(...sectionSides(rows,w,offset,field));
}
// Derivada local del diagrama M3, en kN. Nunca cruzar el salto de la carga
// central. En una estación interior se promedian las dos lecturas de M3.
function shearFromMoment(rows,w,offset){
 const result=[];
 for(const sign of [-1,1]){
  const cut=w/2+sign*offset,points=[];
  for(let i=0;i<rows.length;i+=2){
   const before=rows[i],after=rows[i+1],x=before.station;
   if(sign*(x-w/2)<-1e-5)continue;
   let y=(before.M+after.M)/2;
   if(i===0)y=after.M;
   else if(i===rows.length-2)y=before.M;
   else if(abs(x-w/2)<1e-5)y=sign===1?after.M:before.M;
   points.push({x,y});
  }
  const [l,b,r]=points.sort((v,z)=>abs(v.x-cut)-abs(z.x-cut)).slice(0,3).sort((v,z)=>v.x-z.x);
  if(!r||l.x>cut||r.x<cut||l.x>=b.x||b.x>=r.x)
   throw Error('Faltan estaciones de M3 para interpolar el cortante a d. Refina la malla.');
  const left=(b.y-l.y)/(b.x-l.x),right=(r.y-b.y)/(r.x-b.x);
  const slope=left+(2*cut-l.x-b.x)*(right-left)/(r.x-l.x);
  result.push(abs(slope));
 }
 return result;
}
function readDesign(input,tables){
 const read=k=>{
  if(!tables[k])throw Error('Falta la tabla de SAFE · '+k);
  return records(tables[k]);
 };
 const mesh=only(read('mesh'),'malla'),pref=only(read('preferences'),'preferencias');
 if(mesh.MeshOpt!=='Rectangular'||mesh.Localized!=='Yes'||mesh.MergeJoints!=='Yes'||
    number(pref.CoverTop)!==.08||number(pref.CoverBot)!==.08||number(pref.BarSize)!==16||pref.InnerLayer!=='Layer B'||
    number(pref.PhiTen)!==.9||number(pref.PhiShear)!==.75)throw Error('Malla o preferencias de SAFE distintas del modelo B.');
 const ids=input.combinations.filter(c=>c.purpose==='strength').map(c=>c.id);
 const combos=read('combos'),loads=read('loads'),strips=read('strips'),punch=read('punch'),forces=read('forces'),flexure=read('flexure');
 if(combos.length!==ids.length||ids.some(id=>combos.filter(r=>r.ComboName===id&&r.ComboType==='Strength').length!==1))
  throw Error('Combinaciones de diseño de SAFE incompatibles.');
 if(strips.length!==2*input.supports.length||punch.length!==input.supports.length)throw Error('Inventario de franjas o punzonamiento incompleto.');
 const expected=input.combinations.reduce((n,c)=>n+c.supports.filter(s=>s.action.some(v=>v!==0)).length,0);
 if(loads.length!==expected)throw Error('Inventario de cargas de SAFE incompatible.');
 const alternatives=verifyAlternatives(input,tables,ids);
 return (s,index)=>{
  const {side:w,thickness:h,pedestal:p}=s.footing;
  for(const c of input.combinations){
   const action=only(c.supports.filter(r=>r.node===s.base),s.base).action;
   if(action.every(v=>v===0))continue;
   const r=only(loads.filter(r=>r.UniqueName===s.base&&r.LoadPattern===c.pattern),'carga '+s.base);
   if(abs(number(r.XDim)-p.depth)>1e-5||abs(number(r.YDim)-p.width)>1e-5)throw Error('Dimensiones de punzonamiento incorrectas en '+s.base);
  }
  const r=only(punch.filter(r=>r.Point===s.base),'punzonamiento '+s.base);
  const native={punch:readPunch(r,s,ids,r.Location)};
  if(alternatives)native.alternatives=alternatives(s,native.punch);
  const cuts=new Map();
  for(const axis of ['X','Y']){
   const layer=axis==='X'?'A':'B',name='S'+(index+1)+layer;
   const st=only(strips.filter(v=>v.Name===name),name);
   if(st.Layer!==layer||number(st.NumSegs)!==1||['WStartLeft','WStartRight','WEndLeft','WEndRight'].some(k=>abs(number(st[k])-w/2)>1e-5))
    throw Error('Franja distinta en '+name);
   const rows=flexure.filter(v=>v.StripObject===name&&number(v.ConcWidth)>0)
    .sort((x,y)=>number(x.Station)-number(y.Station));
   if(!rows.length||rows.some(v=>v.Layer!==layer||abs(number(v.ConcWidth)-w)>1e-5||!v.Status||
    ['FTop','FBot'].some(k=>v[k+'Combo']?!ids.includes(v[k+'Combo']):number(v[k+'Moment'])!==0||number(v[k+'Area'])!==0)||
    !ids.includes(v.VCombo)||number(v.VCapacity)<=0))
    throw Error('Diseño incompleto en '+name);
   const area=key=>Math.max(...rows.map(v=>{
    const value=number(v[key]);
    if(value<0)throw Error('Área de acero negativa en '+name);
    return value*1e6;
   }));
   const shear=v=>abs(number(v.VForce))/number(v.VCapacity),critical=peak(rows,shear);
   const top=Math.max(area('FTopArea'),area('FTopAMin')),bottom=Math.max(area('FBotArea'),area('FBotAMin'));
   native[axis]={name,top,bottom,steel:Math.max(top,bottom)/w,shearRatio:shear(critical),shearCase:critical.VCombo,
    ok:rows.every(v=>v.Status==='OK'&&number(v.VArea)===0&&shear(v)<=1)};
   for(const c of input.combinations.filter(c=>c.purpose==='strength')){
    const key=name+' / '+c.id;
    const a=forces.filter(v=>v.StripObject===name&&v.CaseType==='LinStatic'&&v.OutputCase===c.pattern).map(v=>{
     const station=number(v.Station),offset=station-w/2;
     if(abs(number(v.CutWidth)-w)>1e-5||abs(number(v.GlobalX)-s.x-(axis==='X'?offset:0))>2e-5||
        abs(number(v.GlobalY)-s.y-(axis==='Y'?offset:0))>2e-5)throw Error('Ejes o ancho distintos en '+key);
     return {station,location:v.Location,M:number(v.M3),V:number(v.V2)};
    }).sort((a,b)=>a.station-b.station||b.location.localeCompare(a.location));
    if(a.length<6||a.length%2||abs(a[0].station)>1e-5||abs(a.at(-1).station-w)>1e-5||
      a.some((v,i)=>i%2?v.location!=='After'||v.station!==a[i-1].station:v.location!=='Before'||i&&v.station<=a[i-1].station))
      throw Error('Estaciones incompletas o ambiguas en '+key);
    // SAFE informa Before/After y una fila de diseño por estación interior.
    if(rows.length!==a.length/2-2||rows.some((v,i)=>abs(number(v.Station)-a[2*i+2].station)>1e-5))
     throw Error('Faltan estaciones de diseño o hay duplicados en '+key);
    cuts.set(key,a);
   }
  }
  function demand(polygons,c,axis){
   const face=(axis==='X'?p.depth:p.width)/2,d=h-(axis==='X' ? .088 : .104);
   const net=cantilever(polygons,axis.toLowerCase(),face,d);
   const stations=cuts.get(native[axis].name+' / '+c.id);
   const direct=sectionSides(stations,w,face+d,'V');
   // Cota de diagnóstico del salto por una hilera completa de reacciones nodales.
   const step=Math.max(...stations.slice(1).map((r,i)=>r.station-stations[i].station));
   const qMax=polygons.reduce((m,poly)=>Math.max(m,...poly.map(v=>abs(v.q))),0);
   const strip={M:section(stations,w,face,'M'),V:Math.max(...direct),sides:direct,bound:step*w*qMax};
   const sides=shearFromMoment(stations,w,face+d);
   const gradient={V:Math.max(...sides),sides};
   // Mantener V2 directo en la envolvente aunque sea sensible al mallado.
   return {net,strip,gradient,moment:Math.max(net.M,strip.M)/w,shear:Math.max(net.V,gradient.V,strip.V)/w};
  }
  return {native,demand};
 };
}
function checkCells(polygons,w,force){
 let area=0,total=0;
 const edges=new Map();
 for(const poly of polygons){
  if(poly.length!==4||poly.some(p=>![p.x,p.y,p.q].every(Number.isFinite)||Math.max(abs(p.x),abs(p.y))>w/2+.00001))
   throw Error('Se requiere una malla rectangular completa de cuadriláteros.');
  for(let i=0;i<4;i++){
   const a=poly[i],b=poly[(i+1)%4],c=poly[(i+2)%4];
   if((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)<=0)throw Error('Celda invertida o degenerada en SAFE.');
   const from=a.x+'/'+a.y,to=b.x+'/'+b.y;
   const key=from<to?from+'|'+to:to+'|'+from;
   const previous=edges.get(key);
   if(previous){
    if(previous.paired||previous.from===from)throw Error('Celdas superpuestas en SAFE.');
    previous.paired=true;
   }else edges.set(key,{a,b,from});
  }
  const sum=integrateCell(poly);
  area+=sum.area;total+=sum.force;
 }
 for(const {a,b,paired} of edges.values()){
  if(!paired&&!['x','y'].some(k=>a[k]===b[k]&&abs(abs(a[k])-w/2)<1e-5))
   throw Error('Arista interior sin continuidad en la malla de SAFE.');
 }
 if(abs(area-w*w)>.0001||abs(total-force)>.002+w*w*.00051)throw Error('Desequilibrio de presiones por zapata.');
}
module.exports={readDesign,checkCells,cantilever,section,shearFromMoment};
