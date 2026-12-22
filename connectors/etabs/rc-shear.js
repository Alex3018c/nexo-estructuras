'use strict';
// V2 en kN, longitudes de análisis en m, sección en mm y Av/s en mm²/m.
const torsion=require('./rc-torsion');
const phi=.75;
function settings(options={},beam){
 const inputs={};
 for(const key of ['vu','tu','end','middle','span','vug']){
  const v=options[key];
  if(v==null)continue;
  if(!Number.isFinite(v)||v<0||(!['vu','tu','vug'].includes(key)&&v===0))throw Error('Revisa el parámetro de cortante '+key);
  inputs[key]=v;
 }
 if(inputs.tu!=null&&inputs.vu==null)throw Error('Indica Vu simultáneo con Tu.');
 if(!beam&&(inputs.span!=null||inputs.vug!=null))throw Error('Selecciona una viga para indicar luz libre o Vug.');
 return inputs;
}
const {plane,chord}=require('./rc-plane');
function faces(plan,b){
 const node=id=>plan.nodes?.find(x=>x.id===id);
 const a=node(b.start),z=node(b.end);
 if(!a||!z)return;
 const dir=plane(a,z);
 const offsets=[];
 for(const id of [b.start,b.end]){
  const columns=plan.elements.filter(e=>e.type==='column'&&[e.start,e.end].includes(id));
  if(!columns.length)return;
  const dims=columns.map(e=>{
   const s=plan.sections.find(x=>x.id===e.section),i=node(e.start),j=node(e.end);
   if(s?.shape!=='RECT'||e.insertion||e.angle||i.x!==j.x||i.y!==j.y)return;
   return chord(s.width,s.depth,dir)/2;
  });
  if(!dims[0]||!dims.every(x=>x===dims[0]))return;
  offsets.push(dims[0]);
 }
 return offsets;
}
function deadShear(plan,results,b,offsets,d,fibers){
 if(!offsets||plan.floorSystem&&!fibers)return;
 const dead=plan.static.patterns?.filter(x=>x.category==='dead')||[];
 if(dead.length!==1||dead[0].selfWeightMultiplier!==1)return;
 const combos=plan.static.cases.filter(c=>c.type==='linear_static'&&c.terms.length===1&&c.terms[0].pattern===dead[0].id&&c.terms[0].factor===1);
 if(combos.length!==1)return;
 const rows=results.cases?.find(r=>r.case===combos[0].id&&r.status==='finished')?.frameForces.filter(r=>r.frame===b.id);
 if(!rows||rows.length<2||rows.some(r=>r.localAxesAngle!==0||!Number.isFinite(r.force[1])))return;
 if(fibers&&plan.floorSystem){
  // Envolvente de los cortes adyacentes a d/2, incluyendo saltos de subelemento.
  const stations=[offsets[0]+d/2000,b.length-offsets[1]-d/2000];
  const values=[];
  for(const x of stations){
   const a=Math.max(...rows.filter(r=>r.station<=x).map(r=>r.station));
   const z=Math.min(...rows.filter(r=>r.station>=x).map(r=>r.station));
   if(!Number.isFinite(a+z))return;
   values.push(Math.max(...rows.filter(r=>[a,z].includes(r.station)).map(r=>Math.abs(r.force[1]))));
  }
  return {case:combos[0].id,stations,values,envelope:true};
 }
 const vi=rows.find(r=>Math.abs(r.station)<1e-7)?.force[1],vj=rows.find(r=>Math.abs(r.station-b.length)<1e-7)?.force[1];
 const at=x=>vi+(vj-vi)*x/b.length;
 if(!Number.isFinite(vi+vj)||rows.some(r=>Math.abs(r.force[1]-at(r.station))>1e-6))return;
 const stations=[offsets[0]+d/2000,b.length-offsets[1]-d/2000];
 return {case:combos[0].id,stations,values:stations.map(at)};
}
function design(plan,results,b,s,cuts,solution,opts={},external,fibers){
 if(!solution?.feasible)return {available:false,reason:'Falta una pareja longitudinal viable.'};
 const {fy,tie}=plan.rcBeams,{w,h,fc}=s;
 const bars=[solution.top.selection,solution.bottom.selection];
 const d=Math.min(...bars.map(p=>p.d)),db=Math.min(...bars.map(p=>p.dia));
 const rows=cuts.filter(c=>c.purpose==='strength');
 const source=rows.reduce((a,c)=>Math.abs(c.force[1])>Math.abs(a.force[1])?c:a);
 const analysis=Math.abs(source.force[1]);
 const element=plan.elements?.find(e=>e.id===b.id);
 const offsets=faces(plan,b);
 const span=opts.span??(offsets?b.length-offsets[0]-offsets[1]:null);
 if(opts.span>b.length+1e-7)throw Error('La luz libre supera la distancia entre nudos en '+b.id);
 const notes=[];
 if(!span||span*1000<=4*Math.max(...bars.map(p=>p.d)))notes.push('Confirma caras de apoyo y luz libre mayor que 4d.');
 if(rows.some(c=>Math.abs(c.force[0])*1000>=.1*w*h*fc))notes.push('Revisar interacción axial.');
 if(rows.some(c=>Math.abs(c.force[2])>1e-6))notes.push('Falta cortante secundario.');
 if(h>=800)notes.push('Revisar refuerzo longitudinal lateral.');
 if(bars.some(p=>p.n>2&&Math.floor((p.n-1)/2)*(p.clear+p.dia)>150))notes.push('Revisar amarres suplementarios de barras interiores.');
 const released=element?.releases?.i?.m3||element?.releases?.j?.m3;
 const [di,dj]=fibers?.shifts??[0,0];
 if((di||dj)&&(released||!offsets||opts.span!=null))throw Error('Rótula desplazada incompatible con liberaciones o caras desconocidas.');
 const gravity=opts.span==null?deadShear(plan,results,b,offsets&&[offsets[0]+di,offsets[1]+dj],d,fibers):undefined;
 if(di||dj){
  const original=deadShear(plan,results,b,offsets,d,fibers);
  if(!original||!gravity)throw Error('No se puede verificar D en ambas caras y rótulas de '+b.id);
  gravity.stations.push(...original.stations);
  gravity.values.push(...original.values);
 }
 const vug=gravity?Math.max(opts.vug??0,...gravity.values.map(Math.abs)):(opts.vug??null);
 let probable=null;
 if(released)notes.push('Extremo liberado. No se presupone doble rótula.');
 else if(plan.floorSystem&&!fibers)notes.push('Capacidad pendiente del aporte de la losa y de las caras reales.');
 else if(!element||span*1000<=4*Math.max(...bars.map(p=>p.d))||vug===null)
  notes.push('Faltan datos para el corte por capacidad.');
 else{
  // Armado uniforme en el vano. Invertir la dirección intercambia los momentos extremos.
  const moments=fibers?fibers.faces.map(f=>f.probable.peak.m):bars.map(p=>{
   const force=1.25*fy*p.area;
   return force*(p.d-force/(2*.85*fc*w))/1e6;
  });
  const lever=span-di-dj-Math.max(...bars.map(p=>p.d))/1000;
  if(lever<=0)throw Error('Brazo de corte insuficiente para rótulas en '+b.id);
  probable={moments,lever,vug,vu:(moments[0]+moments[1])/lever+vug};
 }
 const demand=Math.max(analysis,probable?.vu??0,opts.vu??0);
 const root=Math.min(Math.sqrt(fc),8.3),minAv=Math.max(.062*root,.35)*w*1000/fy;
 const vcReference=.17*root*w*d/1000;
 // Referencia ACI de comparación, sin descontar la torsión. No gobierna los estribos NEC.
 const benchmark=v=>v<=.5*phi*vcReference?0:Math.max(minAv,(v/phi-vcReference)*1e6/(fy*d));
 const gravityReference=benchmark(analysis);
 const t=torsion.design(s,plan.rcBeams,rows,d,opts);
 const hasAreas=external?.some(r=>['av','avReq','tt','tl'].some(k=>r[k]!==undefined));
 if(hasAreas&&external.some(r=>!Number.isFinite(r.av)))throw Error('Falta Av/s del contraste en '+b.id);
 const nativeAl=Math.max(0,...(external||[]).map(r=>r.tl??0));
 t.alRequired=Math.max(nativeAl,t.longitudinal.al);
 const {ph,c}=t.geometry;
 t.perHorizontal=t.alRequired*(w-2*c)/ph;
 t.perVertical=t.alRequired*(h-2*c)/ph;
 if(nativeAl&&!t.active)notes.push('ETABS exige acero longitudinal por torsión. Revisar umbral y geometría.');
 if(!t.ok)notes.push('Revisar sección por interacción V2–T o tracción axial fuera del alcance.');
 if(t.active){
  notes.push('Estribos cerrados. Distribuir Al adicional en el perímetro, con barra en cada esquina y separación ≤ 300 mm. Verificar disposición y anclaje.');
  if(probable)notes.push('Revisar torsión simultánea con el corte por capacidad y recalcular momentos probables con Al.');
 }
 const externalMinimum=fibers&&hasAreas?Math.max(...external.map(r=>Math.max(r.av,r.avReq??0))):0;
 const required=Math.max(externalMinimum,minAv,t.combined.required,demand*1e6/(phi*fy*d));
 const area=2*Math.PI*tie**2/4;
 const maxVs=.66*root*w*d/1000;
 const high=demand/phi>.33*root*w*d/1000;
 function zone(maximum,manual){
  const limit=Math.min(maximum,t.maxSpacing??Infinity,area*1000/required);
  const spacing=manual??Math.floor(limit/5)*5;
  if(spacing<=0)return {limit,ok:false};
  const provided=area*1000/spacing,capacity=phi*Math.min(maxVs,provided*fy*d/1e6);
  const reserve=Math.min(...t.points.map(p=>phi*(provided-2*p.at)*fy*d/1e6-p.v2));
  return {spacing,limit,provided,capacity,reserve,ok:reserve>=-1e-8&&spacing<=limit+1e-8&&capacity+1e-8>=demand&&spacing>=tie+25};
 }
 const end=zone(Math.min(d/4,6*db,200),opts.end);
 const middle=span*1000>4*h?zone(Math.min(high?d/4:d/2,high?300:600),opts.middle):null;
 if(opts.middle!=null&&!middle)notes.push('El paso central indicado no se aplica porque no se identificó zona central.');
 if(!middle)notes.push('Usar confinamiento en toda la luz hasta confirmar las zonas.');
 let comparison;
 if(hasAreas){
  const {points,geometry}=torsion.compare(s,plan.rcBeams,rows,external,benchmark,minAv,vcReference,d);
  if(points.some(p=>p.repeated))notes.push('Cortes repetidos en orden i → j por subelemento.');
  const keys=['delta','totalDelta','atDelta','alDelta'];
  const complete=points.every(p=>keys.every(k=>p[k]!=null));
  const differences=points.filter(p=>keys.some(k=>Math.abs(p[k])>.1)).length;
  if(!complete)notes.push('Contraste parcial. Faltan áreas o combinaciones de torsión.');
  if(differences)notes.push('Diferencias por encima de 0,1 mm²/m o 0,1 mm² en '+differences+' registros.');
  const peak=external.reduce((a,r)=>a.av>r.av?a:r);
  const total=Math.max(...external.map(r=>r.avReq??r.av));
  comparison={points,geometry,complete,differences,total,av:peak.av,station:peak.station,combination:peak.vc,peakDifference:gravityReference-peak.av,
   covers:Math.min(end.provided??0,middle?.provided??end.provided??0)>=total-1e-6};
  if(!comparison.covers)notes.push('El aporte transversal propuesto es inferior al máximo de ETABS.');
 }
 return {available:true,source,analysis,span,offsets,gravity,probable,demand,d,tie,legs:2,phi,vc:0,vcReference,
  minAv,required,gravityReference,comparison,first:50,zoneLength:2*h,end,middle,notes,
  torsion:t,withinSpacingAndStrength:t.ok&&end.ok&&(!middle||middle.ok)&&comparison?.covers!==false&&!(nativeAl&&!t.active)};
}
module.exports={design,settings};
