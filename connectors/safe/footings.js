'use strict';
const {aggregateSize}=require('./detailing');
// Unidades kN y m. Presión bruta, contacto completo, zapata rígida centrada.
function pressure([fx,fy,fz,mx,my],side,h,p,gamma){
 const arm=p.height+h;
 const xMoment=mx-arm*fy,yMoment=my+arm*fx;
 const pedestalWeight=gamma*p.width*p.depth*p.height;
 const mean=(pedestalWeight-fz)/(side*side)+gamma*h;
 const delta=6*(Math.abs(xMoment)+Math.abs(yMoment))/side**3;
 return {min:mean-delta,max:mean+delta,xMoment,yMoment,pedestalWeight};
}
function sizeFootings(input,options,minimum=new Map()){
 let {allowable}=options;
 const {modulus,thickness,gamma,fallback,source}=options;
 if(![allowable,modulus,thickness,gamma].every(v=>Number.isFinite(v)&&v>0)||
    typeof source!=='string'||!source.trim()||source.length>200)throw Error('Indica la fuente y parámetros geotécnicos positivos.');
 // NEC-SE-GC §§6.2 y 7.2.1. No se deduce el tipo de carga a partir del nombre.
 const bearing=options.design?.bearing;
 if(bearing!==undefined){
  if(!Number.isFinite(bearing?.ultimate)||bearing.ultimate<=0||
     !Number.isFinite(bearing.removed)||bearing.removed<0)
   throw Error('Indica la capacidad última neta positiva y el esfuerzo retirado no negativo.');
  allowable=Math.min(allowable,bearing.ultimate/3+bearing.removed);
 }
 const service=input.combinations.filter(c=>c.purpose==='service');
 if(!service.length)throw Error('Se necesita al menos una combinación de servicio.');
 input.soil={allowable,modulus,thickness,gamma,source:source.trim(),uniform:gamma*thickness};
 if(options.fixedSide!==undefined){
  if(!Number.isFinite(options.fixedSide)||options.fixedSide<=0||options.fixedSide>10)throw Error('Lado manual fuera de rango (0 a 10 m).');
  input.soil.fixedSide=options.fixedSide;
 }
 if(options.fixedThickness)input.soil.fixedThickness=true;
 if(options.fixedPedestal)input.soil.fixedPedestal=true;
 if(options.settlementLimit!==undefined){
  if(!Number.isFinite(options.settlementLimit)||options.settlementLimit<=0)throw Error('Define el límite de asiento en mm.');
  input.soil.settlementLimit=options.settlementLimit;
 }
 if(options.design){
  if(!input.soil.settlementLimit)throw Error('Define el límite de asiento para el diseño.');
  const {deadCase,weightFactor}=options.design;
  const ultimate=input.combinations.filter(c=>c.purpose==='strength');
  if(!ultimate.length)throw Error('Faltan combinaciones de resistencia.');
  if(!deadCase&&!(Number.isFinite(weightFactor)&&weightFactor>0))throw Error('Indica el caso permanente o el factor de ensayo.');
  const divisor=options.design.divisor??1000;
  if(!Number.isFinite(divisor)||divisor<1||(options.design.manualDivisor!==true&&![1000,500,300,160].includes(divisor)))throw Error('Categoría de asiento diferencial no válida.');
  input.soil.design={deadCase,weightFactor,divisor,...(options.design.manualDivisor===true?{manualDivisor:true}:{}),...(bearing?{bearing:{ultimate:bearing.ultimate,removed:bearing.removed}}:{}),aggregate:aggregateSize(options.design.aggregate)};
  for(const c of ultimate){
   const matches=c.terms.filter(t=>t.case===deadCase);
   c.weightFactor=deadCase?(matches.length===1?matches[0].factor:null):weightFactor;
   if(!Number.isFinite(c.weightFactor)||c.weightFactor<=0)throw Error('Factor permanente inválido en '+c.id);
  }
 }
 for(const c of input.combinations)c.weightFactor=c.purpose==='service'?1:input.soil.design?c.weightFactor:0;
 for(const s of input.supports){
  if(s.z!==0)throw Error('Las zapatas requieren apoyos en el plano Z = 0 de SAFE. Revisa '+s.base);
  const p=s.detail?.pedestal||s.footing?.pedestal||fallback;
  if(!p||![p.width,p.depth,p.height].every(v=>Number.isFinite(v)&&v>0&&v<=10)){
   throw Error('Define un pedestal auxiliar para '+s.base+' o asigna su placa en Nexo.');
  }
  const loads=service.map(c=>({id:c.id,values:c.supports.find(r=>r.node===s.base).action}));
  const straight=s.footing?.straight;
  delete s.footing;
  // Serie de 5 cm, con vuelo geométrico mínimo de 15 cm por cara.
  const minSide=Math.max(p.width,p.depth)+.30;
  const start=options.fixedSide??Math.ceil(minSide*20-1e-9)/20;
  const count=options.fixedSide?1:Math.round((10-start)*20)+1;
  for(let i=0;i<count;i++){
   const side=options.fixedSide??Math.round(start*20+i)/20;
   if(side<minSide-1e-9)break;
   if(side<(minimum.get(s.base)||0))continue;
   const checks=loads.map(({id,values})=>({id,...pressure(values,side,thickness,p,gamma)}));
   if(!checks.every(c=>c.min>=0&&c.max<=allowable))continue;
   if(input.soil.design){
    if(side<Math.max(p.width,p.depth)+2*thickness||checks.some(c=>c.max*1000/modulus>input.soil.settlementLimit))continue;
    const bad=input.combinations.some(c=>{
     if(c.purpose!=='strength')return false;
     const a=c.supports.find(r=>r.node===s.base).action;
     const q=pressure(a,side,thickness,p,gamma*c.weightFactor);
     return q.min<0.5;
    });
    if(bad)continue;
   }
   const high=checks.reduce((a,b)=>a.max>b.max?a:b),low=checks.reduce((a,b)=>a.min<b.min?a:b);
   s.footing={...(straight?{straight}:{}),side,thickness,pedestal:p,assumed:!s.detail,checks,min:low.min,max:high.max,
    minCase:low.id,maxCase:high.id,arm:p.height+thickness};
   break;
  }
  if(!s.footing&&options.fixedSide)throw Error('El lado manual no satisface geometría, presión o contacto en '+s.base);
  if(!s.footing)throw Error('Sin solución cuadrada hasta 10 m en '+s.base+'. Revisa presiones y pérdida de contacto.');
  for(const other of input.supports){
   if(other===s)break;
   const sum=(other.footing.side+s.footing.side)/2;
   if(Math.abs(s.x-other.x)<=sum&&Math.abs(s.y-other.y)<=sum)throw Error('Zapatas en contacto o superpuestas en '+s.base+' y '+other.base+'.');
  }
  for(const c of input.combinations){
   const row=c.supports.find(r=>r.node===s.base);
   const [fx,fy,fz,,,mz]=row.action;
   const q=pressure(row.action,s.footing.side,thickness,p,gamma);
   // Traslado al plano de contacto. Peso de la zapata repartido sobre el área en SAFE.
   row.original=row.action;
   row.action=[fx,fy,fz-c.weightFactor*q.pedestalWeight,q.xMoment,q.yMoment,mz];
   if(!row.action.every(Number.isFinite))throw Error('Acción fuera de rango en '+s.base);
  }
 }
 if(input.soil.settlementLimit){
  // Los centros han de coincidir con nudos de la malla rectangular de SAFE.
  // Dar al menos 16 subdivisiones al lado menor antes de contrastar punzonamiento.
  // Es una resolución numérica inicial. La aceptación sigue exigiendo dos mallas.
  const initial=options.design?Math.max(50,Math.min(200,...input.supports.map(s=>Math.floor(s.footing.side*1000/16)))):200;
  for(let mm=initial;mm>=50;mm--){
   if(input.supports.every(s=>{
    const divisions=s.footing.side*1000/mm;
    if(!input.soil.design)return Math.ceil(divisions-1e-8)%2===0;
    // Evitar que SAFE redondee hacia una división impar próxima.
    const fraction=divisions%2;
    return fraction>1.25||fraction<1e-7;
   })){
    input.soil.mesh=mm/1000;
    break;
   }
  }
  if(!input.soil.mesh)throw Error('No se encontró una malla común con centros coincidentes.');
 }
 return input;
}
module.exports={sizeFootings,pressure};
