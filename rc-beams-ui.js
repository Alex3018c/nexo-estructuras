'use strict';
(()=>{
 const dlg=$('#rcDialog'),form=$('#rcForm'),out=$('#rcResult'),status=$('#rcStatus');
 const add=(parent,tag,text)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;parent.append(el);return el};
 const trial=$('#rcFlex'),fields=form.elements;
 function exposure(){
  const custom=fields.exposure.value==='manual';
  $('#rcMinimum').hidden=fields.manualMin.disabled=!custom;
  if(custom&&!fields.manualMin.value)fields.manualMin.value=fields.cover.value;
 }
 fields.exposure.onchange=()=>{
  exposure();
  if(fields.manualMin.disabled)fields.cover.value={interior:40,weather:50,ground:75}[fields.exposure.value];
 };
 async function options(){
  const f=new FormData(trial),value=k=>f.get(k)===''?undefined:Number(f.get(k));
  const side=k=>({count:value(k+'Count'),diameter:value(k+'Diameter'),moment:value(k+'Moment'),minArea:value(k+'MinArea'),maxArea:value(k+'MaxArea'),minPct:value(k+'MinPct'),maxPct:value(k+'MaxPct')});
  const file=f.get('contrast');
  const shear=Object.fromEntries(['vu','tu','end','middle','span','vug'].map(k=>[k,value(k)]));
  const columns={cover:value('colCover'),tie:value('colTie'),dia:value('colDia'),count:value('colCount'),k:value('colK'),spacing:value('colSpacing'),short:f.has('colShort')};
  const native=f.get('columnContrast');
  return {resize:{step:value('resizeStep'),limit:value('resizeLimit')},slab:{width:value('slabWidth'),top:value('slabTop'),bottom:value('slabBottom'),center:value('slabCenter'),deck:Object.fromEntries('width top center area depth fy expected bond transfer'.split(' ').map(k=>[k,value('deck'+k)]))},seismic:{r:value('seismicR'),mu:value('seismicMu')},columns,columnContrast:native.name?JSON.parse(await native.text()):undefined,shear,detail:{shiftI:value('shiftI'),shiftJ:value('shiftJ'),stock:value('stock'),hinges:f.get('hinges').trim().split(/\s+/).filter(Boolean).map(Number)},contrast:file.name?JSON.parse(await file.text()):undefined,beam:f.get('beam'),aggregate:value('aggregate'),sizes:f.get('sizes').trim().split(/\s+/).map(Number),top:side('top'),bottom:side('bottom')};
 }
 let epoch=0,trialProject;
 function reset(msg=''){epoch++;status.textContent=msg;out.replaceChildren()}
 function inputs(){return Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,k==='exposure'?v:Number(v)]))}
 function geometry(cfg){
  if(cfg.exposure==='manual')add(out,'p','Mínimo manual '+cfg.min+' mm. Justifica exposición y durabilidad antes de adoptar.');
  for(const s of cfg.sections)add(out,'p',s.id+' · '+s.material+' · f′c '+s.fc+' MPa · E '+s.E+' MPa · '+s.w+' × '+s.h+' mm · centros sup./inf. '+s.ct+' / '+s.cb+' mm · d+/d− '+s.dPositive+' / '+s.dNegative+' mm');
 }
 function renderDetail(box,d,fmt){
  add(box,'h4','Despiece y armado 3D · propuesta para revisión');
  if(!d?.available){add(box,'p',d?.reason||'Sin detalle');return}
  add(box,'p','Luz '+fmt(d.span)+' mm · barras de '+d.stock+' m · '+d.stations.length+' estribos Ø'+d.tie+' · amarres laterales por estribo '+d.crossLevels.length+' · cierre alternado 135° · cola '+d.tieTail+' mm · corte estimado '+fmt(d.tieCut)+' mm.');
  add(box,'p','Con el armado detallado · d '+fmt(d.shear.d)+' mm · requerido '+fmt(d.shear.required)+' mm²/m · interacción '+fmt(d.shear.interaction)+' · '+(d.shear.withinLimits?'paso y resistencia transversal dentro de límites':'revisar paso y resistencia'));
  const controls=add(box,'div');controls.className='editor-actions';
  const canvas=add(box,'canvas');canvas.width=1400;canvas.height=510;
  canvas.style.cssText='width:100%;display:block;background:#102130;touch-action:none;cursor:grab';
  canvas.setAttribute('aria-label','Jaula de armado. Arrastra para girar la vista.');
  let yaw=.33,pitch=.38,showTies=true;
  const {w,h,span,cover,tie}=d;
  const colors=['#ffbf67','#5bd6ff','#e9a0ff','#e9a0ff'];
  const left=Math.max(...d.lines.map(l=>l.left.reach)),right=Math.max(...d.lines.map(l=>l.right.reach));
  function draw(){
   const ctx=canvas.getContext('2d'),paths=[];
   const ca=Math.cos(yaw),sa=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
   function path(points,color,width){
    const pts=points.map(([x,y,z])=>{
     x-=(span+right-left)/2;z-=h/2;
     const a=x*sa+y*ca;
     return [x*ca-y*sa,a*sp-z*cp,a*cp+z*sp];
    });
    for(let i=1;i<pts.length;i++)paths.push({a:pts[i-1],b:pts[i],color,width});
   }
   for(const x of [0,span])path([[x,-w/2,0],[x,w/2,0],[x,w/2,h],[x,-w/2,h],[x,-w/2,0]],'#a0aec0',3);
   if(showTies){
    const a=w/2-cover-tie/2,b=cover+tie/2;
    d.stations.forEach((x,i)=>{
     const sign=i%2?1:-1,tail=d.tieTail/Math.SQRT2;
     path([[x,-sign*a,b],[x,sign*a,b],[x,sign*a,h-b],[x,-sign*a,h-b],[x,-sign*a,b]],'#55c8ab',tie);
     path([[x,sign*a,h-b],[x,sign*(a-tail),h-b-tail]],'#8aeacc',tie);
     for(const z of d.crossLevels)path([[x,-a,z],[x,a,z]],'#8aeacc',tie);
    });
   }
   d.lines.forEach((l,i)=>{
    const groups=(l.groups||[]).flatMap(g=>Array(g.count).fill(g));
    l.positions.forEach(([y,z],k)=>{
     function end(a,origin,sign){
      if(a.type!=='gancho')return [[origin+sign*a.reach,y,z]];
      const r=l.dev.radius,dir=z>h/2?-1:1;
      const arc=Array.from({length:13},(_,j)=>{
       const angle=j*Math.PI/24;
       return [origin+sign*(a.reach-r+r*Math.sin(angle)),y,z+dir*r*(1-Math.cos(angle))];
      });
      return [...arc,[origin+sign*a.reach,y,z+dir*(r+l.dev.tail)]];
     }
     path([...end(l.left,0,-1).reverse(),...end(l.right,span,1)],l.groups?colors[i]:'#ff6666',l.dia);
     const g=groups[k];
     if(g?.start!=null)path([[g.start,y,z],[g.end,y,z]],'#ff5580',2*l.dia);
    });
   });
   let mx=1,my=1;
   for(const p of paths)for(const q of [p.a,p.b]){mx=Math.max(mx,Math.abs(q[0]));my=Math.max(my,Math.abs(q[1]))}
   const scale=Math.min(665/mx,230/my);
   ctx.clearRect(0,0,1400,510);ctx.lineCap='round';
   paths.sort((a,b)=>a.a[2]+a.b[2]-b.a[2]-b.b[2]);
   for(const {a,b,color,width} of paths){
    ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=Math.max(1.3,width*scale);
    ctx.moveTo(700+a[0]*scale,255+a[1]*scale);ctx.lineTo(700+b[0]*scale,255+b[1]*scale);ctx.stroke();
   }
  }
  for(const [label,y,p] of [['Isométrica',.65,.6],['Alzado',0,0],['Sección',Math.PI/2,0],['Estribos',null,null]]){
   const button=add(controls,'button',label);button.type='button';
   button.onclick=()=>{if(y==null)showTies=!showTies;else{yaw=y;pitch=p}draw()};
  }
  canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId)){yaw+=e.movementX*.01;pitch+=e.movementY*.01;draw()}};
  draw();
  add(box,'p','Naranja superior · azul inferior · violeta lateral · verde estribos · rosa traslape · rojo sin corte viable. Cierres de estribos esquemáticos.');
  for(const l of d.lines){
   const end=a=>a.type+' '+fmt(a.reach)+' mm'+(a.ok===false?' insuficiente':'');
   add(box,'p',l.face+' · '+l.n+'Ø'+l.dia+' · inicio '+end(l.left)+' · fin '+end(l.right)+' · desarrollo recto '+l.dev.ld+' mm · mínimo con gancho '+l.dev.hook+' mm · cola 90° '+l.dev.tail+' mm');
   for(const g of l.groups||[])add(box,'p',g.count+' × '+g.pieces.map(fmt).join(' + ')+' mm'+(g.start==null?' · continua':' · traslape desde '+g.start+' hasta '+g.end+' mm desde cara inicial'));
  }
  const list=add(box,'details');add(list,'summary','Posiciones de estribos desde la cara inicial (mm)');
  add(list,'p',d.stations.map(fmt).join(' · '));
  add(box,'p','Confirmar núcleo confinado, recubrimiento de columna, cruces y rótulas antes de fabricar. '+d.notes.join(' '));
 }
 function columnView(box,c,o){
  const canvas=add(box,'canvas');canvas.width=1200;canvas.height=460;
  canvas.style.cssText='width:100%;background:#102130;touch-action:none;cursor:grab';
  canvas.setAttribute('aria-label','Armadura de columna en vista longitudinal, sección y curvas P–M');
  const {s,g,ties}=c,{w,h,length}=s;
  let angle=.45;
  function draw(){
   const ctx=canvas.getContext('2d');
   ctx.clearRect(0,0,1200,460);
   function line(x,y,u,v,color,width=2){
    ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
   }
   function label(x,y,t){ctx.fillStyle='#f1f6fa';ctx.font='17px sans-serif';ctx.fillText(t,x,y)}
   label(26,30,'Armadura · arrastra para girar');label(510,30,'Sección');label(850,30,'φP – φM  ·  kN y kN·m');
   const a=h/2-o.cover-o.tie/2,b=w/2-o.cover-o.tie/2;
   const scale=Math.min(350/length,320/Math.hypot(w,h)),zoom=280/Math.max(w,h);
   const cage=(x,y,z)=>[190+(x*Math.cos(angle)-y*Math.sin(angle))*scale,230+(.22*(x*Math.sin(angle)+y*Math.cos(angle))+length/2-z)*scale];
   const section=(x,y)=>[550+x*zoom,220-y*zoom];
   function hoop(project,k){
    const segment=(x,y,u,v)=>line(...project(x,y),...project(u,v),'#55c8ab',Math.max(1.5,k*o.tie));
    segment(-a,-b,a,-b);segment(a,-b,a,b);segment(a,b,-a,b);segment(-a,b,-a,-b);
    for(const x of [...new Set(g.bars.map(p=>p[0]))].sort((a,b)=>a-b).slice(1,-1))segment(x,-b,x,b);
    for(const y of [...new Set(g.bars.map(p=>p[1]))].sort((a,b)=>a-b).slice(1,-1))segment(-a,y,a,y);
   }
   ctx.strokeStyle='#aabfc9';ctx.lineWidth=2;ctx.strokeRect(550-h*zoom/2,220-w*zoom/2,h*zoom,w*zoom);
   for(const z of ties.stations)hoop((x,y)=>cage(x,y,z),scale);
   hoop(section,zoom);
   for(const [x,y] of g.bars){
    line(...cage(x,y,0),...cage(x,y,length),'#ffbf67',Math.max(2,scale*g.dia));
    ctx.fillStyle='#ffbf67';ctx.beginPath();ctx.arc(...section(x,y),zoom*g.dia/2,0,Math.PI*2);ctx.fill();
   }
   label(445,406,g.n+'Ø'+g.dia+' · '+h+' × '+w+' mm');
   const max=Math.max(...c.interaction.flat().map(p=>Math.hypot(p.m2,p.m3)*p.phi),1);
   const py=p=>365-(p+c.tension)*300/(c.cap+c.tension);
   line(790,py(0),1150,py(0),'#718994');line(790,60,790,375,'#718994');
   c.interaction.forEach((curve,i)=>{
    let last;
    for(const p of curve){
     const pt=[790+350*p.phi*Math.hypot(p.m2,p.m3)/max,py(Math.min(c.cap,p.p*p.phi))];
     if(last)line(...last,...pt,['#ffbf67','#5bd6ff','#e9a0ff'][i],2.5);
     last=pt;
    }
   });
   label(800,404,'Eje neutro · normales 0°, 45° y 90°');
  }
  canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId)){angle+=e.movementX*.012;draw()}};
  draw();
 }
 function showColumns(result,fmt){
  if(!result.columns?.length)return;
  const o=result.inputs.columns,root=add(out,'details');
  add(root,'summary',result.columns.length+' columnas · '+result.joints.length+' nudos · revisión preliminar');
  const seismic=result.seismic;
  add(root,'p','Confinamiento en toda la altura. Confirmar luz libre, continuidad de barras y combinaciones.');
  if(!seismic?.active)add(root,'p',seismic?.reason||'Sin revisión sísmica de pórticos.');
  else {
   root.open=true;
   add(root,'strong',seismic.stable?'NEC · capacidad y P–Δ · revisión parcial':'BLOQUEADO · Qi supera 0,30. Armado sin amplificación global. Revisar estabilidad.');
   add(root,'p',(seismic.r?'DBF · R '+fmt(seismic.r):'DBD')+' · μ '+fmt(seismic.mu)+' · '+seismic.assumptions);
   for(const t of seismic.stories)add(root,'p',t.axis+' · cota '+fmt(t.z)+' m · P '+fmt(t.gravity)+' kN · V '+fmt(t.shear)+' kN · Δ '+fmt(t.drift*1000)+' mm · Qi '+t.qi.toFixed(4)+' · f P–Δ '+(t.amplification?.toFixed(3)??'inestable')+' · ωf '+t.omega.toFixed(3));
   const pending=result.beams.filter(b=>!b.detail.shear?.probable).map(b=>b.id);
   if(pending.length)add(root,'p','Sin comprobación de doble rótula por liberación, losa o datos insuficientes · '+pending.join(', '));
   if(seismic.nodes?.some(n=>n.hingePending||n.slabPending||n.curvaturePending))add(root,'p','Valores provisionales de φ°, SCP y cortante. Consulta en cada viga las franjas y los aportes pendientes.');
   if(!seismic.nodes?.length)add(root,'p','Sin sobrerresistencia de nudos evaluable.');
   const nodes=add(root,'details');
   add(nodes,'summary','Sobrerresistencia por nudo y sentido · verificar curvatura y aporte de losa');
   add(nodes,'p','Mreq procede del caso lateral elástico por eje y sentido. Los momentos de las combinaciones completas se conservan para resistencia. El informe incluye cada cara y combinación.');
   for(const n of seismic.nodes||[])if(n.reason)add(root,'p','Pendiente · '+n.node+' '+n.axis+' · '+n.reason);
   for(const n of seismic.nodes||[])add(nodes,'p',n.node+' · plano '+n.plane.key+' · E'+n.axis+' · '+(n.directions||[]).map(d=>(d.sign>0?'+':'−')+' φ° '+(d.phi?.toFixed(2)??'—')+' · '+d.combo+' · M° / Mreq '+fmt(d.probable)+' / '+fmt(d.required)+' kN·m').join(' | ')+' '+(n.reason||''));
  }
  for(const c of result.columns){
   const box=add(root,'details'),p=c.critical;
   add(box,'summary',c.id+' · '+(c.available?c.g.n+'Ø'+c.g.dia+' · P–M2–M3 '+fmt(p.ratio)+(c.valid?'':' · revisar'):'pendiente'));
   if(!c.available){add(box,'p',c.reason);continue}
   for(const d of c.capacity||[]){
    const t=d.control;
    const scp=d.oblique?Math.max(0,...c.checks.flatMap(x=>(x.oblique||[]).filter(q=>q.plane.key===d.plane.key&&d.states?.some(t=>t.combo===x.combo)).map(q=>q.value))):Math.max(0,...c.checks.filter(x=>x.scp?.m===d.m).map(x=>x.scp.value));
    if(d.partial)add(box,'p',d.axis+' · Demanda provisional. Revisar mecanismo, continuidad y aporte de losa en los extremos.');
    add(box,'p',d.axis+' · plano '+d.plane.key+' · '+(t?t.combo+' · φ° del cortante '+fmt(t.phi)+' · SCP máx. '+fmt(scp)+' kN·m · VE / VE base '+fmt(t.ve)+' / '+fmt(t.vBase)+' kN · cortante amplificado '+fmt(t.shear)+' kN · mecanismo '+fmt(t.cap)+' kN · capacidad adoptada '+fmt(t.required)+' kN':d.reason));
   }
   columnView(box,c,o);
   const t=c.ties;
   add(box,'p',p.combo+' a '+fmt(p.station)+' m · '+p.case+' · compresión '+fmt(-p.force[0])+' kN · M2 / M3 de combinación '+fmt(p.force[4])+' / '+fmt(p.force[5])+' kN·m · KL/r '+fmt(c.slender)+(c.secondOrder?' · sensibilidad P–δ local incluida':''));
   add(box,'p','As '+fmt(c.g.as)+' mm² · ρ '+fmt(c.g.rho*100)+' % · Lo ≥ '+fmt(t.lo)+' mm · hx '+fmt(c.g.hx)+' mm · '+t.stations.length+' estribos Ø'+o.tie+' · paso '+fmt(t.pitch)+' mm (límite '+fmt(t.max)+') · '+t.x.legs+' / '+t.y.legs+' ramas · ganchos alternados. '+(t.ok?'':'Revisar confinamiento o cortante.'));
   add(box,'p','Ash necesaria / provista (mm²) · eje 2 '+fmt(t.x.required)+' / '+fmt(t.x.ash)+' · eje 3 '+fmt(t.y.required)+' / '+fmt(t.y.ash)+' · V2 y V3 máximos '+fmt(t.x.vu)+' y '+fmt(t.y.vu)+' kN.');
   add(box,'p','Estribo cerrado 135° · cola '+fmt(t.tail)+' mm · corte estimado '+fmt(t.hoopLength)+' mm · '+t.crossPerLevel+' amarres por nivel · '+t.totalCross+' en el tramo. Barras longitudinales continuas, sin traslapes en el confinamiento especial.');
   if(c.highAxial||c.torsionPending)add(box,'p','Pendiente '+(c.highAxial?'confinamiento por axial elevado ':'')+(c.torsionPending?'torsión de columna':''));
   const scroll=add(box,'div');scroll.className='table-scroll';
   const table=add(scroll,'table'),head=add(add(table,'thead'),'tr'),body=add(table,'tbody');
   for(const k of ['Combinación','x (m)','−P (kN)','M2 (kN·m)','M3 (kN·m)','Sección','Nexo gobernante','ETABS','Δ sección','Δ gobernante'])add(head,'th',k);
   for(const r of c.checks){
    const tr=add(body,'tr'),ref=c.contrast?.find(x=>x.combo==='NX_B_'+r.combo&&Math.abs(x.station-r.station)<1e-6);
    for(const x of [r.combo,...[r.station,-r.force[0],r.force[4],r.force[5],r.original,r.ratio,ref?.etabs,ref?.sectionDelta,ref?.delta].map(fmt)])add(tr,'td',x);
   }
  }
  const list=add(root,'details');add(list,'summary','Nudos · jerarquía de resistencia y cortante');
  add(list,'p','Índices superiores a 1 requieren revisión. La estimación de cortante utiliza la tracción probable sin descontar el cortante de columna. Confirmar aporte de losa y anclajes.');
  for(const j of result.joints){
   add(list,'h4',j.id+' · '+j.columns.join(' / ')+' · '+j.beams.join(' / '));
   if(j.reason)add(list,'p',j.reason);
   if(j.pending)add(list,'p','Hay elementos con comprobaciones pendientes en el nudo.');
   if(j.hoops)add(list,'p',j.hoops+' niveles de confinamiento en '+fmt(j.depth)+' mm de nudo, incluidos en el tramo. Verificar continuidad con las barras de la columna.');
   for(const d of j.directions){
    const prior=result.initialJoints?.find(x=>x.id===j.id)?.directions.find(x=>x.dir===d.dir);
    if(prior?.ratio>1)add(list,'p','Revisión de armado por jerarquía · índice inicial '+fmt(prior.ratio)+' en '+d.dir);
    add(list,'p',d.dir+' · 1,2 ΣMb / ΣMc = '+fmt(d.ratio)+' · '+d.weak.id+' · Vj / φVn = '+fmt(d.shearRatio)+' · referencia CSI estimada '+fmt(d.referenceShear)+' · '+fmt(d.vj)+' / '+fmt(d.shearCapacity)+' kN · paso '+fmt(j.pitch)+' mm'+(!d.anchorage||d.ratio==null||d.ratio>1||d.shearRatio>1?' · revisar':''));
   }
  }
 }
 function curvePlot(parent,nominal,probable){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 440 172');svg.style.maxWidth='480px';svg.style.width='100%';
  svg.setAttribute('role','img');svg.setAttribute('aria-label','Momento nominal y probable frente a curvatura');
  const el=(tag,attrs,text)=>{
   const e=document.createElementNS(svg.namespaceURI,tag);
   for(const [key,value] of Object.entries(attrs))e.setAttribute(key,value);
   if(text)e.textContent=text;
   svg.append(e);
  };
  const data=[nominal,probable],x=Math.max(...data.flatMap(s=>s.points.map(t=>t.k))),y=Math.max(...data.map(s=>s.peak.m));
  const label=(x,y,t,color='currentColor')=>el('text',{x,y,fill:color,'font-size':11},t);
  for(let i=0;i<=4;i++){
   const v=132-i*27;
   el('line',{x1:50,x2:420,y1:v,y2:v,stroke:'currentColor',opacity:.2});
   label(3,v+4,(y*i/4).toFixed(1));label(40+90*i,149,(x*i/4).toFixed(3));
  }
  label(5,12,'kN·m');label(192,168,'κ (1/m)');
  data.forEach((s,i)=>{
   const stroke=i?'#cd6414':'#1678b5';
   label(125+i*122,12,i?'Probable':'Nominal',stroke);
   el('polyline',{stroke,'stroke-width':2,fill:'none',points:'50,132 '+s.points.map(t=>(50+360*t.k/x)+','+(132-108*t.m/y)).join(' ')});
  });
  parent.append(svg);
 }
 function show(result){
  geometry(result.settings);
  const download=add(out,'button','Guardar informe JSON');
  download.onclick=()=>{
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));
   a.download='vigas-'+result.sourceHash.slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  add(out,'p','Ejes locales de inicio a fin. P, V2, V3 en kN. T, M2, M3 en kN·m. Los extremos representan cortes muestreados.');
  const fmt=x=>Number.isFinite(x)?Number(x.toFixed(4)):"—";
  add(out,'p','Predimensionamiento M3, V2 y torsión · una capa continua por cara. Para los estribos se toma Vc = 0. Verifica las caras, rótulas interiores, arriostramiento, armado perimetral, flexión secundaria, anclaje y detallado sísmico. Confirma los diámetros elegidos y actualiza los centros en ETABS.');
  const resize=result.resize;
  if(resize?.changes?.length){
   const box=add(out,'fieldset'),snapshot=JSON.stringify(model);
   add(box,'legend','Redimensionamiento por familia · siguiente análisis');
   for(const c of resize.changes)add(box,'p',c.id+' · '+fmt(c.oldWidth*1000)+' × '+fmt(c.oldDepth*1000)+' → '+fmt(c.width*1000)+' × '+fmt(c.depth*1000)+' mm · '+c.columns.length+' columnas · controlan '+c.failed.join(', ')+(c.controls?.length?' · revisar nudos '+c.controls.map(j=>j.node+' '+j.axis).join(', '):''));
   add(box,'p','La propuesta modifica toda la familia y deja obsoletos los esfuerzos actuales. Actualiza peso sísmico y cargas, repite la estática en ETABS y vuelve a dimensionar.');
   const button=add(box,'button','Aplicar secciones y retirar resultados');
   button.type='button';
   button.onclick=()=>{
    if(JSON.stringify(model)!==snapshot)return reset('El modelo cambió. Repite la revisión.');
    if(applyChange('Redimensionar columnas de hormigón',m=>{
     for(const c of resize.changes){
      const s=m.sections.find(x=>x.id===c.id);
      s.width=c.width;s.depth=c.depth;
      s.name='Columna '+fmt(c.width*1000)+' × '+fmt(c.depth*1000)+' mm · '+s.id;
     }
    }))reset('Secciones aplicadas. Revisa masas y acciones sísmicas y repite la estática de ETABS.');
   };
  }
  for(const p of resize?.pending||[])add(out,'p',p.id+' · '+p.reason);
  showColumns(result,fmt);
  const designation=p=>p?p.n+'Ø'+p.dia:'sin solución';
  for(const b of result.beams){
   const box=add(out,'details');add(box,'summary',b.id+' · '+b.start+' → '+b.end+' · '+b.section+' · '+fmt(b.length)+' m');
   const mc=b.detail.curvature;
   for(const [i,e] of (b.detail.hingeCheck?.ends??[]).entries())add(box,'p','Rótula '+(i?'J':'I')+' a '+fmt(e.shift)+' m · '+(e.ok?'controles locales satisfechos':'sin verificar')+' · confinamiento '+(e.confined?'sí':'no')+' · despiece sin traslapes en zona protegida '+(e.lapsClear?'sí':'no')+' · reserva en cara (−/+) '+(e.reserve?.map(x=>fmt(x)).join(' / ')??'pendiente')+' kN·m');
   const comp=mc?.composite;
   if(comp)add(box,'p',comp.panel+' · deck '+(comp.parallel?'paralelo':'transversal')+' · chapa '+fmt(comp.sheet)+' / '+fmt(comp.bond)+' kN · interfaz '+fmt(comp.deck)+' / '+fmt(comp.transfer)+' kN');
   if(mc){
    const panel=add(box,'details');
    add(panel,'summary','Momento–curvatura · flexión pura · '+mc.flanges.length+' franjas de losa');
    for(const s of mc.flanges)add(panel,'p',s.panel+' · '+s.width+' × '+fmt(s.t)+' mm · As sup./inf. '+fmt(s.width*s.top/1000)+' / '+fmt(s.width*s.bottom/1000)+' mm²');
    for(const warning of mc.notes)add(panel,'p',warning);
    mc.faces.forEach(({nominal,probable},i)=>{
     add(panel,'p',(i?'Positiva':'Negativa')+' · Mn / M° '+fmt(nominal.peak.m)+' / '+fmt(probable.peak.m)+' kN·m · curvatura en M° '+fmt(probable.peak.k)+' m⁻¹');
     curvePlot(panel,nominal,probable);
     const table=add(panel,'table'),head=add(table,'tr');
     for(const text of ['εc','κ (1/m)','M° (kN·m)','c (mm)'])add(head,'th',text);
     for(const p of probable.points){const row=add(table,'tr');for(const v of [p.strain,p.k,p.m,p.c])add(row,'td',fmt(v))}
    });
   }
   const {automatic,manual,reference,combined,rho,effects,warnings}=b.flexure;
   box.firstChild.textContent+=' · sup. '+designation(automatic.top.selection)+' · inf. '+designation(automatic.bottom.selection)+(manual?' · con ensayo manual':'')+(warnings.length||effects.torsion>1e-6||effects.minor>1e-6?' · revisar':'');
   add(box,'p','ρ mín. '+fmt(100*rho.min)+' % · máx. '+fmt(100*rho.max)+' % · |T| '+fmt(effects.torsion)+' · |M2| '+fmt(effects.minor)+' kN·m. '+warnings.join(' '));
   if(reference)add(box,'p','Contraste externo ACI 318-14 · As sup./inf. '+fmt(reference.top.area)+' / '+fmt(reference.bottom.area)+' mm² · '+(combined.feasible?'selección conjunta '+designation(combined.top.selection)+' / '+designation(combined.bottom.selection):'sin pareja compatible'));
   for(const [title,solution] of [['Automático',automatic],['Con área de ETABS',combined],['Propuesta manual',manual]]){
    if(!solution)continue;
    add(box,'h4',title+(solution.feasible?' · cabe en una capa':' · sin pareja válida. Revisa cuantías, separación y relación de capacidades.'));
    for(const [label,f] of [['Superior −',solution.top],['Inferior +',solution.bottom]]){
     const p=f.selection;
     add(box,'p',label+' · ETABS |M| '+fmt(f.native)+' · ensayo '+fmt(f.mu)+' kN·m · '+designation(p)+(p?
      ' · d '+fmt(p.d)+' mm · As por momento '+(p.need==null?'fuera de rango':fmt(p.need))+' · mín. '+fmt(p.asMin)+' · máx. '+fmt(p.asMax)+' · provista '+fmt(p.area)+' mm² · ρ '+fmt(p.pct)+' % · φMn '+fmt(p.capacity)+' kN·m '+p.issues.join(' · '):''));
    }
   }
   for(const [label,v] of [['Cortante · '+(combined?'armado conjunto':'automático'),b.shear.automatic],['Cortante · propuesta manual',b.shear.manual]]){
    if(!v)continue;
    add(box,'h4',label+' · '+(!v.available?'pendiente':v.withinSpacingAndStrength?'dentro de límites de paso y V2–T':'revisar paso o resistencia'));
    if(!v.available){add(box,'p',v.reason);continue}
    const zone=z=>z.spacing?fmt(z.spacing)+' mm (máx. '+fmt(z.limit)+') · '+fmt(z.provided)+' mm²/m · φVn sin torsión '+fmt(z.capacity)+' kN'+(z.ok?'':' · revisar'):'sin paso viable';
    add(box,'p','|V2| '+fmt(v.analysis)+' kN · '+v.source.combination+' a '+fmt(v.source.station)+' m · '+(v.probable?'por capacidad '+fmt(v.probable.vu)+' kN':'capacidad pendiente')+' · gobierna '+fmt(v.demand)+' kN · (Av + 2At)/s requerido '+fmt(v.required)+' mm²/m');
    add(box,'p','2 ramas Ø'+v.tie+' · primer estribo a '+v.first+' mm de la cara · hasta '+v.zoneLength+' mm en cada extremo · '+zone(v.end)+(v.middle?' · Centro '+zone(v.middle):''));
    const t=v.torsion,loc=p=>p.combination+(p.station==null?'':' a '+fmt(p.station)+' m '+(p.element||''));
    const g=t.interaction;
    add(box,'p','Interacción V2–T · '+fmt(g.ratio)+' / 1 · '+loc(g)+' · |V2| '+fmt(g.v2)+' kN · |T| '+fmt(g.tu)+' kN·m · φTth en ese corte '+fmt(g.limit)+' kN·m');
    if(t.active)add(box,'p','At/s por rama '+fmt(t.transverse.at)+' mm²/m · '+loc(t.transverse)+' · paso por torsión ≤ '+fmt(t.maxSpacing)+' mm · Al de Nexo '+fmt(t.longitudinal.al)+' mm² · '+loc(t.longitudinal));
    else add(box,'p','Sin demanda de acero por torsión en los cortes de Nexo.');
    if(t.alRequired)add(box,'p','Al adicional con contraste si existe '+fmt(t.alRequired)+' mm² · por cara superior e inferior '+fmt(t.perHorizontal)+' mm² · por lateral '+fmt(t.perVertical)+' mm².');
    if(v.comparison)add(box,'p','ETABS total máximo '+fmt(v.comparison.total)+' mm²/m · '+v.comparison.differences+' diferencias'+(v.comparison.complete?'':' · parcial')+' · Av/s máximo '+fmt(v.comparison.av)+' mm²/m · '+v.comparison.combination+' a '+fmt(v.comparison.station)+' m · máximo de referencia con Vc '+fmt(v.gravityReference)+' mm²/m');
    if(v.comparison){
     const detail=add(box,'details');
     add(detail,'summary','Comparar por estación · áreas transversales en mm²/m');
     const region=add(detail,'div');region.className='table-scroll';
     const table=add(region,'table'),head=add(add(table,'thead'),'tr'),body=add(table,'tbody');
     for(const caption of ['x (m)','Combinación V2','Subelemento','|V2| (kN)','|T| (kN·m)','Av/s ref.','Av/s ETABS','Δ Av/s','Total ref.','Total ETABS','Comb. At','At/s ref.','At/s ETABS','Comb. Al','Al ref. (mm²)','Al ETABS (mm²)'])add(head,'th',caption).scope='col';
     for(const p of v.comparison.points){
      const tr=add(body,'tr');
      for(const value of [fmt(p.station)+(p.repeated?' *':''),p.combo,p.element,fmt(p.v2),fmt(p.tu),fmt(p.reference),fmt(p.av),fmt(p.delta),fmt(p.total),fmt(p.avReq),p.ttCombo,fmt(p.at),fmt(p.tt),p.tlCombo,fmt(p.al),fmt(p.tl)])add(tr,'td',value);
     }
    }
    if(v.notes.length)add(box,'p',v.notes.join(' '));
   }
   renderDetail(box,b.detail,fmt);
   for(const [purpose,r] of Object.entries(b.extremes)){
    const point=c=>fmt(c.force[5])+' ('+c.combination+' a '+fmt(c.station)+' m)';
    add(box,'p',(purpose==='strength'?'Resistencia':'Servicio')+' · M3 mínimo '+point(r.M3.min)+' · máximo '+point(r.M3.max));
   }
   const scroll=add(box,'div');scroll.className='table-scroll';scroll.tabIndex=0;
   const table=add(scroll,'table'),head=add(add(table,'thead'),'tr'),body=add(table,'tbody');
   for(const h of ['Uso','Combinación','Elemento','x (m)',...result.labels])add(head,'th',h).scope='col';
   for(const c of b.cuts){
    const tr=add(body,'tr');
    for(const v of [c.purpose==='strength'?'Resistencia':'Servicio',c.combination,c.element,fmt(c.station),...c.force.map(fmt)])add(tr,'td',v);
   }
  }
 }
 $('#openRcBeams').onclick=()=>{
  if(trialProject!==JSON.stringify(model))trial.reset();
  trialProject=JSON.stringify(model);
  form.reset();for(const [k,v] of Object.entries(model.rcBeams||{}))if(form.elements.namedItem(k))form.elements.namedItem(k).value=v;
  exposure();
  const select=trial.elements.beam,previous=select.value;
  select.length=1;
  for(const e of model.elements.filter(e=>e.type==='beam'&&model.materials.find(m=>m.id===model.sections.find(s=>s.id===e.section)?.material)?.type==='concrete'))select.add(new Option(e.id,e.id));
  select.value=previous;
  if(select.selectedIndex===-1)trial.reset();
  globalThis.projectInputs?.fill('flexure');
  const saved=session.inputs?.flexure;
  if(saved?.beam&&select.value!==saved.beam){
   trial.reset();
   reset('La viga de la propuesta guardada ya no existe. Revisa el alcance.');
   dlg.showModal();return;
  }
  trial.querySelector('details').open=!!saved&&Object.keys(saved).some(k=>/^(col|seismic|resize|slab)/.test(k)&&saved[k]);
  trial.querySelectorAll('details')[1].open=!!saved&&Object.keys(saved).some(k=>/^(top|bottom|vu|tu|stock|shift|hinges|end|middle|span)/.test(k)&&saved[k]!=='');
  reset(model.rcBeams?'Configuración guardada.':'Revisa los supuestos y aplica antes de analizar.');dlg.showModal();
 };
 $('#rcClose').onclick=()=>dlg.close();dlg.onclose=()=>reset();
 form.oninput=()=>reset('Aplica los cambios para actualizar la revisión.');
 $('#rcRemove').onclick=()=>{if(model.rcBeams&&applyChange('Desactivar vigas de hormigón',m=>{delete m.rcBeams}))reset('Configuración retirada.')};
 async function run(read){
  reset('Comprobando entradas…');const ticket=epoch,snapshot=JSON.stringify(model),m=JSON.parse(snapshot),v=inputs();
  try{
   if(read&&(!m.rcBeams||Object.keys(v).some(k=>m.rcBeams[k]!==v[k])))throw Error('Aplica los datos antes de leer resultados.');
   if(!read)m.rcBeams=v;
   const data=await requestEtabs('/api/project/rc-beams'+(read?'':'/preview'),{model:m,options:read?await options():undefined});
   if(ticket!==epoch)return;
   if(snapshot!==JSON.stringify(model))throw Error('El proyecto cambió. Repite la consulta.');
   if(read){trialProject=snapshot;show(data);status.textContent=data.beams.length+' vigas · '+data.columns.length+' columnas · ETABS '+data.version+' · '+data.combinations.length+' combinaciones';return}
   const changed=!model.rcBeams||Object.keys(v).some(k=>model.rcBeams[k]!==v[k]);
   if(changed&&!applyChange('Parámetros de vigas',draft=>{draft.rcBeams=v}))throw Error('No se pudo guardar.');
   geometry(data);status.textContent=data.bars.length+' vigas · '+(changed?'Ejecuta la estática en ETABS.':'Sin cambios.');
  }catch(e){if(ticket===epoch)status.textContent=e.message}
 }
 form.onsubmit=e=>{e.preventDefault();run(false)};
 trial.oninput=trial.onreset=()=>reset('Vuelve a dimensionar con estas opciones.');
 trial.onsubmit=e=>{e.preventDefault();if(form.reportValidity())run(true)};
})();
