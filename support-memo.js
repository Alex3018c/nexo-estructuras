'use strict';
const NexoMemo=(()=>{
 const esc=x=>String(x??'—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const n=(x,d=4)=>Number.isFinite(x)?Number(x.toFixed(d)).toLocaleString('es-EC',{maximumFractionDigits:d,useGrouping:false}):'—';
 const fmt=x=>typeof x==='number'?n(x):x;
 const dims=xs=>xs.map(x=>n(x)).join(' × ');
 const names={plateStrip:'Flexión de placa',anchorCCD:'Anclaje al hormigón',anchorGeometry:'Geometría de anclajes',
  weld:'Soldadura',bearing:'Contacto',anchorSteel:'Acero de pernos',anchorJ3:'Rosca J3',pryingBoltLine:'Palanca',
  stiffener:'Rigidizador',anchorConcrete:'Hormigón'};
 const axes=['N','Vy','Vz','Mx','My','Mz'];
 const globalAxes=['Fx','Fy','Fz','Mx','My','Mz'];
 const table=(labels,rows)=>'<table><thead><tr>'+labels.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+
  rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(fmt(x))+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
 const h=x=>'<h2>'+esc(x)+'</h2>',p=x=>'<p>'+esc(x)+'</p>',note=x=>'<aside>'+esc(x)+'</aside>';
 const origin=g=>g.source?'Nudo':'Extremo I';
 const style=`
 *{box-sizing:border-box}body{margin:0;background:#e9eff3;color:#193348;font:14px/1.42 "Segoe UI",Arial,sans-serif}
 section{background:white;margin:18px auto;padding:12mm;max-width:210mm;overflow-wrap:anywhere}
 header,footer{display:flex;justify-content:space-between;gap:12px;font-size:.9em;color:#176a70;font-weight:600}
 header{border-top:4px solid #147479;padding-top:9px}footer{border-top:1px solid #adc5ca;padding-top:8px;margin-top:16px}
 h1{font-size:1.85em;line-height:1.18;margin:12px 0 4px}h2{font-size:1.16em;margin:15px 0 4px;break-after:avoid;color:#13595f}
 p{margin:5px 0}aside{border-left:4px solid #d89627;background:#fff5df;padding:8px 11px;margin:9px 0;break-inside:avoid}
 strong{font-size:1.25em;display:block;margin:7px 0}
 table{width:100%;border-collapse:collapse;font-size:.92em;font-variant-numeric:tabular-nums;margin:5px 0 9px}
 th,td{text-align:right;padding:4px 5px;border-bottom:1px solid #d6e1e5}th:first-child,td:first-child{text-align:left}
 th{background:#17445a;color:white;font-weight:600}tr:nth-child(even){background:#eff6f6}tr{break-inside:avoid}
 code{display:block;font:0.9em/1.55 Consolas,monospace}small{color:#536979}
 @page{size:A4;margin:13mm 14mm}
 @media print{body{background:white;font-size:9.4pt;print-color-adjust:exact}section{padding:0;margin:0;break-before:page}section:first-child{break-before:auto}
 section.dense td,section.dense th{padding:1px 4px;line-height:1.2}}
 `;
 function critical(c,s,r){
  const g=c.governing;
  const row=(g.source?c.jointCombinations:c.combinations)?.find(x=>x.combination===g.combination);
  if(!row||!Number.isFinite(g.ratio))return note('Sin desglose reproducible para el control gobernante.');
  const a=row.anchorage,w=row.weldDetail,b=c.anchorage;
  let detail='';
  if(g.check==='plateStrip'&&r?.ribs.length){
   const span=(r.plate.depth-Math.min(s.section.depth,s.section.width)*1000)/2;
   const strip=r.plate.hole*c.prying.netWidthRatio/(1-c.prying.netWidthRatio);
   const t=Math.max(...row.anchors.map(x=>x.totalTension_kN));
   const m=row.pressure_MPa*span**2/2+t*1000*75/strip,cap=.9*r.plate.fy*r.plate.thickness**2/4;
   if(Math.abs(m/cap-g.ratio)>1e-7)throw Error('Franja de placa incompatible.');
   detail=p('Presión máxima '+n(row.pressure_MPa,7)+' MPa · vuelo '+n(span)+' mm · tracción con palanca '+n(t,6)+' kN · ancho neto '+n(strip)+' mm.')+
    p('Demanda por unidad de ancho = presión × vuelo² / 2 + tracción en N × 75 mm / ancho neto. Resistencia = 0,9 × Fy × espesor² / 4. D/C = '+n(m)+' / '+n(cap)+' = '+n(g.ratio,6)+'.');
  }else if(g.check==='weld'&&w){
   detail=p('Rigidizador '+w.rib+' · unión a '+w.line+' · longitud efectiva '+n(w.effective_mm)+' mm. Fuerza '+n(w.force_N)+' N · momento '+n(w.moment_Nmm)+' N·mm.')+
    p('Demanda / resistencia lineal = '+n(w.demand_N_mm)+' / '+n(w.capacity_N_mm)+' N/mm = '+n(w.demand_N_mm/w.capacity_N_mm,6)+'.');
  }else if(g.check==='anchorGeometry'&&b?.mounting&&r){
   const z=b.mounting,rod=z.rod_mm;
   detail=p('Máximo entre separación, borde, holgura y profundidad. La geometría es común a todos los estados.')+
    table(['Control','Requerido mm','Disponible mm','D/C'],[
     ['Separación',b.minSpacing_mm+2*rod,b.spacing_mm],['Borde',b.minEdge_mm,z.edge_mm],
     ['Montaje',rod,z.clearHole_mm+rod],['Profundidad',r.anchors[0].embedment+b.head.thickness_mm+b.head.cover_mm,r.pedestal[2]*1000]
    ].map(v=>[...v,v[1]/v[2]]));
  }
  if(a)detail+=table(['Hormigón','Modo','Pernos','Demanda kN','Capacidad kN','D/C'],[a.tension,a.shear].map((v,i)=>
    [i?'Corte':'Tracción',v.mode,v.anchors.join(', '),v.demand_kN,v.capacity_kN,v.ratio]));
  return detail+table(['Caso crítico · kN y kN·m',...axes],[[g.combination+' · '+origin(g),...axes.map(x=>row.forces_N_Nm?.[x]/1000)]]);
 }
 function sections(f){
  const s=f.support,r=s.r4;
  if(!f.reportSha256||!f.sourceHash||!s.states?.length||f.r4Issue)throw Error(f.r4Issue||'Falta el informe de ETABS.');
  const safe=r?r.safe:f.safe,c=r?r.control:s.plate?.review,g=c?.governing,d=safe?.design,soil=r?safe.soil:f.soil;
  if(r&&(r.member!==s.member||s.base!==r.base||!c||!d||!safe.meshChecked||!r.idea?.effects?.length||
    r.governing.ratio!==g?.ratio||r.governing.check!==g.check||r.governing.combination!==g.combination||r.governing.source!==g.source))
   throw Error('Propuesta R4 incompleta o incompatible.');
  const pages=[],add=(title,html)=>pages.push({title,html}),project=f.project||'Proyecto sin nombre';
  const plate=r?.plate||(s.plate&&{width:s.plate.width_mm,depth:s.plate.depth_mm,thickness:s.plate.thickness_mm,fy:s.plate.plateFy_MPa,weld:s.plate.weld_mm});
  let intro=p(project+' · revisión '+f.revision+' · '+(f.standard?'Familias 2.7 · '+Object.values(s.familyCodes).join(' / '):r?'Propuesta R4 · '+r.previous+' → '+r.family:'Asignación actual'))+
   note(r?'Ensayo preliminar con suelo archivado. Conserva la asignación original. El informe no autoriza la construcción.':'Memoria parcial del proyecto actual. Sin resultados vinculados de IDEA. '+(s.issue||''))+
   p('Nudo '+s.base+' · XYZ '+dims([s.x,s.y,s.z])+' m · '+s.columns.join(', '))+
   p('Perfil '+(s.section?.id||'—')+' · '+(s.material?.name||'material pendiente')+' · Fy '+n(s.material?.fy)+' MPa.');
  if(plate)intro+=p('Placa '+dims([plate.depth,plate.width,plate.thickness])+' mm · Fy '+n(plate.fy)+' MPa · soldadura '+n(plate.weld)+' mm.');
  if(r)intro+=p(r.anchors.length+' pernos Ø'+n(r.anchors[0].diameter)+' mm · embebido '+n(r.anchors[0].embedment)+' mm · '+r.ribs.length+' rigidizadores'+(r.ribs.length?' de '+dims([r.ribs[0].height,r.ribs[0].thickness])+' mm (alto × espesor)':'')+'.');
  if(g){
   intro+=h('Nexo · control gobernante')+'<strong>'+esc((names[g.check]||g.check)+' · '+g.combination+' · '+origin(g)+' · D/C '+n(g.ratio,6))+'</strong>'+
    critical(c,s,r);
   const maxima=new Map();
   for(const row of [...c.combinations,...c.jointCombinations||[],...c.requiredCombinations||[]])
    for(const [key,value] of Object.entries(row.checks||{}))if(Number.isFinite(value)&&(!maxima.has(key)||maxima.get(key).value<value))maxima.set(key,{value,row});
   intro+=h('Envolvente de controles independientes')+table(['Control','Combinación','Origen','D/C','Resultado'],
    [...maxima].map(([key,{row,value}])=>[names[key]||key,row.combination,origin(row),value,value>1?'Incumple':'≤ 1']))+
    p(c.anchorage?.standard||'Referencia de anclaje pendiente.');
  }
  add('Memoria de cálculo por apoyo',intro);
  if(r){
   const idea=r.idea;
   const vectors=idea.effects.map(e=>{
    const id=e.name==='U1'?s.plate.sourceCombination:e.name;
    const state=s.states.filter(x=>x.id===id);
    const v=axes.map(k=>e.forces[k]/1000);
    if(state.length!==1||v.some((x,i)=>!Number.isFinite(x)||!(Math.abs(x-state[0].idea?.[i])<=.000005)))throw Error('Vector IDEA incompatible en '+id);
    return [id,e.name,...v];
   });
   if(new Set(vectors.map(v=>v[0])).size!==vectors.length||
     s.states.some(t=>t.purpose==='strength'&&t.idea?.some(v=>v!==0)&&!vectors.some(v=>v[0]===t.id)))
    throw Error('Cobertura de efectos IDEA incompleta.');
   add('IDEA Connection · '+r.family,p('Archivo calculado y guardado · '+(idea.state==='failed'?'Incumplimiento registrado':'Revisión pendiente'))+
    table(['Comprobación','Efecto','Lectura nativa','Estado'],idea.checks.map(x=>[x.name,x.effect,x.message,x.skipped==='true'?'Omitido':x.status==='true'?'Cumple':'Incumple']))+
    h('Máximos por componente')+table(['Componente','Pieza','Efecto','Uso %'],idea.critical.map((x,i)=>[['Anclajes','Soldaduras','Bloque'][i],x.name,x.effect,x.percent]))+
    note('IDEA utiliza esfuerzos del extremo I. Un máximo del nudo puede incluir otras barras. No se combinan los máximos de efectos distintos.')+
    h('ETABS → IDEA · kN y kN·m')+p('N = P, Vy = −V3, Vz = V2, Mx = T, My = −M3, Mz = M2. Cotejo componente a componente con tolerancia de 0,005 N o N·m.')+
    table(['Combinación','Efecto',...axes],vectors));
  }
  if(safe?.footing){
   const a=safe.footing,b=a.pedestal;
   let geo=p(safe.status+' · '+safe.note)+p('Zapata '+dims([a.side,a.side,a.thickness])+' m · pedestal '+dims([b.width,b.depth,b.height])+' m.')+
    p((soil?.source||'Suelo pendiente')+' · admisible '+n(soil?.allowable)+' kPa · balasto '+n(soil?.modulus)+' kN/m³ · asiento límite '+n(soil?.settlementLimit)+' mm.');
   if(safe.analysis?.length)geo+=h('Servicio · contacto y asiento')+table(['Caso','Mín. kPa','Máx. kPa','Asiento mm','Anterior kPa','Anterior mm'],safe.analysis.map(x=>{
    const prev=r?.reference.analysis.find(y=>y.id===x.id);return [x.id,x.min,x.max,x.settlement,prev?.max,prev?.settlement];
   }));
   if(d){
    const cage=d.cage;
    geo+=h('Resistencia · bandas de un metro')+p('Hormigón f’c '+n(d.fc)+' MPa · acero Fy '+n(d.fy)+' MPa · recubrimiento '+n(d.cover)+' mm.')+
     table(['Control','Caso','Demanda','Capacidad','D/C'],['X','Y'].flatMap(axis=>{
      const t=d[axis];return [['Cortante '+axis+' · kN/m',t.shearCase,t.shear,t.phiV,t.shearRatio],['Flexión '+axis+' · kN·m/m',t.momentCase,t.moment,t.phiM,t.flexRatio]];
     }))+p('Punzonamiento · '+d.punch.id+' · D/C '+n(d.punch.ratio,6)+' · variación de malla '+n(100*d.sensitivity?.punch)+' %.');
    if(d.steelComparison)geo+=h('Armado · área en mm²/m')+table(['Eje','Cara','Barras','SAFE requerido','Colocado','Estado'],d.steelComparison.map(x=>{
     const l=d.detail.layers.find(v=>v.axis===x.axis&&v.face===x.face);
     return [x.axis,x.face==='top'?'Superior':'Inferior',l?l.positions.length+' Ø'+l.diameter:'—',x.required,x.provided,x.ok?'Cubre':'Revisar'];
    }));
    if(cage?.legs?.length)geo+=p('Pedestal · '+cage.legs.length+' Ø'+cage.legs[0].diameter+' mm · estribos Ø'+[...new Set(cage.ties.schedule.map(t=>t.diameter))].join('/')+' mm · paso máx. '+n(cage.ties?.pitch)+' mm · flexocompresión '+(cage.interaction?.worst?.id||'—')+' · D/C '+n(cage.interaction?.worst?.ratio)+'.');
    geo+=(d.warnings||[]).map(note).join('');
   }else geo+=note('Resistencia y armado sin comprobar.');
   add('Cimentación · SAFE '+(safe.version||'pendiente'),geo);
  }
  const vectorRows=(key,states=s.states)=>states.map(x=>[x.id,...(x[key]||Array(6).fill('—'))]);
  add('ETABS · acciones simultáneas',p('Fuerzas en kN y momentos en kN·m. Cada fila conserva una combinación completa.')+
   h('Reacciones del nudo · ejes globales')+table(['Caso',...globalAxes],vectorRows('reaction'))+
   h('Columna · extremo I en ejes locales')+table(['Caso','P','V2','V3','T','M2','M3'],vectorRows('endI')));
  if(r&&!safe.rows?.length)throw Error('Faltan las acciones SAFE.');
  if(safe?.rows?.length){
   const rows=safe.rows.map(x=>{
    if(!x.passed||x.action?.length!==6||x.read?.length!==6||x.read.some((v,i)=>!Number.isFinite(v)||!(Math.abs(v-x.action[i])<=1e-6)))throw Error('Lectura SAFE incompatible.');
    return [x.id,x.weightFactor,...x.read];
   });
   if(rows.length!==s.states.length||s.states.some(t=>rows.filter(x=>x[0]===t.id).length!==1))throw Error('Estados de SAFE incompletos.');
   add('SAFE · transferencia y mallas',p('Acción = −reacción. Con brazo H = altura del pedestal + espesor, Mx pasa a Mx − H·Fy y My a My + H·Fx. Fz descuenta una vez el peso del pedestal multiplicado por el factor indicado.')+
    p('Peso unitario '+n(soil?.gamma)+' kN/m³ · '+rows.length*6+' componentes releídas en kN y kN·m · tolerancia absoluta 10⁻⁶.')+
    table(['Caso','Factor',...globalAxes],rows)+h('Punzonamiento · perímetros alternativos')+
    (safe.meshChecked?p('Mallas comparadas '+(safe.integral?.meshes||[]).map(m=>n(m*1000)).join(' → ')+' mm · límite '+n(safe.integral?.limit*100)+' %.'):note('Sin contraste de mallas.'))+
    (d?.native?.alternatives?.cases?table(['Posición','Caso','Perímetro m','D/C','Estado'],d.native.alternatives.cases.map(x=>[x.mode,x.id,x.perimeter,x.ratio,x.status])):p('Sin perímetros disponibles.')));
  }
  const pending=r?['Comprobar los supuestos del piloto con el estudio de suelo, las fichas de anclaje y las condiciones sísmicas del proyecto.',
   ...r.idea.checks.filter(x=>x.skipped==='true'||x.status!=='true').map(x=>'IDEA · '+x.name+' · '+x.message)]:s.plate?.pending||[];
  add('Alcance y trazabilidad',note('Predimensionamiento sujeto a revisión profesional. El diseño de la columna y la aprobación del detalle quedan fuera de esta memoria.')+
   pending.map(p).join('')+p('SAFE · '+(safe?.status||'Pendiente')+' · '+(safe?.note||'Sin resultados compatibles.'))+
   h('Identificación de resultados')+p('ETABS '+(f.etabsVersion||'sin versión registrada')+' · trabajo '+(f.jobId||'—'))+
   [['Entradas ETABS',f.sourceHash],['Informe estático',f.reportSha256],['Propuesta R4',r?.candidateHash],['Familias 2.7',f.standard?.digest],['IDEA original',r?.original],
    ['IDEA calculado',r?.saved],['SAFE anterior',r?.reference.sha256],['SAFE actual',safe?.sha256]].filter(x=>x[1]).map(([label,v])=>p(label)+'<code>'+esc(v)+'</code>').join('')+
   h('Criterios de lectura')+p('D/C expresa demanda entre capacidad o el índice geométrico indicado. Los porcentajes y mensajes de IDEA conservan su propia definición. El signo — indica un dato ausente.')+
   p('Generada el '+new Date().toISOString()+' · huellas SHA-256.'));
  return pages.map((page,i)=>({...page,dense:i===3||i===4,base:s.base,member:s.member}));
 }
 function generate(f){
  const pages=sections(f),s=f.support,project=f.project||'Proyecto sin nombre';
  return '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Memoria · '+esc(s.base)+' · '+esc(project)+'</title><style>'+style+'</style><body>'+
   pages.map(({title,html},i)=>'<section class="'+(i===3||i===4?'dense':'')+'"><header><span>NEXO / ESTRUCTURAS</span><span>'+esc(s.base)+' · '+esc(s.member||'Sin columna única')+'</span></header><h1>'+esc(title)+'</h1>'+html+
    '<footer><span>'+esc(project)+'</span><span>'+String(i+1).padStart(2,'0')+' / '+pages.length+'</span></footer></section>').join('')+'</body></html>';
 }
 return {generate,sections,style,esc,n,p,h,note,table,names};
})();
if(typeof module!=='undefined')module.exports=NexoMemo;
