'use strict';
function prepareNecDesign(input,patterns,importance=1){
 if(![1,1.3,1.5].includes(importance))throw Error('Importancia fuera de la tabla 6 de NEC-SE-DS.');
 if(!input||!['general','storage'].includes(input.occupancy)||!['regular','irregular'].includes(input.regularity))throw Error('Indica uso y regularidad para el ensayo NEC.');
 const {dead,live,r,phiP,phiE,taX,taY,pDeltaLive,applyAx=false,driftClass}=input;
 const names=new Map(patterns.map(p=>[p.id,p]));
 const valid=(list,types)=>Array.isArray(list)&&new Set(list).size===list.length&&list.every(id=>types.includes(names.get(id)?.type));
 if(!valid(dead,['Dead','SuperDead'])||!dead.length||!valid(live,['Live','ReducibleLive'])||(input.occupancy==='storage'&&!live.length))throw Error('Selecciona patrones de carga muerta y, para bodegas, la carga viva de piso.');
 if(pDeltaLive!==undefined&&(!valid(pDeltaLive,['Live','ReducibleLive','RoofLive'])||pDeltaLive.some(id=>names.get(id).selfWeight)||input.occupancy==='storage'&&live.some(id=>!pDeltaLive.includes(id))))throw Error('Revisa los patrones de sobrecarga gravitatoria para P–Δ.');
 if(typeof applyAx!=='boolean'||applyAx&&pDeltaLive===undefined)throw Error('Activa P–Δ para comprobar las derivas con el traslado de Ax.');
 if(driftClass!=null&&(!applyAx||!['framed','masonry'].includes(driftClass)))throw Error('Selecciona un sistema estructural válido para los límites de deriva.');
 if(Math.abs(dead.reduce((total,id)=>total+(names.get(id).selfWeight||0),0)-1)>1e-8)throw Error('Para este flujo, los patrones de carga muerta deben incluir el peso propio automático exactamente una vez.');
 if(![r,phiP,phiE,taX,taY].every(v=>Number.isFinite(v)&&v>0)||r<1||phiP>1||phiE>1||input.regularity==='regular'&&(phiP!==1||phiE!==1))throw Error('Revisa R, ΦP, ΦE y los períodos estáticos Ta por eje.');
 const weight=[...dead.map(pattern=>({pattern,factor:1})),...(input.occupancy==='storage'?live.map(pattern=>({pattern,factor:.25})):[])];
 const gravity=pDeltaLive===undefined?null:[...dead,...pDeltaLive].map(pattern=>({pattern,factor:1}));
 return {weight,gravity,applyAx,driftClass:driftClass??null,orthogonal:'SRSS',importance,dynamicFactor:importance/(r*phiP*phiE),minimumRatio:input.regularity==='regular'?.8:.85,ta:[taX,taY],occupancy:input.occupancy,regularity:input.regularity,r,phiP,phiE};
}
module.exports={prepareNecDesign};
