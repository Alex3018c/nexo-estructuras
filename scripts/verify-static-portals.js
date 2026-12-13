/** Compara el ensayo ETABS con una referencia plana separada, sin usar propiedades
 * leídas del motor para construir su rigidez. Uso: node scripts/verify-static-portals.js informe.json evidencia.json
 */
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{frame2d}=require('../tests/reference/frame2d');
const fixture=()=>JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/porticos-estaticos-0.7.estruct'),'utf8'));
function verify(report){
 const model=fixture(),checks=[];if(report.status!=='passed'||report.staticResults?.status!=='passed')throw Error('El análisis no terminó correctamente');
 if(report.sourceHash!==crypto.createHash('sha256').update(JSON.stringify(model)).digest('hex'))throw Error('El informe no corresponde al archivo de ensayo');
 function near(field,actual,expected,absolute,unit){const tolerance=Math.max(absolute,Math.abs(expected)*1e-6),pass=Number.isFinite(actual)&&Math.abs(actual-expected)<=tolerance;checks.push({field,actual,expected,tolerance,unit,pass});if(!pass)throw Error(field+': '+actual+' / '+expected)}
 const summaries=[];
 for(const group of ['ART','RIG','HOR'])for(const id of ['G','X']){
  const nodes=model.nodes.filter(n=>n.id.startsWith(group+'_')).map(n=>({...n,fixed:n.support==='fixed'})),E=group==='HOR'?24e6:2e8,nu=group==='HOR'?.2:.3,gamma=group==='HOR'?24:77,A=.09,I=.3**4/12;
  const members=model.elements.filter(e=>e.id.startsWith(group+'_')).map(e=>({...e,E,nu,A,I,As:5*A/6,releaseI:e.releases?.i.m3,releaseJ:e.releases?.j.m3,q:id==='G'?[0,-gamma*A-(e.type==='beam'?5:0)]:[0,0]}));
  const ref=frame2d({nodes,members,nodal:id==='X'?{[group+'_TI']:[10,0,0]}:{}}),out=report.staticResults.cases.find(c=>c.case===id);if(!out)throw Error('Falta caso '+id);
  for(const n of ref.nodes){const actual=out.displacements.find(d=>d.node===n.id);if(!actual)throw Error('Falta nodo '+n.id);const u=[actual.u[0],actual.u[2],-actual.rotation[1]];u.forEach((v,i)=>near(group+'.'+id+'.'+n.id+'.'+['Ux','Uz','theta=-Ry'][i],v,n.u[i],1e-10,i===2?'rad':'m'))}
  for(const member of ref.members){const input=members.find(e=>e.id===member.id),rows=out.frameForces.filter(f=>f.frame===member.id);if(rows.length<5)throw Error('Faltan estaciones');const a=nodes.find(n=>n.id===input.start),b=nodes.find(n=>n.id===input.end),L=member.length,c=(b.x-a.x)/L,s=(b.z-a.z)/L,qx=c*input.q[0]+s*input.q[1],qy=-s*input.q[0]+c*input.q[1],axis=input.type==='column'?-1:1,f=member.endForce;
   for(const row of rows){near(member.id+'.axes',row.localAxesAngle,0,1e-8,'deg');const x=row.station;if(x<0||x>L+1e-7)throw Error('Estación fuera de barra');const expected=[-f[0]-qx*x,axis*(-f[1]-qy*x),axis*(-f[2]+f[1]*x+qy*x*x/2)];[0,1,5].forEach((component,j)=>near(id+'.'+member.id+'.'+x+'.'+['P','V2','M3'][j],row.force[component],expected[j],1e-5,component===5?'kN m':'kN'))}
  }
  const top=out.displacements.find(n=>n.node===group+'_TI');summaries.push({group,case:id,topLeft:{ux:top.u[0],uz:top.u[2],ry:top.rotation[1]},reference:ref.nodes.find(n=>n.id===group+'_TI').u});
 }
 const y=report.staticResults.cases.find(c=>c.case==='Y');if(!y)throw Error('Falta caso transversal');for(const row of y.frameForces.filter(f=>f.frame==='ART_V')){near('Y.ART_V.'+row.station+'.V3',row.force[2],-4+2*row.station,1e-5,'kN');near('Y.ART_V.'+row.station+'.M2',row.force[4],row.station*(4-row.station),1e-5,'kN m')}
 return {application:'0.7.0',date:report.finishedAt,etabs:report.etabsFileVersion,sourceHash:report.sourceHash,status:'passed',bridgeChecks:report.comparisons.length,independentChecks:checks.length,model:{nodes:model.nodes.length,bars:model.elements.length,cases:report.staticResults.cases.length,combinations:report.staticResults.combinations.length},reference:'Pórtico plano Timoshenko EA/EI/GAs con condensación de giros; E, A, I, nu y cargas definidos independientemente; theta=-Ry. Y articulado: V3=-4+2s; M2=s(4-s).',tolerance:'desplazamientos/giros max(1e-10,1e-6 relativo); fuerzas/momentos max(1e-5,1e-6 relativo). Límites experimentales.',summaries,checks};
}
if(require.main===module){const [reportPath,output]=process.argv.slice(2);if(!reportPath||!output)throw Error('Indica informe.json y evidencia.json');const r=verify(JSON.parse(fs.readFileSync(reportPath,'utf8').replace(/^\uFEFF/,'')));fs.writeFileSync(output,JSON.stringify(r,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:r.status,bridgeChecks:r.bridgeChecks,independentChecks:r.independentChecks,summaries:r.summaries}))}
module.exports={verify};
