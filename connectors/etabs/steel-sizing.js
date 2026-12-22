'use strict';
const {commercial,uniqueId}=require('../../bar-properties');
const {sectionArea}=require('./section-area');
const {stability,lengths}=require('./steel-stability');
const torque=require('./steel-torsion');
const {patternMoments}=require('./steel-pattern');
const positive=x=>Number.isFinite(x)&&x>0;

// Coordenadas x = local 3, y = local 2. Integrales en mm sobre el contorno bruto.
function properties(s){
 const [h,b,t,tw,tf,bb,tb,l,r]=['depth','width','thickness','webThickness','flangeThickness','bottomWidth','bottomThickness','lip','radius'].map(k=>1000*s[k]);
 const A=sectionArea(s)*1e6;
 if(['CHS','ROUND'].includes(s.shape)){
  const d=s.shape==='ROUND'?0:h-2*t,I=Math.PI*(h**4-d**4)/64;
  return {A,I2:I,I3:I,r2:I/A,S2:2*I/h,S3:2*I/h,Av2:A/2,Av3:A/2};
 }
 let area=0,X=0,Y=0,XX=0,YY=0,XY=0,Av2=A/2,Av3=A/2;
 const points=[];
 function part(a,x,y,xx,yy,xy=0){
  area+=a;X+=a*x;Y+=a*y;XX+=xx+a*x*x;YY+=yy+a*y*y;XY+=xy+a*x*y;
 }
 function rect(x,y,w,d){
  if(!positive(w)||!positive(d))throw Error('Dimensiones planas inválidas en '+s.id);
  part(w*d,x,y,w**3*d/12,d**3*w/12);
  for(const i of [-1,1])for(const j of [-1,1])points.push([x+i*w/2,y+j*d/2]);
 }
 function bend(x,y,i,j,R,q){
  const a=Math.PI*(R*R-q*q)/4,c=(R**3-q**3)/(3*a),v=R**4-q**4,u=Math.PI*v/16-a*c*c;
  part(a,x+i*c,y+j*c,u,u,i*j*(v/8-a*c*c));
  points.push([x+i*R,y+j*R]);
 }
 if(['C','Z','RHS'].includes(s.shape)){
  const closed=s.shape==='RHS',q=closed?t:r,R=q+t;
  Av2=(closed?2:1)*t*(h-2*R);Av3=2*t*(b-2*R);
  if(!closed)rect(0,0,t,h-2*R);
  for(const j of [-1,1]){
   if(closed){
    rect(j*(b-t)/2,0,t,h-2*R);rect(0,j*(h-t)/2,b-2*R,t);
    for(const i of [-1,1])bend(i*(b/2-R),j*(h/2-R),i,j,R,q);
   }else{
    const i=s.shape==='Z'?j:1;
    rect(i*(b-t)/2,j*(h-t)/2,b-2*R,t);
    rect(i*(b-t),j*(h-l-R)/2,t,l-R);
    bend(i*(R-t/2),j*(h/2-R),-i,j,R,q);
    bend(i*(b-R-t/2),j*(h/2-R),i,j,R,q);
   }
  }
 }else if(['I','BUILT_I','U','L'].includes(s.shape)){
  const lower=s.shape==='BUILT_I'?tb:s.shape==='L'?0:tf,w=s.shape==='BUILT_I'?bb:b;
  const offset=['U','L'].includes(s.shape)?(tw-b)/2:0;
  rect(offset,(lower-tf)/2,tw,h-tf-lower);rect(0,(h-tf)/2,b,tf);
  if(lower)rect(0,(lower-h)/2,w,lower);
  Av2=tw*(h-tf-lower);Av3=tf*b+w*lower;
 }else if(s.shape==='RECT')rect(0,0,b,h);
 else throw Error('Familia sin propiedades para dimensionamiento.');
 if(Math.abs(area-A)>1e-7*A)throw Error('Área incompatible en '+s.id);
 X/=A;Y/=A;XX-=A*X*X;YY-=A*Y*Y;XY-=A*X*Y;
 const D=XX*YY-XY*XY,r2=(XX+YY-Math.hypot(XX-YY,2*XY))/(2*A);
 const S2=D/Math.max(...points.map(([x,y])=>Math.abs((x-X)*YY-(y-Y)*XY)));
 const S3=D/Math.max(...points.map(([x,y])=>Math.abs((y-Y)*XX-(x-X)*XY)));
 if(![A,r2,S2,S3,Av2,Av3].every(positive))throw Error('Inercia inválida en '+s.id);
 return {A,I2:XX,I3:YY,r2,S2,S3,Av2,Av3};
}

// AISI S100, E3.2, E4, F3.2 y F4. Sin perforaciones ni reserva inelástica.
// Las cargas críticas se obtienen fuera de Nexo para la geometría y vinculación reales.
function directStrength(s,py,card){
 const d=card.dsm;
 if(['Pc','M2p','M2n','M3p','M3n'].some(key=>card[key]!=null&&!positive(card[key])))
  throw Error('Capacidad adicional DSM inválida en '+s.id);
 if(!['C','Z'].includes(s.shape)||d.unperforated!==true||![d.Pne,d.Pcrl,d.Pcrd].every(positive)||d.Pne>py)
  throw Error('Datos DSM inválidos o fuera del alcance para '+s.id);
 function reduced(base,critical,limit,power,factor){
  if(Math.sqrt(base/critical)<=limit)return base;
  const x=(critical/base)**power;
  return (1-factor*x)*x*base;
 }
 const local=(global,critical)=>reduced(global,critical,.776,.4,.15);
 const Pc=.85*Math.min(d.Pne,local(d.Pne,d.Pcrl),reduced(py,d.Pcrd,.561,.6,.25));
 const result={...card,Pc:positive(card.Pc)?Math.min(card.Pc,Pc):Pc};
 for(const key of ['M2p','M2n','M3p','M3n']){
  const b=d[key];
  if(!b||![b.My,b.Mne,b.Mcrl,b.Mcrd].every(positive)||b.Mne>b.My)throw Error('Falta flexión DSM válida en '+key);
  const M=.9*Math.min(b.Mne,local(b.Mne,b.Mcrl),reduced(b.My,b.Mcrd,.673,.5,.22));
  result[key]=positive(card[key])?Math.min(card[key],M):M;
 }
 return result;
}

function evaluate(s,mat,L,rows,opt,card){
 const g=properties(s),{fy,E}=mat;
 const cold=opt.cold||['C','Z','U'].includes(s.shape);
 const slender=opt.k*L*1000/Math.sqrt(g.r2),Fe=Math.PI**2*E/slender**2;
 const Fc=fy/Fe<=2.25?fy*.658**(fy/Fe):.877*Fe;
 const gross={Pt:.9*fy*g.A/1000,Pc:(cold ? .85 : .9)*Fc*g.A/1000,M2:.9*fy*g.S2/1e6,M3:.9*fy*g.S3/1e6,
  V2:.54*fy*g.Av2/1000,V3:.54*fy*g.Av3/1000};
 const detail=opt.stability&&!cold?stability(s,mat,g,opt.dimensions):null;
 const symmetric=!!detail?.capacity||['I','RECT','RHS','ROUND','CHS'].includes(s.shape);
 const checks={},critical={},notes=[];
 if(card){
  if(card.dsm)card=directStrength(s,fy*g.A/1000,card);
  if(card.cold!==cold||typeof card.reference!=='string'||!card.reference.trim()||card.material!==mat.id||card.length!==L||card.k!==opt.k||
     !['Pt','Pc','M2p','M2n','M3p','M3n','V2','V3',...(cold?['M2t','M3t','M2o','M3o']:[])].every(key=>positive(card[key])))
   throw Error('Ficha LRFD incompleta o incompatible para '+s.id);
 }else if(detail?.capacity){
  notes.push('AISC 360-10 parcial. Verificar área neta, uniones, arriostramientos, segundo orden y requisitos sísmicos NEC-SE-AC.');
 }else notes.push('Sin ficha LRFD. Revisar sección neta, esbeltez local, pandeo lateral y flexotorsional'+(cold?', sección efectiva y modo distorsional.':'.'));
 if(detail)notes.push(...detail.pending);
 if(opt.stability&&cold)notes.push('Sin comprobación automática de estabilidad para frío. Usar fichas.');
 if(detail&&['CHS','RHS'].includes(s.shape))notes.push('Se presupone espesor de cálculo. Verificar reducción por fabricación.');
 if(detail&&Math.max(detail.lambda2,detail.lambda3)>200)notes.push('KL/r supera 200. Revisar esbeltez y arriostramiento.');
 const cap=card||detail?.capacity||gross;
 if(!symmetric)notes.push('Revisar ejes principales, excentricidad y centro de cortante.');
 const torsional=torque.prepare(s,mat,g,detail,L,rows);
 const warpPending=torsional?.kind==='I'&&rows.some(row=>Math.abs(row.force[3])>1e-7)&&opt.confirmWarp!==true;
 if(torsional?.kind==='I'&&rows.some(row=>Math.abs(row.force[3])>1e-7)){
  notes.push('Torsión uniforme de tramo I. Cota de alabeo y pandeo con restricciones ideales. Confirmar continuidad y restricciones reales.');
 }
 let governing=null,torsion=false;
 for(const row of rows){
  const [P,v2,v3,T,m2,analysisM3]=row.force,m3=row.designM3??analysisM3;
  const p=Math.abs(P)/(P<0?cap.Pc:cap.Pt);
  const combine=detail?.capacity&&s.shape==='CHS'?Math.hypot:(a,b)=>a+b;
  const m=combine(Math.abs(m2)/(card?card[m2<0?'M2n':'M2p']:cap.M2),Math.abs(m3)/(card?card[m3<0?'M3n':'M3p']:cap.M3));
  const v=combine(Math.abs(v2)/cap.V2,Math.abs(v3)/cap.V3);
  const record=(name,ratio)=>{
   if(!Number.isFinite(ratio))throw Error('Índice no finito en '+s.id);
   if(!critical[name]||ratio>checks[name]){
    checks[name]=ratio;
    critical[name]={...row,ratio};
   }
   if(!governing||ratio>governing.ratio)governing={name,ratio,...row};
  };
  if(torsional&&Math.abs(T)>1e-7){
   torque.check(torsional,[P,v2,v3,T,m2,m3],p,m,v,g,fy,record);
  }else if(Math.abs(T)>1e-7){
   if(positive(card?.T))record('Suma lineal con torsión',p+m+v+Math.abs(T)/card.T);
   else torsion=true;
  }
  record('Axial',p);record('Flexión',m);record('Cortante',v);
  if(cold){
   const mt=card?Math.abs(m2)/card.M2t+Math.abs(m3)/card.M3t:m;
   const mo=card?Math.abs(m2)/card.M2o+Math.abs(m3)/card.M3o:m;
   record('Axial y flexión · frío',P<0?p+m:Math.max(p+mt,m-p));
   record('Flexión y cortante · frío',Math.hypot(mo,v));
  }else if(symmetric)record('Axial y flexión · H1',p>=.2?p+8*m/9:p/2+m);
  else record('Suma lineal preliminar',p+m);
 }
 if(torsion)notes.push('Hay torsión sin verificar. Se bloquea la selección.');
 return {id:s.id,name:s.name,shape:s.shape,area:g.A,stability:detail,slender:detail?Math.max(detail.lambda2,detail.lambda3):slender,cold,gross,card,checks,critical,governing,notes,torsion,torsional,warpPending};
}

function size(model,plan,job,options={}){
 const {report}=job,stat=report.staticResults;
 if(report.status!=='passed'||stat?.status!=='passed'||!plan.sourceHash||report.sourceHash!==plan.sourceHash||
    stat.units!=='kN_m_C'||plan.units!==stat.units)throw Error('Estática incompatible, sin verificar o con unidades distintas.');
 const opt={target:1,k:1,family:'same',cold:false,...options};
 if(!positive(opt.k)||!positive(opt.target)||opt.target>1||typeof opt.cold!=='boolean')throw Error('Revisa K y el índice objetivo (0 a 1).');
 const combinations=plan.static.combinations.filter(c=>c.purpose==='strength').map(c=>{
  const hits=stat.combinations.filter(r=>r.case===c.id);
  if(hits.length!==1||hits[0].status!=='finished')throw Error('Combinación incompleta o ambigua '+c.id);
  return hits[0];
 });
 if(!combinations.length)throw Error('Define y analiza combinaciones de resistencia en Cargas.');
 const sections=new Map(model.sections.map(s=>[s.id,s])),materials=new Map(model.materials.map(m=>[m.id,m])),nodes=new Map(plan.nodes.map(n=>[n.id,n]));
 const cards=opt.cards;
 if(opt.stability!==undefined&&typeof opt.stability!=='boolean')throw Error('Modo de estabilidad inválido.');
 const pattern=opt.patternFactor===undefined?0:opt.patternFactor;
 if(!Number.isFinite(pattern)||pattern<0||pattern>1)throw Error('Factor de alternancia fuera del intervalo 0 a 1.');
 const settings=opt.restraints??{};
 if(typeof settings!=='object'||Array.isArray(settings)||Object.keys(settings).some(id=>!plan.elements.some(e=>e.id===id&&materials.get(sections.get(e.section).material).type==='steel'&&(!opt.member||id===opt.member))))throw Error('Barra desconocida o fuera del alcance en las longitudes de estabilidad.');
 if(Object.keys(settings).length&&!opt.stability)throw Error('Activa la comprobación de estabilidad.');
 if(cards&&opt.stability)throw Error('Para usar fichas LRFD desactiva el cálculo automático de estabilidad.');
 if(cards&&(!Array.isArray(cards.items)||cards.sourceHash!==plan.sourceHash||!cards.items.length))throw Error('Fichas de otra revisión o vacías.');
 const unused=new Set(cards?.items||[]),members=[];
 for(const e of plan.elements){
  if(opt.member&&opt.member!==e.id)continue;
  const current=sections.get(e.section),mat=materials.get(current.material);
  if(mat.type!=='steel')continue;
  if(!positive(mat.fy)||!positive(mat.E))throw Error('Falta Fy o E en '+mat.id);
  const a=nodes.get(e.start),b=nodes.get(e.end),L=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
  const rows=combinations.flatMap(c=>{
   const cuts=c.frameForces.filter(r=>r.frame===e.id);
   if(!cuts.some(r=>Math.abs(r.station)<1e-7)||!cuts.some(r=>Math.abs(r.station-L)<1e-7)||
    cuts.some(r=>!Number.isFinite(r.station)||r.station< -1e-7||r.station>L+1e-7||!Array.isArray(r.force)||r.force.length!==6||!r.force.every(Number.isFinite)))
    throw Error('Esfuerzos incompletos en '+e.id+' · '+c.case);
   return cuts.map(r=>({combination:c.case,station:r.station,element:r.element,force:r.force}));
  });
  const moments=patternMoments(plan,stat,e,L,Math.abs(a.z-b.z)<1e-8,rows,pattern);
  const family=opt.family==='same'?current.shape:opt.family;
  const catalog=commercial.map(s=>({...s,id:uniqueId(model.sections,s.id),material:mat.id,commercial:true}));
  const candidates=[...model.sections,...catalog].filter(s=>s.material===mat.id&&s.shape===family);
  const dimensions=lengths(L,opt.k,Object.hasOwn(settings,e.id)?settings[e.id]:{});
  function run(s){
   const matches=cards?.items.filter(f=>f.member===e.id&&f.section===s.id)||[];
   if(matches.length>1)throw Error('Ficha duplicada para '+e.id+' · '+s.id);
   unused.delete(matches[0]);
   const result=evaluate(s,mat,L,rows,{...opt,dimensions},matches[0]);
   if(moments.some(r=>r.pending))result.notes.push('Falta un corte central único o los ejes están girados. Revisar alternancia.');
   return {...result,section:s,eligible:!result.warpPending&&!moments.some(r=>r.pending)&&(!opt.stability||!!result.stability?.capacity)&&!result.torsion&&result.governing.ratio<=opt.target&&(!cards||!!matches.length)};
  }
  const actual=run(current);
  const alternatives=candidates.map(s=>s===current?actual:run(s)).sort((x,y)=>x.area-y.area||Number(y===actual)-Number(x===actual));
  const pick=alternatives.find(s=>s.eligible);
  members.push({id:e.id,type:e.type,patternMoments:moments,assumedLengths:!Object.hasOwn(settings,e.id),length:L,material:mat.id,fy:mat.fy,cuts:rows.length,actual,alternatives,pick:pick?.id||null});
 }
 if(unused.size)throw Error('Hay fichas que no corresponden a las barras y familias seleccionadas.');
 if(!members.length)throw Error('Selecciona una barra de acero.');
 return {designReady:false,sourceHash:plan.sourceHash,job:job.id,version:report.etabsFileVersion,units:stat.units,combinations:combinations.map(c=>c.case),
  patternFactor:pattern,confirmWarp:opt.confirmWarp===true,k:opt.k,target:opt.target,stability:!!opt.stability,mode:opt.stability?'Estabilidad parcial · AISC 360-10':cards?'fichas LRFD':'preselección bruta',members};
}
module.exports={size,properties};
