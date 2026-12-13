/** Disposición de la sección respecto a la línea de nudos. Preparación geométrica;
 * la transferencia excéntrica requiere validación específica del adaptador ETABS.
 */
(function(root){
 'use strict';
 const points={top_left:[1,-1],top:[1,0],top_right:[1,1],left:[0,-1],center:[0,0],right:[0,1],bottom_left:[-1,-1],bottom:[-1,0],bottom_right:[-1,1]};
 function validate(p){const keys=['version','point','angle','offsetI','offsetJ','source'];if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).length!==keys.length||Object.keys(p).some(k=>!keys.includes(k))||p.version!=='0.1'||!points[p.point]||!Number.isFinite(p.angle)||Math.abs(p.angle)>360||!['offsetI','offsetJ'].every(k=>Array.isArray(p[k])&&p[k].length===2&&p[k].every(v=>Number.isFinite(v)&&Math.abs(v)<=10))||typeof p.source!=='string'||!p.source.trim())throw Error('Disposición no válida: punto de enrase, giro, desplazamientos locales y fuente obligatorios.');return p;}
 function centered(p){return p.point==='center'&&p.angle===0&&[...p.offsetI,...p.offsetJ].every(v=>v===0);}
 const nativeCardinals=['bottom_left','bottom','bottom_right','left','center','right','top_left','top','top_right','center'];
 function validateNativeAssignments(rows,elements){
  if(!Array.isArray(rows)||rows.length!==elements.length)throw Error('Asignaciones de barra ETABS incompletas.');
  const ids=new Set(elements.map(e=>e.id)),bool=v=>typeof v==='boolean';
  const distance=v=>Number.isFinite(v)&&v>=0&&v<=1e6;
  const vector=v=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e6);
  for(const row of rows){
   const {id,autoSection,endOffsets:e,insertion:p,torsion:t}=row||{};
   if(!ids.delete(id)||typeof autoSection!=='string'||autoSection.length>160||/[\r\n"\x00-\x1f]/.test(autoSection)||
      !e||!bool(e.automatic)||!distance(e.i)||!distance(e.j)||!Number.isFinite(e.rigidZone)||e.rigidZone<0||e.rigidZone>1||
      !p||!Number.isInteger(p.cardinal)||!nativeCardinals[p.cardinal-1]||!bool(p.mirror)||!bool(p.stiffTransform)||
      !['Local','Global'].includes(p.system)||![p.offsetI,p.offsetJ].every(vector)||!t||!bool(t.i)||!bool(t.j)){
    throw Error('Asignaciones de barra ETABS inválidas en '+id+'.');
   }
  }
 }
 function effectivePlacement(model,e){
  const native=model.analysis?.etabsImport?.frameAssignments?.find(row=>row.id===e.id)?.insertion;
  if(!native)return e.placement;
  const point=nativeCardinals[native.cardinal-1];
  const section=model.sections.find(s=>s.id===e.section);
  if(e.type!=='beam'||!['I','RHS','RECT'].includes(section?.shape)||native.mirror||
    ![...native.offsetI,...native.offsetJ].every(value=>value===0))return e.placement;
  if(point==='center')return null;
  return {version:'0.1',point,angle:0,offsetI:[0,0],offsetJ:[0,0],source:'Inserción ETABS'};
 }
 function axes(a,b,angle){const d=[b.x-a.x,b.y-a.y,b.z-a.z],L=Math.hypot(...d),one=d.map(v=>v/L),base=Math.abs(one[2])>1-1e-10?[1,0,0]:[0,0,1].map((v,i)=>v-one[2]*one[i]),norm=Math.hypot(...base),two=base.map(v=>v/norm),three=[one[1]*two[2]-one[2]*two[1],one[2]*two[0]-one[0]*two[2],one[0]*two[1]-one[1]*two[0]],r=angle*Math.PI/180;return [two.map((v,i)=>v*Math.cos(r)+three[i]*Math.sin(r)),three.map((v,i)=>v*Math.cos(r)-two[i]*Math.sin(r))];}
 function centerline(model,e){const a=model.nodes.find(n=>n.id===e.start),b=model.nodes.find(n=>n.id===e.end),placement=effectivePlacement(model,e);if(!placement)return {i:a,j:b};const p=validate(placement),s=model.sections.find(s=>s.id===e.section),[v2,v3]=axes(a,b,p.angle),anchor=points[p.point],at=(node,offset)=>Object.fromEntries(['x','y','z'].map((k,i)=>[k,node[k]+v2[i]*(offset[0]-anchor[0]*s.depth/2)+v3[i]*(offset[1]-anchor[1]*s.width/2)]));return {i:at(a,p.offsetI),j:at(b,p.offsetJ)};}
 function mark(svg,section,p){if(!p)return svg;const anchor=points[p.point];if(!anchor)return svg;const scale=Math.min(220/section.width,210/section.depth),x=160+anchor[1]*section.width/2*scale,y=140-anchor[0]*section.depth/2*scale;return svg.replace('</svg>',`<g stroke="#d64d78" stroke-width="2"><path d="M${x-7} ${y}H${x+7}M${x} ${y-7}V${y+7}"/></g><circle cx="${x}" cy="${y}" r="3" fill="#d64d78"/></svg>`);}
 const api={points,validate,validateNativeAssignments,effectivePlacement,centered,centerline,mark};if(typeof module!=='undefined')module.exports=api;else root.NexoPlacement=api;
})(typeof window!=='undefined'?window:globalThis);
