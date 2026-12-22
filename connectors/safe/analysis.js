'use strict';
const {sizeFootings}=require('./footings');
function records(table){
 const {fields,values,count}=table;
 if(!count||fields.length*count!==values.length)throw Error('Tabla de SAFE incompleta.');
 return Array.from({length:count},(_,i)=>Object.fromEntries(fields.map((f,j)=>[f,values[i*fields.length+j]])));
}
function number(value){
 if(value==null||!String(value).trim()||!Number.isFinite(Number(value)))throw Error('Dato numérico inválido en SAFE.');
 return Number(value);
}
function verifyLocalMesh(input,tables,geometry){
 const targets=input.soil.localMesh;
 if(!targets)return;
 const assignments=records(tables.localMesh);
 if(assignments.length!==input.supports.length)throw Error('Inventario de mallas locales distinto.');
 for(const s of input.supports){
  const area=geometry.find(g=>g.base===s.base).outlines.find(o=>o.property==='NX_ZAPATA').name;
  const target=targets.find(v=>v.base===s.base);
  const matches=assignments.filter(v=>v.UniqueName===area),v=matches[0];
  if(matches.length!==1||v.Restraints!=='No'||(target?
     v.MeshOption!=='Mesh N1 x N2'||number(v.N1)!==target.divisions||number(v.N2)!==target.divisions:
     v.MeshOption!=='Default'))throw Error('Asignación de malla local distinta en '+s.base);
 }
}
function compareService(input,tables,geometry,purpose='service',balances=[]){
 verifyLocalMesh(input,tables,geometry);
 const {modulus,allowable,settlementLimit,uniform}=input.soil;
 if(number(records(tables.mesh)[0].MaxMeshSize)!==input.soil.mesh)throw Error('Malla distinta de la solicitada.');
 for(const m of records(tables.messages))if(m.Type!=='Information')throw Error('Aviso de SAFE · '+m.Message);
 const displacements=records(tables.displacement),pressures=records(tables.pressure),balance=records(tables.balance);
 const rows=[];
 for(const c of input.combinations.filter(c=>c.purpose===purpose)){
  const selected=r=>r.OutputCase===c.pattern&&r.CaseType==='LinStatic';
  const cases=balance.filter(selected);
  if(cases.length!==1)throw Error('Reacción global ambigua en '+c.id);
  const uz=new Map();
  for(const r of displacements.filter(selected)){
   if(uz.has(r.UniqueName))throw Error('Desplazamiento repetido en '+c.id);
   uz.set(r.UniqueName,-number(r.Uz));
  }
  const points=pressures.filter(selected);
  const b=cases[0];
  let force=number(b.FZ),mx=number(b.MX),my=number(b.MY);
  if([b.X,b.Y,b.Z].some(v=>number(v)!==0))throw Error('Referencia global distinta.');
  for(const s of input.supports){
   const f=s.footing,calc=f.checks.find(r=>r.id===c.id);
   const g=geometry.find(g=>g.base===s.base);
   const area=g.outlines.find(o=>o.property==='NX_ZAPATA').name;
   const nodal=new Map();
   let min=Infinity,max=-Infinity,settlement=-Infinity,residual=0;
   for(const r of points){
    if(r.UniqueName!==area)continue;
    const q=-number(r.SoilPressure),w=uz.get(r.Joint);
    if(!Number.isFinite(w))throw Error('Falta Uz en '+r.Joint);
    if(nodal.has(r.Joint)&&nodal.get(r.Joint)!==q)throw Error('Presión ambigua en '+r.Joint);
    nodal.set(r.Joint,q);
    min=Math.min(min,q);max=Math.max(max,q);settlement=Math.max(settlement,w);
    residual=Math.max(residual,Math.abs(q-modulus*w/1000));
   }
   // Las dos tablas nativas redondean a 0,001 kPa y 0,001 mm.
   if(!nodal.has(g.center.name)||nodal.size<5||g.outlines.find(o=>o.name===area).vertices.some(v=>!nodal.has(v.name))||
      residual>.000501*(1+modulus/1000))throw Error('Malla o respuesta del balasto incoherente en '+s.base+' / '+c.id);
   const [, ,fz,tx,ty]=c.supports.find(r=>r.node===s.base).action;
   const vertical=fz-uniform*(c.weightFactor??1)*f.side**2;
   force+=vertical;mx+=tx+s.y*vertical;my+=ty-s.x*vertical;
   const target=input.soil.localMesh?.find(v=>v.base===s.base);
   if(target&&nodal.size!==(target.divisions+1)**2)throw Error('Nudos de malla local distintos en '+s.base+' / '+c.id);
   if(purpose==='strength'){
    rows.push({base:s.base,id:c.id,min,max,ok:min>=0});
    continue;
   }
   const estimate=calc.max*1000/modulus;
   rows.push({base:s.base,id:c.id,side:f.side,min,max,settlement,center:uz.get(g.center.name),
    rigidMin:calc.min,rigidMax:calc.max,estimate,deltaPressure:max-calc.max,deltaSettlement:settlement-estimate,
    nodes:nodal.size,residual,ok:min>=0&&max<=allowable&&settlement<=settlementLimit});
  }
  if(Math.max(Math.abs(force),Math.abs(mx),Math.abs(my))>.002)throw Error('Desequilibrio vertical en SAFE para '+c.id+' · '+[force,mx,my].join(', '));
  balances.push({id:c.id,purpose,FZ:force,MX:mx,MY:my});
 }
 if(!rows.length)throw Error('Sin resultados de servicio.');
 return rows;
}
function resize(input,rows){
 const minimum=new Map();
 for(const s of input.supports){
  const side=s.footing.side;
  const failed=rows.filter(r=>r.base===s.base&&!r.ok);
  let next=side;
  if(failed.length){
   const ratio=Math.max(...failed.map(r=>Math.max(r.max/input.soil.allowable,r.settlement/input.soil.settlementLimit)));
   next=Math.ceil((side*Math.max(1,Math.min(1.25,Math.sqrt(ratio)))+.025)*20)/20;
  }
  minimum.set(s.base,next);
 }
 // Cada pasada parte de las acciones originales para no acumular pesos ni momentos.
 for(const c of input.combinations)for(const r of c.supports)r.action=r.original;
 return sizeFootings(input,input.soil,minimum);
}
module.exports={compareService,resize,records,number};
