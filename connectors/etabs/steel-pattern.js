'use strict';
// CSI Pattern live-load factor. Solo centro de vano, D+L lineal, carga uniforme vertical.
// El vector de análisis permanece intacto. El mínimo positivo es una demanda de diseño.
function patternMoments(plan,stat,e,L,horizontal,rows,factor){
 if(!factor||!horizontal||e.type!=='beam'||e.insertion)return [];
 const {patterns,cases,loads,combinations}=plan.static;
 const result=[];
 for(const combo of combinations.filter(c=>c.purpose==='strength'&&c.terms?.length===2)){
  const terms=combo.terms.map(term=>{
   const c=cases.find(v=>v.id===term.case);
   if(c?.type!=='linear_static'||c.terms.length!==1||c.terms[0].factor!==1||!(term.factor>0))return {};
   return {...term,pattern:patterns.find(v=>v.id===c.terms[0].pattern)};
  });
  const D=terms.find(t=>t.pattern?.category==='dead'),live=terms.find(t=>t.pattern?.category==='live');
  if(!D||!live||live.pattern.selfWeightMultiplier!==0)continue;
  const applied=loads.filter(r=>r.pattern===live.pattern.id&&r.target===e.id);
  if(!applied.length||applied.some(r=>r.type!=='uniform'||r.direction!=='Z'||!(r.value<0)))continue;
  const hits=stat.cases.filter(r=>r.case===D.case&&r.status==='finished');
  if(hits.length!==1)throw Error('Caso permanente ambiguo o incompleto en '+e.id);
  const mid=r=>Math.abs(r.station-L/2)<1e-7;
  const dead=hits[0].frameForces.filter(r=>r.frame===e.id&&mid(r));
  const cuts=rows.filter(r=>r.combination===combo.id&&mid(r));
  if(cuts.length!==1||dead.length!==1||dead[0].localAxesAngle!==0){
   result.push({combination:combo.id,pending:true});continue;
  }
  const q=-applied.reduce((sum,r)=>sum+r.value,0);
  const Md=D.factor*dead[0].force[5],Ml=live.factor*q*L**2/8;
  const M3=Md+factor*Ml;
  if(!Number.isFinite(M3))throw Error('Momento de alternancia inválido en '+e.id);
  const cut=cuts[0],active=M3>Math.abs(cut.force[5]);
  result.push({combination:combo.id,station:cut.station,Md,Ml,factor,M3,analysisM3:cut.force[5],active});
  if(active)cut.designM3=M3;
 }
 return result;
}
module.exports={patternMoments};
