'use strict';
// Referencia cerrada para el voladizo ficticio de arranque. No utiliza rigideces
// leídas de ETABS y no participa en el cálculo de producción.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
function verify(report){
 const input=JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/voladizo-estatico-0.5.estruct'),'utf8'));
 const hash=crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex');
 if(report.status!=='passed'||report.serviceValidation?.status!=='passed'||report.sourceHash!==hash||report.staticResults?.status!=='passed')throw Error('El informe no está aprobado o no corresponde al ejemplo.');
 if(!Number.isSafeInteger(report.createdProcessId)||report.createdProcessId<1||!Array.isArray(report.originalProcessIds)||report.originalProcessIds.includes(report.createdProcessId)||report.authorizedEmptyProcessId!==undefined)throw Error('El ensayo no corresponde al arranque de una instancia nueva.');
 if(!report.comparisons?.length||report.comparisons.some(c=>c.pass!==true))throw Error('Faltan controles coincidentes del puente.');
 const checks=[];
 function near(field,actual,expected,absolute=1e-10){const tolerance=Math.max(absolute,Math.abs(expected)*1e-6),pass=Number.isFinite(actual)&&Math.abs(actual-expected)<=tolerance;checks.push({field,actual,expected,tolerance,pass});if(!pass)throw Error('No coincide '+field)}
 const L=3,P=10,q=2,E=2e8,nu=.3,A=.2**2,I=.2**4/12,G=E/(2*(1+nu)),As=5*A/6;
 const displacement=P*L**3/(3*E*I)+q*L**4/(8*E*I)+(P*L+q*L**2/2)/(G*As),rotation=P*L**2/(2*E*I)+q*L**3/(6*E*I);
 const cases=report.staticResults.cases,combinations=report.staticResults.combinations;
 if(cases?.length!==1||cases[0].case!=='C'||combinations?.length!==1||combinations[0].case!=='B')throw Error('Casos o combinaciones inesperados.');
 for(const output of [...cases,...combinations]){
  if(output.status!=='finished'||output.analysisType!=='linear_static')throw Error('Salida sin terminar o fuera de alcance.');
  for(let i=0;i<3;i++){near(output.case+'.reaction.'+i,output.reaction[i],[-16,0,0][i],1e-5);near(output.case+'.reactionMoment.'+i,output.reactionMoment[i],[0,-39,0][i],1e-5)}
  if(output.displacements?.length!==2)throw Error('Nodos inesperados.');
  for(const id of ['BASE','TIP']){const rows=output.displacements.filter(n=>n.node===id);if(rows.length!==1)throw Error('Falta un nodo único.');for(let i=0;i<3;i++){near(output.case+'.'+id+'.u.'+i,rows[0].u[i],id==='TIP'&&i===0?displacement:0);near(output.case+'.'+id+'.rotation.'+i,rows[0].rotation[i],id==='TIP'&&i===1?rotation:0)}}
  const rows=output.frameForces;if(rows?.length!==5)throw Error('Estaciones inesperadas.');
  rows.forEach((row,index)=>{if(row.frame!=='COL')throw Error('Barra inesperada.');const s=index*L/4;near(output.case+'.station.'+index,row.station,s);near(output.case+'.axes.'+index,row.localAxesAngle,0);const expected=[0,P+q*(L-s),0,0,0,P*(L-s)+q*(L-s)**2/2];expected.forEach((v,j)=>near(output.case+'.force.'+index+'.'+j,row.force[j],v,1e-5))});
 }
 return {status:'passed',sourceHash:hash,bridgeChecks:report.comparisons.length,independentChecks:checks.length,reference:'Voladizo Timoshenko: E=2e8 kN/m2, nu=0.3, A=0.04 m2, I=0.2^4/12 m4, As=5A/6, L=3 m, P=10 kN y q=2 kN/m. Sin peso propio. B es identidad de C.',tolerances:'u/giros: max(1e-10,1e-6 relativo); fuerzas/momentos: max(1e-5,1e-6 relativo). Tolerancias de ensayo.',expected:{reactionX:-16,reactionMy:-39,tipDisplacement:displacement,tipRotation:rotation},checks};
}
if(require.main===module){const [file,destination]=process.argv.slice(2);if(!file||!destination)throw Error('Indica informe.json y evidencia.json');const r=verify(JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')));fs.writeFileSync(destination,JSON.stringify(r,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({...r,checks:undefined}))}
module.exports={verify};
