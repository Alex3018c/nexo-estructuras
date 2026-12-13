'use strict';

const jointDetail=Object.freeze({tieDrop:500,continuityThickness:12,continuityWidth:90,continuityFy:250,continuityFu:400,
 continuityWeld:8,continuityWeldLength:180,baseWeld:8,washerWidth:60,washerHole:32});

function restrainedWarping(section,torsionConstant,material,length,maxTorque){
 const flangeSpacing=section.depth-section.flangeThickness;
 const flangeInertia=2*section.flangeThickness*section.width**3/12;
 const cw=flangeInertia*flangeSpacing**2/4;
 const g=material.E/(2*(1+material.poisson));
 const k=Math.sqrt(g*torsionConstant/(material.E*cw));
 const bimoment=Math.abs(maxTorque)*Math.tanh(k*length/2)/k;
 return {bimoment,stress:bimoment*flangeSpacing*section.width/(4*cw)/1000};
}

function faceActions(vector,dx,dz,columnDepth,tieDrop){
 const [p,v2,v3,t,m2,m3]=vector.map(Math.abs),length=Math.hypot(dx,dz);
 const along=(columnDepth/2*Math.abs(dx)+tieDrop*Math.abs(dz))/length;
 const normal=(columnDepth/2*Math.abs(dz)+tieDrop*Math.abs(dx))/length;
 return [p,v2,v3,t+normal*v3,m2+along*v3,m3+along*v2+normal*p];
}

function continuityStrength(column,e,electrode){
 const {continuityThickness:t,continuityWidth:b,continuityFy:fy,continuityFu:fu,
  continuityWeld:w,continuityWeldLength:length}=jointDetail;
 const clear=column.depth-2*column.flangeThickness;
 if(b>(column.width-column.webThickness)*500||length>1000*clear||w>1000*column.webThickness-2){
  throw Error('Las placas y soldaduras de continuidad no caben en la columna del piloto.');
 }
 const area=2*b*t,fe=Math.PI**2*e/(1000*clear/(t/Math.sqrt(12)))**2;
 const fcr=fy/fe<=2.25?.658**(fy/fe)*fy:.877*fe;
 return {tension:Math.min(.90*fy,.75*fu)*area/1000,compression:.90*fcr*area/1000,
  weld:.75*.60*electrode*4*Math.SQRT1_2*w*length/1000};
}

function baseWeldGroup(column,size){
 const a=column.depth*500,b=column.width*500,c=column.flangeThickness*1000,d=column.webThickness*500;
 if(size>2*d-2||size>c-2)throw Error('El filete de base no cabe en la sección de columna.');
 const points=[[-a,-b],[-a+c,-b],[-a+c,-d],[a-c,-d],[a-c,-b],[a,-b],
  [a,b],[a-c,b],[a-c,d],[-a+c,d],[-a+c,b],[-a,b]];
 let area=0,ix=0,iy=0;
 for(const [i,[x,y]] of points.entries()){
  const [xx,yy]=points[(i+1)%points.length];
  const strip=Math.hypot(xx-x,yy-y)*size*Math.SQRT1_2;
  area+=strip;
  ix+=strip*(y*y+y*yy+yy*yy)/3;
  iy+=strip*(x*x+x*xx+xx*xx)/3;
 }
 return {points,area,ix,iy,polar:ix+iy};
}

function baseLocalActions(column,details,weld,row){
 const {washerWidth:b,washerHole:hole}=jointDetail;
 const [fx,fy,fz,mx,my,mz]=row.vector;
 const mxBound=Math.abs(mx)+Math.abs(fy)*details.plateThickness/1000;
 const myBound=Math.abs(my)+Math.abs(fx)*details.plateThickness/1000;
 const weldStress=Math.max(...weld.points.map(([x,y])=>Math.hypot(
  Math.abs(fz)*1000/weld.area+1e6*(mxBound*Math.abs(y)/weld.ix+myBound*Math.abs(x)/weld.iy),
  1000*fx/weld.area-1e6*mz*y/weld.polar,1000*fy/weld.area+1e6*mz*x/weld.polar)));
 const projection=(details.plateSide-1000*Math.min(column.depth,column.width))/2;
 const anchorArm=details.anchorPitch-(column.depth+column.width)*500;
 const plateMoment=row.anchorTension*anchorArm/1000+row.maximumPressure*b*projection**2/2e6;
 return {weldStress,plateMoment,requiredThickness:Math.sqrt(plateMoment*4e6/(.90*details.plateFy*(b-hole)))};
}

module.exports={jointDetail,restrainedWarping,faceActions,continuityStrength,baseWeldGroup,baseLocalActions};
