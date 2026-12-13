/** Solo lee un informe compatible. No transfiere ni modifica ETABS. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{rectangleTorsion,twist}=require('../tests/reference/torsion');
const fixturePath=path.join(__dirname,'../examples/torsion-estatica-0.11.estruct');
function verify(report){
 const m=JSON.parse(fs.readFileSync(fixturePath,'utf8')),hash=crypto.createHash('sha256').update(JSON.stringify(m)).digest('hex'),outputs=[...(report.staticResults?.cases||[]),...(report.staticResults?.combinations||[])];
 if(report.status!=='passed'||report.sourceHash!==hash||outputs.length!==3||new Set(outputs.map(o=>o.case)).size!==3)throw Error('Informe incompatible con el ensayo torsional');
 const checks=[],summaries=[],properties=[];
 function near(field,actual,expected,absolute=1e-8,relative=1e-5,kind='analytical'){const tolerance=Math.max(absolute,Math.abs(expected)*relative),pass=Number.isFinite(actual)&&Number.isFinite(expected)&&Math.abs(actual-expected)<=tolerance;checks.push({kind,field,actual,expected,tolerance,pass});if(!pass)throw Error(field+': '+actual+' / '+expected)}
 for(const s of m.sections){const read=report.sectionProperties?.filter(v=>v.section===s.id);if(read?.length!==1)throw Error('Falta propiedad de sección '+s.id);const J=rectangleTorsion(s.width,s.depth);near(s.id+'.J.SaintVenant',read[0].torsion,J,1e-12,.01);properties.push({section:s.id,Jreference:J,Jengine:read[0].torsion,relativeDifference:(read[0].torsion-J)/J})}
 for(const out of outputs){
  const scale={POS:1,NEG:-1,SCALE:1.5}[out.case];if(scale===undefined)throw Error('Caso desconocido');
  for(let i=0;i<3;i++){near(out.case+'.reaction.'+i,out.reaction[i],0,1e-6);near(out.case+'.reactionMoment.'+i,out.reactionMoment[i],[-40,0,120][i]*scale,1e-5)}
  for(const id of ['S8','SR8','S16','SR16','C8','CR8','X8','XR8']){
   const stem=m.elements.filter(e=>e.id.startsWith(id+'_E')),section=m.sections.find(s=>s.id===stem[0].section),mat=m.materials.find(v=>v.id===section.material),axis=id.startsWith('X')?0:2,n=stem.length,torque=(axis===0?20:-20)*scale,k=stem[0].modifiers?.torsion||1,ref=twist({width:section.width,depth:section.depth,E:mat.E*1000,nu:mat.type==='steel'?.3:.2,length:3,torque,factor:k});
   for(let i=0;i<=n;i++){const node=id+'_'+i,rows=out.displacements.filter(v=>v.node===node);if(rows.length!==1)throw Error('Nodo torsional ausente o ambiguo');const d=rows[0];for(let j=0;j<3;j++){near(out.case+'.'+node+'.u'+j,d.u[j],0,1e-8);near(out.case+'.'+node+'.r'+j,d.rotation[j],j===axis?ref.rotation*i/n:0,1e-9,j===axis?.01:1e-5)}}
   const hub=out.displacements.find(v=>v.node===id+'_'+n),hubRotation=hub.rotation[axis];
   for(const e of stem){const rows=out.frameForces.filter(v=>v.frame===e.id);if(rows.length<2)throw Error('Faltan esfuerzos torsionales');for(const [stationIndex,row] of rows.entries())for(let j=0;j<6;j++)near(out.case+'.'+e.id+'.'+stationIndex+'.force'+j,row.force[j],j===3?torque:0,1e-6)}
   const armSection=m.sections.find(s=>s.id===(mat.type==='steel'?'SA':'HA')),A=armSection.width*armSection.depth,I=armSection.width**4/12,E=mat.E*1000,G=E/(2*(1+(mat.type==='steel'?.3:.2))),forceAxis=axis===0?2:0;
   for(const sign of [-1,1]){
    const node=id+(sign===1?'_PLUS':'_MINUS'),d=out.displacements.find(v=>v.node===node);if(!d)throw Error('Falta extremo de brazo');
    const F=sign*10*scale,fromTwist=(axis===0?1:-1)*sign*ref.rotation,armBend=F/(3*E*I)+F/(G*(5*A/6)),armRotation=(axis===0?1:-1)*10*scale/(2*E*I);
    for(let j=0;j<3;j++){near(out.case+'.'+node+'.u'+j,d.u[j],j===forceAxis?fromTwist+armBend:0,1e-9,j===forceAxis?.01:1e-5);near(out.case+'.'+node+'.r'+j,d.rotation[j],j===axis?ref.rotation+armRotation:0,1e-9,j===axis?.01:1e-5)}
    // Restar el giro medido del nudo a la respuesta del brazo aísla flexión/cortante.
    near(out.case+'.'+node+'.armRelative',d.u[forceAxis]-(axis===0?1:-1)*sign*hubRotation,armBend,1e-9,1e-5,'consistency');
   }
   summaries.push({output:out.case,group:id,axis:axis===0?'X':'Z',factor:k,torque,rotation:hubRotation,referenceRotation:ref.rotation,relativeDifference:(hubRotation-ref.rotation)/ref.rotation});
  }
  for(const [reduced,base,k] of [['SR8','S8',.4],['SR16','S16',.4],['CR8','C8',.5],['XR8','X8',.4]]){const a=summaries.find(v=>v.output===out.case&&v.group===reduced),b=summaries.find(v=>v.output===out.case&&v.group===base);near(out.case+'.inverseFactor.'+reduced,a.rotation,b.rotation/k,1e-10,1e-6,'consistency')}
  for(const [fine,coarse] of [['S16','S8'],['SR16','SR8']])near(out.case+'.mesh.'+fine,summaries.find(v=>v.output===out.case&&v.group===fine).rotation,summaries.find(v=>v.output===out.case&&v.group===coarse).rotation,1e-10,1e-6,'consistency');
 }
 for(const id of ['S8','SR8','S16','SR16','C8','CR8','X8','XR8']){const pos=summaries.find(v=>v.group===id&&v.output==='POS');for(const [output,scale] of [['NEG',-1],['SCALE',1.5]])near(id+'.linearScale.'+output,summaries.find(v=>v.group===id&&v.output===output).rotation,pos.rotation*scale,1e-10,1e-6,'consistency')}
 return {application:'0.11.0',status:'passed',sourceHash:hash,etabs:report.etabsFileVersion,bridgeChecks:report.comparisons.length,referenceChecks:checks.length,independentChecks:checks.filter(c=>c.kind==='analytical').length,consistencyChecks:checks.filter(c=>c.kind==='consistency').length,reference:'Saint-Venant rectangular por serie impar de 256 términos; torque de pares de fuerzas; brazos Timoshenko analíticos. Sin rigideces leídas del motor para la referencia absoluta. El control relativo del brazo resta el giro medido del nudo y no es independiente de ese resultado.',tolerances:'J y giros/desplazamientos absolutos: 1% relativo (aproximación geométrica del motor frente a serie), mínimos 1e-12 m4/1e-9 rad o m. Relaciones de factor, malla y signo/escala: max(1e-10 rad,1e-6 relativo). Esfuerzos de fuste: max(1e-6 kN o kNm,1e-5 relativo).',sectionProperties:properties,summaries,checks};
}
if(require.main===module){const [input,output]=process.argv.slice(2);if(!input||!output)throw Error('Indica informe y archivo nuevo de evidencia');const result=verify(JSON.parse(fs.readFileSync(input,'utf8').replace(/^\uFEFF/,'')));fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:result.status,checks:result.referenceChecks,summaries:result.summaries}))}
module.exports={verify};
