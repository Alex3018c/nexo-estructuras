'use strict';
const {esc}=require('../../support-memo');
const {consolidate}=require('./project-memo');
const {build}=require('../../foundation-view');
const fmt=x=>String(+x.toFixed(3));
const dims=(...v)=>v.map(fmt).join(' × ');
const colors={EJES:'#94a6b3',COTAS:'#516878',HORMIGON:'#28475d',PLACA:'#173952',PERFIL:'#142f47',
 CARTELAS:'#08796f',PERFORACIONES:'#ac5409',PERNOS:'#bb600b',ESPERAS:'#6543a2',ESTRIBOS:'#296caa',
 TRABAS:'#6494bc',INF_X:'#007c74',INF_Y:'#b05822',SUP_X:'#007c74',SUP_Y:'#b05822',ROTULOS:'#153950'};
const aci=[8,8,7,5,7,3,30,30,6,5,4,3,30,3,30,7];
const scale=(size,space)=>[2,2.5,4,5,6,7.5,8,10,12.5,15,20,25,30,40,50,75,100,125,150,200,250,500,1000].find(x=>size<=space*x)||Math.ceil(size/space);
function check(s){
 const r=s.r4;
 if(!r)throw Error('Se necesita un lote R4 verificado para emitir planos.');
 const {design:d,footing:f}=r.safe,c=d.cage,t=c.ties,L=d.side*1000;
 const fail=()=>{throw Error('Detalle incompleto o incompatible en '+s.base)};
 if(!s.section||s.section.shape!=='I'||!r.safe.meshChecked||!r.safe.sha256||d.base!==s.base||
    ![s.x,s.y,s.z].every(Number.isFinite)||d.detail.layers.length!==4||!t.schedule.length||
    c.legs.length!==c.count||r.ribs.length!==({BP1:0,BP4R:4,BP8R:8})[r.family])fail();
 const seen=new Set();
 for(const l of d.detail.layers){
  seen.add(l.axis+l.face);
  if(!['X','Y'].includes(l.axis)||!['top','bottom'].includes(l.face)||l.bars!==l.positions.length||
    !(l.z>0&&l.z<d.thickness*1000&&l.cut>0&&l.cut<=L&&l.diameter>0)||
    l.positions.some((v,i)=>!(v>0&&v<L)||i&&v<=l.positions[i-1]))fail();
 }
 if(seen.size!==4||d.anchors.length!==r.anchors.length||new Set(r.anchors.map(v=>v.x+','+v.y)).size!==r.anchors.length)fail();
 for(const a of r.anchors){
  if(!(a.diameter>0&&r.plate.hole>=a.diameter&&a.embedment>0&&Math.abs(a.x)+r.plate.hole/2<r.plate.depth/2&&
    Math.abs(a.y)+r.plate.hole/2<r.plate.width/2)||!d.anchors.some(b=>['x','y','diameter','embedment'].every(k=>b[k]===a[k])))fail();
 }
 if(d.anchors.some(a=>!(a.headDiameter>0&&a.headThickness>0))||!c.legs.length||
    c.legs.some(l=>l.diameter!==c.diameter||l.start!==c.legs[0].start||l.end!==c.legs[0].end))fail();
 if(![0,90].includes(c.hook.angle)||t.schedule.some((v,i)=>!(v.z>0&&v.z<d.pedestal.height*1000&&v.diameter>0)||i&&v.z<=t.schedule[i-1].z))fail();
 const item=build({base:s.base,x:0,y:0,z:0,footing:f,detail:{anchors:d.anchors,stiffeners:r.ribs,
  plate:{width:r.plate.width/1000,depth:r.plate.depth/1000,thickness:r.plate.thickness/1000}}},d);
 if(item.bars.filter(b=>b.kind==='vertical').length!==c.count)fail();
 return item;
}
// Una vista registra entidades en milímetros. El papel invierte Y, el DXF conserva el eje cartesiano.
function view(title,cx,cy,k,entities,ox,oy){
 let svg='';
 const X=x=>fmt(cx+x/k),Y=y=>fmt(cy-y/k);
 const emit=(type,layer,x,y,props)=>{
  if(![x,y].every(Number.isFinite))throw Error('Coordenadas inválidas en '+title);
  entities.push({type,layer,x:x+ox,y:y+oy,...props});
 };
 function line(l,x,y,u,v,w=.32){
  emit('LINE',l,x,y,{u:u+ox,v:v+oy});
  svg+='<path d="M'+X(x)+' '+Y(y)+'L'+X(u)+' '+Y(v)+'" stroke="'+colors[l]+'" stroke-width="'+w+'"'+(l==='EJES'?' stroke-dasharray="3 1 0.5 1"':'')+'/>';
 }
 function path(l,pts,w){
  for(let i=1;i<pts.length;i++)line(l,...pts[i-1],...pts[i],w);
 }
 function rect(l,x,y,b,h,w){
  path(l,[[x-b/2,y-h/2],[x+b/2,y-h/2],[x+b/2,y+h/2],[x-b/2,y+h/2],[x-b/2,y-h/2]],w);
 }
 function dot(l,x,y,d,fill=false){
  emit('CIRCLE',l,x,y,{r:d/2});
  svg+='<circle cx="'+X(x)+'" cy="'+Y(y)+'" r="'+fmt(d/2/k)+'" stroke="'+colors[l]+'" stroke-width=".23" fill="'+(fill?colors[l]:'white')+'"/>';
 }
 function label(x,y,text,size=2.7,rotate=false,l='COTAS'){
  emit('TEXT',l,x,y,{text,size:size*k,rotate});
  svg+='<text transform="translate('+X(x)+' '+Y(y)+') rotate('+(rotate?-90:0)+')" style="font-size:'+size+'px" text-anchor="middle" fill="'+colors[l]+'" stroke="white" stroke-width=".9" paint-order="stroke">'+esc(text)+'</text>';
 }
 function dim(x1,x2,at,offset,vertical=false){
  const z=at+offset*k,m=Math.sign(offset)*k;
  const xy=(x,y)=>vertical?[y,x]:[x,y];
  const segment=(a,b,c,d)=>line('COTAS',...xy(a,b),...xy(c,d),.17);
  for(const x of [x1,x2]){
   segment(x,at+m,x,z+m*1.5);
   segment(x-k,z-k,x+k,z+k);
  }
  segment(x1,z,x2,z);
  label(...xy((x1+x2)/2,z+(vertical?1:-1)*k*1.1),fmt(x2-x1),2.7,vertical);
 }
 function axes(w,h){
  line('EJES',-w/2-4*k,0,w/2+4*k,0,.2);
  line('EJES',0,-h/2-4*k,0,h/2+4*k,.2);
 }
 emit('TEXT','ROTULOS',0,0,{text:title,size:3*k,rotate:false,heading:true});
 return {line,path,rect,dot,label,dim,axes,k,svg:()=>svg};
}
function cad(entities){
 const lines=[],push=(...a)=>lines.push(...a);
 push(0,'SECTION',2,'HEADER',9,'$ACADVER',1,'AC1009',9,'$MEASUREMENT',70,1,0,'ENDSEC',
  0,'SECTION',2,'TABLES',0,'TABLE',2,'LTYPE',70,1,0,'LTYPE',2,'CONTINUOUS',70,0,3,'Solid',72,65,73,0,40,0,
  0,'ENDTAB',0,'TABLE',2,'LAYER',70,Object.keys(colors).length+1);
 ['0',...Object.keys(colors)].forEach((l,i)=>push(0,'LAYER',2,l,70,0,62,aci[i-1]||7,6,'CONTINUOUS'));
 push(0,'ENDTAB',0,'ENDSEC',0,'SECTION',2,'ENTITIES');
 for(const e of entities){
  push(0,e.type,8,e.layer,10,fmt(e.x),20,fmt(e.y),30,0);
  if(e.type==='LINE')push(11,fmt(e.u),21,fmt(e.v),31,0);
  if(e.type==='CIRCLE')push(40,fmt(e.r));
  if(e.type==='TEXT')push(40,fmt(e.size),1,String(e.text).normalize('NFD').replace(/[^ -~]/g,' ').slice(0,180),
   50,e.rotate?90:0,72,1,11,fmt(e.x),21,fmt(e.y),31,0);
 }
 return lines.concat(0,'ENDSEC',0,'EOF','').join('\r\n');
}
function text(x,y,value,size=3.1,bold=false,color='#173952',align='start'){
 return '<text x="'+x+'" y="'+y+'" fill="'+color+'" text-anchor="'+align+'" font-weight="'+(bold?700:400)+'" font-size="'+size+'">'+esc(value)+'</text>';
}
const rule=(x,y,b,col='#c3d2d7')=>'<path d="M'+x+' '+y+'h'+b+'" stroke="'+col+'" stroke-width=".25"/>';
const head=(x,y,title,k)=>text(x,y,title,3.5,true,'#006b68')+(k?text(x+126,y,'1 : '+k,3,true,'#476879','end'):'')+rule(x,y+2,126);
function grid(x,y,widths,rows,step=6){
 let html='';
 for(const [j,row] of rows.entries()){
  let u=x;
  row.forEach((v,i)=>{
   const size=Math.min(j?3:2.6,(widths[i]-2)/(.58*Math.max(1,String(v).length)));
   html+=text(u,y+j*step,v,size,!j,j?'#183951':'#547282');u+=widths[i];
  });
  html+=rule(x,y+j*step+1.65,u-x);
 }
 return html;
}
function general(list,make,first=0){
 const positions=list.map(s=>[1000*s.x,1000*s.y,s.r4.safe.design.side*500]);
 const bounds=i=>[Math.min(...positions.map(a=>a[i]-a[2])),Math.max(...positions.map(a=>a[i]+a[2]))];
 const [x0,x1]=bounds(0),[y0,y1]=bounds(1),u=(x0+x1)/2,v=(y0+y1)/2;
 const k=Math.max(scale(x1-x0,224),scale(y1-y0,169));
 const g=make('PLANTA GENERAL - mm',139-u/k,146+v/k,k,true);
 const xx=[...new Set(positions.map(a=>a[0]))].sort((a,b)=>a-b),yy=[...new Set(positions.map(a=>a[1]))].sort((a,b)=>a-b);
 for(const [i,x] of xx.entries()){
  g.line('EJES',x,y0-6*k,x,y1+7*k,.24);
  if(i)g.dim(xx[i-1],x,y0,-10);
 }
 for(const [i,y] of yy.entries()){
  g.line('EJES',x0-6*k,y,x1+7*k,y,.24);
  if(i)g.dim(yy[i-1],y,x0,-10,true);
 }
 const table=[['ID','Nudo','X','Y','Lado','h']];
 list.forEach((s,i)=>{
  const [x,y,d]=positions[i],r=s.r4;
  g.rect('HORMIGON',x,y,2*d,2*d,.55);
  g.rect('PLACA',x,y,r.plate.depth,r.plate.width,.36);
  g.rect('HORMIGON',x,y,r.pedestal[1]*1000,r.pedestal[0]*1000,.28);
  g.label(x,y+d*.68,'Z'+(i+1)+' / '+s.base,3,false,'ROTULOS');
  if(i>=first&&i<first+6)table.push([i+1,s.base,fmt(x),fmt(y),fmt(d*2),fmt(r.safe.design.thickness*1000)]);
 });
 return head(12,36,'01   /   IMPLANTACIÓN GLOBAL',k)+g.svg()+head(278,36,'02   /   REPLANTEO · mm')+
  grid(278,46,[12,27,24,24,22,17],table,7)+head(278,98,'03   /   ÍNDICE DE DETALLES')+
  grid(278,108,[28,34,25,39],[['Nudo','Columna','Tipo','Láminas'],...list.slice(first,first+6).map((s,i)=>[s.base,s.member,s.r4.family,'P'+(first+i+1)+' / Z'+(first+i+1)+' / D'+(first+i+1)])],7)+
  head(278,161,'04   /   CRITERIOS DE LECTURA')+
  ['+X hacia la derecha · +Y hacia arriba.','Cotas en mm. Niveles en m respecto al modelo.',
   'Ejes de zapata centrados en el apoyo.','Placas en ejes locales del detalle R4.',
   'Verificar orientación y replanteo antes del montaje.','Las esperas se representan por su eje.',
   'D · despiece y replanteo. DXF en tamaño real.',
   'Pendientes de revisión · suelo, sismo, pandeo,',
   'soldaduras, anclajes y tolerancias de ejecución.'].map((a,i)=>text(278,172+i*7,a,3.1)).join('')+
  text(12,258,'X →     Y ↑       /       Z · zapata y armado      P · placa y pedestal',3.2,true);
}
function plate(s,item,make){
 const r=s.r4,b=r.plate,d=r.safe.design,c=d.cage,t=c.ties,a=d.anchors[0];
 const W=d.pedestal.depth*1000,H=d.pedestal.width*1000,k=scale(Math.max(W,H)+2*c.hook.tail,145);
 const v=make('PLACA '+s.base,100,123,k),g=make('PEDESTAL '+s.base,289,123,k);
 const sec=s.section,D=sec.depth*1000,F=sec.width*1000,tw=sec.webThickness*1000,tf=sec.flangeThickness*1000;
 const X=b.depth/2,Y=b.width/2;
 v.rect('HORMIGON',0,0,W,H,.22);v.axes(W,H);v.rect('PLACA',0,0,b.depth,b.width,.55);
 v.rect('PERFIL',0,0,D-2*tf,tw,.36);
 for(const sign of [-1,1])v.rect('PERFIL',sign*(D-tf)/2,0,tf,F,.4);
 for(const [i,box] of item.boxes.filter(b=>b.dx!==undefined).entries()){
  const pts=box.corners.slice(0,4).map(p=>[p.x*1000,p.y*1000]);
  v.path('CARTELAS',[...pts,pts[0]],.38);
  const rib=r.ribs[i];
  v.label((rib.x0+rib.x1)/2,(rib.y0+rib.y1)/2,'R'+(i+1),2.5);
 }
 r.anchors.forEach((p,i)=>{
  v.dot('PERFORACIONES',p.x,p.y,b.hole);v.dot('PERNOS',p.x,p.y,p.diameter,true);
  v.label(p.x-Math.sign(p.x)*k*4.7,p.y+0.9*k,'A'+(i+1),2.6);
 });
 v.dim(-X,X,H/2,7);v.dim(-Y,Y,-W/2,-7,true);
 const outer=Math.max(...r.anchors.map(a=>Math.abs(a.x)));
 v.dim(-outer,outer,-H/2,-6);
 g.rect('HORMIGON',0,0,W,H,.42);g.axes(W,H);
 g.rect('ESTRIBOS',0,0,t.a*2,t.b*2,.55);
 for(const x of t.xs)g.line('TRABAS',x,-t.b,x,t.b,.28);
 for(const y of t.ys)g.line('TRABAS',-t.a,y,t.a,y,.28);
 for(const leg of c.legs){
  g.dot('ESPERAS',leg.x,leg.y,c.diameter,true);
  if(c.hook.angle){
   const dx=(c.hook.inside+leg.diameter)/2+c.hook.tail;
   g.line('ESPERAS',leg.x,leg.y,leg.x+leg.dx*dx,leg.y+leg.dy*dx,.22);
  }
 }
 for(const p of d.anchors)g.dot('PERNOS',p.x,p.y,p.headDiameter||p.diameter);
 const margin=7+(c.hook.tail+c.hook.inside/2)/k;
 g.dim(-W/2,W/2,H/2,margin);g.dim(-H/2,H/2,W/2,margin,true);
 const rib=r.ribs[0],id=s.section.id;
 return head(12,36,'01   /   PLACA · '+r.family,k)+head(210,36,'02   /   PEDESTAL · ESTRIBO SUPERIOR',k)+v.svg()+g.svg()+
  head(12,211,'03   /   ANCLAJES · ORIGEN EN EL CENTRO')+
  grid(12,219,[14,21,22,14,21,23],[['ID','X','Y','ID','X','Y'],...Array.from({length:r.anchors.length/2},(_,i)=>r.anchors.slice(i*2,i*2+2).flatMap((p,j)=>['A'+(i*2+j+1),fmt(p.x),fmt(p.y)]))],5.4)+
  text(12,248,'Ø'+fmt(a.diameter)+' · taladro Ø'+b.hole+' · embebido '+fmt(a.embedment))+
  text(12,255,'Cabeza Ø'+fmt(a.headDiameter)+' × '+fmt(a.headThickness)+' · '+r.anchors.length+' unidades')+
  head(145,211,'04   /   ACERO Y SOLDADURA')+
  [id+' · I '+dims(D,F,tw,tf)+' · alma / ala', 'Placa '+dims(b.depth,b.width,b.thickness)+' · Fy '+b.fy+' MPa',
   'Cateto de soldadura '+b.weld+' · revisar en Connection',
   rib?r.ribs.length+' cartelas · alto '+rib.height+' · espesor '+rib.thickness:'Sin rigidizadores',
   ...[...new Set(r.ribs.map(u=>fmt(u.length)))].map(l=>'R'+r.ribs.map((u,i)=>fmt(u.length)===l?i+1:null).filter(Boolean).join(', R')+' · longitud '+l)
  ].map((a,i)=>text(145,220+6.6*i,a)).join('')+
  head(278,211,'05   /   JAULA Y NIVELES DE ESTRIBO')+
  [c.count+' esperas Ø'+c.diameter+' · '+(c.hook.angle?'trazos exteriores = patillas':'rectas'),
   'Estribo superior '+dims(2*t.a,2*t.b)+' a ejes · '+(t.xs.length+t.ys.length)+' trabas / nivel',
   'Niveles desde la cara superior de la zapata',
   ...[...new Set(t.schedule.map(x=>x.diameter))].map(q=>'Ø'+q+' a z = '+t.schedule.filter(x=>x.diameter===q).map(x=>fmt(x.z)).join(' / ')),
   'Anillos naranja · proyección de las cabezas'
  ].map((a,i)=>text(278,220+6.6*i,a,Math.min(3.05,207/a.length))).join('');
}
function footing(s,item,make){
 const r=s.r4,d=r.safe.design,c=d.cage,t=c.ties,b=r.plate,p=d.pedestal,L=d.side*1000,T=d.thickness*1000,U=p.height*1000,W=p.depth*1000;
 const k=scale(L,101);
 let svg='';
 for(const [i,face] of ['bottom','top'].entries()){
  const title=i?'SUPERIOR':'INFERIOR',v=make('PARRILLA '+title+' '+s.base,74+i*134,99,k);
  v.rect('HORMIGON',0,0,L,L,.46);v.axes(L,L);
  for(const bar of item.bars.filter(b=>b.face===face))
   v.path((i?'SUP_':'INF_')+bar.kind,bar.points.map(q=>[q.x*1000,q.y*1000]),.23);
  v.rect('HORMIGON',0,0,W,p.width*1000,.57);
  v.dim(-L/2,L/2,-L/2,-6);v.dim(-L/2,L/2,-L/2,-6,true);
  svg+=head(12+i*134,36,'0'+(i+1)+'   /   PARRILLA '+title,k)+v.svg();
 }
 const colHeight=(r.ribs[0]?.height||0)+210,zTop=U+b.thickness+colHeight;
 const j=Math.max(scale(zTop+T,77),scale(L,226));
 const v=make('ALZADO '+s.base,139,215+(zTop-T)/2/j,j);
 v.rect('HORMIGON',0,-T/2,L,T,.5);v.rect('HORMIGON',0,U/2,W,U,.42);
 v.rect('PLACA',0,U+b.thickness/2,b.depth,b.thickness,.5);
 const col=s.section.depth*1000;
 v.rect('PERFIL',0,U+b.thickness+colHeight/2,col,colHeight,.46);
 for(const a of d.anchors){
  v.line('PERNOS',a.x,U-a.embedment,a.x,U+b.thickness,.64);
  v.rect('PERNOS',a.x,U-a.embedment-a.headThickness/2,a.headDiameter,a.headThickness,.28);
 }
 for(const z of t.schedule){
  const h=t.a-((t.head||t.diameter)-z.diameter)/2;
  v.line('ESTRIBOS',-h,z.z,h,z.z,.29);
 }
 for(const u of r.ribs)v.rect('CARTELAS',(u.x0+u.x1)/2,U+b.thickness+u.height/2,Math.abs(u.x1-u.x0),u.height,.33);
 for(const bar of item.bars.filter(b=>b.kind==='vertical'))
  v.path('ESPERAS',bar.points.map(q=>[q.x*1000,(q.z-item.joint)*1000]),.23);
 for(const l of d.detail.layers){
  const layer=(l.face==='top'?'SUP_':'INF_')+l.axis;
  if(l.axis==='X')v.line(layer,-l.cut/2,l.z-T,l.cut/2,l.z-T,.44);
  else for(const pos of l.positions)v.dot(layer,pos-L/2,l.z-T,l.diameter,true);
 }
 v.dim(-T,0,L/2,6,true);v.dim(0,U,W/2,8,true);v.dim(-W/2,W/2,-T,-5);
 const hook=c.hook;
 return svg+head(12,169,'03   /   ALZADO X–Z · PROYECCIÓN',j)+v.svg()+
  head(278,36,'04   /   DESPIECE DE PARRILLAS')+
  grid(278,46,[19,16,14,31,21,25],[['Cara','Eje','Ud.','Ø / paso','Corte','z¹'],...d.detail.layers.map(l=>[l.face==='top'?'Sup.':'Inf.',l.axis,l.bars,l.diameter+' / '+l.minStep+'–'+l.maxStep,l.cut,l.z])],7)+
  text(278,83,'¹ Centro de barra desde el fondo de la zapata.')+
  text(278,90,'X · verde / Y · naranja. Longitudes de corte en mm.')+
  head(278,103,'05   /   ESPERAS · FORMA DE DOBLADO')+
  [c.count+' Ø'+c.diameter+' · longitud unitaria '+hook.cut,
   hook.angle?'Gancho 90° · Ø interior '+hook.inside+' · patilla '+hook.tail:'Barra recta sin gancho',
   'Desde junta hasta tangencia o extremo '+fmt(-c.legs[0].start),
   'Extremo superior a '+fmt(c.legs[0].end)+' sobre junta',
   hook.angle?'Sentido de las patillas en planta de pedestal.':'Ver niveles de estribos en la lámina P.'
  ].map((a,i)=>text(278,114+i*7,a)).join('')+
  head(278,159,'06   /   DIMENSIONES Y MATERIALES')+
  ['Zapata '+dims(L,L,T)+' · recubrimiento '+d.cover,
   'Pedestal '+dims(W,p.width*1000,U),
   'Hormigón f’c '+fmt(d.fc)+' MPa · acero Fy '+fmt(d.fy)+' MPa',
   'Coronación del pedestal   '+fmt(s.z)+' m',
   'Junta pedestal / zapata   '+fmt(s.z-p.height)+' m',
   'Fondo de zapata   '+fmt(s.z-p.height-d.thickness)+' m',
   'Placa y pernos · ver detalle P del mismo apoyo.',
   'Las barras superpuestas en alzado se cuentan',
   'en las plantas y en el cuadro de despiece.'
  ].map((a,i)=>text(278,170+i*8,a)).join('');
}
function schedule(s,item,make){
 const r=s.r4,d=r.safe.design,c=d.cage,t=c.ties,a=d.anchors[0],b=r.plate;
 const leg=c.legs[0],hook=c.hook,R=hook.angle?(hook.inside+c.diameter)/2:0;
 const length=leg.end-leg.start, k=scale(length+R,105);
 const v=make('ESPERA '+s.base,43,105+length/2/k,k);
 v.line('ESPERAS',0,0,0,length,.65);
 v.dim(0,length,0,-9,true);
 if(R){
  const pts=Array.from({length:25},(_,i)=>[R*(1-Math.cos(i*Math.PI/48)),-R*Math.sin(i*Math.PI/48)]);
  v.path('ESPERAS',[...pts,[R+hook.tail,-R]],.65);
  v.dim(R,R+hook.tail,-R,-6);
 }
 v.line('EJES',-6*k,-leg.start,7*k,-leg.start,.2);
 v.label(10*k,-leg.start,'J',3);
 const q=scale(a.embedment+a.headThickness+b.thickness,93);
 const g=make('ANCLAJE '+s.base,111,97-a.embedment/2/q,q);
 g.rect('PLACA',0,b.thickness/2,32*q,b.thickness,.35);
 g.rect('PERNOS',0,(b.thickness-a.embedment)/2,a.diameter,a.embedment+b.thickness,.42);
 g.rect('PERNOS',0,-a.embedment-a.headThickness/2,a.headDiameter,a.headThickness,.45);
 g.dim(-a.embedment,0,16*q,4,true);
 g.dim(-a.headDiameter/2,a.headDiameter/2,-a.embedment-a.headThickness,-7);
 const layers=d.detail.layers;
 const matrix=[['Nº',...layers.map(l=>(l.face==='bottom'?'Inf. ':'Sup. ')+l.axis)]];
 for(let i=0;i<Math.max(...layers.map(l=>l.bars));i++)
  matrix.push([i+1,...layers.map(l=>l.positions[i]===undefined?'–':fmt(l.positions[i]))]);
 let info=head(12,36,'01   /   ESPERA Y PERNO · EJES LOCALES')+
  text(20,45,'V   /   1 : '+k,3,true)+text(90,45,'A   /   1 : '+q,3,true)+v.svg()+g.svg()+
  text(12,177,'J · junta de hormigonado. V · Ø'+c.diameter+' mm. Corte '+hook.cut+' mm.')+
  text(12,184,R?'Doblado a 90° · radio al eje '+fmt(R)+' mm.':'Espera recta. Sin doblez.')+
  text(12,191,'A · esquema del vástago y cabeza. Sin tuercas ni saliente.')+
  head(12,203,'02   /   RIGIDIZADORES · COORDENADAS');
 if(r.ribs.length)info+=grid(12,211,[12,23,23,23,23,22],[['ID','X inicial','Y inicial','X final','Y final','Long.'],...r.ribs.map((u,i)=>['R'+(i+1),...[u.x0,u.y0,u.x1,u.y1,u.length].map(fmt)])],5.65);
 else info+=text(12,215,'Placa sin rigidizadores.');
 info+=head(145,36,'03   /   PEDESTAL · POSICIONES')+text(145,45,'Coordenadas desde el eje del pedestal.');
 let y=54;
 for(const axis of ['x','y']){
  const values=[...new Set(c.legs.map(p=>p[axis]))].sort((a,b)=>a-b);
  info+=text(145,y,'Esperas · '+axis.toUpperCase()+' en caras opuestas',3,true);y+=6;
  for(let i=0;i<values.length;i+=8){
   info+=text(145,y,values.slice(i,i+8).map(fmt).join('   /   '),2.85);y+=6;
  }
  info+=text(145,y,'Trabas · '+axis.toUpperCase(),3,true);y+=6;
  for(let i=0;i<t[axis+'s'].length;i+=5){
   info+=text(145,y,t[axis+'s'].slice(i,i+5).map(fmt).join('   /   '),2.85);y+=6;
  }
  y+=3;
 }
 info+=head(145,149,'04   /   ESTRIBOS · DESDE JUNTA')+
  grid(145,157,[16,20,18,23,23,26],[['Nivel','z','Ø','Base','Fondo','Paso'],...t.schedule.map((l,i)=>{
   const delta=t.head-l.diameter;
   return [i+1,fmt(l.z),l.diameter,fmt(2*t.a-delta),fmt(2*t.b-delta),i?fmt(l.z-t.schedule[i-1].z):'–'];
  })],6.4)+text(145,237,'Base y fondo entre ejes. Comprobar cierres, dobleces,')+
  text(145,244,'montaje y recubrimientos antes del despiece final.')+
  head(278,36,'05   /   PARRILLAS · COTAS ACUMULADAS')+
  text(278,45,'Distancia al eje de cada barra desde el borde negativo.')+
  text(278,52,'Barras X desde −Y. Barras Y desde −X. Unidades en mm.')+
  grid(278,62,[18,27,27,27,27],matrix,Math.min(6.2,195/matrix.length));
 return info;
}
function generate(review,plan,format='html'){
 if(!['html','dxf'].includes(format))throw Error('Formato de planos desconocido.');
 const {rows}=consolidate(review,plan);
 const list=review.supports,items=list.map(check),entities=[],pages=[];
 let x=Math.max(...list.map(s=>s.x*1000+s.r4.safe.design.side*500))+15000;
 function make(title,cx,cy,k,global=false){
  const start=entities.length;
  const v=view(title,cx,cy,k,entities,global?0:x+150*k,0);
  if(global)entities[start].x=Math.min(...list.map(s=>s.x*1000+s.r4.safe.design.side*500))+95*k;
  entities[start].text+=review.standard?' / FAMILIAS 2.7 - NO CONSTRUIR':' / R4 PRELIMINAR - NO CONSTRUIR';
  entities[start].y=global?Math.max(...list.map(s=>s.y*1000+s.r4.safe.design.side*500))+20*k:110*k;
  if(!global)x+=300*k;
  return v;
 }
 for(let i=0;i<list.length;i+=6){
  const start=entities.length;
  pages.push({code:'G'+i/6,title:'Planta de cimentación',content:general(list,make,i)});
  if(i)entities.length=start;
 }
 list.forEach((s,i)=>{
  pages.push({code:'P'+(i+1),title:'Placa base y pedestal',s,content:plate(s,items[i],make)});
  pages.push({code:'Z'+(i+1),title:'Zapata y armado',s,content:footing(s,items[i],make)});
  pages.push({code:'D'+(i+1),title:'Despiece y replanteo',s,content:schedule(s,items[i],make)});
 });
 if(format==='dxf')return cad(entities);
 const title=plan.project;
 const stamp=rows.some(r=>r.status==='Incumple')?'INCUMPLIMIENTO · REVISAR':review.standard?'FAMILIAS 2.7':'R4   /   PRELIMINAR';
 return '<!doctype html><html lang="es"><meta charset="utf-8"><title>Planos · '+esc(title)+'</title><style>'+
  'body{background:#dde6ea;margin:0}svg{background:white;font-family:Arial,sans-serif;display:block;width:100%;max-width:1587px;margin:12px auto}'+
  '@page{size:A3 landscape;margin:0}@media print{body{background:white}svg{width:420mm;height:297mm;margin:0;break-after:page}svg:last-child{break-after:auto}}</style><body>'+
  pages.map(({code,title:label,s,content},i)=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297" role="img" aria-label="'+esc(label+' '+code)+'">'+
   '<rect x="7" y="7" width="406" height="283" fill="none" stroke="#183951" stroke-width=".4"/>'+
   '<rect x="7" y="7" width="406" height="17" fill="#16374c"/>'+
   text(12,18,'NEXO   /   ESTRUCTURAS',4,true,'#87e1d3')+text(102,18,label,5,true,'white')+
   text(283,18,s?s.base+'  ·  '+s.member+'  /  '+s.r4.family:'GENERAL',4,true,'white')+text(407,19,code,7,true,'white','end')+
   content+rule(7,264,406,'#173952')+text(12,272,title,Math.min(4.2,380/Math.max(1,title.length)),true)+
   text(247,272,stamp+'   ·   NO CONSTRUIR',3.4,true,'#aa480c')+
   text(406,272,(i+1)+' / '+pages.length,3.4,true,'#173952','end')+
   text(12,279,'Rev. '+review.revision+'    /    A3 horizontal · imprimir a 100 %    /    Cotas en mm    /    Verificar escala gráfica de 50 mm',3)+
   rule(350,278,50,'#173952')+text(350,280,'|',3,true)+text(400,280,'|',3,true)+
   text(12,286,'ETABS '+review.sourceHash.slice(0,16)+'    /    SAFE '+list[0].r4.safe.sha256.slice(0,16)+(s?'    /    IDEA '+s.r4.saved.slice(0,16):'')+(review.standard?'    /    '+(s?Object.values(s.familyCodes).join(' '):'Familias')+' · '+review.standard.digest.slice(0,16):'    /    Consultar memoria y comprobaciones pendientes.'),2.8)+'</svg>').join('')+'</body></html>';
}
module.exports={generate,check,cad};
