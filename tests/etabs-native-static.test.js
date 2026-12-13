'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {compareRuns}=require('../connectors/etabs/native-static');

const run=()=>({
 skippedCases:['Modal'],skippedCombinations:[],warnings:[],
 outputs:[{kind:'case',name:'Dead',unavailable:{},base:[{key:['',0],values:[0,0,1]}],
  joints:[{key:['1','1','',0],values:[0,0,.001]}],
  frames:[{key:['1',0,'1',0,'',0],values:[1,2]},{key:['1',1,'1',1,'',0],values:[3,4]}]}]
});

test('recálculo nativo: coteja objetos y estaciones por identidad y mantiene los avisos',()=>{
 const baseline=run(),replay=run();
 replay.outputs[0].frames.reverse();
 replay.warnings.push('MODELO INESTABLE');
 const result=compareRuns(baseline,replay);
 assert.equal(result.comparison,'matched');
 assert.equal(result.checks.frames,4);
 assert.equal(result.solverReviewRequired,true);
 assert.equal(result.designReady,false);
});

test('recálculo nativo: detecta cambios numéricos, estaciones ausentes y salidas indisponibles',()=>{
 const baseline=run(),replay=run();
 replay.outputs[0].frames[0].values[0]=9;
 assert.equal(compareRuns(baseline,replay).comparison,'different');
 replay.outputs[0].frames.pop();
 assert.throws(()=>compareRuns(baseline,replay),/Faltan filas/);
 replay.outputs[0].unavailable.frames='Sin salida disponible';
 assert.equal(compareRuns(baseline,replay).comparison,'partial');
});
