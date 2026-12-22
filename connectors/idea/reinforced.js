'use strict';
const {solveBaseContact} = require('../etabs/base-contact');
const {concreteReview} = require('./base-sizing');
const {reinforcedGeometry, concreteFc_MPa, bearingLimit_MPa} = require('../../idea-pedestal');

// Hipótesis de ensayo en mm, MPa y N. F1554 Gr.105, 1 1/4"-7 UNC.
const diameter = 31.75, hole = 38, fu = 861, fy = 345, weld = 12;
const area = Math.PI / 4 * (diameter - .9743 * 25.4 / 7) ** 2;
const tension = .75 * .60 * fu * area / 1000, shear = .75 * .35 * fu * area / 1000;
const sum = a => a.reduce((x,y) => x+y,0);

function pattern(section, geometry) {
  const {side, count, embedment} = geometry;
  const h = geometry.outer ?? side/2 - 90, r = geometry.inner ?? h - 150;
  const d = section.depth*500, w = section.width*500;
  if (section.flangeThickness*1000 < weld+2 || w < 115 || d+110 > (count===8?r:h) || w+110 > h)
    throw Error('Perfil fuera de la geometría de rigidizadores. Revisa ancho, fondo y espesor de ala.');
  const anchors = [], ribs = [];
  for (const i of [-1,1]) for (const j of [-1,1]) {
    const rows = count===8 ? [[h,r,w-85],[r,h,w-30]] : [[h,h,w-35]];
    for (const [x,y,start] of rows) {
      const length = Math.hypot(x-d,y-start);
      const k = 1-75/length;
      anchors.push({x:i*x,y:j*y,diameter,embedment});
      ribs.push({x0:i*d,y0:j*start,x1:i*(d+k*(x-d)),y1:j*(start+k*(y-start)),
        length:length-75,height:geometry.ribHeight ?? (count===8?750:400),thickness:16});
    }
  }
  return {anchors,ribs};
}

// Grupo elástico de uniones verticales. No se suma el filete de pie de columna.
// Cada cartela se comprueba como ménsula con la resultante en la punta.
function ribChecks(ribs,[vx,vy,n,mx,my,t],leg=weld) {
  const xx = sum(ribs.map(p=>p.x0**2)), yy = sum(ribs.map(p=>p.y0**2));
  let stiffener=0, weldRatio=0,critical=null,index=0;
  for (const {x0:x,y0:y,height:H,length:L,thickness:b} of ribs) {
    index++;
    const vertical = Math.abs(n*1000/ribs.length + mx*1e6*y/yy - my*1e6*x/xx);
    const lateral = Math.hypot(vx*1000/ribs.length-t*1e6*y/(xx+yy),vy*1000/ribs.length+t*1e6*x/(xx+yy));
    const moment = vertical*L + lateral*H;
    const force = Math.hypot(vertical,lateral);
    stiffener = Math.max(stiffener, (6*moment/H**2 + 1.5*force/H/.6)/(.9*fy*b));
    for (const line of [H,L]) {
      const effective=line-2*leg;
      if(effective<4*leg||effective>100*leg)throw Error('Longitud de filete fuera del intervalo de diseño.');
      const demand=force/effective+6*moment/effective**2;
      const capacity=2*.707*leg*.75*.6*490;
      if(!critical||demand/capacity>weldRatio){
        weldRatio=demand/capacity;
        critical={rib:index,line:line===H?'ala':'placa',leg_mm:leg,effective_mm:effective,
          force_N:force,moment_Nmm:moment,demand_N_mm:demand,capacity_N_mm:capacity};
      }
    }
  }
  return {stiffener,weld:weldRatio,critical};
}

// AISC 360-10 J2. Dos filetes continuos E70 en la cartela.
// Longitud útil conservadora descontando un cateto en cada extremo.
// Sin aumento por dirección de carga. Se conserva el modelo elástico de grupo.
function sizeWeld(ribs,section,rows,firstLeg=12,fixed){
  const thin=Math.min(section.flangeThickness*1000,...ribs.map(r=>r.thickness));
  const min=thin<=6?3:thin<=13?5:thin<=19?6:8;
  const max=Math.floor(thin-2);
  const trials=[];
  if(fixed!==undefined&&(!Number.isFinite(fixed)||fixed<min||fixed>Math.min(max,14)))throw Error('Filete manual incompatible con el espesor de cartela o ala.');
  for(let leg=fixed??Math.max(firstLeg,min);leg<=max;leg++){
    const checks=rows.map(row=>ribChecks(ribs,row.reactionAtPlate_kN_kNm,leg));
    const ratio=Math.max(...checks.map(c=>c.weld));
    trials.push({leg_mm:leg,ratio});
    if(fixed!==undefined||ratio<=.90||leg===max||leg===14){
      for(const [i,row] of rows.entries()){
        row.checks.weld=checks[i].weld;
        row.weldDetail=checks[i].critical;
      }
      return {leg_mm:leg,min_mm:min,max_mm:max,target:.90,ratio,trials,electrode_MPa:490};
    }
  }
  throw Error('Espesor incompatible con los filetes de cartela.');
}

// Tamiz geométrico, no una resistencia. Unión de proyecciones individuales
// de pernos traccionados, recortada por las cuatro caras del pedestal.
function projectedArea(anchors,bolts,[width,depth],embedment) {
  const reach=1.5*embedment, X=depth*500, Y=width*500;
  const boxes=anchors.filter((a,i)=>bolts[i].totalTension_kN>1e-7).map(({x,y})=>
    [Math.max(-X,x-reach),Math.min(X,x+reach),Math.max(-Y,y-reach),Math.min(Y,y+reach)]);
  const cuts=[...new Set(boxes.flatMap(b=>b.slice(0,2)))].sort((a,b)=>a-b);
  let area=0;
  for(let i=1;i<cuts.length;i++){
    let last=-Infinity;
    for(const [,,a,b] of boxes.filter(r=>r[0]<cuts[i]&&r[1]>cuts[i-1]).sort((a,b)=>a[2]-b[2])){
      area+=(cuts[i]-cuts[i-1])*Math.max(0,b-Math.max(last,a));
      last=Math.max(last,b);
    }
  }
  return {active:boxes.length,union_mm2:area,isolatedSum_mm2:boxes.length*4*reach**2};
}

function reinforced(section, assignment, cases, joint = [], trial) {
  const family = assignment.family, geometry = reinforcedGeometry(family,assignment.baseSeries);
  if (!geometry) throw Error('Familia de placa desconocida.');
  const {side,embedment,pedestal} = geometry;
  const pedestal_m = [assignment.pedestalWidth,assignment.pedestalDepth,assignment.pedestalHeight];
  if (pedestal_m.some((v,i)=>!Number.isFinite(v)||v<[pedestal.pedestalWidth,pedestal.pedestalDepth,pedestal.pedestalHeight][i]))
    throw Error(family+' requiere pedestal mínimo de '+Object.values(pedestal).join(' × ')+' m. Aplica la sugerencia.');
  const {anchors,ribs} = pattern(section, geometry);
  if(trial){
    if(![12,14,16].includes(trial.rib)||![19,22,25,55,60].includes(trial.plate)||
       ![8,10,12].includes(trial.firstLeg)||!Number.isFinite(trial.height)||trial.height<=0)
      throw Error('Variante de ensayo incompatible.');
    for(const rib of ribs){
      if(trial.height>rib.height||trial.height<.75*rib.height||trial.rib<16&&Math.max(trial.height,rib.length)>25*trial.rib)
        throw Error('Cartela fuera del intervalo experimental.');
      rib.thickness=trial.rib;
      rib.height=trial.height;
    }
  }
  const polar = sum(anchors.map(p=>p.x**2+p.y**2));
  const coordinates = anchors.map(p=>[p.x/1000,p.y/1000]);
  const outer = geometry.outer ?? side/2-90;
  const edge = Math.min(...pedestal_m.slice(0,2))*500-outer;
  const nearest = Math.min(...anchors.flatMap((a,i)=>anchors.slice(i+1).map(b=>Math.hypot(a.x-b.x,a.y-b.y))));
  const gross = Math.min(150,nearest,side-2*outer);
  const toe = side/2-outer+diameter/2, arm = 75-diameter/2, strip = gross-hole;
  if (strip<=0 || edge<=diameter/2) throw Error('Sin espacio para anclajes.');
  const delta = strip/gross, pryingFactor = delta/(1+delta)*arm/toe;
  const span = (side-Math.min(section.depth,section.width)*1000)/2;
  function evaluate({id,forces}, thickness) {
    const {N,Vy,Vz,Mx,My,Mz} = forces;
    // Reacción equivalente en X,Y,Z al pie de la placa. X sigue el canto.
    const actions = [-Vz,Vy,-N,Mz-Vy*thickness/1000,-My-Vz*thickness/1000,-Mx].map(v=>v/1000);
    const [vx,vy,n,,,t] = actions;
    const contact = solveBaseContact({side:side/1000,coordinates,anchorArea:area*1e-6*8*500/embedment},actions);
    const bolts = anchors.map(({x,y},i)=>{
      const direct = contact.tensions[i];
      return {anchor:i+1,directTension_kN:direct,prying_kN:direct*pryingFactor,
        totalTension_kN:direct*(1+pryingFactor),
        shear_kN:Math.hypot(vx/anchors.length-t*1000*y/polar,vy/anchors.length+t*1000*x/polar)};
    });
    const concrete = concreteReview(bolts,assignment.concreteAnchorage);
    concrete.projection=projectedArea(anchors,bolts,pedestal_m,embedment);
    const strength = .9*fy*thickness**2/4;
    const {stiffener,weld:initialWeld}=ribChecks(ribs,actions);
    const checks = {stiffener,weld:initialWeld,bearing:contact.maximumPressure/bearingLimit_MPa,
      plateStrip:(contact.maximumPressure*span**2/2+contact.anchorTension*1000*(1+pryingFactor)*75/strip)/strength,
      anchorSteel:Math.max(...bolts.map(a=>a.totalTension_kN/tension+a.shear_kN/shear)),
      pryingBoltLine:contact.anchorTension*pryingFactor*1000*toe/(strength*strip)};
    if (concrete.ratio!==undefined) checks.anchorConcrete=concrete.ratio;
    if (!Object.values(checks).every(Number.isFinite)) throw Error('Revisión de placa no finita.');
    return {combination:id,forces_N_Nm:forces,reactionAtPlate_kN_kNm:actions,
      bearingCompression_kN:Math.max(0,n+concrete.groupTension_kN),pressure_MPa:contact.maximumPressure,
      residual:contact.residual,anchors:bolts,concrete,checks};
  }
  let thickness_mm, combinations, jointCombinations, all;
  const fixed=assignment.plateThickness_mm;
  if(assignment.projection_mm!==undefined)throw Error('El vuelo manual solo se admite en BP1.');
  if(fixed!==undefined&&(!Number.isFinite(fixed)||fixed<19||fixed>100))throw Error('Espesor manual fuera de 19–100 mm para placa reforzada.');
  if(trial&&(fixed!==undefined||assignment.fillet_mm!==undefined))throw Error('Retira los valores manuales antes de optimizar esta placa.');
  for (const size of fixed!==undefined?[fixed]:trial?[trial.plate]:[25,32,40,50,60,70,80,90,100]) {
    thickness_mm=size;
    combinations=cases.map(c=>evaluate(c,size));
    jointCombinations=joint.map(c=>({...evaluate(c,size),source:'reaccion_nudo'}));
    all=combinations.concat(jointCombinations);
    if (all.every(c=>c.checks.plateStrip<=1&&c.checks.pryingBoltLine<=1)) break;
  }
  const weldDesign=sizeWeld(ribs,section,all,trial?.firstLeg,assignment.fillet_mm);
  const governing = all.flatMap(c=>Object.entries(c.checks).map(([check,ratio])=>
    ({combination:c.combination,check,ratio,...(c.source?{source:c.source}:{})}))).reduce((a,b)=>a.ratio>=b.ratio?a:b);
  const peak = all.reduce((a,b)=>a.bearingCompression_kN>=b.bearingCompression_kN?a:b);
  const steelVolume = side**2*thickness_mm + sum(ribs.map(r=>r.length*r.height*r.thickness)) +
    anchors.length*Math.PI*diameter**2/4*(embedment+thickness_mm);
  return {family,...(assignment.baseSeries ? {baseSeries:assignment.baseSeries} : {}),
    steelEstimate_kg:steelVolume*7.85e-6,edge_mm:edge,spacing_mm:nearest,
    width_mm:side,depth_mm:side,thickness_mm,weld_mm:weldDesign.leg_mm,plateFy_MPa:fy,concreteFc_MPa,pedestal_m,
    anchorGrade:'ASTM F1554 Gr.105 1-1/4"-7 UNC',anchorArea_mm2:area,anchorFu_MPa:fu,
    anchorDiameter_mm:diameter,anchorEmbedment_mm:embedment,hole_mm:hole,anchors_mm:anchors,stiffeners_mm:ribs,
    pending:[...(edge<1.5*embedment&&!assignment.castInHead?['Borde inferior a 1,5 hef. Verificar el grupo con esta geometría según NEC-SE-AC y Apéndice D de ACI 318.']:[]),
      'Predimensionamiento experimental. Confirmar ficha del grupo, hormigón y requisitos sísmicos.',
      'Verificar en Connection contacto, pandeo, soldaduras, ala local, holguras y montaje.'],
    review:{weldDesign,status:governing.ratio>1?'requiere_ajuste':'revision_incompleta',governing,combinations,jointCombinations,
      concreteDesignResistance_kN:assignment.concreteAnchorage??null,additionalStrength:cases.length>1,
      recommendedPedestal:{...pedestal,compression_kN:peak.bearingCompression_kN,compressionCombination:peak.combination},
      prying:{model:'Franja entre punta de rigidizador y perno',toeArm_mm:toe,loadArm_mm:arm,netWidthRatio:delta,pryingFactor}}};
}
module.exports = {reinforced,projectedArea,sizeWeld};
