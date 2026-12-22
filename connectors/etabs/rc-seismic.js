'use strict';
// NEC-SE-HM 4.3.2 y 5.2. NEC-SE-DS 6.3.8. Casos estáticos lineales con signo.
const {stabilityRows}=require('./dynamic-compare');
function omega(mu,z,first=0){
 if(!(mu>0&&Number.isFinite(mu)&&z>=0&&z<=1))throw Error('Revisa ductilidad o altura relativa.');
 const peak=Math.max(1.15,1.15+.13*(mu/1.8-1));
 return 1+(peak-1)*Math.min(1,4*(1-z),first>0?z/first:z===0?0:1);
}
function at(rows,b,x){
 const a=rows.filter(r=>r.frame===b&&Math.abs(r.station-x)<1e-6);
 if(a.length!==1||!a[0].force?.every(Number.isFinite)||a[0].force.length!==6||a[0].localAxesAngle!==0)
  throw Error('Corte sísmico ambiguo o incompleto en '+b+' a '+x+' m.');
 return a[0].force;
}
function prepare(plan,s,raw={},project={}){
 const {patterns,cases,combinations,loads}=plan.static;
 const eq=patterns?.filter(p=>p.category==='seismic')||[];
 if(!eq.length)return {active:false,reason:'Sin patrones sísmicos estáticos. Se conserva la revisión de las combinaciones originales.'};
 const r=raw.r??project?.r,mu=raw.mu??(r?r/2:undefined);
 if(mu==null&&r==null)return {active:false,reason:'Indica R para DBF o μ para DBD y repite la revisión.'};
 if(raw.r!=null&&raw.mu!=null||r!=null&&(!Number.isFinite(r)||r<1)||!Number.isFinite(mu)||mu<=0)
  throw Error('Indica solo R ≥ 1 o la ductilidad positiva del proyecto.');
 if(plan.secondOrder||plan.static.secondOrder)throw Error("No superponer Qi a un análisis de segundo orden.");
 const node=id=>plan.nodes.find(x=>x.id===id),cols=plan.elements.filter(e=>e.type==='column');
 const levels=[...new Set(cols.flatMap(e=>[node(e.start).z,node(e.end).z]))].sort((a,b)=>a-b);
 const base=levels[0],height=levels.at(-1)-base;
 if(!(height>0))throw Error('No hay pisos de columnas para P–Δ.');
 const source=p=>{
  const hits=cases.filter(c=>c.type==='linear_static'&&c.terms.length===1&&c.terms[0].pattern===p.id&&c.terms[0].factor===1);
  const found=s.cases?.filter(x=>x.case===hits[0]?.id);
  const row=found?.length===1&&found[0].status==='finished'&&found[0];
  if(hits.length!==1||!row)throw Error('Se necesita un caso lineal unitario verificado para '+p.id);
  return row;
 };
 const gravity=patterns.filter(p=>['dead','live'].includes(p.category)).map(source);
 if(!patterns.some(p=>p.category==='dead')||eq.length!==2)throw Error('Se requieren peso muerto y dos patrones sísmicos independientes X e Y.');
 if(cols.some(c=>node(c.start).z===base&&![0,1,2].every(i=>node(c.start).restraint?.[i])||
    node(c.start).x!==node(c.end).x||node(c.start).y!==node(c.end).y||
    levels.indexOf(node(c.end).z)!==levels.indexOf(node(c.start).z)+1||c.angle))
  throw Error('P–Δ requiere base sin traslaciones y columnas verticales ascendentes por planta y sin giro.');
 const rows=[],actions=[],byCombo=new Map();
 for(const pattern of eq){
  const lateral=source(pattern),forces=loads.filter(l=>l.pattern===pattern.id);
  const axis=forces[0]?.direction,k=['X','Y'].indexOf(axis);
  if(k<0||actions.some(a=>a.axis===axis)||forces.some(l=>l.type!=='nodal'||l.direction!==axis||!Number.isFinite(l.vector[k])||node(l.target).z<=base||!levels.includes(node(l.target).z)))
   throw Error('Cada eje necesita un patrón nodal horizontal por niveles.');
  const selected=combinations.filter(c=>c.purpose==='strength'&&c.terms.some(t=>t.case===lateral.case));
  const terms=selected.map(c=>c.terms.find(t=>t.case===lateral.case).factor);
  if(terms.some(f=>!Number.isFinite(f)||!f)||selected.some(c=>c.terms.filter(t=>t.case===lateral.case).length!==1))throw Error('Acción sísmica repetida o factor inválido.');
  if(!terms.some(f=>f>0)||!terms.some(f=>f<0))throw Error('Faltan ambos sentidos de resistencia para '+axis);
  selected.forEach((c,i)=>{
   if(c.terms.some(t=>t.case!==lateral.case&&!gravity.some(g=>g.case===t.case)))
    throw Error('Solo se admiten D, L y un eje sísmico por combinación.');
   if(byCombo.has(c.id))throw Error('Separa los dos ejes en las combinaciones de esta revisión.');
   byCombo.set(c.id,{axis,lateral,factor:terms[i]});
  });
  actions.push({axis,case:lateral.case,combinations:selected.map(c=>c.id)});
  let lower=0;
  for(let i=1;i<levels.length;i++){
   const z=levels[i],h=z-levels[i-1],floor=forces.filter(l=>node(l.target).z===z);
   const weight=floor.reduce((a,l)=>a+l.vector[k],0);
   if(Math.sign(weight)!==Math.sign(forces[0].vector[k])||!weight||floor.some(l=>l.vector[k]*weight<=0))throw Error('Revisa el reparto sísmico en la cota '+z);
   const u=floor.reduce((sum,l)=>sum+l.vector[k]*lateral.displacements.find(d=>d.node===l.target)?.u[k],0)/weight;
   const vertical=cols.filter(c=>node(c.start).z===levels[i-1]&&node(c.end).z===z);
   const p=vertical.reduce((sum,c)=>sum-gravity.reduce((a,g)=>a+at(g.frameForces,c.id,0)[0],0),0);
   const shear=Math.abs(forces.filter(l=>node(l.target).z>=z).reduce((a,l)=>a+l.vector[k],0));
   rows.push({axis,story:String(z),height:h,gravity:p,shear,drift:Math.abs(u-lower),z,u,omega:omega(mu,(z-base)/height)});
   lower=u;
  }
 }
 const stories=[...stabilityRows(rows).values()];
 const info={active:true,r:raw.mu==null?r:null,mu,base,height,first:(levels[1]-base)/height,actions,stories,stable:stories.every(t=>t.withinLimit),
  assumptions:'Piso por cota, cargas D + L sin mayorar. Desplazamiento ponderado por fuerzas nodales, confirmar equivalencia con el centro de masas. Base fija. φ° por sentido del caso sísmico elástico unitario en el eje del nudo. La gravedad se conserva en las combinaciones.'};
 if(!info.stable)return info;
 // El factor de estabilidad modifica únicamente la parte sísmica de la combinación.
 const adjusted={...s,combinations:s.combinations.map(c=>{
  const a=byCombo.get(c.case);if(!a)return c;
  return {...c,frameForces:c.frameForces.map(x=>{
   const b=plan.elements.find(b=>b.id===x.frame);
   const z=Math.max(node(b.start).z,node(b.end).z);
   const level=stories.find(t=>t.axis===a.axis&&t.z===z);
   if(!level)throw Error('Sin piso para '+x.frame);
   const hit=a.lateral.frameForces.filter(f=>f.frame===x.frame&&f.element===x.element&&Math.abs(f.station-x.station)<1e-6);
   const elastic=at(hit,x.frame,x.station);
   const e=elastic.map(v=>v*a.factor*level.amplification);
   return {...x,force:x.force.map((v,i)=>v+e[i]*(1-1/level.amplification)),seismic:{axis:a.axis,e,elasticM3:elastic[5],factor:a.factor,omega:level.omega,original:x.force}};
  })};
 })};
 return {...info,adjusted};
}
const {planesAt,project}=require('./rc-plane');
function joints(plan,beams,info){
 const node=id=>plan.nodes.find(n=>n.id===id);
 const result=[];
 for(const n of plan.nodes)for(const plane of planesAt(plan,n,beams))for(const action of info.actions){
  const {axis}=action,ends=[];
  if(!plane[axis.toLowerCase()])continue;
  for(const {b,start,sign} of plane.beams){
   if(plan.elements.find(e=>e.id===b.id).releases?.[start?'i':'j']?.m3)continue;
   const d=b.detail;
   if(!d.available||!d.lines[0].groups||!d.lines[1].groups){ends.push({id:b.id,pending:true});continue}
   const [top,bot]=d.lines,lever=d.h-2*(d.cover+d.tie)-(top.dia+bot.dia)/2;
   const mo=d.hingeCheck?d.hingeCheck.ends[start?0:1].axis:d.curvature?d.curvature.faces.map(f=>f.probable.peak.m):[top,bot].map(l=>1.25*l.n*Math.PI*l.dia**2/4*plan.rcBeams.fy*lever/1e6);
   const cuts=b.cuts.filter(c=>action.combinations.includes(c.combination)&&Math.abs(c.station-(start?0:b.length))<1e-6);
   ends.push({id:b.id,sign,mo,cuts,pending:!mo,hingePending:d.hingeCheck&&!d.hingeCheck.ok,extra:!d.curvature&&d.lines.length>2,slabPending:d.curvature?.notes.length});
  }
  if(!ends.length)continue;
  const item={node:n.id,axis,plane:{key:plane.key,x:plane.x,y:plane.y},beams:ends.map(e=>e.id)};
  result.push(item);
  if(ends.some(e=>e.pending||action.combinations.some(k=>e.cuts.filter(c=>c.combination===k).length!==1))){item.reason='Falta armado o corte único de extremo.';continue}
  // NEC-SE-HM 4.3.2b. Interpretación de Mreq según Paulay: acción lateral
  // elástica en el eje del nudo. Nunca dividir por el residuo G ± E.
  const sides=ends.map(e=>e.sign);
  if(ends.length>2||sides.includes(0)||new Set(sides).size!==sides.length){
   item.reason='Disposición de vigas ambigua en el eje.';continue;
  }
  item.directions=[];
  for(const sign of [-1,1]){
   const states=[];
   for(const combo of action.combinations){
    const faces=ends.map(e=>{
     const cut=e.cuts.find(c=>c.combination===combo),q=cut.seismic;
     if(q?.axis!==axis||!Number.isFinite(q.factor)||!q.factor||!Number.isFinite(q.elasticM3))
      throw Error('Falta acción elástica con signo en '+e.id+' · '+combo);
     const moment=sign*q.elasticM3;
     return {beam:e.id,sign:Math.sign(q.factor),side:e.sign,moment,total:cut.force[5],
      probable:e.mo[moment<0?0:1]};
    });
    if(faces.some(f=>f.sign!==faces[0].sign))throw Error('Sentidos incompatibles en '+combo);
    if(faces[0].sign===sign)states.push({combo,faces});
   }
   if(!states.length){item.reason='Falta un sentido sísmico.';break}
   const faces=states[0].faces;
   if(states.some(t=>t.faces.some((f,i)=>f.moment!==faces[i].moment)))throw Error('Corte elástico inconsistente en '+n.id);
   if(faces.some(f=>Math.abs(f.moment)<=1e-6||!(f.probable>0&&Number.isFinite(f.probable)))){
    item.reason='Momento sísmico no resoluble o capacidad ausente.';break;
   }
   if(faces.some(f=>Math.sign(f.moment)*f.side!==Math.sign(faces[0].moment)*faces[0].side)){
    item.reason='Las vigas no forman un mecanismo de giro compatible.';break;
   }
   const required=faces.reduce((sum,f)=>sum+Math.abs(f.moment),0);
   const probable=faces.reduce((sum,f)=>sum+f.probable,0);
   item.directions.push({sign,combo:states.map(t=>t.combo).join(', '),states,required,probable,
    ratio:probable/required,phi:Math.max(1,probable/required)});
  }
  if(item.directions.length===2)item.phi=Math.max(...item.directions.map(d=>d.phi));
  if(ends.some(e=>e.slabPending))item.slabPending=true;
  if(ends.some(e=>e.hingePending))item.hingePending=true;
  if(ends.some(e=>e.extra))item.curvaturePending=true;
 }
 return result;
}
function column(plan,b,cuts,info){
 if(!info?.stable)return;
 const node=id=>plan.nodes.find(n=>n.id===id),a=node(b.start),z=node(b.end);
 const base=plan.elements.find(e=>e.type==='column'&&node(e.start).x===a.x&&node(e.start).y===a.y&&node(e.start).z===info.base);
 const depth=Math.max(0,...plan.elements.filter(e=>e.type==='beam'&&[e.start,e.end].includes(z.id)).map(e=>plan.sections.find(s=>s.id===e.section).depth));
 const hc=z.z-a.z-depth;
 const directions=[];
 for(const act of info.actions){
  const matches=info.nodes.filter(j=>j.axis===act.axis&&[a.id,z.id].includes(j.node));
  const planes=new Map(matches.map(j=>[j.plane.key,j.plane]));
  if(!planes.size)planes.set(act.axis,{key:act.axis,x:+(act.axis==='X'),y:+(act.axis==='Y')});
  for(const plane of planes.values()){
  const oblique=!!(plane.x&&plane.y),v=plane.x?1:2,m=plane.x?5:4;
  const joint=matches.filter(j=>j.plane.key===plane.key);
  const phi=Math.max(0,...joint.map(j=>j.phi||0));
  const row={axis:act.axis,plane,oblique,v,m,phi,hc,partial:joint.length<(a.z===info.base?1:2)||
   joint.some(j=>!!(j.reason||j.hingePending||j.slabPending||j.curvaturePending))};
  directions.push(row);
  if(!base||!(hc>0)||!phi){row.reason='Sin viga resistente, altura libre o columna de base alineada.';continue}
  if(joint.some(j=>!j.phi)||joint.length!==(a.z===info.base?1:2)){
   row.reason='Falta un mecanismo verificable en un extremo de la columna.';continue;
  }
  const states=[];
  for(const combo of act.combinations){
   const atNode=id=>joint.find(j=>j.node===id)?.directions.find(d=>d.states.some(t=>t.combo===combo))?.phi;
   const top=atNode(z.id),bottom=a.z===info.base?top:atNode(a.id);
   if(!top||!bottom)throw Error('Falta factor por sentido en '+b.id+' · '+combo);
   const governing=Math.max(top,bottom);
   const group=cuts.filter(c=>c.combo===combo);
   const ends=[0,z.z-a.z].map(loc=>group.find(c=>Math.abs(c.station-loc)<1e-6));
   if(!ends.every(c=>c?.seismic))throw Error('Falta extremo sísmico de '+b.id);
   const baseVector=info.baseCuts.find(r=>r.id===base.id&&r.combo===combo);
   if(!baseVector)throw Error('Falta corte en la base de '+b.id);
   const ve=Math.max(...group.map(c=>Math.abs(project(c.seismic.e,plane).v)));
   const vBase=Math.abs(project(baseVector.e,plane).v);
   const shear=governing*ve+.1*info.mu*vBase;
   const axial=ends.map(c=>-c.force[0]);
   for(const c of group){
    const rel=(a.z+c.station-info.base)/info.height;
    const factor=omega(info.mu,Math.max(0,Math.min(1,rel)),info.first);
    const local=bottom+(top-bottom)*c.station/(z.z-a.z);
    const projection=project(c.seismic.e,plane);
    const demand={m,plane,projection,value:local*factor*Math.abs(projection.m),phi:local,omega:factor};
    if(oblique)(c.oblique??=[]).push(demand);
    else c.scp=demand;
   }
   states.push({combo,phi:governing,ve,vBase,shear,axial});
  }
  row.states=states;
  }
 }
 return directions;
}
function capacity(directions,probable,short){
 return directions?.map(d=>{
  if(!d.states)return d;
  const cases=d.states.map(t=>{
   const mo=t.axial.map(p=>probable.nominal(p,d.oblique?d.plane:d.m===5?3:2));
   const cap=mo.every(Number.isFinite)?(mo[0]+mo[1])/d.hc:null;
   const required=cap==null?null:d.oblique?Math.max(cap,t.shear):short?cap:Math.min(cap,t.shear);
   return {...t,mo,cap,required};
  });
  if(cases.some(c=>c.required==null))return {...d,reason:'Axial fuera de la superficie probable.'};
  const control=cases.reduce((a,b)=>a.required>=b.required?a:b);
  return {...d,states:cases,control};
 });
}
module.exports={prepare,omega,joints,column,capacity};
