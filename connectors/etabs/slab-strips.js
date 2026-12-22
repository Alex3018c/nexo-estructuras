'use strict';
// Franjas en coordenadas globales. Se interpolan los cuatro vértices de cada
// elemento rectangular sin promediar entre elementos a ambos lados de un corte.
const eps=1e-7,near=(a,b)=>Math.abs(a-b)<eps;
function strips(panel,mesh,shell,widths){
 if(!shell?.moments)return null;
 if(!mesh||shell.moments.length!==4*mesh.elements||!shell.moments.length)throw Error('Malla o momentos incompletos.');
 const map=new Map();
 for(const [cell,node,...m] of shell.moments){
  if(!mesh.cells[cell]?.includes(node)||m.length!==3||!m.every(Number.isFinite))throw Error('Muestra de franja inválida.');
  if(!map.has(cell))map.set(cell,new Map());
  if(map.get(cell).has(node))throw Error('Muestra de franja repetida.');
  map.get(cell).set(node,m);
 }
 const output=[];
 for(const axis of ['X','Y']){
  const k=axis==='X'?0:1,j=1-k;
  const [a,b]=panel.bounds.slice(2*k,2*k+2),[c,d]=panel.bounds.slice(2*j,2*j+2);
  const m=(panel.angle===0?k:j),L=b-a,W=d-c;
  const left=a+widths[k?0:3]/2,right=b-widths[k?2:1]/2;
  const stations=new Set([left,right,(a+b)/2]);
  const cells=Object.entries(mesh.cells).map(([id,nodes])=>{
   const corners=nodes.map(n=>({x:mesh.points[n][k],y:mesh.points[n][j],v:map.get(id)?.get(n)}));
   const x=Math.min(...corners.map(p=>p.x)),X=Math.max(...corners.map(p=>p.x));
   const y=Math.min(...corners.map(p=>p.y)),Y=Math.max(...corners.map(p=>p.y));
   if(!(X-x>eps&&Y-y>eps&&x>=a-eps&&X<=b+eps&&y>=c-eps&&Y<=d+eps))throw Error('Celda fuera del paño.');
   const values=[x,X].map(u=>[y,Y].map(v=>corners.find(p=>near(p.x,u)&&near(p.y,v))?.v));
   if(!values.flat().every(Boolean))throw Error('Se requieren celdas rectangulares completas.');
   for(const u of [x,X])if(u>left+eps&&u<right-eps)stations.add(u);
   return {x,X,y,Y,values};
  });
  for(const [i,[lo,hi]] of [[0,.25],[.25,.75],[.75,1]].entries()){
   const low=c+lo*W,high=c+hi*W,width=high-low;
   const cuts=[];
   for(const station of [...stations].sort((x,y)=>x-y)){
    for(const side of [-1,1]){
     if(side===-1&&near(station,left)||side===1&&near(station,right))continue;
     let cursor=low,moment=0,twist=0;
     const active=cells.filter(p=>p.y<high-eps&&p.Y>low+eps&&
      (side===1?p.x<=station+eps&&station<p.X-eps:p.x<station-eps&&station<=p.X+eps)).sort((a,b)=>a.y-b.y);
     for(const {x,X,y,Y,values} of active){
      const start=Math.max(y,low),end=Math.min(Y,high),len=end-start;
      if(!near(start,cursor))throw Error('Hueco o solape en franja.');
      cursor=end;
      const u=(station-x)/(X-x);
      function interpolate(t,index){
       const f=(t-y)/(Y-y);
       const at=z=>(1-f)*z[0][index]+f*z[1][index];
       return (1-u)*at(values[0])+u*at(values[1]);
      }
      moment+=len*(interpolate(start,m)+interpolate(end,m))/2;
      const p=interpolate(start,2),q=interpolate(end,2);
      twist+=len*(p*q<0?(p*p+q*q)/(Math.abs(p)+Math.abs(q)):Math.abs(p)+Math.abs(q))/2;
     }
     if(!near(cursor,high))throw Error('Ancho de integración incompleto.');
     cuts.push({station:station-a,side,moment,twist,bottom:Math.max(0,moment+twist)/width,top:Math.max(0,-moment+twist)/width});
    }
   }
   const peak=key=>Math.max(...cuts.map(t=>t[key]));
   output.push({axis,name:'S'+(k?'B':'A')+(i+1),width,length:L,low:lo*W,high:hi*W,
    top:peak('top'),bottom:peak('bottom'),cuts});
  }
 }
 return output;
}

// Criterio de contraste numérico del proyecto. No es una tolerancia normativa.
function convergence(previous,current){
 const differences=[];
 for(const c of current.cases){
  const ref=previous.cases.find(t=>t.combo===c.combo);
  if(!ref?.strips||!c.strips||c.strips.length!==6||ref.strips.length!==6)throw Error('Se necesitan seis franjas por combinación.');
  for(const band of c.strips){
   const prior=ref.strips.find(t=>t.name===band.name);
   if(!prior||!near(prior.width,band.width)||!near(prior.length,band.length))throw Error('Franjas no comparables.');
   for(const face of ['top','bottom']){
    const value=band[face],before=prior[face],delta=Math.abs(value-before),limit=Math.max(.25,.05*Math.abs(value));
    differences.push({combo:c.combo,name:band.name,face,value,before,delta,limit,ok:delta<=limit});
   }
  }
 }
 return {converged:differences.length>0&&differences.every(v=>v.ok),differences};
}
module.exports={strips,convergence};