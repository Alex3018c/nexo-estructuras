'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {compareSemirigid}=require('../connectors/etabs/semirigid-compare');

test('el cotejo NEC distingue coincidencia, estabilidad y exceso de deriva',()=>{
 const model={
  targets:[{story:'Piso 1',diaphragm:'D1',suffix:'XNEG',mass:100,meshMass:20,meshNodes:5,actualBasic:-.5,actual:-.6,ax:1.2}],
  directional:[
   {story:'Piso 1',case:'SRSS 1',axis:'X',values:[.003]},
   {story:'Piso 1',case:'SRSS 2',axis:'X',values:[.004]},
   {story:'Piso 1',case:'SRSS 1',axis:'Y',values:[.002]}
  ],
  nec:{
   weight:980.665,assembledMass:100,
   basal:[{name:'XNEG',unscaled:80,static:120,minimum:102,final:102,factor:1.275,participation:[.95,.99]}],
   gravity:[{case:'P-Delta',reaction:1000}],
   stability:['X','Y'].map(axis=>({story:'Piso 1',axis,height:4,gravity:1000,shear:100,drift:.02}))
  }
 };
 const design={r:8,driftClass:'framed'};
 const result=compareSemirigid(model,structuredClone(model),design);
 assert.equal(result.differences.length,0);
 assert.equal(result.nec.stability[0].qi,.05);
 assert.equal(result.nec.driftLimit.withinLimit,false);
 assert.equal(result.nec.driftLimit.rows.find(row=>row.axis==='X').case,'SRSS 2');
 assert.equal(result.nec.driftLimit.rows.find(row=>row.axis==='X').inelastic,.024);
 assert.equal(result.nec.driftLimit.rows.find(row=>row.axis==='Y').withinLimit,true);
 const altered=structuredClone(model);
 altered.nec.stability[0].shear=103;
 assert(compareSemirigid(model,altered,design).differences.some(row=>row.kind==='stability'));
});
