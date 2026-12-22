(function(root){
'use strict';

function normalizedOffsets(vectors){
 const peak=vectors.reduce((max,v)=>Math.max(max,Math.hypot(...v)),0);
 return peak?vectors.map(v=>v.map(value=>value/peak)):vectors;
}

function modalFactor(phase,amplitude){
 return Math.sin(phase*Math.PI/180)*amplitude;
}

function createViewer(panel){
 const get=id=>panel.querySelector('#'+id);
 const canvas=get('modalCanvas'),ctx=canvas.getContext('2d'),phase=get('modalPhase'),play=get('modalPlay');
 const selection=get('modalSelection'),summary=get('modalSummary');
 let nodes=[],elements=[],surfaces=[],shapes=[],span=0,shape=null,offsets=[],frame=0,previous=null,running=false,origin=null;
 function stop(){
  running=false;cancelAnimationFrame(frame);frame=0;previous=null;play.textContent='Reproducir';
 }
 function clear(){
  stop();shape=null;origin=null;panel.hidden=true;
 }
 function draw(){
  if(!shape||panel.hidden)return;
  const {width,height}=canvas.getBoundingClientRect();
  if(!width||!height)return;
  const dpr=root.devicePixelRatio||1,w=Math.round(width*dpr),h=Math.round(height*dpr);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
  const basis={xy:([x,y])=>[x,-y],xz:([x,,z])=>[x,-z],yz:([,y,z])=>[y,-z],
   '3d':([x,y,z])=>[.84*x-.54*y,.27*x+.42*y-.87*z]};
  const project=basis[get('modalProjection').value];
  const original=nodes.map(project),delta=offsets.map(project);
  const xs=original.map(p=>p[0]),ys=original.map(p=>p[1]);
  const x=(Math.min(...xs)+Math.max(...xs))/2,y=(Math.min(...ys)+Math.max(...ys))/2;
  const margin=span*.34;
  const scale=Math.min((width-32)/(Math.max(...xs)-Math.min(...xs)+margin),(height-32)/(Math.max(...ys)-Math.min(...ys)+margin));
  const factor=modalFactor(Number(phase.value),span*Number(get('modalAmplitude').value)/100);
  const toPixel=(point,index,move)=>[width/2+(point[0]-x+move*delta[index][0])*scale,height/2+(point[1]-y+move*delta[index][1])*scale];
  function trace(coords,fill,stroke){
   ctx.beginPath();
   for(const face of surfaces){
    ctx.moveTo(...coords[face[0]]);
    for(const i of face.slice(1))ctx.lineTo(...coords[i]);
    ctx.closePath();
   }
   if(fill){ctx.fillStyle=fill;ctx.fill()}
   ctx.strokeStyle=stroke;ctx.stroke();
   ctx.beginPath();
   for(const [a,b] of elements){ctx.moveTo(...coords[a]);ctx.lineTo(...coords[b])}
   ctx.stroke();
  }
  if(get('modalOriginal').checked){ctx.lineWidth=1;trace(original.map((p,i)=>toPixel(p,i,0)),null,'#a9b8c9')}
  ctx.lineWidth=1.35;trace(original.map((p,i)=>toPixel(p,i,factor)),'rgba(53,111,188,.10)','#265f9f');
 }
 function animate(time){
  if(!running||!panel.closest('dialog')?.open||document.hidden){stop();return}
  if(previous!==null)phase.value=String((Number(phase.value)+(time-previous)*.144*Number(get('modalSpeed').value==='manual'?get('modalCustomSpeed').value:get('modalSpeed').value))%360);
  previous=time;draw();frame=requestAnimationFrame(animate);
 }
 function choose(mode){
  const row=shapes.find(candidate=>candidate.mode===Number(mode));if(!row)return;
  selection.value=String(row.mode);shape=row;offsets=normalizedOffsets(row.vectors);
  phase.value=get('modalPhaseValue')?.value||'90';
  const n=(value,maximumFractionDigits)=>value.toLocaleString('es-EC',{maximumFractionDigits});
  summary.textContent='T '+n(row.period,6)+' s · f '+n(1/row.period,4)+' Hz · masa del modo en X '+n(row.ratios[0]*100,3)+' % y en Y '+n(row.ratios[1]*100,3)+' %.';
  draw();
 }
 function show(model,{nodeIds,shapes:result},modes){
  stop();
  const byId=new Map(model.nodes.map(node=>[node.id,node])),index=new Map(nodeIds.map((id,i)=>[id,i]));
  nodes=nodeIds.map(id=>{const {x,y,z}=byId.get(id);return [x,y,z]});
  span=Math.max(...[0,1,2].map(i=>{const values=nodes.map(p=>p[i]);return Math.max(...values)-Math.min(...values)}),.01);
  const native=model.analysis?.etabsImport;
  elements=[...model.elements.map(v=>[v.start,v.end]),...(native?.nullLines||[]).map(v=>v.nodes)].map(edge=>edge.map(id=>index.get(id)));
  surfaces=[...(model.floorSystem?.panels||[]),...(native?.areas||[])].map(v=>v.nodes.map(id=>index.get(id)));
  shapes=result.map((row,i)=>({...modes[i],vectors:row.vectors}));
  selection.replaceChildren(...shapes.map(row=>new Option('Modo '+row.mode,String(row.mode))));
  panel.hidden=false;origin=model;choose(shapes[0].mode);
 }
 selection.onchange=()=>choose(selection.value);
 get('modalProjection').onchange=draw;get('modalAmplitude').oninput=draw;get('modalOriginal').onchange=draw;
 phase.oninput=()=>{stop();draw()};
 play.onclick=()=>{
  if(running){stop();return}
  running=true;play.textContent='Pausar';frame=requestAnimationFrame(animate);
 };
 panel.closest('dialog').addEventListener('close',stop);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
 new ResizeObserver(draw).observe(canvas);
 return {show,choose,clear,get project(){return origin}};
}

const api={createViewer,normalizedOffsets,modalFactor};
if(typeof module!=='undefined')module.exports=api;else root.NexoModalViewer=api;
})(typeof window!=='undefined'?window:globalThis);
