'use strict';
// Revisión gravitatoria por metro. MPa, mm, kN/m², kN·m/m.
// NEC-SE-HM §7. ACI 318, 7.12, 9.5, 10.5 y 13.3. Solo acero grado 420.
const {classify}=require('../../slabs');
function settings({cover=25,sizes=[10,12,14,16],spacing,fy=420}={}){
 if(fy!==420||!Number.isFinite(cover)||cover<20||cover>100||
  !Array.isArray(sizes)||!sizes.length||sizes.length>12||sizes.some(d=>!Number.isInteger(d)||d<10||d>20)||
  spacing!=null&&(!Number.isFinite(spacing)||spacing<75||spacing>450))
  throw Error('Revisa recubrimiento interior de 20 a 100 mm, diámetros de 10 a 20 mm, acero de 420 MPa y paso de 75 a 450 mm.');
 return {cover,sizes:[...new Set(sizes)].sort((a,b)=>a-b),spacing,fy};
}
function thickness(r){
 if(!r.type.startsWith('solid_'))return null;
 const one=r.type==='solid_one_way',g=r.geometry;
 if(r.edges.some(e=>!e.beam||!e.width)||!r.spans.X||!r.spans.Y)return null;
 if(!one&&r.ratio>2)return null;
 // Predimensión conservadora sin atribuir continuidad. No sustituye cálculo de flecha.
 const raw=one?(r.assigned==='X'?g.width:g.depth)*1000/20:
  Math.max(125,Math.max(r.spans.X,r.spans.Y)*1000/30*1.10);
 return Math.ceil(raw/10-1e-9)*10;
}
function select(mu,h,fc,opts,inner,limit){
 const {cover,sizes,spacing,fy}=opts;
 const min=.0018*1000*h,choices=[];
 for(const dia of sizes){
  const d=h-cover-inner-dia/2;
  if(!(d>0))continue;
  const aMax=.85*fc*1000;
  const disc=d*d-2*mu*1e6/(.9*aMax);
  if(disc<0)continue;
  const required=Math.max(min,aMax*(d-Math.sqrt(disc))/fy);
  const area=Math.PI*dia**2/4;
  const step=spacing??Math.floor(Math.min(limit,area*1000/required)/5)*5;
  if(step<75||step>limit||step-dia<Math.max(25,dia))continue;
  const provided=area*1000/step,a=provided*fy/aMax;
  const beta=Math.max(.65,.85-.05*Math.max(0,fc-28)/7);
  const strain=.003*(d*beta/a-1);
  const capacity=.9*provided*fy*(d-a/2)/1e6;
  if(strain>=.005&&provided>=required-1e-7&&capacity>=mu-1e-8)
   choices.push({dia,step,d,min,required,provided,capacity,strain,ratio:mu/capacity});
 }
 return choices.sort((a,b)=>a.provided-b.provided||a.dia-b.dia)[0];
}
function demand(row,plan,results,mesh){
 const panel=plan.floorSystem.panels.find(p=>p.id===row.id);
 const patterns=plan.static.patterns,combos=plan.static.combinations.filter(c=>c.purpose==='strength');
 if(!combos.length)throw Error('Faltan combinaciones de resistencia.');
 const used=new Set(),cases=[];
 for(const combo of combos){
  const factors=new Map();
  for(const t of combo.terms){
   const c=plan.static.cases.find(x=>x.id===t.case);
   if(c?.type!=='linear_static')throw Error('Se requieren casos estáticos lineales.');
   for(const k of c.terms)factors.set(k.pattern,(factors.get(k.pattern)||0)+k.factor*t.factor);
  }
  const factor=id=>factors.get(id)??0;
  const weight=patterns.reduce((v,p)=>v+p.selfWeightMultiplier*factor(p.id),0);
  const loads=panel.loads.map(l=>-l.value*factor(l.pattern));
  if(weight>0)used.add(null);
  panel.loads.forEach((l,i)=>{if(loads[i]>0)used.add(l.pattern)});
  const q=weight*row.weight+loads.reduce((a,b)=>a+b,0);
  if(!Number.isFinite(q)||weight<0||loads.some(v=>v<0))throw Error('Revisar inversión de cargas verticales.');
  const data=results.combinations.filter(v=>v.case===combo.id);
  if(data.length!==1)throw Error('Falta una combinación única de ETABS.');
  const moments={};let strips;
  if(row.assigned==='XY'){
   const shells=data[0].shellPanels.filter(x=>x.panel===row.id);
   if(shells.length!==1)throw Error('Falta lectura única de placa.');
   strips=require('./slab-strips').strips(panel,mesh,shells[0],row.edges.map(e=>e.width));
   const e=shells[0].extrema;
   // Cota por combinación. Los extremos no son esfuerzos simultáneos en un punto.
   const twist=Math.max(Math.abs(e.M12.min.value),Math.abs(e.M12.max.value));
   for(const axis of ['X','Y']){
    const m=e[(axis==='X')===(panel.angle===0)?'M11':'M22'];
    const bands=strips?.filter(t=>t.axis===axis);
    moments[axis]=bands?{bottom:Math.max(...bands.map(t=>t.bottom)),top:Math.max(...bands.map(t=>t.top)),twist,
     locations:{bottom:m.max.position,top:m.min.position}}:{bottom:Math.max(0,m.max.value+twist),top:Math.max(0,-m.min.value+twist),twist,
     locations:{bottom:m.max.position,top:m.min.position}};
   }
  }else{
   const length=row.assigned==='X'?panel.width:panel.depth;
   const bound=q*length**2/8;
   moments.X={bottom:0,top:0};moments.Y={bottom:0,top:0};
   moments[row.assigned]={bottom:bound,top:bound};
  }
  if(Object.values(moments).some(m=>!Number.isFinite(m.bottom+m.top)))throw Error('Momentos incompletos.');
  cases.push({combo:combo.id,q,moments,strips});
 }
 const missing=panel.loads.filter(l=>!used.has(l.pattern)).map(l=>l.pattern);
 if(!used.has(null))missing.push('peso propio');
 if(missing.length)throw Error('Sin cobertura en resistencia · '+missing.join(', ')+'. Revisa los patrones antes de armar.');
 return cases;
}
function review(model,plan,job,options={}){
 const opts=settings(options),report=job?.report;
 if(job&&(report?.status!=='passed'||report.sourceHash!==plan.sourceHash||!report.staticResults))throw Error('Análisis de losas incompatible.');
 const solids=classify(model).filter(r=>r.type.startsWith('solid_'));
 const external=new Map();
 if(job&&options.external?.trim()){
  for(const line of options.external.split('|')){
   const match=line.trim().match(/^(.+?)\s+([XY])\s+(INF|SUP)\s+(\d+(?:\.\d+)?)$/);
   if(!match||!solids.some(p=>p.id===match[1])||!(+match[4]>0&&Number.isFinite(+match[4])))throw Error('Revisa el momento externo. Formato de ejemplo P2 Y INF 29');
   const key=JSON.stringify([match[1],match[2],match[3]==='INF'?'bottom':'top']);
   if(external.has(key))throw Error('Momento externo repetido.');
   external.set(key,+match[4]);
  }
 }
 const panels=solids.map(r=>{
  const h=Math.round(r.thickness*1e6)/1000,one=r.type==='solid_one_way';
  const proposed=thickness(r);
  const result={id:r.id,section:r.section,assigned:r.assigned,h,proposed,notes:[...r.notes]};
  if(!proposed)return {...result,reason:'Revisar apoyos o proporciones fuera del alcance.'};
  if(!(r.fc>=21&&r.fc<=55&&r.gamma>=22&&r.gamma<=25))return {...result,reason:'Se requiere hormigón normal, 21–55 MPa y 22–25 kN/m³.'};
  if(!job)return result;
  if(one)result.notes.push('Franja aislada de 1 m con carga uniforme. Confirmar continuidad y momentos de apoyo.');

  try{
   const cases=demand(r,plan,report.staticResults,report.shellMesh?.find(t=>t.panel===r.id));
   if(!one)result.notes.push(cases.every(c=>c.strips)?'Franjas integradas entre caras. Revisar efectos locales en apoyos y convergencia.':'Informe anterior sin franjas. Se usa cota de extremos. Repite la estática.');

   if(!one&&cases.some(c=>Object.values(c.moments).some(m=>Object.values(m.locations).some(pos=>
     pos&&r.geometry.bounds.slice(0,2).some(x=>Math.abs(x-pos[0])<1e-7)&&
     r.geometry.bounds.slice(2).some(y=>Math.abs(y-pos[1])<1e-7)))))
    result.notes.push('Extremo en esquina. Verifica concentración local y malla antes de adoptar el armado.');
   const bars=[];
   for(const face of ['bottom','top']){
    let inner=0;
    const first=one?r.assigned:r.spans.X<=r.spans.Y?'X':'Y';
    for(const axis of [first,first==='X'?'Y':'X']){
     const peak=cases.reduce((a,b)=>a.moments[axis][face]>=b.moments[axis][face]?a:b);
     const internal=peak.moments[axis][face],floor=external.get(JSON.stringify([r.id,axis,face]));
     const mu=Math.max(internal,floor??0);
     const limit=Math.min(450,h*(one?axis===first?3:5:2));
     const bar=select(mu,h,r.fc,opts,inner,limit);
     if(!bar)throw Error('Sin armado viable. Revisa espesor, diámetros o separación.');
     inner+=bar.dia;
     bars.push({axis,face,mu,internal,external:floor,combo:internal?peak.combo:'Mínimo',...bar});
    }
   }
   if(h-2*opts.cover-bars.reduce((s,b)=>s+b.dia,0)<25)throw Error('Sin espacio libre entre parrillas.');
   return {...result,cases,bars,below:h<proposed};
  }catch(error){return {...result,reason:error.message}}
 });
 if(!panels.length)throw Error('El proyecto no contiene losas macizas.');
 return {panels,options:opts,sourceHash:plan.sourceHash,version:report?.etabsFileVersion,job:job?.id,designReady:false};
}
module.exports={review,thickness,select,settings};
