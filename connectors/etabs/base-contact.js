'use strict';

const square=[[-1,-1],[1,-1],[1,1],[-1,1]];
const dot=(a,b)=>a.reduce((sum,value,i)=>sum+value*b[i],0);

function compressionPolygon(coefficients){
 const polygon=[];
 for(const [i,a] of square.entries()){
  const b=square[(i+1)%4],u=dot(coefficients,[1,...a]),v=dot(coefficients,[1,...b]);
  if(u>=0)polygon.push(a);
  if((u<0)!==(v<0)){
   const part=u/(u-v);
   polygon.push(a.map((value,j)=>value+(b[j]-value)*part));
  }
 }
 return polygon;
}

function contactState(coefficients,half,anchors,anchorArea){
 const polygon=compressionPolygon(coefficients),matrix=Array.from({length:3},()=>[0,0,0]);
 function add(point,weight){
  const basis=[1,...point];
  for(let i=0;i<3;i++)for(let j=0;j<3;j++)matrix[i][j]+=weight*basis[i]*basis[j];
 }
 // La cuadratura triangular integra exactamente los productos de funciones afines.
 for(let i=1;i+1<polygon.length;i++){
  const triangle=[polygon[0],polygon[i],polygon[i+1]],[[ax,ay],[bx,by],[cx,cy]]=triangle;
  const area=Math.abs((bx-ax)*(cy-ay)-(by-ay)*(cx-ax))*half**2/2;
  for(const [j,point] of triangle.entries()){
   const a=triangle[(j+1)%3],b=triangle[(j+2)%3];
   add(point.map((value,k)=>(4*value+a[k]+b[k])/6),area/3);
  }
 }
 const tensions=anchors.map(point=>{
  const pressure=dot(coefficients,[1,...point]);
  if(pressure<0)add(point,anchorArea);
  return anchorArea*Math.max(0,-pressure);
 });
 return {matrix,actions:matrix.map(row=>dot(row,coefficients)),tensions};
}

function solve(matrix,rhs){
 const rows=matrix.map((row,i)=>[...row,rhs[i]]);
 for(let i=0;i<3;i++){
  let pivot=i;
  for(let j=i+1;j<3;j++)if(Math.abs(rows[j][i])>Math.abs(rows[pivot][i]))pivot=j;
  if(Math.abs(rows[pivot][i])<1e-14)throw Error('La base ficticia tiene una configuración de contacto singular.');
  [rows[i],rows[pivot]]=[rows[pivot],rows[i]];
  rows[i]=rows[i].map(value=>value/rows[i][i]);
  for(let j=0;j<3;j++)if(j!==i){const part=rows[j][i];rows[j]=rows[j].map((value,k)=>value-part*rows[i][k]);}
 }
 return rows.map(row=>row[3]);
}

function solveBaseContact({side,pitch,anchorArea,coordinates},[,,axial,mx,my]){
 const half=side/2;
 if(coordinates!==undefined&&(!Array.isArray(coordinates)||![4,8].includes(coordinates.length)||
  coordinates.some(p=>!Array.isArray(p)||p.length!==2||p.some(v=>!Number.isFinite(v)||Math.abs(v)>=half))||
  new Set(coordinates.map(String)).size!==coordinates.length))throw Error("Patrón de anclajes inválido.");
 const anchors=coordinates?coordinates.map(p=>p.map(v=>v/half)):square.map(point=>point.map(value=>value*pitch/side));
 const target=[axial,-my/half,mx/half],area=side**2;
 const elastic=target.map((value,i)=>value*(i?3:1)/area);
 let coefficients=[Math.max(1,Math.abs(elastic[0])),0,0];
 for(let iteration=0;iteration<80;iteration++){
  const current=contactState(coefficients,half,anchors,anchorArea);
  const residual=current.actions.map((value,i)=>target[i]-value);
  const error=Math.hypot(...residual);
  if(error<1e-7){
   const corners=square.map(point=>dot(coefficients,[1,...point]));
   return {fullContact:Math.min(...corners)>=-1e-7,maximumPressure:Math.max(0,...corners)/1000,
    anchorTension:Math.max(...current.tensions),tensions:current.tensions,residual:error};
  }
  const change=solve(current.matrix,residual);
  let accepted=false;
  for(let scale=1;scale>=2**-18;scale/=2){
   const candidate=coefficients.map((value,i)=>value+scale*change[i]);
   const state=contactState(candidate,half,anchors,anchorArea);
   if(Math.hypot(...state.actions.map((value,i)=>value-target[i]))<error){coefficients=candidate;accepted=true;break;}
  }
  if(!accepted)break;
 }
 throw Error('El modelo elástico de apoyo y anclajes no alcanzó equilibrio.');
}

module.exports={solveBaseContact};
