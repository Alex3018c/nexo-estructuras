'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {generate}=require('../support-memo');
const fixture=()=>({sourceHash:'modelo',jobId:'job',reportSha256:'sello',revision:8,project:'<script>modelo</script>',
 support:{base:'B',member:'C',columns:['C'],states:[{id:'U1',reaction:[0,1,2,3,4,5],endI:[1,2,3,4,5,6],idea:[1,-3,2,4,-6,5]}]},
 safe:{status:'Pendiente'}});
test('Memoria parcial sin resultados inventados ni etiquetas del proyecto',()=>{
 const f=fixture(),html=generate(f);
 assert.match(html,/Memoria parcial/);
 assert.match(html,/&lt;script&gt;/);
 assert.doesNotMatch(html,/<script|undefined|NaN|Propuesta R4/);
 f.r4Issue='Obsoleto';
 assert.throws(()=>generate(f),/Obsoleto/);
 delete f.r4Issue;
 delete f.reportSha256;
 assert.throws(()=>generate(f),/ETABS/);
});
test('Memoria rechaza una transferencia parcial o alterada',()=>{
 const f=fixture(),row={id:'U1',passed:true,action:[0,1,2,3,4,5],read:[0,1,2,3,4,6]};
 f.safe.rows=[row];
 assert.throws(()=>generate(f),/SAFE/);
 row.read=row.action;
 f.safe.rows.push(row);
 assert.throws(()=>generate(f),/incompletos/);
});
test('Memoria impide mezclar apoyos R4 y efectos alterados',()=>{
 const f=fixture(),s=f.support;
 const g={check:'weld',combination:'U1',ratio:.7};
 s.plate={sourceCombination:'U1'};
 s.r4={member:'D',base:'B',governing:g,control:{governing:g,combinations:[{combination:'U1',checks:{weld:.7}}]},
  safe:{design:{},meshChecked:true},anchors:[{}],ribs:[],idea:{effects:[{name:'U1',forces:{N:1100,Vy:-3000,Vz:2000,Mx:4000,My:-6000,Mz:5000}}]}};
 assert.throws(()=>generate(f),/R4/);
 s.r4.member='C';
 assert.throws(()=>generate(f),/Vector IDEA/);
});