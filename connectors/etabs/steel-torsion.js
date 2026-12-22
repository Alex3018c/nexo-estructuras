'use strict';
// AISC 360-10 H3. Geometría en mm, tensiones en MPa, torques en kN·m.
function tube(s,{fy,E},L){
 const D=s.depth*1000,B=s.width*1000,t=s.thickness*1000;
 let C,Fcr;
 if(s.shape==='CHS'){
  C=Math.PI*(D-t)**2*t/2;
  Fcr=Math.min(.6*fy,Math.max(1.23*E/(Math.sqrt(L*1000/D)*(D/t)**1.25),.6*E/(D/t)**1.5));
 }else{
  C=2*(B-t)*(D-t)*t-4.5*(4-Math.PI)*t**3;
  const ratio=Math.max(B,D)/t-3,root=Math.sqrt(E/fy);
  if(ratio>260)return null;
  Fcr=ratio<=2.45*root ? .6*fy:ratio<=3.07*root ? .6*fy*2.45*root/ratio:.458*Math.PI**2*E/ratio**2;
 }
 const Tc=.9*Fcr*C/1e6;
 if(!Number.isFinite(Tc)||Tc<=0)throw Error('Capacidad torsional HSS inválida.');
 return {kind:'HSS',C,Fcr,Tc};
}

// Vlasov para un tramo prismático, par constante sin carga torsional intermedia.
// Se superponen las cotas de alabeo de un extremo fijo y el otro libre,
// y de torsión uniforme libre. No se atribuye continuidad a través de nudos.
function openI(s,mat,g,d,L){
 const {J,Cw}=d.ltb,G=mat.E/(2*(1+(mat.poisson??.3)));
 const b=s.width*1000,tf=s.flangeThickness*1000,tw=s.webThickness*1000,ho=s.depth*1000-tf;
 const a=Math.sqrt(mat.E*Cw/(G*J)),arm=a*Math.tanh(L*1000/a);
 // MPa por kN·m. Máximo del primer momento sectorial en la raíz del ala.
 const normal=1e6*arm*ho*b/(4*Cw);
 const shear=1e6*(Math.max(tw,tf)/J+1.5/(ho*b*tf));
 const Fcr=Math.min(d.Fcr,d.capacity.M3*1e6/(.9*g.S3),mat.fy);
 const Tc=Math.min(.9*Fcr/normal,.54*mat.fy/shear);
 if(!Number.isFinite(Tc)||Tc<=0)throw Error('Capacidad torsional I inválida.');
 return {kind:'I',a,arm,normal,shear,Fcr,Tc};
}
function prepare(s,mat,g,d,L,rows){
 if(!d?.capacity)return null;
 if(['RHS','CHS'].includes(s.shape))return tube(s,mat,d.lengths.Lt);
 if(!d.ltb)return null;
 const first=new Map();
 for(const {combination,force} of rows){
  if(!first.has(combination))first.set(combination,force[3]);
  if(Math.abs(force[3]-first.get(combination))>1e-7)return null;
 }
 return openI(s,mat,g,d,L);
}
function check(info,force,p,m,v,g,fy,record){
 const [P,V2,V3,T,M2,M3]=force,t=Math.abs(T)/info.Tc;
 record('Torsión · H3',t);
 if(info.kind==='HSS'){
  if(t>.2)record('Interacción · H3-6',p+m+(v+t)**2);
  return;
 }
 const sigma=Math.abs(P)*1000/g.A+1e6*(Math.abs(M2)/g.S2+Math.abs(M3)/g.S3);
 const omega=Math.abs(T)*info.normal;
 // Cotas de cortante transversal para la sección I idealizada.
 const tau=1500*(Math.abs(V2)/g.Av2+Math.abs(V3)/g.Av3)+Math.abs(T)*info.shear;
 record('Tensión normal · H3-7',(sigma+omega)/(.9*fy));
 record('Cortante · H3-8',tau/(.54*fy));
 record('Compresión · H3-9, cota',Math.max(0,sigma-2000*Math.max(0,P)/g.A+omega)/(.9*info.Fcr));
}
module.exports={tube,prepare,check};
