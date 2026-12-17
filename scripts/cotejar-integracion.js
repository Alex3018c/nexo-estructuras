'use strict';
// Cotejo de solo lectura para dos corridas del mismo modelo, incluso de versiones distintas.
// No crea sellos ni sustituye la validación de los conectores.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {sealedPlan,verifyStaticSeal,validateCalculation,verifiedModel,sha256}=require('../connectors/etabs/result-validation');
const {compareActions}=require('../connectors/safe/transfer');
const {outputName}=require('../connectors/idea/export-base');
const read=(...parts)=>fs.readFileSync(path.join(...parts));
const json=(...parts)=>JSON.parse(read(...parts).toString().replace(/^\uFEFF/,''));

function one(rows,match,label){
 const hits=rows.filter(match);
 assert.equal(hits.length,1,'Se requiere una fila única para '+label);
 return hits[0];
}

function compareVectors(expected,actual,tolerance,label){
 assert.equal(actual.length,6,label);
 const delta=Math.max(...expected.map((v,i)=>{
  assert(Number.isFinite(v)&&Number.isFinite(actual[i]),label);
  return Math.abs(v-actual[i]);
 }));
 assert(delta<=tolerance,label+' · diferencia '+delta);
 return delta;
}

function checkSafe(folder,plan,report){
 const transfer=json(folder,'transferencia.json'),proof=json(folder,'verificacion.json'),check=json(folder,'cotejo.json');
 const fdb=sha256(read(folder,'Cimentaciones.fdb'));
 assert.equal(check.status,'releido');
 for(const hash of [transfer.sourceHash,proof.sourceHash,check.sourceSha256])assert.equal(hash.toLowerCase(),plan.sourceHash,'Las entradas de SAFE y ETABS no coinciden');
 for(const hash of [check.fileSha256,check.reopenedSha256,proof.sha256])assert.equal(hash.toLowerCase(),fdb);
 assert.equal(proof.iterations.at(-1).tableHash,sha256(read(folder,'tablas.json')));
 assert.equal(transfer.axes,'Global');
 assert.deepEqual(transfer.components,['Fx','Fy','Fz','Mx','My','Mz']);
 for(const item of [transfer,proof,check,report.staticResults])assert.equal(item.units,'kN_m_C');
 const rows=compareActions(transfer,check.actions);
 const combinations=plan.static.combinations.filter(c=>['service','strength'].includes(c.purpose));
 assert(combinations.length&&transfer.supports.length);
 assert.equal(transfer.combinations.length,combinations.length);
 assert.equal(rows.length,combinations.length*transfer.supports.length);
 assert.equal(proof.count,rows.length*6);
 let maxReaction=0,maxAction=0;
 for(const {id,purpose} of combinations){
  const effect=one(report.staticResults.combinations,c=>c.case===id,id);
  const applied=one(transfer.combinations,c=>c.id===id&&c.purpose===purpose,id);
  assert.equal(effect.supportReactions.length,transfer.supports.length);
  for(const {node,force,moment} of effect.supportReactions){
   const label=id+' / '+node;
   const row=one(rows,r=>r.node===node&&r.id===id,label);
   assert(row.passed,label);
   const {pedestal:p,thickness}=one(transfer.supports,s=>s.base===node,label).footing;
   const [x,y,z,mx,my,mz]=[...force,...moment],arm=thickness+p.height;
   // Acción opuesta a la reacción, trasladada a la base. El peso de zapata es distribuido.
   const weight=applied.weightFactor*transfer.soil.gamma*p.width*p.depth*p.height;
   const expected=[-x,-y,-z-weight,-mx+arm*y,-my-arm*x,-mz];
   maxReaction=Math.max(maxReaction,compareVectors([...force,...moment],row.reaction,1e-6,label));
   maxAction=Math.max(maxAction,compareVectors(expected,row.read,1e-6,label));
  }
 }
 return {version:check.safeVersion,fdb,combinations:combinations.length,components:rows.length*6,
  maxReaction,maxAction,mesh:proof.iterations.map(i=>i.mesh),converged:proof.converged,
  maxPressure:Math.max(...proof.analysis.map(a=>a.max)),maxSettlement:Math.max(...proof.analysis.map(a=>a.settlement))};
}

function checkIdea(folders,model,report){
 const assignments=new Set((model.basePlates||[]).map(a=>a.member));
 assert.equal(folders.length,assignments.size,'Se requiere una exportación por placa asignada');
 return folders.map(folder=>{
  const e=json(folder,'resultado.json'),member=e.columna;
  assert(assignments.delete(member),'Columna duplicada o sin asignación');
  assert.equal(sha256(read(folder,outputName)),e.archivoSha256.toLowerCase());
  assert.equal(e.modeloSha256,report.sourceHash);
  assert.equal(e.placa,'BP1');
  assert.equal(e.efecto,'U1');
  const column=one(model.elements,b=>b.id===member&&b.type==='column',member);
  assert.equal(e.nodo,column.start);
  assert.equal(e.seccion.id,column.section);
  const source=e.predimensionamiento?.sourceCombination||'U1';
  assert(['U1','V_U1'].includes(source));
  const effect=one(report.staticResults.combinations,c=>c.case===source,source);
  const row=one(effect.frameForces,r=>r.frame===member&&Math.abs(r.station)<1e-7,member);
  assert.equal(row.localAxesAngle,0);
  assert(Math.abs(row.elementStation)<1e-7);
  const [p,v2,v3,t,m2,m3]=row.force;
  const actual=['N','Vy','Vz','Mx','My','Mz'].map(k=>e.fuerzasN_Nm[k]);
  const delta=compareVectors([p,-v3,v2,t,-m3,m2].map(v=>v*1000),actual,.005,member);
  return {member,version:e.idea,section:e.seccion.id,delta,sha256:e.archivoSha256};
 });
}

async function verify(etabs,safe,...idea){
 assert(etabs&&safe,'Uso: node scripts/cotejar-integracion.js carpetaETABS carpetaSAFE [carpetasIDEA...]');
 const folder=path.resolve(etabs),plan=json(folder+'.plan.json'),model=json(folder+'.input.json');
 const report=json(folder,'report.json');
 assert(sealedPlan(plan),'Se requiere un plan estático sellado');
 validateCalculation(report,plan);
 await verifyStaticSeal(folder,report,plan);
 await verifiedModel(folder,report);
 return {sourceHash:plan.sourceHash,version:report.etabsFileVersion,checks:report.comparisons.length,
  safe:checkSafe(safe,plan,report),idea:checkIdea(idea,model,report)};
}

if(require.main===module)verify(...process.argv.slice(2)).then(result=>console.log(JSON.stringify(result,null,2)))
 .catch(error=>{console.error(error.message);process.exitCode=1});

