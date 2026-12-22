/** Tamiz lineal LRFD para filetes iguales a 90°, sin incremento direccional. */
(function(root){
 'use strict';
 function weldScreen({thickness,fy,fexx,sides,leg,demand=null}){
  if(![1,2].includes(sides)||![thickness,fy,fexx,leg].every(x=>Number.isFinite(x)&&x>0)||
     demand!==null&&(!Number.isFinite(demand)||demand<0))return null;
  const target=.90*fy*thickness;
  const perLeg=sides*.707*.75*.60*fexx;
  const capacity=perLeg*leg;
  if(![target,capacity,target/perLeg].every(x=>Number.isFinite(x)&&x>0))return null;
  return {thickness,fy,fexx,sides,leg,target,capacity,ratio:target/capacity,
   reference:Math.ceil(target/perLeg),demand,demandRatio:demand===null?null:demand/capacity,
   byDemand:demand===null?null:Math.ceil(demand/perLeg)};
 }
 if(typeof module!=='undefined')module.exports=weldScreen;
 else root.NexoWeldScreen=weldScreen;
})(typeof window!=='undefined'?window:globalThis);