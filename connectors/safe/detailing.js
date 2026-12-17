'use strict';
// ACI 318-19 en unidades métricas. Solo el piloto Ø16 corrugado sin recubrimiento
// epóxico, A615 Gr60, hormigón normal. Dimensiones locales en mm.
function aggregateSize(value=19){
 if(!Number.isFinite(value)||value<=0)throw Error('Indica un tamaño máximo nominal de árido positivo en mm.');
 return value;
}
function development({fc,fy,cb,z,diameter}){
 if(diameter!==16||![fc,fy,cb,z].every(x=>Number.isFinite(x)&&x>0)||fc>69||fy>420)
  throw Error('Material o geometría fuera del alcance del desarrollo de barras Ø16.');
 // 25.4.2.4a. Sin crédito por armadura transversal ni por acero excedente.
 const psiT=z>300?1.3:1,psiS=.8,confinement=Math.min(2.5,cb/diameter);
 const calculated=fy*psiT*psiS*diameter/(1.1*Math.sqrt(fc)*confinement);
 return {psiT,psiS,psiE:1,psiG:1,lambda:1,ktr:0,cb,confinement,calculated,required:Math.ceil(Math.max(300,calculated))};
}
function detailFooting(s){
 const {cover,fc,fy,pedestal:p}=s;
 const h=s.thickness*1000,w=s.side*1000,aggregate=aggregateSize(s.aggregate);
 if(![cover,h,w,p?.width,p?.depth].every(x=>Number.isFinite(x)&&x>0)||
    1000*Math.max(p.width,p.depth)>=w||w<=2*cover+16)
  throw Error('Geometría incompatible con dos parrillas de zapata.');
 const minCover=75,diameter=16,clearMin=Math.max(25,diameter,4*aggregate/3);
 const gap=h-2*(cover+2*diameter),warnings=[],layers=[];
 if(cover<minCover)warnings.push('Recubrimiento menor de 75 mm.');
 if(gap<clearMin)warnings.push('Separación libre insuficiente entre parrillas.');
 for(const axis of ['X','Y']){
  const a=s[axis],size=1000*(axis==='X'?p.depth:p.width);
  if(!Number.isInteger(a?.bars)||a.bars<2||a.bars>1000||a.diameter!==diameter||
     ![a.depth,a.spacing,a.minimum].every(v=>Number.isFinite(v)&&v>0))
   throw Error('Armado incompatible en '+axis+'.');
  // Coordenadas transversales medidas desde el borde. Se redondean los ejes,
  // nunca el paso acumulado, para conservar el recubrimiento en ambos extremos.
  const first=cover+diameter/2,span=w-2*first;
  const positions=Array.from({length:a.bars},(_,i)=>Math.round(first+span*i/(a.bars-1)));
  const steps=positions.slice(1).map((x,i)=>x-positions[i]);
  const minStep=Math.min(...steps),maxStep=Math.max(...steps);
  const sideCover=Math.min(positions[0],w-positions.at(-1))-diameter/2;
  const center=first+(axis==='Y'?diameter:0);
  const maxAllowed=Math.min(250,2*h,450),clear=minStep-diameter;
  const cut=w-2*cover,projection=(w-size)/2;
  const provided=a.bars*Math.PI*diameter**2/4;
  const issues=[];
  if(minStep<100||maxStep>maxAllowed||clear<clearMin)issues.push('paso o separación libre insuficiente');
  if(sideCover<cover-1e-6)issues.push('recubrimiento lateral insuficiente');
  if(Math.abs(a.spacing-span/(a.bars-1))>1e-6||Math.abs(h-center-a.depth)>1e-6)
   issues.push('paso o canto útil distinto del empleado en resistencia');
  if(issues.length)warnings.push(axis+' · '+issues.join(', ')+'.');
  for(const face of ['bottom','top']){
   const z=face==='bottom'?center:h-center;
   const cb=Math.min(z,h-z,sideCover+diameter/2,minStep/2);
   const ld=development({fc,fy,cb,z,diameter});
   const ends=[{end:'−',available:projection-cover},{end:'+',available:w-cover-(w+size)/2}];
   for(const end of ends){
    end.margin=end.available-ld.required;
    end.ok=end.margin>=-1e-6;
   }
   const anchored=ends.every(e=>e.ok);
   const steelRequired=a.minimum*s.side;
   const areaOK=provided+1e-6>=steelRequired;
   const name=axis+(face==='bottom'?' inferior':' superior');
   if(!anchored)warnings.push(name+' · faltan '+Math.ceil(ld.required-ends[0].available)+' mm de anclaje recto por extremo.');
   if(!areaOK)warnings.push(name+' · acero colocado insuficiente.');
   layers.push({axis,face,z,positions,bars:a.bars,diameter,cut,minStep,maxStep,clear,sideCover,
    maxAllowed,provided,steelRequired,areaOK,ld,ends,anchored,
    ok:anchored&&areaOK&&!issues.length&&gap>=clearMin&&cover>=minCover});
  }
 }
 return {aggregate,cover,minCover,clearMin,gap,layers,warnings,ok:warnings.length===0};
}
module.exports={aggregateSize,development,detailFooting};
