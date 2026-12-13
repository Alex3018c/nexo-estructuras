/** Referencia de ensayo: cuatro columnas verticales, dos planos, geometría prismática RECT. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{frame2d}=require('../tests/reference/frame2d'),{frame2dSecondOrder}=require('../tests/reference/frame2d-second-order');
const fixturePath=path.join(__dirname,'../examples/rigideces-estaticas-0.10.estruct');
function verify(report){
 const m=JSON.parse(fs.readFileSync(fixturePath,'utf8')),hash=crypto.createHash('sha256').update(JSON.stringify(m)).digest('hex');
 if(report.status!=='passed'||report.sourceHash!==hash||report.staticResults?.cases.length!==3)throw Error('Informe incompatible con el ensayo de rigideces');
 const checks=[],summaries=[];
 function near(field,actual,expected,absolute,relative=1e-5){const tolerance=Math.max(absolute,Math.abs(expected)*relative),pass=Number.isFinite(actual)&&Number.isFinite(expected)&&Math.abs(actual-expected)<=tolerance;checks.push({field,actual,expected,tolerance,pass});if(!pass)throw Error(field+': '+actual+' / '+expected)}
 for(const out of report.staticResults.cases){
  const factors=new Map(m.loadSetup.cases.find(c=>c.id===out.case).terms.map(t=>[t.pattern,t.factor])),pd=out.analysisType==='p_delta_static',force=[0,0,0],moment=[0,0,0];
  for(const group of ['S0','S1','H0','H1']){
   const originals=m.nodes.filter(n=>n.id.startsWith(group+'_')),members=m.elements.filter(e=>e.id.startsWith(group+'_')),s=m.sections.find(s=>s.id===members[0].section),mat=m.materials.find(a=>a.id===s.material),A=s.depth*s.width,gamma=m.loadSetup.densities.find(d=>d.id===mat.id).gamma,E=mat.E*1000,nu=mat.type==='steel'?.3:.2,mods=members[0].modifiers||{},G=E/(2*(1+nu)),refs={};
   for(const direction of ['X','Y']){
    const idx=direction==='X'?0:1,inertia=direction==='X'?'i3':'i2',shear=direction==='X'?'shear2':'shear3',I=direction==='X'?s.width*s.depth**3/12:s.depth*s.width**3/12;
    const nodes=originals.map(n=>({id:n.id,x:direction==='X'?n.x:n.y,z:n.z,fixed:n.support==='fixed'}));
    const input={nodes,members:members.map(e=>{const q=[0,-gamma*A*(factors.get('G')||0)];for(const l of m.loadSetup.loads.filter(l=>l.type==='uniform'&&l.target===e.id)){if(l.direction===direction)q[0]+=l.value*(factors.get(l.pattern)||0);if(l.direction==='Z')q[1]+=l.value*(factors.get(l.pattern)||0)}return {...e,E,nu,A:A*(mods.area??1),I:I*(mods[inertia]??1),As:5*A/6*(mods[shear]??1),q}}),nodal:Object.fromEntries(nodes.map(n=>[n.id,[0,0,0]]))};
    for(const l of m.loadSetup.loads.filter(l=>l.type==='nodal'&&Object.hasOwn(input.nodal,l.target))){if(l.direction===direction)input.nodal[l.target][0]+=l.value*(factors.get(l.pattern)||0);if(l.direction==='Z')input.nodal[l.target][1]+=l.value*(factors.get(l.pattern)||0)}
    const ref=(pd?frame2dSecondOrder:frame2d)(input);refs[direction]=ref;
    for(const n of ref.nodes){const actual=out.displacements.find(d=>d.node===n.id);if(!actual)throw Error('Falta nodo '+n.id);near(out.case+'.'+n.id+'.'+direction,actual.u[idx],n.u[0],2e-9);near(out.case+'.'+n.id+'.Z.'+direction,actual.u[2],n.u[1],2e-9);near(out.case+'.'+n.id+'.rotation.'+direction,actual.rotation[direction==='X'?1:0],n.u[2]*(direction==='X'?-1:1),1e-9)}
    if(out.case==='LIN_F'){const h=10*(direction==='X'?1:.7),q=direction==='X'?1:.7,L=3,EI=E*I*(mods[inertia]??1),GAs=G*5*A/6*(mods[shear]??1),tip=out.displacements.find(d=>d.node===group+'_16');near(group+'.closedForm.'+direction,tip.u[idx],h*L**3/(3*EI)+q*L**4/(8*EI)+h*L/GAs+q*L**2/(2*GAs),2e-9);near(group+'.closedForm.rotation.'+direction,tip.rotation[direction==='X'?1:0],(h*L**2/(2*EI)+q*L**3/(6*EI))*(direction==='X'?1:-1),1e-9)}
   }
   const rx=refs.X.nodes[0].reaction,ry=refs.Y.nodes[0].reaction,base=originals[0];force[0]+=rx[0];force[1]+=ry[0];force[2]+=rx[1];moment[0]+=ry[2]+base.y*rx[1];moment[1]+=-rx[2]-base.x*rx[1];moment[2]+=base.x*ry[0]-base.y*rx[0];
   const tip=out.displacements.find(d=>d.node===group+'_16');summaries.push({case:out.case,group,u:tip.u,rotation:tip.rotation,iterationsX:refs.X.iterations||0,iterationsY:refs.Y.iterations||0});
  }
  const [x,y,z]=out.reference,shift=[y*force[2]-z*force[1],z*force[0]-x*force[2],x*force[1]-y*force[0]];
  for(let i=0;i<3;i++){near(out.case+'.reaction.'+i,out.reaction[i],force[i],1e-5,1e-6);near(out.case+'.moment.'+i,out.reactionMoment[i],moment[i]-shift[i],1e-4,1e-6)}
 }
 near('selfWeight.unchanged',report.selfWeightReadback.reduce((s,e)=>s+e.modelWeight,0),45,1e-8);
 if(report.stabilityScreen?.cases.length!==1||report.stabilityScreen.cases[0].negativeStiffnessEigenvalues!==0)throw Error('Falta control básico de rigidez');
 return {application:'0.10.0',status:'passed',sourceHash:hash,etabs:report.etabsFileVersion,bridgeChecks:report.comparisons.length,independentChecks:checks.length,reference:'Timoshenko en planos XZ/YZ con A, As e I reducidas e iteración geométrica independiente; fórmulas cerradas de punta lineal. Torsión solo contrastada por asignación/lectura, sin ensayo de respuesta torsional.',tolerances:'Traslaciones max(2e-9 m,1e-5 relativo); giros max(1e-9 rad,1e-5 relativo); reacciones max(1e-5 kN,1e-6 relativo), momentos max(1e-4 kNm,1e-6 relativo).',selfWeight:45,summaries,checks};
}
if(require.main===module){const [input,output]=process.argv.slice(2);if(!input||!output)throw Error('Indica informe y archivo nuevo de evidencia');const result=verify(JSON.parse(fs.readFileSync(input,'utf8').replace(/^\uFEFF/,'')));fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:result.status,checks:result.independentChecks,summaries:result.summaries}))}
module.exports={verify};
