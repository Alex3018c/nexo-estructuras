'use strict';

function storyKey(row){return JSON.stringify([row.case,row.story,row.axis])}

function indexRows(rows,count){
 if(!Array.isArray(rows)||!rows.length)throw Error('ETABS no devolvió la tabla de resultados por piso.');
 const records=new Map();
 for(const row of rows){
  if(!row.story||!row.case||!['X','Y'].includes(row.axis)||row.values?.length!==count||
    !row.values.every(v=>Number.isFinite(v)&&v>=0))throw Error('Resultado por piso de ETABS incompleto.');
  const key=storyKey(row);
  if(records.has(key))throw Error('Fila repetida por piso y caso de ETABS.');
  records.set(key,row.values);
 }
 return records;
}

function prepareStoryReview(raw,cases,r){
 if(!Number.isFinite(r)||r<1)throw Error('Factor R inválido para las derivas.');
 const drifts=indexRows(raw.drifts,1),displacements=indexRows(raw.displacements,2);
 const byCase=new Map(cases.map(c=>[c.name,c]));
 const rows=raw.displacements.map(({story,case:name,axis})=>{
  const key=storyKey({story,case:name,axis}),entry=byCase.get(name);
  if(!entry||axis!==['X','Y'][entry.axis]||!drifts.has(key))throw Error('Falta deriva del piso '+story+' en '+name+'.');
  const [maximum,average]=displacements.get(key),[elasticDrift]=drifts.get(key);
  if(maximum<average)throw Error('El desplazamiento máximo de ETABS es menor que el promedio.');
  const ratio=average>0?maximum/average:null;
  const shift=entry.shift[1-entry.axis];
  // Con masa centrada solo se informa el desplazamiento. El diagnóstico NEC se toma con ±5 %.
  const ax=shift&&ratio!==null?Math.min(3,Math.max(1,(ratio/1.2)**2)):null;
  return {story,case:name,axis,shift,maximum,average,ratio,ax,targetShift:ax===null?null:shift*ax,elasticDrift,inelasticDrift:.75*r*elasticDrift};
 });
 if(drifts.size!==displacements.size||cases.some(c=>!rows.some(row=>row.case===c.name)))throw Error('Cobertura por pisos incompleta para los casos espectrales.');
 return rows;
}

module.exports={storyKey,prepareStoryReview};
