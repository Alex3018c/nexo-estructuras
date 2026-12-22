'use strict';
// Metrado comparativo por eje de barra. Las longitudes de cierre son
// reservas de presupuesto, sin desperdicio ni accesorios de montaje.
function checkMaterials(s,detail,cage){
 // NEC-SE-HM hormigón normal y tabla 13. La exposición y la calidad del lote
 // se comprueban por separado a partir del estudio y los certificados.
 const bars=[cage.diameter,...detail.layers.map(l=>l.diameter)];
 const ties=cage.ties.schedule.map(v=>v.diameter);
 return s.fc>=21&&bars.every(d=>d>=8&&d<=36)&&ties.length>0&&ties.every(d=>d>=10&&d<=16);
}
function quantities(s,detail,cage){
 const mass=(d,mm)=>Math.PI*d*d/4*mm*7.85e-6;
 const t=cage.ties,d=t.diameter,p=s.pedestal;
 const mats=detail.layers.reduce((v,l)=>v+mass(l.diameter,l.bars*l.cut),0);
 const vertical=mass(cage.diameter,cage.count*cage.hook.cut);
 const ties=(t.schedule||t.levels.map(z=>({z,diameter:d}))).reduce((sum,row)=>{
  const bar=row.diameter,delta=((t.head||d)-bar)/2,a=t.a-delta,b=t.b-delta;
  return sum+mass(bar,4*(a+b)+24*bar+t.xs.length*(2*b+24*bar)+t.ys.length*(2*a+24*bar));
 },0);
 const concrete=s.side*s.side*s.thickness+p.width*p.depth*p.height;
 return {concrete,mats,vertical,ties,steel:mats+vertical+ties};
}
function total(items){
 return items.reduce((a,b)=>({concrete:a.concrete+b.concrete,steel:a.steel+b.steel}),{concrete:0,steel:0});
}
function rank(options,baseline){
 const viable=options.filter(x=>x.steel<=baseline.steel&&x.concrete<=baseline.concrete);
 const score=x=>x.steel/baseline.steel+x.concrete/baseline.concrete;
 return viable.sort((a,b)=>score(a)-score(b)||a.cm-b.cm)[0]||baseline;
}
// NEC-SE-GC §6.3 tabla 7. Tamiz de asiento inmediato para todas las
// parejas de apoyos bajo la misma combinación. No equivale al asiento total.
function differential(input,service){
 const divisor=input.soil.design?.divisor??1000;
 const manual=input.soil.design?.manualDivisor===true;
 if(!Number.isFinite(divisor)||divisor<1||(!manual&&![1000,500,300,160].includes(divisor)))throw Error('Categoría de asiento diferencial no válida.');
 const checks=[];
 for(const c of input.combinations.filter(c=>c.purpose==='service')){
  const group=service.filter(r=>r.id===c.id);
  const centers=input.supports.map(s=>{
   const rows=group.filter(r=>r.base===s.base);
   if(rows.length!==1||!Number.isFinite(rows[0].center))throw Error('Falta asiento de centro en '+s.base);
   return rows[0].center;
  });
  for(const [i,s] of input.supports.entries())for(let j=0;j<i;j++){
   const other=input.supports[j],limit=1000*Math.hypot(s.x-other.x,s.y-other.y)/divisor;
   const delta=Math.abs(centers[i]-centers[j]);
   checks.push({id:c.id,bases:[other.base,s.base],delta,limit,ratio:delta/limit,ok:limit>0&&delta<=limit});
  }
 }
 return {divisor,...(manual?{manual:true}:{}),checks,ok:checks.every(c=>c.ok),worst:checks.reduce((a,b)=>!a||b.ratio>a.ratio?b:a,null)};
}
module.exports={checkMaterials,quantities,total,rank,differential};
