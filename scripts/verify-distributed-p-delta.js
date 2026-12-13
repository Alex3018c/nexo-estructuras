/** node scripts/verify-distributed-p-delta.js informe.json evidencia-nueva.json */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{frame2d}=require('../tests/reference/frame2d'),{frame2dSecondOrder}=require('../tests/reference/frame2d-second-order'),{portalInput}=require('../tests/reference/portal-input');
function verify(report){
 const model=JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/porticos-p-delta-0.9.estruct'),'utf8')),hash=crypto.createHash('sha256').update(JSON.stringify(model)).digest('hex');
 if(report.status!=='passed'||report.sourceHash!==hash||report.staticResults?.cases.length!==6)throw Error('Informe incompatible con el ensayo de pórticos');
 const checks=[],summaries=[];function near(field,actual,expected,absolute,relative){const tolerance=Math.max(absolute,Math.abs(expected)*relative),pass=Number.isFinite(actual)&&Math.abs(actual-expected)<=tolerance;checks.push({field,actual,expected,tolerance,pass});if(!pass)throw Error(field+': '+actual+' / '+expected)}
 for(const out of report.staticResults.cases){
  const pd=out.analysisType==='p_delta_static',force=[0,0,0],moment=[0,0,0],steelTips=[];
  for(const group of ['A8','A16','H16']){
   const input=portalInput(model,group,out.case),ref=(pd?frame2dSecondOrder:frame2d)(input);
   for(const n of ref.nodes){const actual=out.displacements.find(d=>d.node===n.id);if(!actual)throw Error('Falta nodo');near(out.case+'.'+n.id+'.Ux',actual.u[0],n.u[0],2e-9,1e-5);near(out.case+'.'+n.id+'.Uz',actual.u[2],n.u[1],2e-9,1e-5);near(out.case+'.'+n.id+'.Ry',actual.rotation[1],-n.u[2],1e-9,1e-5);const original=input.nodes.find(a=>a.id===n.id);if(original.fixed){const [fx,fz,theta]=n.reaction;force[0]+=fx;force[2]+=fz;moment[0]+=original.y*fz;moment[1]+=-theta+original.z*fx-original.x*fz;moment[2]-=original.y*fx}}
   for(const e of ref.members){const definition=input.members.find(a=>a.id===e.id),axis=definition.type==='column'?-1:1;for(const [station,indices,sign] of [[0,[0,1,2],-1],[e.length,[3,4,5],1]]){const row=out.frameForces.find(r=>r.frame===e.id&&Math.abs(r.station-station)<1e-7);if(!row)throw Error('Falta extremo');const expected=[sign*e.endForce[indices[0]],sign*axis*e.endForce[indices[1]],sign*axis*e.endForce[indices[2]]];[0,1,5].forEach((component,j)=>near(out.case+'.'+e.id+'.'+station+'.'+['P','V2','M3'][j],row.force[component],expected[j],1e-5,1e-5))}}
   const node=group+'_I'+(group==='A8'?8:16),tip=out.displacements.find(d=>d.node===node);summaries.push({case:out.case,group,node,ux:tip.u[0],uz:tip.u[2],ry:tip.rotation[1],referenceUx:ref.nodes.find(n=>n.id===node).u[0],referenceIterations:ref.iterations||0});if(group!=='H16')steelTips.push(tip.u[0]);
  }
  const [x,y,z]=out.reference,shift=[y*force[2]-z*force[1],z*force[0]-x*force[2],x*force[1]-y*force[0]];
  for(let j=0;j<3;j++){near(out.case+'.reaction.'+j,out.reaction[j],force[j],1e-5,1e-6);near(out.case+'.reactionMoment.'+j,out.reactionMoment[j],moment[j]-shift[j],1e-4,1e-6)}
  near(out.case+'.mesh8vs16',steelTips[0],steelTips[1],1e-8,1e-4);
 }
 const own=report.selfWeightReadback.reduce((s,v)=>s+v.modelWeight,0);near('selfWeight.total',own,56.25,1e-8,1e-8);
 if(!report.stabilityScreen||report.stabilityScreen.cases.length!==3||report.stabilityScreen.cases.some(c=>c.negativeStiffnessEigenvalues!==0))throw Error('Control del solver incompleto');
 return {application:'0.9.0',status:'passed',sourceHash:hash,etabs:report.etabsFileVersion,bridgeChecks:report.comparisons.length,independentChecks:checks.length,model:{nodes:123,bars:120,cases:6},selfWeight:own,reference:'Pórticos planos con rigidez Timoshenko y geométrica integrada a tres puntos, axial medio actualizado por iteración; sin rigideces leídas de ETABS. theta=-Ry.',tolerances:'Traslaciones max(2e-9 m,1e-5 relativo); giros max(1e-9 rad,1e-5 relativo); esfuerzos extremos max(1e-5 kN o kNm,1e-5 relativo); mallas max(1e-8 m,0.01% relativo).',summaries,checks};
}
if(require.main===module){const [input,output]=process.argv.slice(2);if(!output)throw Error('Indica informe y evidencia nueva');const result=verify(JSON.parse(fs.readFileSync(input,'utf8').replace(/^\uFEFF/,'')));fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:result.status,checks:result.independentChecks,summaries:result.summaries}))}module.exports={verify};
