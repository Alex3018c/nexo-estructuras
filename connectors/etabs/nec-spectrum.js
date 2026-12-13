(function(root){
'use strict';
// NEC-SE-DS 2015, §3.2.2, tablas 3–5. Columnas en orden de zona I a VI.
const soil={
 A:[[.9,.9,.9,.9,.9,.9],[.9,.9,.9,.9,.9,.9],[.75,.75,.75,.75,.75,.75]],
 B:[[1,1,1,1,1,1],[1,1,1,1,1,1],[.75,.75,.75,.75,.75,.75]],
 C:[[1.4,1.3,1.25,1.23,1.2,1.18],[1.36,1.28,1.19,1.15,1.11,1.06],[.85,.94,1.02,1.06,1.11,1.23]],
 D:[[1.6,1.4,1.3,1.25,1.2,1.12],[1.62,1.45,1.36,1.28,1.19,1.11],[1.02,1.06,1.11,1.19,1.28,1.4]],
 E:[[1.8,1.4,1.25,1.1,1,.85],[2.1,1.75,1.7,1.65,1.6,1.5],[1.5,1.6,1.7,1.8,1.9,2]]
};
const region={coast:1.8,sierra:2.48,east:2.6};
const zByZone=[.15,.25,.3,.35,.4];

function prepareSpectrum(config){
 if(config.family==='international'){
  const {points,damping}=config;
  if(!Array.isArray(points)||points.length<2||points.length>1200||!Number.isFinite(damping)||damping<0||damping>=1||
    points.some((pair,i)=>!Array.isArray(pair)||pair.length!==2||!pair.every(Number.isFinite)||pair[0]<0||pair[1]<0||i>0&&pair[0]<=points[i-1][0])||!points.some(pair=>pair[1]>0)){
   throw Error('Ingresa períodos crecientes en segundos, aceleración como fracción de g y amortiguamiento válido.');
  }
  return {family:'international',damping,points};
 }
 const {zone,profile}=config;
 if(config.family!=='NEC' || !Number.isInteger(zone)||zone<1||zone>6||!Object.hasOwn(soil,profile)||!Object.hasOwn(region,config.region))throw Error('Selecciona zona sísmica, región y suelo NEC A–E. El suelo F requiere un espectro de sitio.');
 const z=zone===6?config.z:zByZone[zone-1];
 if(zone===6&&(!Number.isFinite(z)||z<.5))throw Error('Para zona VI ingresa Z del sitio como fracción de g (≥ 0,50).');
 const [fa,fd,fs]=soil[profile].map(row=>row[zone-1]);
 const eta=region[config.region],t0=.1*fs*fd/fa,tc=.55*fs*fd/fa,r=profile==='E'?1.5:1;
 const plateau=z*fa*eta;
 const points=[[0,z*fa],[t0,plateau],[tc,plateau]];
 for(let period=tc*1.02;period<100;period*=1.02)points.push([period,plateau*(tc/period)**r]);
 points.push([100,plateau*(tc/100)**r]);
 return {family:'NEC',edition:'NEC-SE-DS 2015',region:config.region,zone,profile,z,fa,fd,fs,eta,t0,tc,r,damping:.05,points};
}
const api={prepareSpectrum};
if(typeof module!=='undefined')module.exports=api;else root.NexoSpectrum=api;
})(typeof window!=='undefined'?window:globalThis);
