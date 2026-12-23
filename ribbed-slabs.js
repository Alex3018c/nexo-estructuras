// Paños aislados, hormigón normal. Longitudes externas en m, acero en mm y MPa.
(function(root){
'use strict';
const slabs=typeof module!=='undefined'?require('./slabs'):root.NexoSlabs;
function check(ok,msg){if(!ok)throw Error(msg)}
const up=(x,s)=>Math.ceil(x/s-1e-9)*s;
const bar=d=>Math.PI*d*d/4;
function casesFor(model,panel){
 const l=model.loadSetup;
 check(l?.selfWeight==='from_materials','Activa peso propio por materiales.');
 const used=new Set();
 const rows=l.combinations.filter(c=>c.purpose==='strength').map(c=>{
  const factors=new Map();
  for(const term of c.terms){
   const k=l.cases.find(x=>x.id===term.case);
   check(k?.type==='linear_static','Solo combinaciones gravitatorias lineales.');
   for(const t of k.terms){
    const f=term.factor*t.factor;
    check(Number.isFinite(f)&&f>=0,'Revisar inversión de cargas.');
    factors.set(t.pattern,(factors.get(t.pattern)||0)+f);
   }
  }
  const factor=id=>factors.get(id)||0;
  const dead=l.patterns.reduce((a,p)=>a+p.selfWeightMultiplier*factor(p.id),0);
  check(dead>0,'Falta peso propio en '+c.id);
  check(!(l.windPanels||[]).some(x=>factor(x.pattern)>0),'El viento requiere análisis global.');
  check(!l.loads.some(x=>factor(x.pattern)>0),'Hay acciones nodales o lineales que requieren análisis global.');
  let extra=0;
  for(const x of panel.loads){
   check(x.value<0,'Solo presiones descendentes.');
   if(factor(x.pattern)>0)used.add(x.pattern);
   extra-=x.value*factor(x.pattern);
  }
  return {id:c.id,dead,extra};
 });
 check(rows.length&&panel.loads.every(x=>used.has(x.pattern)),'Falta resistencia o hay presiones sin combinar.');
 return rows;
}
function tee(h,t,b,flange){
 const a=b*(h-t),c=t*flange,y=(a*(h-t)/2+c*(h-t/2))/(a+c);
 return (b*(h-t)**3+flange*t**3)/12+a*(y-(h-t)/2)**2+c*(y-h+t/2)**2;
}
// Modo seno de una viga continua discretizada en n tramos iguales.
// Se condensan los giros libres en los cruces de la parrilla.
function modes(n,s,I){
 const out=[];
 for(let k=1;k<n;k+=2){
  const u=k*Math.PI/n,c=Math.cos(u);
  out.push({sin:Array.from({length:n+1},(_,i)=>Math.sin(i*u)),load:2/n/Math.tan(u/2),
   stiffness:12*I*(1-c)**2/((2+c)*s**3),moment:6*I*(1-c)/((2+c)*s*s)});
 }
 return out;
}
function grid(p){
 const {nx,ny,dx,dy,q,axes}=p;
 const field=()=>Array.from({length:nx+1},()=>Array(ny+1).fill(0));
 const mx=field(),my=field(),def=field();
 const I=k=>axes.find(a=>a.axis===k)?.I||0;
 for(const x of modes(nx,dx,I('X')))for(const y of modes(ny,dy,I('Y'))){
  const amp=q*dx*dy*x.load*y.load/(x.stiffness+y.stiffness);
  for(let i=1;i<nx;i++)for(let j=1;j<ny;j++){
   const z=amp*x.sin[i]*y.sin[j];
   mx[i][j]+=z*x.moment;my[i][j]+=z*y.moment;def[i][j]+=z/p.E;
  }
 }
 const result={};
 for(const a of axes){
  const X=a.axis==='X',m=X?mx:my;
  let moment=0,shear=0;
  for(let i=1;i<=nx;i++)for(let j=1;j<=ny;j++){
   moment=Math.max(moment,Math.abs(m[i][j]));
   shear=Math.max(shear,Math.abs(m[i][j]-(X?m[i-1][j]:m[i][j-1]))/(X?dx:dy));
  }
  result[a.axis]={moment,shear};
 }
 return {axes:result,elasticMm:Math.max(...def.flat())};
}
function bars(mu,b,flange,t,H,offset,fc){
 const choices=[],fy=420,beta=Math.max(.65,.85-.05*Math.max(0,fc-28)/7);
 for(const dia of [12,14,16,18,20])for(let count=2;count<=5;count++){
  if(count*dia+(count-1)*Math.max(27,dia)+60>b+1e-7)continue;
  const d=H-offset-dia/2,As=count*bar(dia);
  const min=Math.max(.25*Math.sqrt(fc),1.4)*b*d/fy;
  // Si el bloque sobrepasa el ala se usa solo el alma.
  let a=As*fy/(.85*fc*flange);
  if(a>t)a=As*fy/(.85*fc*b);
  const capacity=.9*As*fy*(d-a/2)/1e6;
  if(d>0&&As>=min&&.003*(beta*d/a-1)>=.005&&capacity>=mu)
   choices.push({count,dia,As,min,d,capacity,ratio:mu/capacity});
 }
 return choices.sort((a,b)=>a.As-b.As)[0];
}
function design(model,id,{auto=true}={}){
 for(const width of auto?[.14,.16,.18,.20,.22,.24]:[null]){
  const result=candidate(model,id,auto,width);
  if(result)return result;
 }
 throw Error('Sin solución en una capa por cara. Revisar ancho, canto, cortante y recubrimientos.');
}
function candidate(model,id,auto,width){
 const r=slabs.classify(model).find(x=>x.id===id);
 check(r&&['ribbed','waffle'].includes(r.type),'Selecciona un paño nervado.');
 const two=r.type==='waffle',g=r.geometry,L={X:g.width,Y:g.depth};
 check(!model.analysis?.etabsImport&&r.suggested===r.assigned&&(!two||r.ratio<=2),'Revisar apoyos, relación de luces o importación.');
 check(r.fc>=21&&r.fc<=55&&r.E>0&&r.gamma>=20&&r.gamma<=26,'Se requiere hormigón normal de 21 a 55 MPa con E y peso específico.');
 const p=model.floorSystem.panels.find(v=>v.id===id),s=model.floorSystem.sections.find(v=>v.id===p.section).parameters;
 const rows=casesFor(model,p);
 const axes=[...r.assigned].map(axis=>{
  const len=L[axis],cross=L[axis==='X'?'Y':'X'];
  check(r.spans[axis]>0,'Se requieren apoyos rectangulares centrados.');
  const b=auto ? width:two?s['ribWidth'+axis]:s.ribWidth;
  const pitch=auto?cross/Math.max(2,Math.ceil(cross/.5)):two?s['spacing'+axis]:s.ribSpacing;
  check(b>=.1&&pitch>b&&pitch-b<=.75000001,'Ancho mínimo 100 mm y vacío máximo 750 mm.');
  check(Math.abs(cross/pitch-Math.round(cross/pitch))<1e-6,'El módulo debe dividir el ancho transversal. Usa la propuesta automática.');
  return {axis,len,b,pitch,flange:Math.max(b,Math.min(pitch,len/4))};
 });
 const nx=Math.round(g.width/(axes.find(a=>a.axis==='Y')?.pitch||g.width/12));
 const ny=Math.round(g.depth/(axes.find(a=>a.axis==='X')?.pitch||g.depth/12));
 check(Math.min(nx,ny)>=2&&Math.max(nx,ny)<=32,'El ensayo de parrilla admite de 2 a 32 módulos por sentido.');
 const clear=Math.max(...axes.map(a=>a.pitch-a.b));
 const tMin=Math.max(.05,clear/12),t=auto?up(Math.max(.08,tMin),.005):s.topping;
 check(t>=tMin-1e-9,'Capa inferior al máximo de 50 mm y luz libre/12.');
 const Hmin=up(Math.max(...axes.map(a=>a.len/16),t+.12),.01);
 const Hmax=Math.min(...axes.map(a=>3.5*a.b));
 const fraction=1-axes.reduce((k,a)=>k*(1-a.b/a.pitch),1);
 for(let h=auto?Hmin:t+s.ribDepth;h<=Hmax+1e-9;h+=.01){
  check(h>=Hmin-1e-9,'Canto bajo el filtro L/16 o falta espacio para barras. Revisar flecha.');
  const weight=r.gamma*(t+(h-t)*fraction);
  const cases=rows.map(c=>({id:c.id,q:c.dead*weight+c.extra}));
  const governing=cases.reduce((a,b)=>a.q>b.q?a:b);
  const q=governing.q;
  check(Number.isFinite(q)&&q>0,'Carga última no válida.');
  const params={topping:t,ribDepth:+(h-t).toFixed(9)};
  const plan={id,E:r.E,nx,ny,dx:g.width/nx,dy:g.depth/ny,q,h,t,axes:axes.map(a=>({...a,I:tee(h,t,a.b,a.flange)}))};
  const solution=grid(plan);
  const ribs=axes.map((a,i)=>{
   const {axis,pitch,b,flange,len}=a;
   if(two){params['ribWidth'+axis]=b;params['spacing'+axis]=pitch}
   else Object.assign(params,{ribWidth:b,ribSpacing:pitch});
   const m=solution.axes[axis];
   const mu=Math.max(m.moment,q*pitch*len*len/8),vu=Math.max(m.shear,q*pitch*len/2);
   const bottom=bars(mu,b*1000,flange*1000,t*1000,h*1000,30+i*25,r.fc);
   const top=bars(mu,b*1000,b*1000,t*1000,h*1000,Math.max(46,t*500+10)+i*25,r.fc);
   if(!bottom||!top||bottom.d+top.d-h*1000<(top.dia+bottom.dia)/2+27)return null;
   const vc=.75*.17*Math.sqrt(r.fc)*b*Math.min(top.d,bottom.d);
   if(vu>vc)return null;
   return {...a,mu,vu,vc,bottom,top};
  });
  const d=t*500-4,step=Math.floor(Math.min(3*t*1000,300,bar(8)/(.0018*t))/5)*5;
  const As=bar(8)*1000/step,a=As*420/(.85*r.fc*1000),mu=q*clear**2/8;
  const capacity=.9*As*420*(d-a/2)/1e6;
  if(ribs.every(Boolean)&&t>=.065&&step>=75&&capacity>=mu){
   return {id,auto,params,h,t,weight,cases,governing,ribs,mesh:{dia:8,step,As,capacity,mu},plan,solution,designReady:false};
  }
  if(!auto)break;
 }
 return null;
}
const api={design,grid};
if(typeof module!=='undefined')module.exports=api;else root.NexoRibs=api;
})(typeof window!=='undefined'?window:globalThis);
