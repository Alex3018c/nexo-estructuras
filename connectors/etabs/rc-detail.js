'use strict';
// Longitudes de eje en mm. Barras corrugadas sin revestimiento, hormigón normal.
// NEC-SE-HM 3.4.7 y 4.2, ACI 318M-14 18.8.5, 25.3 a 25.5.
const area=d=>Math.PI*d*d/4;
const up=x=>Math.ceil(x/5)*5;
function settings({stock=12,hinges=[],shiftI=0,shiftJ=0}={},beam){
 if(!Number.isFinite(stock)||stock<1||stock>30)throw Error('Longitud comercial entre 1 y 30 m.');
 if(!Array.isArray(hinges)||hinges.some(x=>!Number.isFinite(x)||x<0)||hinges.length&&!beam)
  throw Error('Indica las rótulas de una sola viga en metros desde la cara inicial.');
 const shifts=[shiftI,shiftJ];
 if(shifts.some(x=>!Number.isFinite(x)||x<0||x&&!beam))throw Error('Selecciona una viga e indica desplazamientos no negativos.');
 return {stock,hinges,shifts};
}
function development(db,clear,below,cover,fy,fc){
 const root=Math.min(Math.sqrt(fc),8.3),top=below>300?1.3:1;
 // Ktr = 0. Sin reducción por diámetro pequeño ni por exceso de acero.
 const cb=Math.min(cover+db/2,(clear+db)/2);
 const ld=up(Math.max(300,fy*top*db/(1.1*root*Math.min(2.5,cb/db))));
 const hook=up(Math.max(150,8*db,fy*db/(5.4*root)));
 return {ld,hook,straight:Math.max(ld,up((below>300?3.25:2.5)*hook)),lap:up(1.3*ld),
  radius:(db<=25?3.5:4.5)*db,tail:12*db};
}
// Un traslape por línea. Se alternan grupos de hasta la mitad en cada cara.
function splice(line,span,h,stock,hinges){
 const {n,dia,dev,left,right}=line,L=dev.lap;
 const total=left.cut+span+right.cut;
 if(total<=stock)return [{count:n,pieces:[total]}];
 if(n<2)return null;
 const groups=[],count=Math.floor(n/2);
 let x=up(Math.max(2*h,span+right.cut-stock));
 for(let i=0;i<n;i+=count){
  for(const a of [...hinges].sort((a,b)=>a-b))if(x<a+2*h&&x+L>a-2*h)x=up(a+2*h);
  if(x+L>span-2*h||left.cut+x+L>stock||span-x+right.cut>stock)return null;
  groups.push({count:Math.min(count,n-i),start:x,end:x+L,pieces:[left.cut+x+L,span-x+right.cut]});
  x=up(x+L+30*dia+1);
 }
 return groups;
}
function continuation(plan,b,id){
 const node=k=>plan.nodes.find(p=>p.id===k),o=node(id);
 const dir=e=>{const p=node(e.start===id?e.end:e.start);return [p.x-o.x,p.y-o.y]};
 const [x,y]=dir(b);
 return plan.rcBeams.bars.some(e=>{
  if(e.id===b.id||![e.start,e.end].includes(id))return false;
  const [u,v]=dir(e);
  return Math.abs(x*v-y*u)<1e-7&&x*u+y*v<0;
 });
}
function detail(plan,b,s,solution,v,opt,config){
 const {fy,cover,tie}=plan.rcBeams,{w,h,fc}=s,{stock,hinges}=config;
 const notes=new Set(),lines=[],gap=Math.max(25,4*opt.aggregate/3);
 if(!v.available||!v.offsets||!v.span||Math.abs(b.length-v.offsets[0]-v.offsets[1]-v.span)>1e-6)
  return {available:false,reason:'Confirma las caras de apoyo, luz y selección longitudinal.'};
 const span=Math.round(v.span*1e6)/1000;
 if(hinges.some(x=>x*1000>span))throw Error('Rótula fuera de la luz de '+b.id);
 const plastic=hinges.map(x=>1000*x);
 const [i,j]=config.shifts??[0,0];
 if((i||j)&&(i+j)*1000>=span-v.d)throw Error('Rótulas sin brazo libre en '+b.id);
 if(i)plastic.push(i*1000);
 if(j)plastic.push(span-j*1000);
 const supports=[b.start,b.end].map((id,i)=>({id,width:2000*v.offsets[i],through:continuation(plan,b,id)}));
 const t=v.torsion,inner=cover+tie;
 const faces=['top','bottom'].map(side=>solution[side].selection);
 const zTop=h-inner-faces[0].dia/2,zBot=inner+faces[1].dia/2;
 function add(face,n,dia,clear,positions,extra){
  const dev=development(dia,clear,Math.max(...positions.map(p=>p[1])),inner,fy,fc);
  const ends=supports.map(a=>{
   if(a.through){
    notes.add('Coordinar continuidad y cortes con el vano adyacente. Las prolongaciones son reservas locales.');
    if(a.width<20*dia)notes.add('Revisar ancho del nudo interior para barras pasantes.');
    const cut=Math.max(dev.straight,a.width+2*h);
    return {type:'pasante',cut,reach:cut};
   }
   const available=a.width-inner;
   if(available>=dev.straight)return {type:'recto',cut:dev.straight,reach:dev.straight};
   // Escalonamiento por cara, conservando el desarrollo y la mitad alejada del nudo.
   const largest=Math.max(dia,...faces.map(p=>p.dia));
   const offset=up(largest+Math.max(gap,largest));
   const shift=face==='Superior'?0:face==='Inferior'?offset:2*offset;
   const reach=available-dia/2-shift;
   const ok=available-shift>=dev.hook&&reach>=a.width/2&&reach>=dev.radius&&dia<=36;
   if(!ok)notes.add('Anclaje insuficiente en '+a.id+'. Revisar núcleo o diámetro.');
   return {type:'gancho',ok,reach,cut:reach-dev.radius+Math.PI*dev.radius/2+dev.tail};
  });
  const line={face,n,dia,clear,positions,dev,left:ends[0],right:ends[1],extra};
  line.groups=ends.some(a=>a.ok===false)?null:splice(line,span,h,stock*1000,plastic);
  if(!line.groups&&!ends.some(a=>a.ok===false))notes.add('Sin corte viable con un traslape por barra. Revisar longitud comercial.');
  else if(line.groups?.length>1)notes.add('Verificar espacio para barras duplicadas en los traslapes.');
  if(t.alRequired&&(dia<10||clear+dia>300))notes.add('Revisar diámetro o separación del acero perimetral.');
  lines.push(line);
 }
 faces.forEach((p,i)=>{
  const positions=Array.from({length:p.n},(_,k)=>[-w/2+inner+p.dia/2+k*(p.clear+p.dia),i?zBot:zTop]);
  add(i?'Inferior':'Superior',p.n,p.dia,p.clear,positions,t.perHorizontal);
 });
 if(t.alRequired||h>=800){
  const choices=[];
  for(const dia of opt.sizes.filter(x=>x>=10)){
   const n=Math.max(1,Math.ceil(t.perVertical/area(dia)),Math.ceil((zTop-zBot)/(t.alRequired?300:350))-1);
   const pitch=(zTop-zBot)/(n+1),clear=pitch-Math.max(dia,...faces.map(p=>p.dia));
   if(clear>=Math.max(gap,dia)&&w-2*(inner+dia)>=Math.max(gap,dia))choices.push({n,dia,pitch,clear});
  }
  const p=choices.sort((a,b)=>a.n*area(a.dia)-b.n*area(b.dia))[0];
  if(!p)notes.add('Sin espacio para el acero lateral.');
  else for(const sign of [-1,1])add(sign<0?'Izquierda':'Derecha',p.n,p.dia,p.clear,
   Array.from({length:p.n},(_,k)=>[sign*(w/2-inner-p.dia/2),zBot+(k+1)*p.pitch]),t.perVertical);
 }
 // Comprobar las colas opuestas antes de presentar los ganchos como compatibles.
 const hooks=lines.flatMap(l=>l.positions.map(([y,z])=>({y,z,l})));
 for(const end of ['left','right']){
  const used=[];
  for(const {y,z,l} of hooks){
   const a=l[end];if(a.type!=='gancho')continue;
   const tip=z+(z>h/2?-1:1)*(l.dev.radius+l.dev.tail);
   const lo=Math.min(tip,z),hi=Math.max(tip,z);
   if(lo<inner||hi>h-inner)notes.add('Confirmar prolongación vertical dentro de la columna y núcleo confinado.');
   if(used.some(q=>Math.hypot(q.y-y,q.x-a.reach)<(q.d+l.dia)/2+gap&&q.hi+gap>lo&&hi+gap>q.lo))
    notes.add('Posible interferencia de ganchos. Escalonar y verificar el nudo.');
   used.push({y,x:a.reach,d:l.dia,lo,hi});
  }
 }
 if(lines.some(l=>l.dia<10))notes.add('Revisar diámetro longitudinal fuera del alcance de anclaje sísmico.');
 const laps=lines.flatMap(l=>(l.groups||[]).filter(g=>g.start!=null));
 const endLimit=Math.min(v.end.spacing||0,...lines.map(l=>6*l.dia));
 const tight=Math.min(endLimit,Math.floor(Math.min(v.d/4,100)/5)*5);
 const regular=v.middle?.spacing??v.end.spacing;
 if(!tight||!regular||span<=100||span/Math.min(tight,regular)>10000)return {available:false,reason:'Paso o longitud sin solución constructiva.'};
 const zones=[[0,2*h],[span-2*h,span],...plastic.map(x=>[x-2*h,x+2*h])];
 // Si hay empalmes, prolongar el paso reducido en todo el tramo.
 const step=laps.length||plastic.length?Math.min(tight,regular):endLimit;
 const stations=[50];
 while(stations.at(-1)<span-50){
  const x=stations.at(-1),dx=laps.length||zones.some(([a,b])=>x+regular>=a&&x<=b)?Math.min(step,regular):regular;
  stations.push(Math.min(span-50,x+dx));
 }
 if(stations.length>2&&stations.at(-1)-stations.at(-2)<tie+25){
  const a=stations.at(-3),b=stations.at(-1);
  stations[stations.length-2]=(a+b)/2;
  if((b-a)/2>Math.min(step,regular))notes.add('Ajustar paso de transición de estribos.');
 }
 if(stations.some((x,i)=>i&&x-stations[i-1]<tie+25))notes.add('Revisar separación libre de estribos.');
 if(!v.withinSpacingAndStrength)notes.add('Revisar resistencia o paso transversal.');
 const tieRadius=(tie<=16?2.5:3.5)*tie;
 const tieTail=Math.max(75,6*tie);
 const tieWidth=w-2*cover-tie,tieHeight=h-2*cover-tie;
 const tieCut=2*(tieWidth+tieHeight-4*tieRadius)+2*Math.PI*tieRadius+Math.PI*tieRadius+2*tieTail;
 if(Math.min(tieWidth,tieHeight)<2*tieRadius)notes.add('Doblez del estribo sin espacio.');
 const crossLevels=(lines.find(l=>l.face==='Izquierda')?.positions||[]).map(p=>p[1]);
 if(crossLevels.length)notes.add('Confirmar enganches de los amarres laterales y su espacio libre.');
 if(tieCut>stock*1000)notes.add('El estribo supera la longitud comercial.');
 return {available:true,tight,crossLevels,closures:stations.map((_,i)=>i%2?'derecha':'izquierda'),tieRadius,tieTail,tieCut,span,w,h,cover,tie,stock,supports,lines,stations,notes:[...notes],readyForFabrication:false};
}
module.exports={settings,development,splice,detail};
