/** Referencia plana de ensayo; no forma parte del motor de la aplicación.
 * DOF [Ux, Uz, theta], theta=-Ry. Barras prismáticas Timoshenko, sin offsets.
 * Condensación estática de giros liberados; cargas uniformes y nodales.
 * geometricForce opcional: axial constante, rigidez integrada; iteración en frame2d-second-order.js.
 */
'use strict';
const zeros=(n,m=n)=>Array.from({length:n},()=>Array(m).fill(0));
const transpose=a=>a[0].map((_,j)=>a.map(r=>r[j]));
const mul=(a,b)=>a.map(r=>b[0].map((_,j)=>r.reduce((sum,v,k)=>sum+v*b[k][j],0)));
const mv=(a,v)=>a.map(r=>r.reduce((s,x,i)=>s+x*v[i],0));
function solve(a,b){a=a.map((r,i)=>[...r,b[i]]);const n=b.length;for(let k=0;k<n;k++){let p=k;for(let i=k+1;i<n;i++)if(Math.abs(a[i][k])>Math.abs(a[p][k]))p=i;if(Math.abs(a[p][k])<1e-12)throw Error('Referencia singular');[a[k],a[p]]=[a[p],a[k]];const d=a[k][k];for(let j=k;j<=n;j++)a[k][j]/=d;for(let i=0;i<n;i++)if(i!==k){const q=a[i][k];for(let j=k;j<=n;j++)a[i][j]-=q*a[k][j]}}return a.map(r=>r[n])}
function solveChecked(a,b,check){if(check){const C=zeros(a.length);for(let i=0;i<a.length;i++)for(let j=0;j<=i;j++){let v=a[i][j];for(let t=0;t<j;t++)v-=C[i][t]*C[j][t];if(i===j){if(v<=0)throw Error('Rigidez tangente no positiva en referencia');C[i][j]=Math.sqrt(v)}else C[i][j]=v/C[j][j]}}return solve(a,b)}
function frame2d({nodes,members,nodal={}}){
 const nd=nodes.length*3,K=zeros(nd),F=Array(nd).fill(0),records=[];
 for(const [id,v] of Object.entries(nodal)){const i=nodes.findIndex(n=>n.id===id);if(i<0)throw Error('Nodo desconocido');v.forEach((q,j)=>F[3*i+j]+=q)}
 for(const e of members){const ni=nodes.findIndex(n=>n.id===e.start),nj=nodes.findIndex(n=>n.id===e.end),a=nodes[ni],b=nodes[nj],L=Math.hypot(b.x-a.x,b.z-a.z),c=(b.x-a.x)/L,s=(b.z-a.z)/L,G=e.E/(2*(1+e.nu)),phi=12*e.E*e.I/(G*e.As*L*L),v=e.E*e.I/(L**3*(1+phi)),ax=e.E*e.A/L;
  const k=[[ax,0,0,-ax,0,0],[0,12*v,6*L*v,0,-12*v,6*L*v],[0,6*L*v,(4+phi)*L*L*v,0,-6*L*v,(2-phi)*L*L*v],[-ax,0,0,ax,0,0],[0,-12*v,-6*L*v,0,12*v,-6*L*v],[0,6*L*v,(2-phi)*L*L*v,0,-6*L*v,(4+phi)*L*L*v]];
  if(e.geometricForce){
   const elastic=k.map(row=>[...row]),points=[-Math.sqrt(3/5),0,Math.sqrt(3/5)],weights=[5/9,8/9,5/9];
   for(let g=0;g<3;g++){const x=L*(points[g]+1)/2,B=Array.from({length:6},(_,j)=>(j===2?1:0)-elastic[2][j]*x/(e.E*e.I)+elastic[1][j]*(x*x/(2*e.E*e.I)-1/(G*e.As)));for(let i=0;i<6;i++)for(let j=0;j<6;j++)k[i][j]+=e.geometricForce*B[i]*B[j]*weights[g]*L/2}
  }
  const q=e.q||[0,0],qx=c*q[0]+s*q[1],qy=-s*q[0]+c*q[1],f=[qx*L/2,qy*L/2,qy*L*L/12,qx*L/2,qy*L/2,-qy*L*L/12];
  const released=[...(e.releaseI?[2]:[]),...(e.releaseJ?[5]:[])],ke=k.map(r=>[...r]),fe=[...f];
  if(released.length){const rr=released.map(i=>released.map(j=>k[i][j])),rf=solve(rr,released.map(i=>f[i]));for(let i=0;i<6;i++){fe[i]-=released.reduce((sum,r,j)=>sum+k[i][r]*rf[j],0);for(let j=0;j<6;j++){const col=solve(rr,released.map(r=>k[r][j]));ke[i][j]-=released.reduce((sum,r,t)=>sum+k[i][r]*col[t],0)}}for(const i of released){fe[i]=0;for(let j=0;j<6;j++)ke[i][j]=ke[j][i]=0}}
  const T=[[c,s,0,0,0,0],[-s,c,0,0,0,0],[0,0,1,0,0,0],[0,0,0,c,s,0],[0,0,0,-s,c,0],[0,0,0,0,0,1]],kg=mul(mul(transpose(T),ke),T),fg=mv(transpose(T),fe),dofs=[3*ni,3*ni+1,3*ni+2,3*nj,3*nj+1,3*nj+2];
  for(let i=0;i<6;i++){F[dofs[i]]+=fg[i];for(let j=0;j<6;j++)K[dofs[i]][dofs[j]]+=kg[i][j]}
  records.push({e,L,k,f,T,dofs,released});
 }
 const free=nodes.flatMap((n,i)=>n.fixed?[]:[3*i,3*i+1,3*i+2]),uf=solveChecked(free.map(i=>free.map(j=>K[i][j])),free.map(i=>F[i]),members.some(e=>e.geometricForce!==undefined)),u=Array(nd).fill(0);free.forEach((d,i)=>u[d]=uf[i]);
 const reaction=mv(K,u).map((x,i)=>x-F[i]);
 return {nodes:nodes.map((n,i)=>({id:n.id,u:u.slice(3*i,3*i+3),reaction:reaction.slice(3*i,3*i+3)})),members:records.map(({e,L,k,f,T,dofs,released})=>{const d=mv(T,dofs.map(i=>u[i]));if(released.length){const rr=released.map(i=>released.map(j=>k[i][j])),rhs=released.map(i=>f[i]-k[i].reduce((sum,v,j)=>sum+(released.includes(j)?0:v*d[j]),0)),r=solve(rr,rhs);released.forEach((j,i)=>d[j]=r[i])}return {id:e.id,length:L,endForce:mv(k,d).map((x,i)=>x-f[i])}})};
}
module.exports={frame2d};
