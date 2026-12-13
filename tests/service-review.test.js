'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {support,movements,compareLimit,reactionTolerance}=require('../service-review');

test('reacciones: el levantamiento conserva las seis componentes simultáneas de la combinación',()=>{
 const output=(id,kind,vertical)=>({case:id,kind,analysisType:'linear_static',
  supportReactions:[{node:'B1',force:[2,3,vertical],moment:[4,5,6]}]});
 const result=support([output('W','case',-100),output('D','combination',12),
  output('RUIDO','combination',-reactionTolerance/10),output('U','combination',-8)],'B1');
 assert.equal(result.compression.case,'D');
 assert.equal(result.uplift.case,'U');
 assert.deepEqual(result.uplift.force,[2,3,-8]);
 assert.deepEqual(result.uplift.moment,[4,5,6]);
 assert.equal(support([output('W','case',-100)],'B1').uplift,undefined);
 assert.throws(()=>support([output('U','combination',NaN)],'B1'),/unívocas/);
});

test('reacciones: una combinación omitida impide resumir el levantamiento',()=>{
 const loads={cases:[],combinations:[{id:'A'},{id:'B'}]};
 const a={case:'A',kind:'combination',analysisType:'linear_static',supportReactions:[{node:'BASE',force:[0,0,-10],moment:[0,0,0]}]};
 for(const partial of [[a],[a,{...a,case:'B',supportReactions:undefined}]]){
  const result=support(partial,'BASE',loads);
  assert.deepEqual(result.missing,[{id:'B',kind:'combination'}]);
  assert.equal(result.uplift,undefined);
 }
});

test('servicio: compara la magnitud y exige límite, fuente y combinaciones completas',()=>{
 const combination=(id,purpose='service')=>({id,purpose,name:id});
 const model={nodes:[{id:'C'}],loadSetup:{combinations:[combination('S1'),combination('S2'),combination('U','strength')]}};
 const output=(id,dz)=>({case:id,kind:'combination',analysisType:'linear_static',displacements:[{node:'C',u:[0,0,dz],rotation:[0,0,0]}]});
 const read=outputs=>movements(model,outputs,null,{kind:'node',id:'C',axis:2});
 const rows=[output('S1',-.012),output('S2',.009),output('U',.1)];
 const checked=read(rows);
 assert.equal(checked.rows.length,2);
 assert.equal(checked.governing.value,-12);
 assert.equal(compareLimit(checked,12,'Criterio de ensayo'),'Cumple límite declarado');
 assert.equal(compareLimit(checked,10,'Criterio de ensayo'),'Supera límite declarado');
 assert.equal(compareLimit(checked,10,' '),'Pendiente');
 assert.equal(compareLimit(read(rows.slice(0,1)),10,'Criterio de ensayo'),'Pendiente');
});
