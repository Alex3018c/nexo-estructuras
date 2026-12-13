'use strict';

const pedestal=Object.freeze({width:950,height:650,embedment:180,headArea:400});
const sum=values=>values.reduce((total,value)=>total+value,0);

function useRatio(tension,shear){
 return Math.max(tension,shear,tension>.2&&shear>.2?(tension+shear)/1.2:0);
}

function anchorCapacities(details){
 const {anchorPitch:pitch,anchorDiameter:d,anchorFu:fu,anchorTensileArea:effective,concreteFc:fc}=details;
 const {width,height,embedment:h,headArea}=pedestal;
 const edge=(width-pitch)/2,cover=1.5*edge,gross=Math.PI*d*d/4;
 if(edge<1.5*h||height<cover||width-edge<cover||pitch>=width||!Math.min(d,pitch,fc,fu,effective)){
  throw Error('El pedestal queda fuera de la geometría verificada del piloto.');
 }
 const steelTension=Math.min(.75*.75*gross,.75*effective)*fu/1000;
 const steelShear=.8*Math.min(.75*.45*gross,.65*.60*effective)*fu/1000;
 // En hormigón fisurado sin refuerzo suplementario se usa un φ conservador de 0,65.
 const cone=.65*10*Math.sqrt(fc)*h**1.5/1000;
 const pullout=.65*8*headArea*fc/1000;
 const projectedWidth=edge+cover;
 const edgeReduction=.7+.3*edge/cover;
 const shearEccentricity=1/(1+pitch/cover);
 const basicShear=Math.min(.6*(Math.min(h,8*d)/d)**.2*Math.sqrt(d),3.7)*Math.sqrt(fc)*edge**1.5;
 const breakoutShear=.65*basicShear*(projectedWidth/(3*edge))*edgeReduction*shearEccentricity/1000;
 const eccentricCone=cone/(1+2*pitch/(3*h))**2;
 return {steelTension,steelShear,cone,pullout,breakoutShear,pryout:2*eccentricCone};
}

function tensionCone(coordinates,tensions,cone){
 const group=coordinates.flatMap((point,i)=>tensions[i]>1e-8?[{point:point.map(v=>v*1000),force:tensions[i]}]:[]);
 if(!group.length)return cone;
 const radius=1.5*pedestal.embedment;
 // La geometría del piloto deja un cono completo en cada anclaje. Solo se solapan entre sí.
 const rectangles=group.map(({point:[x,y]})=>[x-radius,x+radius,y-radius,y+radius]);
 const edges=[...new Set(rectangles.flatMap(r=>r.slice(0,2)))].sort((a,b)=>a-b);
 let area=0;
 for(let i=1;i<edges.length;i++){
  const intervals=rectangles.filter(r=>r[0]<edges[i]&&r[1]>edges[i-1]).map(r=>r.slice(2)).sort((a,b)=>a[0]-b[0]);
  let end=-Infinity,length=0;
  for(const [start,next] of intervals){length+=Math.max(0,next-Math.max(start,end));end=Math.max(end,next);}
  area+=length*(edges[i]-edges[i-1]);
 }
 const total=sum(group.map(a=>a.force));
 const ecc=[0,1].map(i=>Math.abs(sum(group.map(a=>a.point[i]*a.force))/total-sum(group.map(a=>a.point[i]))/group.length));
 return cone*area/(4*radius**2)/((1+ecc[0]/radius)*(1+ecc[1]/radius));
}

function anchorDemands(row,details,capacity){
 const [fx,fy,,,,mz]=row.vector;
 const half=details.anchorPitch/2000,polar=8*half**2;
 const coordinates=[[-half,-half],[half,-half],[half,half],[-half,half]];
 const shears=coordinates.map(([x,y])=>Math.hypot(fx/4-mz*y/polar,fy/4+mz*x/polar));
 const tension=sum(row.tensions),shear=sum(shears);
 const boltTension=Math.min(capacity.steelTension,capacity.pullout,capacity.cone);
 const boltShear=Math.min(capacity.steelShear,capacity.breakoutShear,capacity.pryout);
 const tensionConeCapacity=tensionCone(coordinates,row.tensions,capacity.cone);
 const groupTension=Math.min(tensionConeCapacity,capacity.steelTension,capacity.pullout);
 const groupShear=Math.min(capacity.breakoutShear,capacity.pryout,capacity.steelShear);
 return {boltShear:Math.max(...shears),tension,shear,tensionConeCapacity,
  steelInteraction:Math.max(...shears.map((v,i)=>{
   const t=row.tensions[i]/capacity.steelTension,s=v/capacity.steelShear;
   return Math.max(t,s,(t+s)/1.3);
  })),
  concreteInteraction:Math.max(useRatio(tension/groupTension,shear/groupShear),
   ...shears.map((v,i)=>useRatio(row.tensions[i]/boltTension,v/boltShear)))};
}

module.exports={pedestal,anchorCapacities,anchorDemands,tensionCone,useRatio};
