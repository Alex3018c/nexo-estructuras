'use strict';
// Rectángulo simplemente armado. MPa, mm, kN·m. El acero opuesto no aporta capacidad.
const phi=.9,diameters=[12,14,16,18,20,22,25,28,32];
function limits({fy,Es},{fc}){
 const beta=Math.max(.65,.85-.05*Math.max(0,fc-28)/7);
 const k=.85*beta*fc/fy,balanced=k*.003/(.003+fy/Es);
 return {phi,beta,balanced,min:Math.max(.25*Math.sqrt(fc),1.4)/fy,max:Math.min(.025,balanced/2,k*.003/.008)};
}
function required(moment,d,{fy},{fc,w}){
 const u=moment*1e6/phi,rad=d*d-2*u/(.85*fc*w);
 return rad<0?null:2*u/(fy*(d+Math.sqrt(rad)));
}
function settings(o={},bars){
 const {beam='',aggregate=19,sizes=diameters}=o;
 if(beam!==''&&!bars.some(x=>x.id===beam))throw Error('Viga manual desconocida.');
 if(!Number.isFinite(aggregate)||aggregate<=0||!Array.isArray(sizes)||!sizes.length||sizes.length>40||
    sizes.some(x=>!Number.isFinite(x)||x<8||x>36))throw Error('Revisa el agregado y los diámetros de 8 a 36 mm.');
 const opt={beam,aggregate,sizes:[...new Set(sizes)]};
 for(const side of ['top','bottom']){
  const {count,diameter,moment,minArea,maxArea,minPct,maxPct}=o[side]||{};
  for(const a of [minArea,maxArea,minPct,maxPct])if(a!=null&&(!Number.isFinite(a)||a<0))throw Error('Área o cuantía manual inválida.');
  if((count!=null&&(!Number.isInteger(count)||count<1||count>1000))||
     (diameter!=null&&(!Number.isFinite(diameter)||diameter<8||diameter>36))||
     (moment!=null&&(!Number.isFinite(moment)||moment<0)))throw Error('Revisa cantidad, diámetro y magnitud de momento manual.');
  opt[side]={count,diameter,moment,minArea,maxArea,minPct,maxPct};
 }
 return opt;
}
function comparison(data,plan,report){
 if(!data)return;
 if(data.sourceHash!==plan.sourceHash||!data.version||data.version!==report.etabsFileVersion||
    data.code!=='ACI 318-14'||!Array.isArray(data.rows))throw Error('Contraste incompatible con esta revisión o versión de ETABS.');
 const map=new Map(plan.rcBeams.bars.map(b=>[b.id,[]]));
 for(const r of data.rows){
  if(!map.has(r.beam)||r.frame!==report.elementMap?.[r.beam]||r.error||r.warning||
     ![r.top,r.bot,r.station].every(x=>Number.isFinite(x)&&x>=-1e-7))throw Error('Fila de diseño ETABS inválida o con avisos.');
  map.get(r.beam).push(r);
 }
 return map;
}
function design(cfg,s,cuts,opt,id,external){
 const {w,h,fc}=s,{cover,tie,fy,Es}=cfg,rho=limits(cfg,s);
 const rows=cuts.filter(c=>c.purpose==='strength');
 const envelope=rows.reduce((a,c)=>({
  top:c.force[5]<a.top.force[5]?c:a.top,bottom:c.force[5]>a.bottom.force[5]?c:a.bottom
 }),{top:rows[0],bottom:rows[0]});
 let reference;
 if(external){
  const same=(a,b)=>Math.abs(a-b)<=1e-6;
  if(!external.length||rows.some(c=>!external.some(r=>same(c.station,r.station)))||
    external.some(r=>![r.tc,r.bc].every(k=>rows.some(c=>'NX_B_'+c.combination===k&&same(c.station,r.station)))))
    throw Error('Estaciones o combinaciones de diseño incompatibles en '+id);
  reference={};
  for(const [side,key] of [['top','top'],['bottom','bot']]){
   const r=external.reduce((a,b)=>a[key]>=b[key]?a:b);
   reference[side]={area:r[key],station:r.station,combo:key==='top'?r.tc:r.bc};
  }
 }
 const warnings=[];
 if(w<Math.max(250,.3*h))warnings.push('Ancho fuera del filtro geométrico.');
 if(rows.some(c=>Math.abs(c.force[0])*1000>=.1*fc*w*h))warnings.push('Revisar interacción axial.');
 if(cfg.exposure==='manual')warnings.push('Recubrimiento manual pendiente de justificar.');
 if(fy/Es>.005)warnings.push('Deformación de fluencia fuera del alcance.');
 const effects={torsion:0,minor:0};
 for(const c of rows){
  effects.torsion=Math.max(effects.torsion,Math.abs(c.force[3]));
  effects.minor=Math.max(effects.minor,Math.abs(c.force[4]));
 }
 const gap=Math.max(25,4*opt.aggregate/3),width=w-2*(cover+tie);
 function solve(manual,contrast=false){
  function face(side,sign,d0){
   const source=envelope[side],native=Math.max(0,sign*source.force[5]);
   const {count,diameter,moment,minArea,maxArea,minPct,maxPct}=manual?opt[side]:{};
   const mu=moment??native,ref=required(native,d0,cfg,s);
   const candidates=[];
   for(const dia of diameter?[diameter]:opt.sizes){
    const d=h-cover-tie-dia/2,asMin=rho.min*w*d,asMax=rho.max*w*d;
    const need=required(mu,d,cfg,s),spacing=Math.max(gap,dia);
    const fit=Math.floor((width+spacing)/(dia+spacing));
    if(fit>1000)throw Error("Revisa las unidades del ancho de viga.");
    for(let n=count??2;n<=(count??fit);n++){
     const area=n*Math.PI*dia*dia/4,a=area*fy/(.85*fc*w),strain=.003*(d*rho.beta/a-1);
     const capacity=phi*area*fy*(d-a/2)/1e6;
     const issues=[];
     if(n<2||n>fit)issues.push('Cantidad o separación');
     if(contrast&&area<reference[side].area)issues.push('Área del contraste');
     const pct=100*area/(w*d);
     if(area<minArea||area>maxArea||pct<minPct||pct>maxPct)issues.push('Intervalo manual');
     if(area<asMin)issues.push('Cuantía mínima');
     if(area>asMax||strain<.005||strain<fy/Es)issues.push('Cuantía máxima o deformación');
     if(need===null||capacity<mu)issues.push('Resistencia a flexión');
     if(capacity<native)issues.push('Demanda ETABS');
     if(!issues.length||manual)candidates.push({n,dia,d,area,pct,asMin,asMax,need,strain,capacity,
       clear:n>1?(width-n*dia)/(n-1):null,issues});
    }
   }
   candidates.sort((a,b)=>a.issues.length-b.issues.length||a.area-b.area||a.n-b.n);
   return {native,mu,source,ref,d0,candidates};
  }
  const top=face('top',-1,s.dNegative),bottom=face('bottom',1,s.dPositive);
  let pair=null;
  for(const t of top.candidates)for(const b of bottom.candidates){
   if(pair&&t.area+b.area>pair.area)break;
   if(t.issues.length||b.issues.length||h-2*(cover+tie)-t.dia-b.dia<gap||
      b.capacity<t.capacity/2||t.capacity<b.capacity/4)continue;
   const area=t.area+b.area;
   if(!pair||area<pair.area||(area===pair.area&&t.n+b.n<pair.top.n+pair.bottom.n))pair={top:t,bottom:b,area};
  }
  for(const [side,f] of Object.entries({top,bottom})){
   f.selection=pair?.[side]??(manual?f.candidates[0]:null);
   delete f.candidates;
  }
  return {top,bottom,feasible:!!pair};
 }
 const automatic=solve(false);
 const manual=(!opt.beam||opt.beam===id)&&[opt.top,opt.bottom].some(x=>Object.values(x).some(v=>v!=null))?solve(true,!!reference):null;
 return {rho,effects,warnings,automatic,manual,reference,combined:reference?solve(false,true):null};
}
module.exports={comparison,design,settings,required,limits};
