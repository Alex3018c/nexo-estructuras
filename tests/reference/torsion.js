/** Referencia de Saint-Venant para rectángulos; no interviene en el motor de producción.
 * Serie impar de Chen/Howell (2018), ecuación 2, DOI 10.1186/s10033-018-0214-9.
 */
'use strict';
function rectangleTorsion(width,depth,terms=256){
 if(![width,depth].every(v=>Number.isFinite(v)&&v>0)||!Number.isSafeInteger(terms)||terms<1||terms>10000)throw Error('Dimensiones o truncamiento torsional inválidos');
 const a=Math.max(width,depth),b=Math.min(width,depth);let sum=0;
 for(let i=0;i<terms;i++){const n=2*i+1;sum+=Math.tanh(n*Math.PI*a/(2*b))/n**5}
 const J=a*b**3/3*(1-192*b/(Math.PI**5*a)*sum);
 if(!Number.isFinite(J)||J<=0)throw Error('Constante torsional fuera de rango');
 return J;
}
function twist({width,depth,E,nu,length,torque,factor=1}){
 if(![E,length,factor].every(v=>Number.isFinite(v)&&v>0)||factor>1||!Number.isFinite(nu)||nu<=-1||nu>=.5||!Number.isFinite(torque))throw Error('Parámetros torsionales inválidos');
 const J=rectangleTorsion(width,depth),G=E/(2*(1+nu)),rotation=torque*length/(G*J*factor);
 if(!Number.isFinite(rotation))throw Error('Giro torsional fuera de rango');
 return {J,G,rotation};
}
module.exports={rectangleTorsion,twist};
