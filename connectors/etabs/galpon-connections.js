'use strict';

const {solveBaseContact}=require('./base-contact');
const {pedestal,anchorCapacities,anchorDemands}=require('./galpon-anchors');
const {jointDetail,restrainedWarping,faceActions,continuityStrength,baseWeldGroup,baseLocalActions}=require('./galpon-details');

const tolerance=1e-5;
const details=Object.freeze({weldSize:6,weldLength:300,electrode:490,plateSide:450,plateThickness:25,plateFy:250,concreteFc:25,
 anchorPitch:355,anchorDiameter:19.05,anchorTensileArea:215.5,anchorFu:517,anchorE:200000,anchorStretchLength:300,bearingE:25000,bearingDepth:500});
const validVector=(value,size)=>value?.length===size&&value.every(Number.isFinite);
const maxBy=(rows,value)=>rows.reduce((a,b)=>value(b)>value(a)?b:a);
const endKey=({node,member,end})=>`${node}/${member}/${end}`;

function expectedConnections(plan,version){
 const nodes=new Map(plan.nodes.map(n=>[n.id,n]));
 const columns=plan.elements.filter(e=>e.type==='column');
 const columnNodes=new Set(columns.flatMap(e=>[e.start,e.end]));
 const ends=new Map();
 for(const beam of plan.elements.filter(e=>e.type==='beam'&&e.section==='IV')){
  const a=nodes.get(beam.start),b=nodes.get(beam.end);
  for(const [node,end,station] of [[a.id,'i',0],[b.id,'j',Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)]]){
   if(columnNodes.has(node)){
    const item={node,member:beam.id,end,station,section:beam.section};
    ends.set(endKey(item),item);
   }
  }
 }
 const supports=new Map();
 for(const node of plan.nodes.filter(n=>n.restraint.every(Boolean))){
  const atNode=columns.filter(e=>e.start===node.id||e.end===node.id);
  if(atNode.length!==1)throw Error('Cada placa base del piloto requiere una columna identificada.');
  supports.set(node.id,{...node,section:atNode[0].section});
 }
 if(!ends.size||!supports.size)throw Error('No se encontraron uniones y bases para revisar.');
 const panels=new Map();
 if(version>=2){
  for(const node of new Set([...ends.values()].map(end=>end.node))){
   const column=columns.filter(bar=>bar.end===node);
   if(column.length!==1)throw Error('Se requiere una columna en el extremo J de cada panel.');
   const {id,section,start}=column[0],a=nodes.get(start),b=nodes.get(node);
   if(a.x!==b.x||a.y!==b.y||a.z>=b.z)throw Error('La columna de panel debe ser vertical y ascendente.');
   const item={node,member:id,section,end:'j',station:b.z-a.z};
   panels.set(endKey(item),item);
  }
 }
 return {ends,supports,panels,nodes};
}

function collect(rows,targets,cases,key,check){
 if(!Array.isArray(rows)||rows.length!==targets.size*cases.size)throw Error('Cobertura incompleta de demandas de conexión.');
 const groups=new Map([...targets.keys()].map(id=>[id,new Map()]));
 for(const row of rows){
  const id=key(row),target=targets.get(id),group=groups.get(id),base=cases.get(row.case);
  if(!target||!base||group.has(row.case)||!validVector(row.vector,6)||row.step!==base.step||row.number!==base.number||!check(row,target)){
   throw Error('Demanda de conexión duplicada, fuera del extremo o fuera del estado final.');
  }
  group.set(row.case,row);
 }
 return groups;
}

function verifyDemandCoverage(plan,report){
 const demand=report.connectionDemands, combos=new Map(report.combinations.map(c=>[c.case,c]));
 const balance=new Map(report.stability.reactionChecks.map(row=>[row.case,row.reaction]));
 if(![1,2,3].includes(demand?.version)||!validVector(demand.base?.reference,3)||!Array.isArray(demand.base.rows)||demand.base.rows.length!==combos.size){
  throw Error('Faltan las seis reacciones globales de segundo orden.');
 }
 const cases=new Map();
 for(const row of demand.base.rows){
  const force=balance.get(row.case);
  if(!combos.has(row.case)||cases.has(row.case)||!validVector(row.vector,6)||typeof row.step!=='string'||!Number.isFinite(row.number)||
     !force||force.some((v,i)=>Math.abs(v-row.vector[i])>tolerance))throw Error('Reacción global fuera de la corrida de segundo orden.');
  cases.set(row.case,row);
 }
 const {ends,supports,panels,nodes}=expectedConnections(plan,demand.version);
 const members=collect(demand.members,new Map([...ends,...panels]),cases,endKey,(row,end)=>Number.isFinite(row.station)&&Math.abs(row.station-end.station)<=1e-7);
 const joints=collect(demand.joints,supports,cases,r=>r.node,()=>true);
 let maximumDifference=0;
 const [rx,ry,rz]=demand.base.reference;
 for(const base of cases.values()){
  const total=Array(6).fill(0);
  for(const node of supports.values()){
   const [fx,fy,fz,mx,my,mz]=joints.get(node.id).get(base.case).vector;
   const x=node.x-rx,y=node.y-ry,z=node.z-rz;
   [fx,fy,fz,mx+y*fz-z*fy,my+z*fx-x*fz,mz+x*fy-y*fx].forEach((value,i)=>total[i]+=value);
  }
  total.forEach((value,i)=>{
   const difference=Math.abs(value-base.vector[i]);
   if(difference>tolerance)throw Error(`Las reacciones por apoyo no restituyen la resultante de ${base.case}.`);
   maximumDifference=Math.max(maximumDifference,difference);
  });
 }
 return {ends,supports,panels,nodes,members,joints,cases,maximumDifference,components:cases.size*6};
}

function torsionTraces(plan,report,coverage){
 const lengths=new Map([...new Set([...coverage.ends.values()].map(e=>e.member))].map(id=>{
  const e=plan.elements.find(b=>b.id===id),a=coverage.nodes.get(e.start),b=coverage.nodes.get(e.end);
  return [id,Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)];
 }));
 const trends=new Map([...lengths.keys()].map(id=>[id,new Map()]));
 const samples=report.connectionDemands.torsionSamples;
 if(!Array.isArray(samples))throw Error('Faltan las estaciones de torsión de ETABS.');
 for(const row of samples){
  const length=lengths.get(row.member),base=coverage.cases.get(row.case);
  if(!length||!base||row.step!==base.step||row.number!==base.number||!Number.isFinite(row.torque)||
     !Number.isFinite(row.station)||row.station< -1e-7||row.station>length+1e-7)throw Error('Estación de torsión fuera del caso final o de la barra.');
  const cases=trends.get(row.member);
  if(!cases.has(row.case))cases.set(row.case,{abs:0,min:Infinity,max:-Infinity,start:false,end:false});
  const band=cases.get(row.case);
  band.abs=Math.max(band.abs,Math.abs(row.torque));band.min=Math.min(band.min,row.torque);band.max=Math.max(band.max,row.torque);
  band.start||=Math.abs(row.station)<=1e-7;band.end||=Math.abs(row.station-length)<=1e-7;
 }
 for(const [id,cases] of trends){
  if(cases.size!==coverage.cases.size||[...cases.values()].some(row=>!row.start||!row.end))throw Error('Falta un extremo en el historial de torsión de '+id+'.');
  const limits=report.bars.find(b=>b.id===id)?.envelope?.T;
  if(!limits||Math.abs(Math.min(...[...cases.values()].map(r=>r.min))-limits.min.value)>tolerance||
     Math.abs(Math.max(...[...cases.values()].map(r=>r.max))-limits.max.value)>tolerance)throw Error('Las estaciones de torsión difieren de la envolvente LRFD.');
 }
 return trends;
}

function check(label,unit,capacity,rows,demand){
 const row=maxBy(rows,demand),value=demand(row);
 return {label,unit,demand:value,capacity,ratio:value/capacity,status:value<=capacity?'pass':'fail',case:row.case,vector:row.vector};
}

function analyzeWeldedEnd(section,properties,fy,rows){
 const {depth,width,webThickness,flangeThickness}=section;
 const {area,i2,i3}=properties;
 if(![area,i2,i3,depth,width,webThickness,flangeThickness,fy].every(v=>Number.isFinite(v)&&v>0)||
    details.weldLength>1000*(depth-2*flangeThickness)||details.weldSize>1000*webThickness-2){
  throw Error('El detalle de soldadura de ensayo no es compatible con la sección.');
 }
 const throat=2*Math.SQRT1_2*details.weldSize*details.weldLength;
 return [
  check('Filetes del alma · cortante directo (J2.5)','kN',.75*.60*details.electrode*throat/1000,rows,r=>Math.hypot(r.vector[1],r.vector[2])),
  check('Metal base · tracción elástica en la sección bruta (J4.1)','MPa',.90*fy,rows,r=>{
   const [p,,,,m2,m3]=r.vector;
   return Math.max(0,(p/area+Math.abs(m2)*width/(2*i2)+Math.abs(m3)*depth/(2*i3))/1000);
  })
 ];
}

function checkMomentTransfer(section,properties,fy,rows){
 const {area,i2,i3,torsion,shear2,shear3}=properties;
 if(![area,i2,i3,torsion,shear2,shear3].every(v=>Number.isFinite(v)&&v>0))throw Error('Faltan propiedades de la sección para revisar momento y torsión.');
 const t=Math.max(section.webThickness,section.flangeThickness);
 const torsionStress=r=>Math.abs(r.vector[3])*t/torsion/1000;
 return [
  check('Torsión de Saint-Venant en la sección de transferencia','MPa',.90*.60*fy,rows,torsionStress),
  check('Momento biaxial, axial, cortante y torsión · sección CJP idealizada','D/C',1,rows,r=>{
   const [p,v2,v3,,m2,m3]=r.vector;
   const normal=(Math.abs(p)/area+Math.abs(m2)*section.width/(2*i2)+Math.abs(m3)*section.depth/(2*i3))/1000;
   const shear=(Math.abs(v2)/shear2+Math.abs(v3)/shear3)/1000+torsionStress(r);
   return normal/(.9*fy)+shear/(.9*.6*fy);
  })
 ];
}

function reviewJointEnd(end,coverage,plan,sections,properties,fy,traces){
 const section=sections.get(end.section),pro=properties.get(end.section);
 const member=plan.elements.find(e=>e.id===end.member),a=coverage.nodes.get(member.start),b=coverage.nodes.get(member.end);
 const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
 if(!dx||Math.abs(b.y-a.y)>1e-7)throw Error('El detalle de dos niveles requiere faldón y tirante en el plano del pórtico.');
 const panel=[...coverage.panels.values()].find(p=>p.node===end.node),column=sections.get(panel.section);
 const material=plan.materials.find(m=>m.id===section.material);
 const strength=continuityStrength(column,material.E/1000,details.electrode);
 const drop=dz===0?jointDetail.tieDrop/1000:0;
 const lever=section.depth-section.flangeThickness;
 const rows=[...coverage.members.get(endKey(end)).values()];
 const local=rows.map(row=>{
  const [p,v2,v3,t,m2,m3]=faceActions(row.vector,dx,dz,column.depth,drop);
  const torque=Math.max(t,traces.get(end.member).get(row.case).abs);
  const {bimoment,stress}=restrainedWarping(section,pro.torsion,material,length,torque);
  const normal=(p/pro.area+m2*section.width/(2*pro.i2)+m3*section.depth/(2*pro.i3))/1000+stress;
  const shear=(v2/pro.shear2+v3/pro.shear3+t*Math.max(section.webThickness,section.flangeThickness)/pro.torsion)/1000;
  const flangeForce=p/2+m3/lever+m2/section.width+stress*section.width*section.flangeThickness*1000;
  return {...row,bimoment,stress,flangeForce,transfer:normal/(.90*fy)+shear/(.90*.60*fy)};
 });
 const checks=[
  check('Alabeo restringido · tensión normal elástica','MPa',.90*fy,local,r=>r.stress),
  check('Transferencia al detalle de dos niveles con alabeo','D/C',1,local,r=>r.transfer),
  check('Par de placas de continuidad · tracción','kN',strength.tension,local,r=>r.flangeForce),
  check('Par de placas de continuidad · compresión','kN',strength.compression,local,r=>r.flangeForce),
  check('Filetes de continuidad al alma de columna (J2.5)','kN',strength.weld,local,r=>r.flangeForce)
 ];
 const warping=maxBy(local,r=>r.stress);
 return {...end,drop:drop*1000,bimoment:{case:warping.case,value:warping.bimoment},
  checks:[...analyzeWeldedEnd(section,pro,fy,rows),...checkMomentTransfer(section,pro,fy,rows),...checks]};
}

function reviewPanel(panel,coverage,plan,sections,properties,fy){
 const column=sections.get(panel.section),cp=properties.get(panel.section);
 const attachments=[...coverage.ends].filter(([,end])=>end.node===panel.node).map(([key,end])=>{
  const bar=plan.elements.find(e=>e.id===end.member),a=coverage.nodes.get(bar.start),b=coverage.nodes.get(bar.end);
  const dx=Math.abs(b.x-a.x),dy=Math.abs(b.y-a.y),dz=Math.abs(b.z-a.z);
  if((dx===0)===(dy===0))throw Error('Se requieren vigas ortogonales en planta para el panel del piloto.');
  const section=sections.get(end.section),lever=(section.depth-section.flangeThickness)*dx/Math.hypot(dx,dy,dz);
  return {strongPlane:dx>0,lever,dx,dz,drop:dz===0?jointDetail.tieDrop/1000:0,rows:coverage.members.get(key)};
 });
 const inPlane=attachments.filter(a=>a.strongPlane);
 if(!inPlane.length)throw Error('Falta la viga en el plano de la zona de panel.');
 const lever=Math.min(...inPlane.map(a=>a.lever));
 // Cota conservadora de Pc: columna completa de 5 m como voladizo y torsión sin contribución de alabeo.
 const e=200000,g=e/2.6;
 const fe=Math.min(Math.PI**2*e*Math.min(cp.i2,cp.i3)/(cp.area*10**2),g*cp.torsion/(cp.i2+cp.i3));
 const fcr=fy/fe<=2.25?.658**(fy/fe)*fy:.877*fe;
 const pc=.90*fcr*cp.area*1000;
 const rows=[...coverage.members.get(endKey(panel)).values()].map(row=>{
  let jointShear=Math.hypot(row.vector[1],row.vector[2]);
  let compression=Math.max(0,-row.vector[0]);
  for(const attachment of attachments){
   const [p,v2,v3,t,,m3]=attachment.rows.get(row.case).vector;
   // Suma de magnitudes, con traslado al plano del ala, sin descontar el cortante de columna.
   if(attachment.strongPlane){
    const m3Face=faceActions(attachment.rows.get(row.case).vector,attachment.dx,attachment.dz,column.depth,attachment.drop)[5];
    jointShear+=Math.max(m3Face,Math.abs(m3)+Math.hypot(p,v2)*column.depth/2)/attachment.lever+Math.hypot(p,v2);
   }
   else jointShear+=Math.abs(t)/lever+Math.abs(v3);
   compression+=Math.hypot(p,v2,v3);
  }
  return {...row,jointShear,compression};
 });
 const strength=row=>.90*.60*fy*column.depth*column.webThickness*1000*Math.min(1,1.4-row.compression/pc);
 if(rows.some(row=>strength(row)<=0))throw Error('La compresión excede el alcance de la revisión del panel.');
 const max=maxBy(rows,row=>row.jointShear/strength(row));
 return {...panel,checks:[check('Cortante del alma de la columna · J10.6 (a)','kN',strength(max),[max],row=>row.jointShear)]};
}

function analyzeBase(column,rows,geometry=details){
 const details=geometry;
 const side=details.plateSide/1000;
 if(column?.shape!=='I'||![column.depth,column.width].every(v=>Number.isFinite(v)&&v>0&&v<side))throw Error('La placa ficticia debe sobresalir de la columna I en ambos ejes.');
 const projection=(details.plateSide-1000*Math.min(column.depth,column.width))/2;
 const model={side,pitch:details.anchorPitch/1000,anchorArea:details.anchorE*(details.anchorTensileArea/1e6)*details.bearingDepth/(details.anchorStretchLength*details.bearingE)};
 const capacity=anchorCapacities(details);
 if(details.anchorPitch<=1000*Math.max(column.depth,column.width))throw Error('Los pernos del detalle ficticio deben quedar fuera de la huella de columna.');
 const weld=baseWeldGroup(column,jointDetail.baseWeld);
 const pressure=rows.map(row=>{
  const [,,n,mx,my]=row.vector;
  const mean=n/side**2,change=6*(Math.abs(mx)+Math.abs(my))/side**3;
  const state={...row,minimum:(mean-change)/1000,...solveBaseContact(model,row.vector)};
  return {...state,...anchorDemands(state,details,capacity),...baseLocalActions(column,details,weld,state)};
 });
 const full=pressure.filter(row=>row.fullContact).length;
 const governingCone=maxBy(pressure,r=>r.tension/r.tensionConeCapacity);
 const localFlexure=check('Flexión local junto al perno · franja neta bajo arandela','kN·m',.90*details.plateFy*details.plateThickness**2*(jointDetail.washerWidth-jointDetail.washerHole)/4e6,pressure,r=>r.plateMoment);
 const checks=[
  check('Presión de contacto frente al aplastamiento (J8)','MPa',.65*.85*details.concreteFc,pressure,r=>r.maximumPressure),
  check('Flexión de la franja exterior por presión','kN·m/m',.90*details.plateFy*details.plateThickness**2/4000,pressure,r=>r.maximumPressure*projection**2/2000),
  localFlexure,
  check('Soldadura perimetral columna–placa · esfuerzo de garganta (J2.5)','MPa',.75*.60*details.electrode,pressure,r=>r.weldStress),
  check('Tracción del acero del anclaje (J3.6)','kN',capacity.steelTension,pressure,r=>r.anchorTension),
  check('Cortante del acero del anclaje (J3.6)','kN',capacity.steelShear,pressure,r=>r.boltShear),
  check('Acero del anclaje · tracción y cortante (J3.7)','D/C',1,pressure,r=>r.steelInteraction),
  check('Cono de hormigón · tracción del grupo (ACI D.5.2)','kN',governingCone.tensionConeCapacity,[governingCone],r=>r.tension),
  check('Extracción de la cabeza · perno crítico (ACI D.5.3)','kN',capacity.pullout,pressure,r=>r.anchorTension),
  check('Rotura de borde por corte · grupo (ACI D.6.2)','kN',capacity.breakoutShear,pressure,r=>r.shear),
  check('Desprendimiento por palanca · grupo (ACI D.6.3)','kN',capacity.pryout,pressure,r=>r.shear),
  check('Anclaje en hormigón · tracción y cortante simultáneos (ACI D.7)','D/C',1,pressure,r=>r.concreteInteraction)
 ];
 const criticalContact=maxBy(pressure,r=>-r.minimum);
 const uplift=maxBy(rows,r=>-r.vector[2]);
 const shear=maxBy(rows,r=>Math.hypot(...r.vector.slice(0,2)));
 return {checks,localFlexure,requiredThickness:Math.max(...pressure.map(row=>row.requiredThickness)),fullContact:full,lossOfContact:rows.length-full,contactResidual:Math.max(...pressure.map(row=>row.residual)),
  minimumPressure:{value:criticalContact.minimum,case:criticalContact.case,vector:criticalContact.vector},
  netUplift:{value:Math.max(0,-uplift.vector[2]),case:uplift.case,vector:uplift.vector},
  shear:{value:Math.hypot(...shear.vector.slice(0,2)),case:shear.case,vector:shear.vector}};
}

function reviewGalponConnections(job,report){
 if(report.connectionDemands?.version!==3)throw Error('Faltan los esfuerzos simultáneos y las estaciones de torsión del galpón.');
 const coverage=verifyDemandCoverage(job.plan,report);
 const sections=new Map(job.plan.sections.map(s=>[s.id,s]));
 const properties=new Map(job.report.sectionProperties.map(s=>[s.section,s]));
 const fy=report.material.fyMPa;
 const traces=torsionTraces(job.plan,report,coverage);
 const members=[...coverage.ends.values()].map(end=>reviewJointEnd(end,coverage,job.plan,sections,properties,fy,traces));
 const panels=[...coverage.panels.values()].map(panel=>reviewPanel(panel,coverage,job.plan,sections,properties,fy));
 const bases=[...coverage.supports.values()].map(node=>{
  const section=sections.get(node.section),rows=[...coverage.joints.get(node.id).values()];
  const original=analyzeBase(section,rows);
  const thickness=32;
  const proposed=analyzeBase(section,rows,{...details,plateThickness:thickness,anchorStretchLength:details.anchorStretchLength+thickness-details.plateThickness});
  return {node:node.id,section:node.section,...original,variant:{thickness,checks:proposed.checks,localFlexure:proposed.localFlexure}};
 });
 return {details,jointDetail,pedestal,members,panels,bases,caseCount:report.combinations.length,torsionSamples:report.connectionDemands.torsionSamples.length,designReady:false,
  comparison:{components:coverage.components,maximumDifference:coverage.maximumDifference,absoluteTolerance:tolerance}};
}

module.exports={reviewGalponConnections,verifyDemandCoverage,analyzeBase,analyzeWeldedEnd};
