'use strict';
// Referencia exclusiva del ejemplo losas-mixtas-0.20. Unidades kN, m.
// La primera planta tiene columnas rectas de 3 m empotradas sin nudos intermedios.
const assert=require('node:assert/strict');
function checkMixedFloor(report,columnIg=1){
 assert.ok(columnIg===1||columnIg===.8,'El ensayo admite columnas brutas o agrietadas al 80 %');
 const {cases,combinations}=report.staticResults;
 const byId=new Map([...cases,...combinations].map(r=>[r.case,r]));
 const G=24*(30*.4*.4+44*.3*.45+32*.12+16*(.06+.05*.1/.2))+16*.1;
 const totals={G,L:2*16*5,U:16*5,REF:2*4*10,S:G+160,R1:1.4*G,R2:1.2*G+1.6*160};
 const weight={G:1,L:0,U:0,REF:0,S:1,R1:1.4,R2:1.2};
 const tolerance=1e-6,rows=[];
 function equal(a,b,context){assert.ok(Math.abs(a-b)<=tolerance,context+' '+a+' vs '+b)}
 for(const [id,total] of Object.entries(totals)){
  const c=byId.get(id);
  assert.equal(c.supportReactions.length,6);
  equal(c.reaction[2],total,id);
  let sum=0;
  for(const col of ['C1_0','C1_1','C1_2','C1_3','CE_0','CE_1']){
   const node=col.replace('C1','N0').replace('CE','E0'),top=node.replace('0_','1_');
   const r=c.supportReactions.find(v=>v.node===node),actual=[...r.force,...r.moment];
   const {u:[ux,uy,uz],rotation:[rx,ry,rz]}=c.displacements.find(v=>v.node===top);
   // Matriz de rigidez de Timoshenko en el empotramiento, con As = 5 A/6.
   const E=25e6,mu=E/2.4,EI=columnIg*E*.4**4/12,L=3,phi=12*EI/(mu*(5/6)*.16*L**2);
   const a=EI/(1+phi),shear=(u,r)=>a*(-12*u/L**3+6*r/L**2);
   const moment=(u,r)=>a*(-6*u/L**2+(2-phi)*r/L);
   const axial=-25e6*.4*.4*uz/3+weight[id]*24*.4*.4*3/2;
   equal(actual[2],axial,id+' axial '+node);
   const elastic=[shear(ux,ry),shear(uy,-rx),axial,-moment(uy,-rx),moment(ux,ry),-mu*.14058*.4**4*rz/L];
   elastic.forEach((v,i)=>equal(v,actual[i],id+' rigidez '+node+' '+i));
   sum+=axial;
   const cuts=c.frameForces.filter(v=>v.frame===col&&v.station===0);
   assert.equal(cuts.length,1);
   assert.equal(cuts[0].localAxesAngle,0);
   const [p,v2,v3,t,m2,m3]=cuts[0].force;
   const end=[-v2,-v3,-p,m2,-m3,-t];
   end.forEach((v,i)=>equal(v,actual[i],id+' extremo I '+node+' '+i));
   if(id==='U'){
    const ref=byId.get('REF').supportReactions.find(v=>v.node===node);
    [...ref.force,...ref.moment].forEach((v,i)=>equal(v,actual[i],'Presión y carga lineal '+node+' '+i));
   }
   rows.push({id,node,axial,elastic,end,actual});
  }
  equal(sum,total,'Total por deformaciones '+id);
 }
 return {tolerance,totals,rows};
}
if(require.main===module){
 const report=JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,''));
 console.log(JSON.stringify({sourceHash:report.sourceHash,version:report.etabsFileVersion,...checkMixedFloor(report)},null,2));
}
module.exports={checkMixedFloor};
