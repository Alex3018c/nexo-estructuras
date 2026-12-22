'use strict';
const {section}=require('./interaction');
const {checkBolts,starters}=require('./starters');
function embedment(s,d=16){
 const z=Math.ceil(s.cover+32+Math.max(25,4*s.aggregate/3,d)+d/2);
 const required=Math.ceil(Math.max(200,.24*s.fy*d/Math.sqrt(s.fc),.043*s.fy*d));
 return {z,required,available:s.thickness*1000-z-3.5*d};
}
// Ejes simétricos. Se conserva el número de barras de SAFE. Solo se admite
// desplazar ejes interiores de la parrilla superior si se vuelve a comprobar el paso.
function layout(s,detail,axis,n,d){
 const layer=detail.layers.find(l=>l.face==='top'&&l.axis===axis);
 const half=s.side*500,max=(axis==='X'?s.pedestal.width:s.pedestal.depth)*500-50-13-d/2;
 const gap=Math.ceil(Math.max(40,detail.clearMin)+d),limit=detail.clearMin+(d+16)/2;
 if(max>1500||n>12||max<gap*n)return null;
 const centers=layer.positions.map(x=>x-half);
 for(const shift of [0,6,15,30]){
  for(let outer=Math.floor(max);outer>=Math.max(max-65,gap*n);outer--){
   // Separación residual de la rama exterior, después de tolerancias.
   const mounted=s.anchors?.filter(p=>p.reserve>0)??[];
   const coord=p=>Math.abs(axis==='X'?p.y:p.x);
   if(mounted.some(p=>outer+d/2-coord(p)-p.headDiameter/2-p.reserve<detail.clearMin))continue;
   const values=[0];
   for(let j=1;j<n;j++){
    let best=null,score=Infinity;
    for(let a=values.at(-1)+gap;a<=outer-(n-j)*gap;a++){
     if(centers.some(t=>Math.abs(t-a)+shift<limit||Math.abs(t+a)+shift<limit))continue;
     // Descartar posiciones que invaden la envolvente de la cabeza incluso
     // con la barra de la cara perpendicular en su posición más exterior.
     if(s.anchors?.some(p=>p.headDiameter && Math.hypot(a-Math.abs(axis==='X'?p.y:p.x),
       (axis==='X'?s.pedestal.depth:s.pedestal.width)*500-50-13-d/2-Math.abs(axis==='X'?p.x:p.y))
       <detail.clearMin+(p.reserve??0)+(p.headDiameter+d)/2))continue;
     // Las grapas interiores son tangentes a las barras alternadas.
     if((n+j)%2===0&&mounted.some(p=>Math.abs(a-(d+13)/2-coord(p))-
       (p.headDiameter+13)/2-p.reserve<detail.clearMin))continue;
     const error=Math.abs(a-outer*j/n);
     if(error<score){best=a;score=error}
    }
    if(best===null)break;
    values.push(best);
   }
   if(values.length!==n)continue;
   values.push(outer);
   const axes=values.slice(1).reverse().map(v=>-v).concat(values);
   if(axes.some((v,i)=>i&&v-axes[i-1]>150))continue;
   const positions=[];
   for(const [i,v] of layer.positions.entries()){
    let found=false;
    const range=i===0||i===centers.length-1?0:shift;
    for(let k=0;k<=2*range;k++){
     const pos=v+(k%2?1:-1)*Math.ceil(k/2);
     if(i&&(pos-positions.at(-1)<100||pos-positions.at(-1)>layer.maxAllowed))continue;
     if(axes.some(x=>Math.abs(x-(pos-half))<limit))continue;
     positions.push(pos);found=true;break;
    }
    if(!found)break;
   }
   if(positions.length!==centers.length)continue;
   const clear=Math.min(...positions.map(pos=>Math.min(...axes.map(x=>Math.abs(x-(pos-half))-(d+16)/2))));
   return {layer,axes,positions,clear,outer};
  }
 }
 return null;
}
// Barras rectas en ambas parrillas, siete intervalos por cara.
function straightLayout(s,detail,axis,d){
 const layer=detail.layers.find(l=>l.face==='top'&&l.axis===axis);
 const half=s.side*500,max=Math.floor((axis==='X'?s.pedestal.width:s.pedestal.depth)*500-64-d/2);
 const limit=detail.clearMin+(16+d)/2,available=s.thickness*1000-s.cover;
 const gap=Math.ceil(Math.max(40+d,detail.clearMin+d,2*s.fy*.8*d*d/(1.1*Math.sqrt(s.fc)*available)));
 if(max<gap*3.5||max>450||available<300)return null;
 const slots=layer.positions.map((v,i)=>{
  const delta=i&&i<layer.bars-1?50:0;
  return Array.from({length:2*delta+1},(_,j)=>v+(j%2?1:-1)*Math.ceil(j/2));
 });
 for(let outer=max;outer>=Math.max(max-30,gap*3.5);outer-=2)
 for(let a=Math.ceil(gap/2);a<=outer-3*gap;a+=2)
 for(let b=a+gap;b<=outer-2*gap;b+=2)
 for(let c=b+gap;c<=outer-gap;c+=2){
  const axes=[-outer,-c,-b,-a,a,b,c,outer];
  if(Math.max(2*a,b-a,c-b,outer-c)>150)continue;
  const positions=[];
  for(const [i,list] of slots.entries()){
   const v=list.find(x=>(!i||x-positions[i-1]>=100&&x-positions[i-1]<=layer.maxAllowed)&&
    axes.every(y=>Math.abs(x-half-y)>=limit));
   if(v===undefined)break;
   positions.push(v);
  }
  if(positions.length!==slots.length)continue;
  const clear=Math.min(...positions.map(v=>Math.min(...axes.map(x=>Math.abs(v-half-x)-(d+16)/2))));
  return {layer,axes,positions,clear,outer};
 }
 return null;
}
function tieDesign(s,X,Y,d,demands){
 const height=s.pedestal.height*1000,diameter=s.straight?10:13,head=s.straight?14:13;
 const depth=Math.min(s.pedestal.width*500+Y.outer,s.pedestal.depth*500+X.outer);
 const shear=Math.max(...demands.map(r=>Math.abs(r.top[0])+Math.abs(r.top[1])));
 const high=shear>.75*.33*Math.sqrt(s.fc)*Math.min(s.pedestal.width,s.pedestal.depth)*depth;
 const av=2*Math.PI*diameter**2/4;
 const minRate=Math.max(.062*Math.sqrt(s.fc),.35)*Math.max(s.pedestal.width,s.pedestal.depth)*1000/s.fy;
 const byShear=shear>0 ? .75*av*s.fy*depth/(shear*1000):Infinity;
 const maxStep=Math.floor(Math.min(16*d,48*diameter,depth/(high?4:2),150,av/minRate,byShear));
 if(maxStep<55)return null;
 // Dos cercos superiores ≥ Ø13 dentro de los 125 mm, además de los inferiores.
 const end=height-57,second=end-55,levels=[Math.min(60,Math.floor(maxStep/2))];
 const spaces=Math.ceil((second-levels[0])/maxStep);
 if(spaces<1||second-levels[0]<spaces*40)return null;
 for(let k=1;k<=spaces;k++)levels.push(Math.round(levels[0]+(second-levels[0])*k/spaces));
 levels.push(end);
 const pitch=Math.max(...levels.slice(1).map((z,i)=>z-levels[i]));
 const a=X.outer+(d+head)/2,b=Y.outer+(d+head)/2;
 // Desde la esquina se arriostra una barra sí y una no.
 const links=axes=>axes.length===8?[axes[2],axes[3],axes[5]]:axes.filter((_,i)=>i>0&&i<axes.length-1&&i%2===0);
 // Eje de la rama tangente a la barra que sujeta, hacia el interior.
 const tangent=v=>v-(Math.sign(v)||1)*(d+head)/2;
 const xs=links(X.axes).map(tangent),ys=links(Y.axes).map(tangent);
 const capacity=.75*Math.min(av*s.fy*depth/pitch,.66*Math.sqrt(s.fc)*Math.min(s.pedestal.width,s.pedestal.depth)*1000*depth)/1000;
 const required=minRate*pitch;
 let clearance=null;
 if([4,8].includes(s.anchors?.length)){
  clearance=Math.min(...s.anchors.map(p=>Math.min(a-Math.abs(p.x),b-Math.abs(p.y),
   ...xs.map(x=>Math.abs(x-p.x)),...ys.map(y=>Math.abs(y-p.y)))-(head+(p.headDiameter??p.diameter))/2-(head-diameter)/2-(p.reserve??0)));
 }
 const schedule=levels.map((z,i)=>({z,diameter:i>=levels.length-2?head:diameter}));
 return {diameter,head,schedule,reserve:s.anchors?.[0]?.reserve??0,levels,pitch,maxStep,a,b,xs,ys,capacity,shear,av,required,clearance,
  ok:av>=required&&capacity>=shear&&levels[0]<=maxStep/2&&height-end<=maxStep/2};
}
// Reutilizar únicamente una jaula procedente del mismo grupo geométrico.
// Se conservan los extremos y la cantidad de barras de la parrilla superior.
function fitLayout(s,detail,axis,pattern){
 const d=pattern.diameter,key=axis==='X'?'y':'x';
 const axes=[...new Set(pattern.legs.map(l=>l[key]))].sort((a,b)=>a-b);
 const outer=axes.at(-1),half=s.side*500;
 const width=(axis==='X'?s.pedestal.width:s.pedestal.depth)*1000;
 const layer=detail.layers.find(l=>l.face==='top'&&l.axis===axis);
 const limit=detail.clearMin+(d+layer.diameter)/2;
 if(!Number.isInteger((axes.length-1)/2)||axes.length<5||outer>width/2-63-d/2||
    axes.some((a,i)=>!Number.isFinite(a)||a!==-axes.at(-1-i)||
     i&&(a-axes[i-1]>150||a-axes[i-1]<Math.max(40,detail.clearMin)+d)))return null;
 const positions=[];
 for(const [i,original] of layer.positions.entries()){
  // Explorar los ejes interiores hasta 50 mm respecto a la distribución uniforme.
  // El máximo no puede superar el paso permitido por el detalle de origen.
  const range=i&&i<layer.bars-1?50:0;
  let found;
  for(let j=0;j<=2*range;j++){
   const x=original+(j%2?1:-1)*Math.ceil(j/2);
   if(i&&(x-positions.at(-1)<100||x-positions.at(-1)>layer.maxAllowed))continue;
   if(axes.every(a=>Math.abs(x-half-a)>=limit)){found=x;break}
  }
  if(found===undefined)return null;
  positions.push(found);
 }
 const clear=Math.min(...positions.flatMap(x=>axes.map(a=>Math.abs(x-half-a)-(d+layer.diameter)/2)));
 return {axes,layer,positions,outer,clear};
}
function designPedestal(s,detail,straightOnly=s.straight,pattern=null){
 const p=s.pedestal,height=p.height*1000,minimum=p.width*p.depth*1e4;
 if(!(height>0))return starters(s,detail);
 if(!s.demands?.length)return {ok:false,feasible:false,warnings:['Sin combinaciones para dimensionar el pedestal.']};
 let best;
 for(const d of straightOnly?[14]:[16,18,20,22]){
  if(pattern&&(straightOnly||pattern.straight||pattern.diameter!==d))continue;
  const area=Math.PI*d*d/4;
  for(let n=Math.max(2,Math.ceil(minimum/(8*area)));n<=10;n++){
   if(straightOnly&&(28*area<minimum||n>4))break;
   if(pattern&&pattern.count!==8*n)continue;
   const X=pattern?fitLayout(s,detail,'Y',pattern):straightOnly?straightLayout(s,detail,'Y',d):layout(s,detail,'Y',n,d);
   const Y=pattern?fitLayout(s,detail,'X',pattern):straightOnly?straightLayout(s,detail,'X',d):layout(s,detail,'X',n,d);
   if(!X||!Y)continue;
   const ties=tieDesign({...s,straight:straightOnly},X,Y,d,s.demands);
   if(!ties)continue;
   const warnings=[],legs=[],{required:ldc,available:bent,z}=embedment(s,d);
   const straight=straightOnly?s.thickness*1000-s.cover:bent;
   const add=(x,y,dx,dy)=>legs.push({x,y,dx:straightOnly?0:dx,dy:straightOnly?0:dy,diameter:d,id:'V'+(legs.length+1),start:-straight,end:height-50});
   for(const sign of [-1,1]){
    for(const y of Y.axes)add(sign*X.outer,y,sign,0);
    for(const x of X.axes.slice(1,-1))add(x,sign*Y.outer,0,sign);
   }
   const step=Math.min(...[X,Y].flatMap(l=>l.axes.slice(1).map((v,i)=>v-l.axes[i])));
   const psiR=step>=6*d?1:1.6,psiC=Math.min(1,.6+s.fc/100);
   const ldh=Math.ceil(Math.max(150,8*d,s.fy*psiR*psiC*d**1.5/(23*Math.sqrt(s.fc))));
   const hook={angle:90,inside:6*d,tail:12*d,z,ldh,psiR,psiC,available:s.thickness*1000-z+d/2,ldc,straight,
    cut:Math.ceil(straight+height-50+Math.PI*3.5*d/2+12*d)};
   const bendClear=s.thickness*1000-s.cover-32-(z+4*d);
   const sideCover=s.side*500-Math.max(X.outer,Y.outer)-16*d;
   if(straight<ldc)warnings.push('Falta desarrollo recto a compresión.');
   if(!straightOnly&&hook.available<ldh)warnings.push('Gancho sin desarrollo a tracción.');
   if(!straightOnly&&(bendClear<detail.clearMin||sideCover<s.cover||sideCover<6*d))warnings.push('Reserva del doblez insuficiente.');
   const sec=section(s,legs),checks=[];
   for(const {id,top,base} of s.demands)for(const [location,v] of [['cabeza',top],['base',base]])
    checks.push({id,location,...sec.check(-v[2],v[3],v[4])});
   const worst=checks.reduce((a,b)=>(a.ratio??Infinity)>(b.ratio??Infinity)?a:b);
   if(!worst.ok)warnings.push('Flexocompresión biaxial fuera de capacidad.');
   if(height>3*Math.min(p.width,p.depth)*1000||sec.steel>minimum*8)warnings.push('Sección fuera del alcance de pedestal corto.');
   if(!ties.ok)warnings.push('Revisar estribos por cortante o separación.');
   const bolts=checkBolts(s.anchors,legs,height,detail.clearMin);
   const cb=Math.min(step/2,p.width*500-Y.outer,p.depth*500-X.outer);
   const ld=Math.ceil(Math.max(300,s.fy*d*(d<=19 ? .8 : 1)/(1.1*Math.sqrt(s.fc)*Math.min(2.5,cb/d))));
   if(straightOnly){
    Object.assign(hook,{angle:0,inside:0,tail:0,cut:Math.ceil(straight+height-50),ldh:ld,available:straight,z:s.cover});
    if(straight<ld)warnings.push('Falta desarrollo recto a tracción.');
   }
   if(height-50<Math.max(ld,ldc))warnings.push('Desarrollo vertical insuficiente sobre la junta.');
   const feasible=warnings.length===0;
   if(!bolts.verified)warnings.push('Pernos de placa sin geometría verificable en el pedestal.');
   else if(!bolts.ok||!(ties.clearance>=detail.clearMin))warnings.push('Interferencia de la placa con barras o estribos.');
   const result={straight:!!straightOnly,diameter:d,count:legs.length,minimum,provided:sec.steel,step,legs,hook,bolts,gridClear:Math.min(X.clear,Y.clear),
    ties,bendClear,sideCover,vertical:{available:height-50,ld,ldc},interaction:{checks,worst,phi:sec.phi,maxP:sec.maxP,minP:sec.minP},warnings,
    feasible:feasible&&(!bolts.verified||warnings.length===0),ok:warnings.length===0};
   if(!best||result.feasible||warnings.length<best.result.warnings.length)best={result,X,Y};
   if(result.feasible||straight<ldc)break;
  }
  if(best?.result.feasible||embedment(s,d).available<embedment(s,d).required)break;
 }
 if(!best)return {ok:false,feasible:false,warnings:['Sin distribución compatible de verticales, parrilla y estribos.']};
 for(const {layer,positions} of [best.X,best.Y]){
  layer.positions=positions;
  const steps=positions.slice(1).map((x,i)=>x-positions[i]);
  layer.minStep=Math.min(...steps);layer.maxStep=Math.max(...steps);layer.clear=layer.minStep-layer.diameter;
  if(straightOnly)Object.assign(detail.layers.find(l=>l.face==='bottom'&&l.axis===layer.axis),
   {positions,minStep:layer.minStep,maxStep:layer.maxStep,clear:layer.clear});
 }
 return best.result;
}
module.exports={embedment,designPedestal};
