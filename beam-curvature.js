/** Curva elástica espacial de una barra prismática lineal.
 * Integra M/EI y V/GAs; resuelve las constantes con traslaciones de extremos.
 * Rechaza datos que no verifican equilibrio local o giros en extremos continuos.
 * No es una lectura directa de flecha interior de ETABS ni admite P-Delta.
 */
(function(root){
 'use strict';
 const V=typeof module!=='undefined'?require('./viewer-results'):root.NexoViewerResults;
 const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=a=>{const d=Math.hypot(...a);if(d<1e-12)throw Error('Eje de barra indeterminado.');return a.map(v=>v/d)};
 function axes(a,b,angle=0){const e1=norm([b.x-a.x,b.y-a.y,b.z-a.z]),z=[0,0,1],base2=Math.abs(e1[2])>1-1e-10?[1,0,0]:norm(z.map((v,i)=>v-e1[2]*e1[i])),base3=cross(e1,base2),r=angle*Math.PI/180;return [e1,base2.map((v,i)=>v*Math.cos(r)+base3[i]*Math.sin(r)),base3.map((v,i)=>v*Math.cos(r)-base2[i]*Math.sin(r))]}
 function build(model,output,id,mechanics,{samples=65}={}){
  if(output.analysisType!=='linear_static')throw Error('Curvatura reconstruida disponible solo para estática lineal.');
  if(mechanics?.version!=='0.1'||mechanics.units!=='kN_m_C')throw Error('Faltan propiedades mecánicas verificadas para reconstruir curvatura.');
  if(!Number.isInteger(samples)||samples<3||samples>257)throw Error('Número de muestras de curva inválido.');
  const result=V.frame(model,output,id),e=result.element,nodes=new Map(model.nodes.map(n=>[n.id,n])),a=nodes.get(e.start),b=nodes.get(e.end),L=result.length;if(e.placement)throw Error('La curvatura interior de barras con disposición excéntrica no está comprobada.');
  const frame=mechanics.elements.find(f=>f.id===id),section=mechanics.sections.find(s=>s.section===e.section),definition=model.sections.find(s=>s.id===e.section),mat=mechanics.materials.find(m=>m.id===definition.material),factors=mechanics.modifiers.find(m=>m.frame===id)?.factors,config=mechanics.configuration.find(f=>f.frame===id);
  if(!frame||frame.section!==e.section||!section||!mat||!Array.isArray(factors)||factors.length!==8||!factors.slice(0,6).every(v=>Number.isFinite(v)&&v>0)||!config||config.offsets.some(v=>v!==0)||config.rigidZone!==0)throw Error('Rigideces, offsets o asignaciones no compatibles con la curva.');
  if(![mat.E,section.area,section.shear2,section.shear3,section.i2,section.i3].every(v=>Number.isFinite(v)&&v>0)||!Number.isFinite(mat.poisson)||mat.poisson<=-1||mat.poisson>=.5)throw Error('Propiedades elásticas incompletas.');
  const basis=axes(a,b,result.stations[0].localAxesAngle),toLocal=u=>basis.map(axis=>dot(axis,u)),toGlobal=u=>[0,1,2].map(i=>basis.reduce((s,axis,j)=>s+axis[i]*u[j],0)),ui=toLocal(result.i.u),uj=toLocal(result.j.u),ri=toLocal(result.i.rotation),rj=toLocal(result.j.rotation),G=mat.E/(2*(1+mat.poisson)),EA=mat.E*section.area*factors[0],EI2=mat.E*section.i2*factors[4],EI3=mat.E*section.i3*factors[5],GA2=G*section.shear2*factors[1],GA3=G*section.shear3*factors[2];
  const pieces=[],state={k2:0,t2:0,s2:0,k3:0,t3:0,s3:0,axial:0};
  function at(p,t){const f=p.force,d=p.rate,old=p.state;return {k2:old.k2+old.t2*t+(f[5]*t*t/2-f[1]*t*t*t/6-d[1]*t**4/24)/EI3,t2:old.t2+(f[5]*t-f[1]*t*t/2-d[1]*t**3/6)/EI3,s2:old.s2+(f[1]*t+d[1]*t*t/2)/GA2,k3:old.k3+old.t3*t+(f[4]*t*t/2-f[2]*t**3/6-d[2]*t**4/24)/EI2,t3:old.t3+(f[4]*t-f[2]*t*t/2-d[2]*t**3/6)/EI2,s3:old.s3+(f[2]*t+d[2]*t*t/2)/GA3,axial:old.axial+(f[0]*t+d[0]*t*t/2)/EA};}
  for(let i=1;i<result.stations.length;i++){const x=result.stations[i-1],y=result.stations[i],h=y.station-x.station;if(h<1e-10)continue;
   const expectedM3=x.force[5]-(x.force[1]+y.force[1])*h/2,expectedM2=x.force[4]-(x.force[2]+y.force[2])*h/2,tolerance=Math.max(1e-7,...[x.force[4],x.force[5],y.force[4],y.force[5],x.force[1]*h,x.force[2]*h,y.force[1]*h,y.force[2]*h].map(v=>Math.abs(v)*1e-6));
   if(Math.abs(expectedM3-y.force[5])>tolerance||Math.abs(expectedM2-y.force[4])>tolerance)throw Error('Los esfuerzos no verifican el tramo lineal/prismático requerido.');
   const p={start:x.station,end:y.station,force:x.force,rate:y.force.map((v,k)=>(v-x.force[k])/h),state:{...state}};pieces.push(p);Object.assign(state,at(p,h));
  }
  if(!pieces.length)throw Error('Faltan intervalos de curva.');
  const slope2=(uj[1]-ui[1]-state.k2-state.s2)/L,slope3=(uj[2]-ui[2]-state.k3-state.s3)/L,checks=[];
  const check=(name,value,expected,tolerance)=>{const error=Math.abs(value-expected);checks.push({name,error,tolerance});if(error>tolerance)throw Error('Curvatura no comprobada: '+name);};
  const rotationTol3=Math.max(2e-8,Math.abs(ri[2])*.002,Math.abs(rj[2])*.002),rotationTol2=Math.max(2e-8,Math.abs(ri[1])*.002,Math.abs(rj[1])*.002);
  if(!frame.releases?.i?.m3)check('giro I local 3',slope2,ri[2],rotationTol3);if(!frame.releases?.j?.m3)check('giro J local 3',slope2+state.t2,rj[2],rotationTol3);
  if(!frame.releases?.i?.m2)check('giro I local 2',-slope3,ri[1],rotationTol2);if(!frame.releases?.j?.m2)check('giro J local 2',-slope3-state.t3,rj[1],rotationTol2);
  check('extensión axial',ui[0]+state.axial,uj[0],Math.max(2e-8,Math.abs(uj[0]-ui[0])*.002));
  const points=[];for(let i=0;i<samples;i++){const s=L*i/(samples-1),p=pieces.find(p=>s<=p.end+1e-10)||pieces.at(-1),v=at(p,Math.max(0,s-p.start)),uLocal=[ui[0]+v.axial,ui[1]+slope2*s+v.k2+v.s2,ui[2]+slope3*s+v.k3+v.s3],u=toGlobal(uLocal),position={x:a.x+(b.x-a.x)*s/L,y:a.y+(b.y-a.y)*s/L,z:a.z+(b.z-a.z)*s/L};points.push({station:s,...position,u,relativeToChord:u.map((v,k)=>v-result.i.u[k]-(result.j.u[k]-result.i.u[k])*s/L)});}
  return {frame:id,status:'reconstructed',method:'linear_prismatic_M_EI_V_GAs',length:L,localAxesAngle:result.stations[0].localAxesAngle,points,checks,maxSampledDisplacement:Math.max(...points.map(p=>Math.hypot(...p.u))),maxSampledRelativeToChord:Math.max(...points.map(p=>Math.hypot(...p.relativeToChord))),scope:'curva elástica reconstruida; no lectura directa de flecha interior de ETABS'};
 }
 const api={axes,build};if(typeof module!=='undefined')module.exports=api;else root.NexoBeamCurvature=api;
})(typeof window!=='undefined'?window:globalThis);
