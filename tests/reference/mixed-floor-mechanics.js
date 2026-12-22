// Contraste exclusivo del ejemplo de losas mixtas, C400 y D + L.
// Obtiene los axiales de la combinación S, integra los huecos por franjas
// y busca el equilibrio sin llamar al evaluador de secciones productivo.
'use strict';
const assert=require('node:assert/strict');
function referenceMoment(axial){
 const layers=[[60,3],[200,2],[340,3]];
 function integrate(c){
  const a=Math.min(400,.85*c);
  let force=23.8*400*a,moment=force*(200-a/2);
  for(const [x,n] of layers){
   const steel=n*Math.PI*100*Math.max(-420,Math.min(420,600*(c-x)/c));
   force+=steel;moment+=steel*(200-x);
   const h=Math.max(0,Math.min(20,a-x+10))/1000;
   if(h)for(let i=0;i<1000;i++){
    const z=x-10+h*(i+.5);
    const voidForce=n*23.8*2*Math.sqrt(100-(z-x)**2)*h;
    force-=voidForce;moment-=voidForce*(200-z);
   }
  }
  return [force/1000,moment/1e6];
 }
 let lo=1,hi=400;
 for(let i=0;i<45;i++){
  const mid=(lo+hi)/2;
  if(integrate(mid)[0]>axial)hi=mid;else lo=mid;
 }
 return integrate(lo)[1];
}
function verifyMixedMechanics(report,rows){
 const s=report.staticResults.combinations.find(c=>c.case==='S');
 const evidence=[];
 for(const level of rows){
  let strength=0;
  for(const column of level.columns){
   let total=0;
   for(const [i,z] of [0,3].entries()){
    const axial=-s.frameForces.find(f=>f.frame===column.id&&f.station===z).force[0];
    assert.ok(Math.abs(axial-column.axial[i])<1e-6);
    const moment=referenceMoment(axial);
    for(const dir of column.directions)assert.ok(Math.abs(moment-dir.moments[i])<.001);
    evidence.push({column:column.id,z,axial,moment,delta:moment-column.directions[0].moments[i]});
    total+=moment;
   }
   strength+=Math.min(total/3,2*Math.PI*25*420*340/1e5);
  }
  for(const value of level.strength)assert.ok(Math.abs(value-strength)<.005);
 }
 assert.equal(evidence.length,20);
 return evidence;
}
module.exports={verifyMixedMechanics};
