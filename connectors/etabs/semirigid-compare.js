'use strict';
const {stabilityRows}=require('./dynamic-compare');

function compareSemirigid(native,rebuilt,design=null){
 const checks={mass:0,shift:0,drift:0,ax:0},maximumError={mass:0,shift:0,drift:0,ax:0},differences=[];
 function compare(kind,key,reference,value,tolerance){
  if(!Number.isFinite(reference)||!Number.isFinite(value))throw Error('Resultado semirrígido incompleto: '+key);
  const error=Math.abs(value-reference);
  checks[kind]++;
  maximumError[kind]=Math.max(maximumError[kind],error);
  if(error>tolerance)differences.push({kind,key,reference,value,error,tolerance});
 }
 function match(reference,computed,key,read){
  const index=new Map(reference.map(row=>[key(row),row]));
  if(!computed.length||index.size!==reference.length||index.size!==computed.length)throw Error('Cantidades distintas en el cotejo semirrígido.');
  return computed.map(row=>{
   const id=key(row),original=index.get(id);
   if(!original)throw Error('Falta salida semirrígida de referencia: '+id);
   index.delete(id);
   return read(id,original,row);
  });
 }
 const targets=match(native.targets,rebuilt.targets,row=>JSON.stringify([row.story,row.diaphragm,row.suffix]),(key,original,row)=>{
  compare('mass',key,original.mass,row.mass,1e-5);
  compare('mass',key,original.meshMass,row.meshMass,1e-5);
  compare('mass',key,original.meshNodes,row.meshNodes,0);
  compare('shift',key,original.actualBasic,row.actualBasic,1e-6);
  compare('shift',key,original.actual,row.actual,1e-6);
  compare('ax',key,original.ax,row.ax,1e-5);
  return {...row,reference:original.actual};
 });
 const directional=match(native.directional,rebuilt.directional,row=>JSON.stringify([row.story,row.case,row.axis]),(key,original,row)=>{
  compare('drift',key,original.values[0],row.values[0],1e-6);
  return {...row,reference:original.values[0]};
 });
 const result={targets,directional,checks,maximumError,differences};
 if(!design)return result;
 for(const kind of ['weight','basal','gravity','stability']){checks[kind]=0;maximumError[kind]=0}
 const left=native.nec,right=rebuilt.nec;
 compare('weight','W (kN)',left.weight,right.weight,1e-5);
 compare('weight','Masa ensamblada (t)',left.assembledMass,right.assembledMass,1e-5);
 const basal=match(left.basal,right.basal,row=>row.name,(key,a,b)=>{
  for(const field of ['unscaled','static','minimum','final','factor'])compare('basal',key+' '+field,a[field],b[field],1e-5);
  for(const axis of [0,1])compare('basal',key+' masa modal '+axis,a.participation[axis],b.participation[axis],1e-6);
  return b;
 });
 const gravity=match(left.gravity,right.gravity,row=>row.case,(key,a,b)=>{
  compare('gravity',key,a.reaction,b.reaction,1e-5);
  return b;
 });
 const stability=match([...stabilityRows(left.stability).values()],[...stabilityRows(right.stability).values()],
  row=>JSON.stringify([row.story,row.axis]),(key,a,b)=>{
   for(const field of ['height','gravity','shear','drift','qi'])compare('stability',key+' '+field,a[field],b[field],1e-5);
   return b;
  });
 const limit=design.driftClass==='masonry'?.01:.02,governing=new Map();
 for(const row of directional){
  const key=JSON.stringify([row.story,row.axis]);
  const elastic=row.values[0],inelastic=.75*design.r*elastic;
  if(!governing.has(key)||inelastic>governing.get(key).inelastic)governing.set(key,{story:row.story,axis:row.axis,case:row.case,elastic,inelastic,withinLimit:inelastic<=limit});
 }
 const rows=[...governing.values()];
 result.nec={weight:right.weight,assembledMass:right.assembledMass,basal,gravity,stability,
  driftLimit:{limit,rows,withinLimit:rows.every(row=>row.withinLimit)}};
 return result;
}

module.exports={compareSemirigid};
