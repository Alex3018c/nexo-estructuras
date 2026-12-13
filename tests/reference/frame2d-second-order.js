/** Referencia de ensayo independiente: iteración de fuerzas axiales medias y rigidez geométrica integrada. */
'use strict';
const {frame2d}=require('./frame2d');
function frame2dSecondOrder(input,{tolerance=1e-10,maxIterations=100}={}){
 let result=frame2d(input),lastForce=null;
 for(let iteration=1;iteration<=maxIterations;iteration++){
  const forces=new Map(result.members.map(e=>[e.id,(e.endForce[3]-e.endForce[0])/2]));
  const next=frame2d({...input,members:input.members.map(e=>({...e,geometricForce:forces.get(e.id)}))});
  const difference=Math.max(...next.nodes.flatMap((n,i)=>n.u.map((v,j)=>Math.abs(v-result.nodes[i].u[j]))));
  const forceDifference=lastForce?Math.max(...[...forces].map(([id,f])=>Math.abs(f-lastForce.get(id)))):Infinity;
  result=next;lastForce=forces;
  if(difference<tolerance&&forceDifference<1e-6)return {...result,iterations:iteration};
 }
 throw Error('La referencia P-Delta no convergió');
}
module.exports={frame2dSecondOrder};
