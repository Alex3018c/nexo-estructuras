'use strict';
// NEC-SE-AC, bases de columnas. ACI 318M-11, Apéndice D.
// Hormigón normal fisurado, condición B, cabeza circular rígida preinstalada.
// Geometría en mm, fc en MPa. Las resistencias ya incluyen phi y están en kN.
const {projectedArea} = require('./reinforced');
const {useRatio} = require('../etabs/galpon-anchors');
const phi = .70;
const sum = (a,f) => a.reduce((v,p)=>v+f(p),0);
const span = a => Math.max(...a)-Math.min(...a);
const worst = a => a.reduce((x,y)=>x.ratio>=y.ratio?x:y);
const edgeFactor = (c,h) => Math.min(1,.7+.3*c/(1.5*h));
function eccentricity(group,key,h) {
  const total=sum(group,p=>p.load);
  const e=total ? Math.abs(sum(group,p=>p.load*p[key])/total-sum(group,p=>p[key])/group.length) : 0;
  return 1/(1+2*e/(3*h));
}
function check(mode,group,capacity_kN,info={}) {
  const demand_kN=sum(group,p=>p.load);
  if (!(capacity_kN>0 && Number.isFinite(capacity_kN+demand_kN) && demand_kN>=0))
    throw Error('Demanda o resistencia de anclaje inválida.');
  return {mode,anchors:group.map(p=>p.id),demand_kN,capacity_kN,ratio:demand_kN/capacity_kN,...info};
}
// Revisar también los pernos aislados. No sumar áreas de conos desconectados.
function groups(points,adjacent) {
  const out=points.map(p=>[p]), remaining=new Set(points);
  while (remaining.size) {
    const cluster=[remaining.values().next().value];
    remaining.delete(cluster[0]);
    for (const a of cluster) for (const b of remaining) if (adjacent(a,b)) {
      cluster.push(b);
      remaining.delete(b);
    }
    if (cluster.length>1) out.push(cluster);
  }
  return out;
}

function reviewAnchors(detail,{castInHead:head}) {
  const {anchorDiameter_mm:d,anchorEmbedment_mm:h,concreteFc_MPa:fc,pedestal_m,review}=detail;
  // Error radial independiente en cada perno. Se retraen las caras para
  // el cálculo de hormigón. La jaula se verifica aparte contra la suma.
  const rod=head?.rodTolerance_mm??0,cage=head?.cageTolerance_mm??0;
  if(![rod,cage].every(v=>Number.isFinite(v)&&v>=0)||Boolean(rod)!==Boolean(cage))
    throw Error('Tolerancias de montaje incompletas.');
  const reduced=pedestal_m.map((m,i)=>i===2?m:m-2*rod/1000);
  const [Y,X,H]=reduced.map(m=>m*500);
  const r=detail.anchorPitch_mm/2;
  // BP1 usa los ejes locales del perfil. Transformación al pedestal (b,-a).
  const points=(detail.anchors_mm??[[-r,r],[-r,-r],[r,-r],[r,r]].map(([x,y])=>({x,y})))
    .map(({x,y},i)=>({id:i+1,x,y,edge:Math.min(X-Math.abs(x),Y-Math.abs(y))}));
  const spacing=Math.min(...points.flatMap((a,i)=>points.slice(i+1).map(b=>Math.hypot(a.x-b.x,a.y-b.y))));
  const edge=Math.min(...points.map(p=>p.edge));
  if (!(spacing>0&&edge>0&&h>0&&fc>0&&2*H>h)) throw Error('Pernos fuera del pedestal.');
  const minSpacing=Math.max((head?.torqued?6:4)*d,head?.diameter_mm??d);
  const minEdge=head?Math.max(head.torqued?6*d:0,head.cover_mm+head.diameter_mm/2):d/2;
  const play=(detail.hole_mm-d)/2;
  if(rod&&!(play>0))throw Error('Sin holgura para el vástago del perno.');
  const geometry=Math.max((minSpacing+2*rod)/spacing,minEdge/edge,rod?rod/play:0,(h+(head?head.thickness_mm+head.cover_mm:0))/(2*H));
  review.anchorage={status:geometry>1?'geometria_incompatible':head?'evaluado_estatico':'faltan_datos',
    head:head??null,spacing_mm:spacing,minSpacing_mm:minSpacing,edge_mm:edge+rod,minEdge_mm:minEdge,
    mounting:rod?{rod_mm:rod,cage_mm:cage,reserve_mm:rod+cage,clearHole_mm:play-rod,
      spacing_mm:spacing-2*rod,edge_mm:edge}:null,
    points,phi,standard:'NEC-SE-AC · ACI 318M-11 D · fisurado normal B'};
  function govern(row,key,value) {
    row.checks[key]=value;
    if (value>review.governing.ratio) review.governing={check:key,ratio:value,combination:row.combination,
      ...(row.source?{source:row.source}:{})};
  }
  for (const row of [...review.combinations,...review.jointCombinations??[]]) {
    govern(row,'anchorGeometry',geometry);
    if(detail.family==='BP8R'||detail.family==='BP4R'){
      // AISC 360-10 J3.2, J3.6 y J3.7, rosca en plano de corte.
      // Se conserva además el filtro original sobre área resistente neta.
      const area=Math.PI*d*d/4,rt=.75*.75*detail.anchorFu_MPa*area/1000;
      const rv=.75*.45*detail.anchorFu_MPa*area/1000;
      const checks=row.anchors.map(b=>{
        const n=b.totalTension_kN/rt,v=b.shear_kN/rv;
        return {anchor:b.anchor,tension:n,shear:v,ratio:Math.max(n,v,(n+v)/1.3)};
      });
      row.threadedSteel={area_mm2:area,tension_kN:rt,shear_kN:rv,critical:worst(checks)};
      govern(row,'anchorJ3',row.threadedSteel.critical.ratio);
    }
    if (!head) continue;
    const net=Math.PI/4*(head.diameter_mm**2-d**2);
    const tension=[],shear=[];
    const loaded=points.map((p,i)=>({...p,load:row.anchors[i].totalTension_kN}));
    const sheared=points.map((p,i)=>({...p,load:row.anchors[i].shear_kN}));
    // D.5.2 y D.6.3. Para tres o más caras próximas se conserva también
    // el límite con profundidad real, tomando la menor resistencia.
    function cone(group,pry) {
      const edges=[X-Math.max(...group.map(p=>p.x)),X+Math.min(...group.map(p=>p.x)),
        Y-Math.max(...group.map(p=>p.y)),Y+Math.min(...group.map(p=>p.y))];
      const close=edges.filter(c=>c<1.5*h);
      const depths=[h];
      if (close.length>=3) depths.push(Math.min(h,Math.max(Math.max(...close)/1.5,
        span(group.map(p=>p.x))/3,span(group.map(p=>p.y))/3)));
      return worst(depths.map(he=>{
        const area=projectedArea(group,group.map(()=>({totalTension_kN:1})),reduced,he).union_mm2;
        const ed=edgeFactor(Math.min(...edges),he);
        const ec=eccentricity(group,'x',he)*eccentricity(group,'y',he);
        const basic=10*Math.sqrt(fc)*he**1.5;
        const k=pry&&h>=65?2:1;
        return check(pry?'desprendimiento':'cono',group,phi*k*basic*area/(9*he**2)*ed*ec/1000,
          {area_mm2:area,hef_mm:he,ed,ec});
      }));
    }
    const overlap=(a,b)=>Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y))<3*h;
    for (const g of groups(loaded.filter(p=>p.load>0),overlap)) tension.push(cone(g,false));
    for (const g of groups(sheared,overlap)) shear.push(cone(g,true));
    for (const a of loaded) tension.push(check('extraccion',[a],phi*8*net*fc/1000));
    const {Vy,Vz,Mx}=row.forces_N_Nm;
    // D.5.4 y D.6.2. Transferencia conservadora a la fila más cercana.
    // Sin fricción ni cancelación favorable del par con el cortante directo.
    for (const [axis,b,L,W,v,w] of [['x','y',X,Y,Vz,Vy],['y','x',Y,X,Vy,Vz]]) {
      for (const sign of [-1,1]) {
        const face=axis.toUpperCase()+(sign>0?'+':'-');
        const c=L-Math.max(...points.map(p=>sign*p[axis]));
        const line=loaded.filter(p=>sign*p[axis]===L-c || Math.abs(L-sign*p[axis]-c)<1e-7);
        if (h>2.5*c) for (const g of groups(line,(a,z)=>Math.abs(a[b]-z[b])<6*c)) {
          const corner=Math.min(...g.map(p=>W-Math.abs(p[b])));
          const reduction=Math.min(1,(1+corner/c)/4);
          const factor=1+span(g.map(p=>p[b]))/(6*c);
          tension.push(check('rotura_lateral',g,phi*13*c*Math.sqrt(net*fc)*factor*reduction/1000,{face}));
        }
        const inertia=sum(line,p=>p[b]**2);
        const basic=Math.min(.6*Math.min(8,h/d)**.2*Math.sqrt(d),3.7)*Math.sqrt(fc)*c**1.5;
        const height=Math.min(2*H,1.5*c);
        for (const parallel of [false,true]) {
          const forces=line.map(p=>({...p,load:Math.abs(parallel?w:v)/1000/line.length+
            (parallel||!Mx?0:Math.abs(Mx*p[b]/inertia))}));
          for (const g of groups(forces,(a,z)=>Math.abs(a[b]-z[b])<3*c)) {
            const coords=g.map(p=>p[b]);
            const length=Math.min(W,Math.max(...coords)+1.5*c)-Math.max(-W,Math.min(...coords)-1.5*c);
            const area=length*height;
            const ed=parallel?1:edgeFactor(W-Math.max(...coords.map(Math.abs)),c);
            const ec=eccentricity(g,b,c);
            const capacity=phi*basic*area/(4.5*c*c)*ed*ec*Math.sqrt(1.5*c/height)*(parallel?2:1)/1000;
            shear.push(check(parallel?'paralelo':'borde',g,capacity,{face,c_mm:c,area_mm2:area,ed,ec}));
          }
        }
      }
    }
    const N=worst(tension),V=worst(shear);
    const ratio=useRatio(N.ratio,V.ratio);
    row.anchorage={tension:N,shear:V,ratio,modes:Object.fromEntries(
      [...new Set([...tension,...shear].map(c=>c.mode))].map(k=>[k,worst([...tension,...shear].filter(c=>c.mode===k))]))};
    govern(row,'anchorCCD',ratio);
  }
  if (review.governing.ratio>1) review.status='requiere_ajuste';
  else review.status='revision_incompleta';
  if(!rod)detail.pending.push('No se han declarado reservas radiales para montaje de pernos y armado.');
  detail.pending.push(head?'Confirmar rigidez y conexión de la cabeza, montaje, armado y acciones sísmicas. Cotejar el detalle generado con el anclaje especificado en IDEA.':
    'Faltan datos de la cabeza preinstalada y del montaje para comprobar el hormigón.');
}
module.exports={reviewAnchors};
