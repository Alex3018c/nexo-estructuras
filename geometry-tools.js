/** Operaciones de geometría independientes de la interfaz. Nunca fusionan nudos. */
(function(root){
 'use strict';const M=typeof module!=='undefined'?require('./model'):root.NexoModel,clone=v=>JSON.parse(JSON.stringify(v));
 function prepare(input,op){M.assertModel(input);const next=clone(input),provenance={author:'',reference:op.source||'Editor de geometría',assumptions:'Datos pendientes de análisis y revisión.',status:'pending'};
  if(['newNode','editNode'].includes(op.kind)){
   const node=op.node;if(!node?.id?.trim())throw Error('Indica un identificador de nodo.');const existing=next.nodes.find(n=>n.id===node.id);if(op.kind==='newNode'&&next.nodes.some(n=>n.id.toLowerCase()===node.id.toLowerCase()))throw Error('El identificador de nodo ya existe.');if(op.kind==='editNode'&&!existing)throw Error('El nodo no existe.');
   if(next.nodes.some(n=>n.id!==node.id&&Math.hypot(n.x-node.x,n.y-node.y,n.z-node.z)<1e-7))throw Error('Ya existe un nodo en esa posición. Usa ese nodo para conectar las barras.');const value={...(existing||{}),...node,provenance};if(existing)Object.assign(existing,value);else next.nodes.push(value);
  }else if(op.kind==='newBar'){
   const b=op.bar;if(!b?.id?.trim()||next.elements.some(e=>e.id.toLowerCase()===b.id.toLowerCase()))throw Error('El identificador de barra ya existe o está vacío.');if(next.elements.some(e=>e.start===b.start&&e.end===b.end||e.start===b.end&&e.end===b.start))throw Error('Ya hay una barra entre esos nodos.');const e={...b,provenance};next.elements.push(e);if(e.releases){if(Number(next.version)<.4)next.version='0.4';next.loadSetup??=(typeof module!=='undefined'?require('./loading'):root.NexoLoading).defaults();}
  }else if(op.kind==='nodeConnection'){
   const node=next.nodes.find(n=>n.id===op.nodeId);
   if(!node)throw Error('Nodo inexistente.');
   if(node.support!==op.support||op.support==='custom'&&op.restraints&&JSON.stringify([node.restraints,node.springs])!==JSON.stringify([op.restraints,op.springs])){
    node.support=op.support;
    if(op.support==='custom'){node.restraints=op.restraints;node.springs=op.springs;}
    else{delete node.restraints;delete node.springs;}
    node.provenance=provenance;
   }
   const bars=new Map(next.elements.map(e=>[e.id,e])),seen=new Set();
   for(const connection of op.connections||[]){
    const {frame,end,m2,m3}=connection,bar=bars.get(frame);
    if(!bar||!['i','j'].includes(end)||bar[end==='i'?'start':'end']!==node.id||
      typeof m2!=='boolean'||typeof m3!=='boolean'||seen.has(frame))
     throw Error('La conexión no corresponde a una barra de este nodo.');
    seen.add(frame);
    const current=bar.releases?.[end];
    if(!!current?.m2===m2&&!!current?.m3===m3)continue;
    bar.releases??={i:{m2:false,m3:false},j:{m2:false,m3:false}};
    bar.releases[end]={m2,m3};
    bar.provenance=clone(provenance);
    if(Number(next.version)<.4)next.version='0.4';
    next.loadSetup??=(typeof module!=='undefined'?require('./loading'):root.NexoLoading).defaults();
   }
  }else throw Error('Operación geométrica no admitida.');M.assertModel(next);return next;
 }
 /** Inversa de la proyección sobre un plano de trabajo declarado; rechaza vista paralela. */
 function pointOnPlane(project,point,{plane='XY',coordinate=0,step=.1}={}){if(!['XY','XZ','YZ'].includes(plane)||![...point,coordinate,step].every(Number.isFinite)||step<=0)throw Error('Plano o paso de captura no válido.');const keys=plane.toLowerCase().split(''),fixed=['x','y','z'].find(k=>!keys.includes(k)),base={x:0,y:0,z:0,[fixed]:coordinate},a=project(base),b=project({...base,[keys[0]]:1}),c=project({...base,[keys[1]]:1}),u=[b[0]-a[0],b[1]-a[1]],v=[c[0]-a[0],c[1]-a[1]],det=u[0]*v[1]-u[1]*v[0];if(Math.abs(det)<1e-8)throw Error('El plano de trabajo se ve de canto. Cambia la vista o el plano.');const dx=point[0]-a[0],dy=point[1]-a[1],snap=x=>Math.round(x/step)*step;return {...base,[keys[0]]:snap((dx*v[1]-dy*v[0])/det),[keys[1]]:snap((u[0]*dy-u[1]*dx)/det)};}
 const api={prepare,pointOnPlane};if(typeof module!=='undefined')module.exports=api;else root.NexoGeometry=api;
})(typeof window!=='undefined'?window:globalThis);
