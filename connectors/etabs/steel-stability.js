'use strict';
// LRFD AISC 360-10. Ejes de ETABS, dimensiones internas en mm y MPa.
function lengths(L,k,input={}){
 const x={k2:k,k3:k,L2:L,L3:L,Lb:L,Lt:k*L,...input};
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(x).some(key=>!['k2','k3','L2','L3','Lb','Lt'].includes(key)||!Number.isFinite(x[key])||x[key]<=0))
  throw Error('Revisa K2, K3 y longitudes de estabilidad positivas en metros.');
 return x;
}
function stability(s,m,g,x){
 const {E,fy}=m,{I2,I3,A,S2,S3}=g,pi=Math.PI,root=Math.sqrt(E/fy);
 const r2=Math.sqrt(I2/A),r3=Math.sqrt(I3/A);
 const lambda2=x.L2*1000*x.k2/r2,lambda3=x.L3*1000*x.k3/r3;
 const modes={E2:pi*pi*E/lambda2**2,E3:pi*pi*E/lambda3**2};
 const h=s.depth*1000,b=s.width*1000,t=s.thickness*1000,tf=s.flangeThickness*1000,tw=s.webThickness*1000;
 const local=[],pending=[],out={lengths:x,r2,r3,lambda2,lambda3,modes,local,pending};
 const classify=(part,value,compact,limit,compression)=>{
  const flexure=value<=compact?'compacto':value<=limit?'no compacto':'esbelto';
  local.push({part,value,compact,limit,compression,flexure,slender:value>compression});
  if(value>compact&&(!['RHS','CHS'].includes(s.shape)||value>limit))pending.push(part+' '+flexure+' en flexión');
 };
 let Q=1,M2,M3,V2,V3;
 const shear=(a,slender,kv)=>{
  const u=slender/Math.sqrt(kv*E/fy),cv=u<=1.1?1:u<=1.37?1.1/u:1.51/u**2;
  return .9*.6*fy*a*cv/1000;
 };
 if(s.shape==='I'||(s.shape==='BUILT_I'&&s.bottomWidth===s.width&&s.bottomThickness===s.flangeThickness)){
  const d=h-2*tf,ho=h-tf,web=d/tw,flange=b/(2*tf);
  const kc=Math.max(.35,Math.min(.76,4/Math.sqrt(web)));
  const built=s.shape==='BUILT_I';
  classify('Ala',flange,.38*root,built ? .95*Math.sqrt(kc/.7)*root:root,(built ? .64*Math.sqrt(kc):.56)*root);
  classify('Alma',web,3.76*root,5.7*root,1.49*root);
  if(local[0].slender)pending.push('Ala esbelta en compresión');
  // E7-17, f = Fy como cota conservadora de la tensión de compresión.
  if(local[1].slender)Q=1-(d-Math.min(d,1.92*tw*root*(1-.34*root/web)))*tw/A;
  const J=(2*b*tf**3+d*tw**3)/3,Cw=I2*ho**2/4,G=E/(2*(1+(m.poisson??.3)));
  modes.torsion=(pi**2*E*Cw/(1000*x.Lt)**2+G*J)/(I2+I3);
  const Z3=b*tf*ho+tw*d*d/4,Z2=tf*b*b/2+d*tw*tw/4;
  const Mp=fy*Z3,rts=Math.sqrt(Math.sqrt(I2*Cw)/S3),a=J/(S3*ho);
  const Lp=1.76*r2*root,Lr=1.95*rts*E/(.7*fy)*Math.sqrt(a+Math.sqrt(a*a+6.76*(.7*fy/E)**2));
  const Lb=1000*x.Lb,u=Lb/rts;
  const Mn=Lb<=Lp?Mp:Lb<=Lr?Mp-(Mp-.7*fy*S3)*(Lb-Lp)/(Lr-Lp):pi**2*E*S3/u**2*Math.sqrt(1+.078*a*u*u);
  out.ltb={Lp:Lp/1000,Lr:Lr/1000,Cb:1,J,Cw,rts,region:Lb<=Lp?'fluencia':Lb<=Lr?'inelástico':'elástico'};
  M3=.9*Math.min(Mp,Mn)/1e6;M2=.9*fy*Math.min(Z2,1.6*S2)/1e6;
  V2=shear(h*tw,web,5);V3=shear(2*b*tf,flange,1.2);
 }else if(s.shape==='RHS'){
  // Espesor de cálculo declarado. B4, F7, G5. Extremos redondeados R=2t.
  const u=(h-3*t)/t,v=(b-3*t)/t;
  for(const [label,value] of [['Pared h',u],['Pared b',v]])classify(label,value,1.12*root,1.4*root,1.4*root);
  if(Math.max(u,v)>1.4*root)pending.push('Pared esbelta en compresión');
  const z=(H,B,R)=>B*H**2/4-4*((1-pi/4)*R**2*(H/2-R)+R**3/6);
  const plastic=(H,B)=>z(H,B,2*t)-z(H-2*t,B-2*t,t);
  // F7-2. Si ambas paredes son no esbeltas como alas, las almas son compactas.
  const bending=(Z,S,ratio)=>.9*fy*(Z-(Z-S)*Math.max(0,3.57*ratio/root-4))/1e6;
  M3=bending(plastic(h,b),S3,v);M2=bending(plastic(b,h),S2,u);
  V2=shear(2*t*t*u,u,5);V3=shear(2*t*t*v,v,5);
 }else if(s.shape==='CHS'){
  const ratio=h/t,Z=(h**3-(h-2*t)**3)/6;
  classify('Tubo D/t',ratio,.07*E/fy,.31*E/fy,.11*E/fy);
  if(local[0].slender)pending.push('Tubo esbelto en compresión');
  M2=M3=.9*Math.min(fy*Z,ratio<=.07*E/fy?Infinity:(fy+.021*E/ratio)*S3)/1e6;
  // G6-2b como cota inferior sin presuponer Lv.
  V2=V3=.9*Math.min(.6*fy,.78*E/ratio**1.5)*A/2000;
 }else pending.push('Familia fuera del cálculo automático. Aportar ficha LRFD.');
 const [mode,Fe]=Object.entries(modes).sort((a,b)=>a[1]-b[1])[0];
 const Fcr=Q*fy/Fe<=2.25?Q*fy*.658**(Q*fy/Fe):.877*Fe;
 Object.assign(out,{Q,mode,Fe,Fcr});
 if(!pending.length){
  out.capacity={Pc:.9*Fcr*A/1000,Pt:.9*fy*A/1000,M2,M3,V2,V3};
  if(!Object.values(out.capacity).every(v=>Number.isFinite(v)&&v>0))throw Error('Resistencia inválida en '+s.id);
 }
 return out;
}
module.exports={lengths,stability};
