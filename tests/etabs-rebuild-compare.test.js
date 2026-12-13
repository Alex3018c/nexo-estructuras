'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {compareReconstruction}=require('../connectors/etabs/rebuild-compare');

function fixture(){
 const nodes=[{id:'1',label:'N1',story:'Base',coordinates:[0,0,0]},
  {id:'2',label:'CM1',story:'Base',coordinates:[1,1,0],generated:true}];
 const rebuilt=nodes.map((n,i)=>({...n,id:String(i+10),label:i?'CM2':n.label}));
 const base=[{key:['Single Value',0],values:[1]}];
 const make=labels=>({warnings:[],skippedCases:[],skippedCombinations:[],outputs:[{kind:'case',name:'Gravedad',unavailable:{},base,
  joints:labels.map(n=>({key:[n.id,n.id,'Single Value',0],values:[1]})),
  frames:[{key:['1',0,'1',0,'Single Value',0],values:[2]}]}]});
 const labels=nodes=>({nodes,frames:[{id:'1',label:'B1',story:'Base'}],areas:[]});
 return {base:make(nodes),rebuilt:make(rebuilt),before:labels(nodes),after:labels(rebuilt)};
}

test('reconstrucción: un punto generado renumerado coincide si conserva piso y coordenadas',()=>{
 const x=fixture();
 assert.equal(compareReconstruction(x.base,x.rebuilt,x.before,x.after).comparison,'matched');
});

test('reconstrucción: al reutilizar una etiqueta de centro, las coordenadas determinan la coincidencia',()=>{
 const x=fixture();
 x.before.nodes.push({id:'3',label:'CM2',story:'Base',coordinates:[2,1,0],generated:true});
 x.after.nodes.push({id:'12',label:'CM1',story:'Base',coordinates:[2,1,0],generated:true});
 x.base.outputs[0].joints.push({key:['3','3','Single Value',0],values:[2]});
 x.rebuilt.outputs[0].joints.push({key:['12','12','Single Value',0],values:[2]});
 const result=compareReconstruction(x.base,x.rebuilt,x.before,x.after);
 assert.equal(result.comparison,'matched');
 assert.equal(result.checks.joints,3);
});

test('reconstrucción: un punto sin equivalente queda registrado sin interrumpir el cotejo de otros resultados',()=>{
 const x=fixture();
 x.after.nodes[1].coordinates=[1.1,1,0];
 const r=compareReconstruction(x.base,x.rebuilt,x.before,x.after);
 assert.equal(r.comparison,'different');
 assert(r.differences.some(d=>d.table==='nodes'));
 assert.equal(r.checks.joints,1);
 assert.equal(r.checks.frames,1);
});
