/** Subconjunto estático explícito. Rechaza dinámica y propiedades físicas fuera del contrato implementado. */
'use strict';
const crypto=require('node:crypto'),M=require('../../model'),S=require('../../session'),L=require('../../loading'),{createPlan}=require('./plan'),{sectionArea}=require('./section-area');
const {compileInsertions}=require('./placement-plan');
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function createStaticPlan(input){
 if(input?.reviewInputs!==undefined){input={...input};delete input.reviewInputs}
 const m=S.migrate(input);M.assertModel(m);const c=m.loadSetup;if(!c)throw Error('Define cargas antes de preparar el análisis estático.');
 if(m.analysis.etabsImport)throw Error('El modelo importado de ETABS es un borrador con equivalencias pendientes; su reenvío y cálculo están bloqueados.');
 for(const list of [m.nodes,m.elements,m.sections,m.materials,c.patterns,c.cases,c.combinations])if(new Set(list.map(v=>v.id.toLowerCase())).size!==list.length)throw Error('Identificadores que solo difieren en mayúsculas pueden confundirse en el puente.');
 if(!['disabled','from_materials'].includes(c.selfWeight))throw Error('Define explícitamente el peso propio.');
 const auto=c.selfWeight==='from_materials';if(auto&&c.patterns.filter(p=>p.selfWeightMultiplier>0).length!==1)throw Error('Asigna el peso propio a un único patrón.');
 if(c.cases.some(a=>!['linear_static','p_delta_static'].includes(a.type))||c.spectra.length||c.mass.includeSelfMass||c.mass.terms.length)throw Error('No se omitirán casos dinámicos, espectros ni fuentes de masas. Este modo solo admite casos estáticos sin masa configurada.');
 if((!c.loads.length&&!c.windPanels?.length&&!auto)||!c.cases.length||!c.patterns.length||!c.reference.trim())throw Error('Completa patrones, cargas, casos y referencia de configuración.');
 if(m.analysis.diaphragms?.length)throw Error('Los diafragmas no están soportados en este modo.');
 if(Object.keys(m.analysis).some(k=>!['requested','massSource','diaphragms','designSystem'].includes(k)))throw Error('Hay parámetros de análisis adicionales no soportados.');
 if(m.analysis.massSource)throw Error('Existe una fuente de masas heredada que este modo no utiliza.');
 const windPanels=L.compileWindPanels(c,m),loads=[...c.loads,...windPanels.flatMap(panel=>panel.loads)];
 const outputLimit=['0.4','0.5'].includes(c.version)?30:20;
 if(c.cases.length+c.combinations.length>outputLimit||loads.length>2000)throw Error('El modelo excede los límites del análisis experimental.');
 const fields={nodes:['id','x','y','z','support','restraints','springs','provenance'],sections:['id','name','material','shape','depth','width','webThickness','flangeThickness','thickness','radius','lip','bottomWidth','bottomThickness','provenance'],materials:['id','name','type','E','fy','fc','fu','poisson','thermal','source','provenance']};for(const [key,keys] of Object.entries(fields))for(const v of m[key])if(Object.keys(v).some(k=>!keys.includes(k)))throw Error('Propiedades adicionales no soportadas en '+key+'.');
 const allowed=new Set(['id','type','start','end','section','provenance','releases','modifiers','placement']);for(const e of m.elements)if(Object.keys(e).some(k=>!allowed.has(k)))throw Error('Hay propiedades de elementos adicionales que este modo no transfiere.');
 for(const a of c.cases)if(a.type==='linear_static'&&Object.keys(a).some(k=>!['id','type','source','terms'].includes(k)))throw Error('Hay parámetros de caso lineal adicionales no soportados; el estado inicial se fija en cero.');
 if(M.review(m).some(a=>a.severity==='error'))throw Error('Corrige los errores de conectividad antes del análisis.');
 const insertions=compileInsertions(m,c);
 const floorSystem=m.floorSystem?require('../../slabs').compile(m.floorSystem,m):null;
 const solid=floorSystem?.sections.some(s=>s.type==='solid_two_way');
 const custom=new Map(m.nodes.filter(n=>n.support==='custom').map(n=>[n.id,n]));
 if(custom.size&&(floorSystem||insertions.size||c.cases.some(a=>a.type!=='linear_static')))throw Error('Apoyos personalizados: alcance inicial de barras centradas y casos lineales.');
 const geometry=S.clone(m);for(const n of geometry.nodes){if(custom.has(n.id)){n.support='free';delete n.restraints;delete n.springs;}}delete geometry.floorSystem;delete geometry.loadSetup;geometry.version='0.2';for(const e of geometry.elements){delete e.releases;delete e.modifiers;delete e.placement;}const p=createPlan(geometry);for(const n of p.nodes){if(custom.has(n.id)){const original=custom.get(n.id);n.restraint=original.restraints;n.springs=original.springs;}}p.elements.forEach(e=>{const original=m.elements.find(v=>v.id===e.id);if(original.releases)e.releases=S.clone(original.releases);if(original.modifiers)e.modifiers=S.clone(original.modifiers);if(insertions.has(e.id))e.insertion=insertions.get(e.id)});p.sourceHash=crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex');
 const totals=L.review(c,m).totals,nodes=new Map(m.nodes.map(n=>[n.id,n]));const moments=Object.fromEntries(c.patterns.map(p=>[p.id,[0,0,0]]));
 for(const l of loads){let position,value=l.value;if(l.type==='nodal'){const n=nodes.get(l.target);position=[n.x,n.y,n.z]}else{const e=m.elements.find(e=>e.id===l.target),a=nodes.get(e.start),b=nodes.get(e.end);position=[(a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2];value*=M.length(e,nodes)}const force=[0,0,0];force['XYZ'.indexOf(l.direction)]=value;const moment=cross(position,force);moment.forEach((v,i)=>moments[l.pattern][i]+=v)}
 if(floorSystem){const swPattern=c.patterns.find(v=>v.selfWeightMultiplier>0);for(const panel of floorSystem.panels){const s=floorSystem.sections.find(s=>s.id===panel.section),loads=[...panel.loads,{pattern:swPattern.id,value:-s.weightPerArea*swPattern.selfWeightMultiplier}];for(const l of loads){const force=l.value*panel.area;if(l===loads[loads.length-1])totals[l.pattern].Z+=force;moments[l.pattern][0]+=panel.centroid[1]*force;moments[l.pattern][1]-=panel.centroid[0]*force;}}}
 const selfWeight=[];if(auto){const pattern=c.patterns.find(p=>p.selfWeightMultiplier>0);for(const e of m.elements){const section=m.sections.find(s=>s.id===e.section),density=c.densities.find(d=>d.id===section.material);if(!density)throw Error('Falta peso específico de '+section.material);const a=nodes.get(e.start),b=nodes.get(e.end),area=sectionArea(section),weight=area*M.length(e,nodes)*density.gamma*pattern.selfWeightMultiplier,position=[(a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2];if(!Number.isFinite(weight))throw Error('Peso propio fuera de rango');totals[pattern.id].Z-=weight;const moment=cross(position,[0,0,-weight]);moment.forEach((v,i)=>moments[pattern.id][i]+=v);selfWeight.push({element:e.id,section:section.id,area,weight,pattern:pattern.id,position})}}
 p.materials.forEach(mat=>{mat.weight=auto?(c.densities.find(d=>d.id===mat.id)?.gamma||0):0});p.sections.forEach(section=>section.expectedArea=sectionArea(section));
 const groups=new Map();for(const l of loads){const key=JSON.stringify([l.type,l.target,l.pattern,l.type==='uniform'?l.direction:'']);if(!groups.has(key))groups.set(key,{type:l.type,target:l.target,pattern:l.pattern,direction:l.direction,value:0,vector:[0,0,0,0,0,0]});const g=groups.get(key);if(l.type==='nodal')g.vector['XYZ'.indexOf(l.direction)]+=l.value;else g.value+=l.value}
 for(const g of groups.values())if(!Number.isFinite(g.value)||!g.vector.every(Number.isFinite))throw Error('La agregación de cargas excede el rango numérico.');
 p.format='nexo-etabs-static-plan';p.version=custom.size?'0.10':floorSystem?.meshSize!==undefined?'0.11':solid?'0.9':insertions.size?'0.8':floorSystem?'0.7':'0.6';if(floorSystem)p.floorSystem=floorSystem;p.static={patterns:c.patterns,loads:[...groups.values()].filter(g=>g.type==='uniform'?g.value!==0:g.vector.some(value=>value!==0)),cases:c.cases.map(a=>({...a,expectedForce:['X','Y','Z'].map(d=>a.terms.reduce((s,t)=>s+totals[t.pattern][d]*t.factor,0)),expectedMoment:[0,1,2].map(i=>a.terms.reduce((s,t)=>s+moments[t.pattern][i]*t.factor,0))})),combinations:c.combinations,selfWeight,driftChecks:c.driftChecks||[]};
 if(windPanels.length)p.static.windPanels=windPanels;
 p.static.outputRequests=[...p.static.cases.map(c=>({...c,analysisType:c.type,kind:'case'})),...c.combinations.map(b=>({...b,kind:'combination',expectedForce:[0,1,2].map(i=>b.terms.reduce((s,t)=>s+p.static.cases.find(c=>c.id===t.case).expectedForce[i]*t.factor,0)),expectedMoment:[0,1,2].map(i=>b.terms.reduce((s,t)=>s+p.static.cases.find(c=>c.id===t.case).expectedMoment[i]*t.factor,0))}))];
 if(p.static.outputRequests.some(c=>[...c.expectedForce,...c.expectedMoment].some(v=>!Number.isFinite(v))))throw Error('El cálculo de fuerzas/momentos esperados excede el rango numérico.');
 p.warnings=['ANÁLISIS ESTÁTICO EXPERIMENTAL DE EJEMPLOS; no diseño ni comprobación NEC.',auto?'Peso propio automático incluido una sola vez; sin análisis dinámico.':'Peso propio excluido explícitamente; sin análisis dinámico.','Se conservan los supuestos elásticos y de radios del conector geométrico. Fy y Fu se transfieren en pareja. Si falta Fu, las resistencias predeterminadas en ETABS no representan el acero del proyecto.','Liberaciones M2/M3 explícitas; desplazamientos longitudinales de extremo y zonas rígidas se fijan en cero. Sin resortes parciales. Modificadores de rigidez por barra con fuente; sección, masa y peso con factores uno. El tipo brace no genera liberaciones por sí solo.'];
 if(c.cases.some(a=>a.type==='p_delta_static'))p.warnings.push('P-Delta elástico desde estado sin esfuerzos, cargas proporcionales completas y estado final. Incluye cargas uniformes globales y peso propio. Control de momentos con esfuerzos axiales medios y conectividad de elementos de análisis; no es una referencia independiente del motor. No superponer sus casos. Convergencia no demuestra estabilidad ni capacidad; sin grandes desplazamientos ni plasticidad.');
 if(custom.size)p.warnings.push('Apoyos personalizados: restricciones y resortes independientes en grados globales.');
 if(insertions.size)p.warnings.push('Enrase experimental: se verifica el punto cardinal y el desplazamiento global antes del análisis y tras reabrir el EDB.');
 if(solid)p.warnings.push('Losas macizas bidireccionales: ShellThin elástico sin fisuración de losa, malla nativa de ETABS y diafragmas rígidos declarados. Se informan extremos de flexión por paño y desplazamiento UZ global.');
 if(floorSystem?.sections.some(s=>s.type==='solid_one_way'))p.warnings.push('Maciza unidireccional: membrana SolidSlab de ETABS, reparto vertical según local 1 sin flexión de placa.');
 if(floorSystem?.sections.some(s=>s.type==='filled_deck'))p.warnings.push('Losas steel deck con hormigón: membrana y transferencia unidireccional según local 1. Diafragmas declarados; no calcula flexión/armado de losa ni sección compuesta de vigas. Pesos geométricos y parámetros ilustrativos requieren ficha técnica.');
 const cfg=require('./building-spectrum').prepareBuildingSpectrum(m,totals,floorSystem);
 if(cfg){
  if(cfg.review){
   cfg.review.levels=p.stories.levels.map(l=>{
    const d=floorSystem.diaphragms.find(d=>d.z===l.elevation);
    if(!d)throw Error('Falta diafragma rígido en '+l.name);
    const nodes=m.nodes.filter(n=>d.nodes.includes(n.id));
    return {story:l.name,height:l.height,span:['x','y'].map(k=>Math.max(...nodes.map(n=>n[k]))-Math.min(...nodes.map(n=>n[k])))};
   });
  }
  if(m.project.site.seismic.analysis.autoRegularity)
   cfg.auto=require('./building-regularity').geometry(m,cfg);
  if(m.project.site.seismic.analysis.floorMechanics)
   p.floorMechanics=require('./floor-mechanics').prepare(m,p,cfg);
  p.buildingSpectrum=cfg;
  p.warnings[0]='ENSAYO ESTÁTICO Y ESPECTRAL NEC · casos centrados sin torsión accidental. '+(cfg.baseShear?'Ajuste de cortante al '+100*cfg.baseShear.minimumRatio+' % del estático.':'Sin ajuste de cortante.');
  if(cfg.review)p.warnings[0]='Revisión NEC · ±5 % de excentricidad, P-Δ con D + L, ajuste basal y método 2. Verifica las hipótesis antes de interpretar las derivas.';
  if(cfg.auto)p.warnings[0]='Clasificación NEC automática · pórticos y diafragmas rígidos. Se revisarán ΦP y ΦE, períodos y cortantes con secciones fijas. Verifica las capacidades laterales.';
  p.warnings[1]='Masa por cargas '+cfg.weight.map(w=>w.factor+' × '+w.pattern).join(' + ')+'. W = '+cfg.weightKN.toFixed(3)+' kN. '+cfg.modes+' modos solicitados. Escala = '+cfg.scale.toFixed(5)+' m/s².';
 }
 if(m.rcBeams)p.rcBeams=require('./rc-beams').compile(m);
 return p;
}
module.exports={createStaticPlan,cross};
