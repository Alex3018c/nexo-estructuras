/** Selección y lectura de resultados del visor. Coordenadas de pantalla en CSS px.
 * No calcula esfuerzos ni interpola una deformada interior a partir de extremos.
 */
(function(root){
 'use strict';
 const components={P:{label:'Axial P',index:0,unit:'kN'},V2:{label:'Cortante V2',index:1,unit:'kN'},V3:{label:'Cortante V3',index:2,unit:'kN'},T:{label:'Torsión T',index:3,unit:'kN·m'},M2:{label:'Momento M2',index:4,unit:'kN·m'},M3:{label:'Momento M3',index:5,unit:'kN·m'}};
 const finiteVector=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
 const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const format=v=>!Number.isFinite(v)?'—':Math.abs(v)<1e-10?'0':Math.abs(v)<.001||Math.abs(v)>=1e6?v.toExponential(3):v.toLocaleString('es-EC',{maximumFractionDigits:4});
 function distance(point,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((point[0]-a[0])*dx+(point[1]-a[1])*dy)/(dx*dx+dy*dy||1)));return Math.hypot(point[0]-a[0]-t*dx,point[1]-a[1]-t*dy)}
 function inside(point,polygon){let hit=false;for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){const a=polygon[i],b=polygon[j];if((a[1]>point[1])!==(b[1]>point[1])&&point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit}return hit}
 function pick(point,segments,panels=[],tolerance=10){
  if(!finiteVector(point,2))return null;let best=null,nearest=tolerance;
  // En la capa de cimentaciones, la huella del apoyo prima sobre las barras proyectadas.
  for(let i=panels.length-1;i>=0;i--)if(panels[i].foundation&&inside(point,panels[i].points))return panels[i].id;
  // En un empate se escoge el último trazado, que es el visible sobre los demás.
  for(const s of segments){const d=distance(point,s.a,s.b);if(d<=nearest){nearest=d;best=s.id}}
  if(best)return best;for(let i=panels.length-1;i>=0;i--)if(inside(point,panels[i].points))return panels[i].id;return null;
 }
 function outputs(bundle,hash){
  if(bundle?.status!=='passed'||bundle.sourceHash!==hash||bundle.analysis?.status!=='passed'||bundle.analysis.units!=='kN_m_C')throw Error('No hay resultados aprobados vinculados a este modelo y sus unidades.');
  const rows=[...(bundle.analysis.cases||[]).map(o=>({...o,kind:'case'})),...(bundle.analysis.combinations||[]).map(o=>({...o,kind:'combination'}))];
  if(!rows.length||rows.some(o=>typeof o.case!=='string'||o.status!=='finished'))throw Error('Los casos no tienen resultados terminados.');
  if(rows.some(o=>o.analysisType!==undefined&&!['linear_static','p_delta_static'].includes(o.analysisType)))throw Error('Este visor solo admite resultados estáticos lineales o P-Delta elásticos.');
  const keys=rows.map(o=>o.kind+':'+o.case);if(new Set(keys).size!==keys.length)throw Error('Hay casos o combinaciones ambiguos.');return rows;
 }
 function displacements(model,output){
  if(!Array.isArray(output?.displacements))throw Error('Faltan desplazamientos nodales.');const map=new Map(),ids=new Set(model.nodes.map(n=>n.id));
  for(const row of output.displacements){if(!ids.has(row.node)||map.has(row.node)||!finiteVector(row.u,3)||!finiteVector(row.rotation,3))throw Error('Desplazamiento nodal incompleto o ambiguo.');map.set(row.node,row)}
  if(map.size!==model.nodes.length)throw Error('Faltan desplazamientos de algunos nodos.');return map;
 }
 function frame(model,output,elementId){
  const e=model.elements.find(e=>e.id===elementId);if(!e)throw Error('Los resultados por estación están disponibles solo para barras.');
  const a=model.nodes.find(n=>n.id===e.start),b=model.nodes.find(n=>n.id===e.end),length=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z),u=displacements(model,output);
  if(!Array.isArray(output.frameForces))throw Error('Faltan esfuerzos por estación.');
  const stations=output.frameForces.filter(s=>s.frame===elementId).map((s,i)=>({...s,order:i})).sort((a,b)=>a.station-b.station||a.order-b.order);
  if(stations.length<2||stations.some(s=>!Number.isFinite(s.station)||s.station< -1e-7||s.station>length+1e-7||!finiteVector(s.force,6)||!Number.isFinite(s.localAxesAngle)))throw Error('Esfuerzos por estación incompletos o fuera de la barra.');
  if(Math.abs(stations[0].station)>1e-7||Math.abs(stations.at(-1).station-length)>1e-7)throw Error('Faltan estaciones en los extremos de la barra.');
  if(stations.some(s=>Math.abs(s.localAxesAngle-stations[0].localAxesAngle)>1e-8))throw Error('Los ejes locales de la barra no son coherentes entre estaciones.');
  return {element:e,length,stations,i:u.get(e.start),j:u.get(e.end)};
 }
 function series(result,component){const c=components[component];if(!c)throw Error('Componente no compatible.');const points=result.stations.map(s=>({x:s.station,y:s.force[c.index],element:s.element}));return {...c,points,min:Math.min(...points.map(p=>p.y)),max:Math.max(...points.map(p=>p.y))}}
 function deformed(model,output,scale){if(!Number.isFinite(scale)||scale<1||scale>1e6)throw Error('Escala de deformada entre 1 y 1000000.');const u=displacements(model,output);return model.nodes.map(n=>({id:n.id,x:n.x+u.get(n.id).u[0]*scale,y:n.y+u.get(n.id).u[1]*scale,z:n.z+u.get(n.id).u[2]*scale}))}
 function autoScale(model,output){const u=displacements(model,output),max=Math.max(...[...u.values()].map(n=>Math.hypot(...n.u))),span=Math.max(1,...['x','y','z'].map(k=>Math.max(...model.nodes.map(n=>n[k]))-Math.min(...model.nodes.map(n=>n[k]))));return max>1e-14?Math.max(1,Math.min(1e6,Math.round(.08*span/max))):1}
 function dofSeries(result,key,curve){
  const names={UX:['Desplazamiento UX',0],UY:['Desplazamiento UY',1],UZ:['Desplazamiento UZ',2],UMAG:['Magnitud |u|',-1],RX:['Giro RX',0],RY:['Giro RY',1],RZ:['Giro RZ',2],RMAG:['Magnitud |R|',-1]},definition=names[key];if(!definition)throw Error('Componente de desplazamiento o giro inválida.');
  const rotation=key.startsWith('R'),source=rotation?'rotation':'u',values=!rotation&&curve?curve.points.map(p=>({x:p.station,vector:p.u})):[{x:0,vector:result.i[source]},{x:result.length,vector:result.j[source]}];
  const points=values.map(p=>({x:p.x,y:(definition[1]<0?Math.hypot(...p.vector):p.vector[definition[1]])*1000}));return {label:definition[0],unit:rotation?'mrad':'mm',points,min:Math.min(...points.map(p=>p.y)),max:Math.max(...points.map(p=>p.y)),scope:!rotation&&curve?'reconstructed_curve':'end_nodes_only'};
 }
 function scalarField(points,key='UMAG'){
  const index={UX:0,UY:1,UZ:2};if(key!=='UMAG'&&index[key]===undefined)throw Error('Mapa de desplazamiento inválido.');if(!points.length||points.some(p=>!finiteVector(p.u,3)))throw Error('Faltan valores para el mapa.');
  const value=p=>(key==='UMAG'?Math.hypot(...p.u):p.u[index[key]])*1000;
  let min=Infinity,max=-Infinity;
  for(const point of points){const v=value(point);min=Math.min(min,v);max=Math.max(max,v);}
  const extent=Math.max(Math.abs(min),Math.abs(max)),domain=key==='UMAG'?[0,max]:[-extent,extent],stops=key==='UMAG'?[[37,109,204],[34,162,177],[238,185,78],[203,85,68]]:[[37,109,204],[237,242,249],[203,85,68]];
  function color(v){if(!Number.isFinite(v))throw Error('Valor de mapa no finito.');if(extent<1e-12)return 'rgb(151,166,187)';const t=Math.max(0,Math.min(1,(v-domain[0])/(domain[1]-domain[0])))*(stops.length-1),i=Math.min(stops.length-2,Math.floor(t)),f=t-i;return 'rgb('+stops[i].map((n,k)=>Math.round(n+(stops[i+1][k]-n)*f)).join(',')+')'}
  return {key,unit:'mm',min,max,domain,value,color,gradient:key==='UMAG'?'linear-gradient(90deg,#256dcc,#22a2b1,#eeb94e,#cb5544)':'linear-gradient(90deg,#256dcc,#edf2f9,#cb5544)'};
 }
 function chart(series,length,{orientation='beam',style='area',reverse=false,heading=true}={}){
  if(!Number.isFinite(length)||length<=0||!['beam','column'].includes(orientation)||!['area','bars','line'].includes(style))throw Error('Presentación de diagrama inválida.');
  if(!Array.isArray(series.points)||!series.points.length||series.points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x< -1e-7||p.x>length+1e-7))throw Error('Muestras de diagrama inválidas.');
  const vertical=orientation==='column',w=vertical?380:760,h=vertical?520:290,left=vertical?64:70,right=28,top=heading?40:24,bottom=vertical?58:52,extent=Math.max(1e-10,...series.points.map(p=>Math.abs(p.y))),width=w-left-right,height=h-top-bottom;
  const amplitude=v=>vertical?left+width/2+v/extent*width*.42:top+height/2-v/extent*height*.43,station=s=>vertical?top+(reverse?s/length:1-s/length)*height:left+s/length*width;
  const point=p=>vertical?[amplitude(p.y),station(p.x)]:[station(p.x),amplitude(p.y)],base=s=>vertical?[amplitude(0),station(s)]:[station(s),amplitude(0)],color=v=>v<0?'#c56d3e':v>0?'#256dcc':'#8291a5';
  const line=(a,b,stroke,attrs='')=>`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${stroke}" ${attrs}/>`;
  let svg=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${escape(series.label)} por estación desde I hasta J, ${escape(series.unit)} · ${vertical?'columna vertical':'viga horizontal'} · ${style==='bars'?'barras':style==='area'?'área':'línea'}" xmlns="http://www.w3.org/2000/svg"><rect width="${w}" height="${h}" rx="4" fill="#fff"/><g font-family="Segoe UI, sans-serif" font-size="${vertical?14:11}" fill="#67778c">`;
  for(let i=0;i<=4;i++){const s=length*i/4,a=vertical?[left,station(s)]:[station(s),top],b=vertical?[w-right,station(s)]:[station(s),h-bottom];svg+=line(a,b,'#e8edf4');svg+=vertical?`<text x="${left-10}" y="${station(s)+4}" text-anchor="end">${escape(format(s))}</text>`:`<text x="${station(s)}" y="${h-bottom+21}" text-anchor="middle">${escape(format(s))}</text>`;}
  for(const f of [-1,0,1]){const v=f*extent,a=vertical?[amplitude(v),top]:[left,amplitude(v)],b=vertical?[amplitude(v),h-bottom]:[w-right,amplitude(v)];svg+=line(a,b,f===0?'#91a0b3':'#f0f3f8',f===0?'stroke-width="1.4"':'stroke-dasharray="3 4"');svg+=vertical?`<text x="${amplitude(v)}" y="${h-31}" text-anchor="middle">${escape(format(v))}</text>`:`<text x="${left-9}" y="${amplitude(v)+4}" text-anchor="end">${escape(format(v))}</text>`;}
  if(style==='bars')for(const p of series.points)svg+=line(base(p.x),point(p),color(p.y),'stroke-width="4"');
  else for(let i=1;i<series.points.length;i++){
   const a=series.points[i-1],b=series.points[i],parts=[];
   if(a.y*b.y<0){const t=-a.y/(b.y-a.y),zero={x:a.x+t*(b.x-a.x),y:0};parts.push([a,zero],[zero,b])}else parts.push([a,b]);
   for(const [p,q]of parts){const stroke=color((p.y+q.y)/2);if(style==='area')svg+=`<polygon points="${[base(p.x),point(p),point(q),base(q.x)].map(v=>v.join(',')).join(' ')}" fill="${stroke}" fill-opacity=".15"/>`;svg+=line(point(p),point(q),stroke,'stroke-width="2.2" stroke-linecap="round"');}
  }
  for(const p of series.points){const xy=point(p);svg+=`<circle cx="${xy[0]}" cy="${xy[1]}" r="3" fill="${color(p.y)}" stroke="#fff" stroke-width="1"><title>s=${escape(format(p.x))} m; ${escape(series.label)}=${escape(format(p.y))} ${escape(series.unit)}</title></circle>`;}
  if(heading)svg+=`<text x="${left}" y="21" fill="#354961" font-weight="600">${escape(series.label)} · ${escape(series.unit)}</text>`;
  if(vertical){svg+=`<text x="${w-right}" y="${top-10}" text-anchor="end">${reverse?'I':'J'}</text><text x="${w-right}" y="${h-bottom-8}" text-anchor="end">${reverse?'J':'I'}</text><text transform="translate(16 ${top+height/2}) rotate(-90)" text-anchor="middle">Estación desde I (m)</text><text x="${left+width/2}" y="${h-9}" text-anchor="middle">${escape(series.unit)} · escala propia</text>`;}
  else svg+=`<text x="${left}" y="${h-11}">I · 0 m</text><text x="${w-right}" y="${h-11}" text-anchor="end">J · ${escape(format(length))} m</text><text x="${w/2}" y="${h-11}" text-anchor="middle">Estación desde I (m)</text>`;
  return svg+'</g></svg>';
 }
 function comparison(result,component,options={}){
  const pair=['V2','M3'].includes(component)?['V2','M3']:['V3','M2'].includes(component)?['V3','M2']:null;
  if(!pair)return null;const cards=pair.map(key=>{const s=series(result,key);return `<section class="diagram-card"><div class="diagram-card-heading"><strong>${escape(s.label)}</strong><span>${escape(s.unit)}</span></div>${chart(s,result.length,{...options,heading:false})}<div class="diagram-card-range"><span>Mín. <b>${escape(format(s.min))}</b></span><span>Máx. <b>${escape(format(s.max))}</b></span></div></section>`});
  return `<div class="diagram-comparison ${options.orientation==='column'?'vertical':'horizontal'}"><div class="comparison-heading"><span>PLANO LOCAL ${pair[0]==='V2'?'1–2':'1–3'}</span><span class="sign-key"><i>+</i> Positivo <b>−</b> Negativo</span><span>Escalas independientes · ${escape(pair[0])} / ${escape(pair[1])}</span></div><div class="diagram-pair">${cards.join('')}</div></div>`;
 }
 const api={components,format,escape,distance,inside,pick,outputs,displacements,frame,series,deformed,autoScale,chart,comparison,dofSeries,scalarField};if(typeof module!=='undefined')module.exports=api;else root.NexoViewerResults=api;
})(typeof window!=='undefined'?window:globalThis);
