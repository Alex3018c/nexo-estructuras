'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {generate,consolidate,assess,takeoff}=require('../connectors/etabs/project-memo');
const {quantities}=require('../connectors/safe/optimization');
function fixture(){
 const plan={project:'<script>prueba</script>',sourceHash:'hash',warnings:[],nodes:[{id:'A',x:0,y:0,z:0},{id:'B',x:3,y:0,z:4}],
  elements:[{id:'E',start:'A',end:'B',section:'I'}],materials:[{id:'S',type:'steel'}],
  sections:[{id:'I',expectedArea:.01,material:'S'}],static:{combinations:[{id:'S1',purpose:'service',terms:[{case:'D',factor:1}]}]}};
 const supports=['A','B'].map(base=>({base,member:'E',columns:['E'],states:[{id:'S1',purpose:'service',reaction:[0,0,0,0,0,0]}]}));
 return {plan,review:{supports,sourceHash:'hash',reportSha256:'sello',revision:1,jobId:'id',etabsVersion:'23'}};
}
function sample(){
 const detail={ok:true,layers:[{diameter:12,bars:10,cut:2000}]};
 const cage={feasible:true,diameter:16,count:8,hook:{cut:1200},ties:{diameter:10,schedule:[{diameter:10}],a:150,b:150,xs:[],ys:[]}};
 const d={base:'A',fc:28,side:2,thickness:.5,pedestal:{width:1,depth:1,height:.8},detail,cage,ok:true,
  X:{shearRatio:.1,flexRatio:.3},Y:{shearRatio:.2,flexRatio:.3},punch:{ratio:.1},steelComparison:Array(4).fill({ok:true})};
 d.materials=quantities(d,detail,cage);
 return {base:'A',r4:{base:'A',original:'original',saved:'saved',member:'E',family:'BP1',plate:{depth:500,width:400,thickness:20},pedestal:[1,1,.8],
  anchors:Array(4).fill({diameter:20,embedment:180}),ribs:[],governing:{ratio:.78},
  idea:{state:'review',checks:[{name:'Pandeo',status:'true',skipped:'true'}]},
  safe:{sha256:'fdb',design:d,rows:[],footing:{side:2,thickness:.5},status:'Analizado',meshChecked:true,
   analysis:[{base:'A',max:80,settlement:1,ok:true}],soil:{allowable:150,settlementLimit:2}}}};
}
test('Proyecto sin R4 conserva el alcance parcial, todos los nudos y el escape de texto',()=>{
 const {plan,review}=fixture(),html=generate(review,plan);
 assert.match(html,/memoria parcial/);
 assert.match(html,/NEC-SE-GC/);
 assert.match(html,/&lt;script&gt;/);
 assert.doesNotMatch(html,/<script|undefined|NaN/);
 assert.equal((html.match(/id="apoyo-/g)||[]).length,2);
 const data=consolidate(review,plan);
 assert.equal(data.frameKg,392.5);
 assert.equal(data.totals,null);
});
test('Proyecto rechaza duplicados, sellos obsoletos y mezcla de lotes',()=>{
 const {plan,review:r}=fixture();
 assert.throws(()=>generate({...r,r4Issue:'Obsoleto'},plan),/Obsoleto/);
 assert.throws(()=>generate({...r,supports:[r.supports[0],r.supports[0]]},plan),/repetidos/);
 r.supports[0].r4=sample().r4;
 assert.throws(()=>generate(r,plan),/Cobertura/);
 const b=r.supports[1].r4=sample().r4;
 b.base=b.safe.design.base=b.safe.analysis[0].base='B';
 b.safe.sha256='otro';
 assert.throws(()=>generate(r,plan),/incompatibles/);
});
test('Cantidades separan hormigón, armado, placa y vástagos y detectan totales alterados',()=>{
 const {r4}=sample(),q=takeoff(r4);
 assert.equal(q.concrete,2.8);
 assert.equal(q.plate,31.4);
 assert.ok(Math.abs(q.connection-31.4-4*Math.PI*.01**2*.2*7850)<1e-9);
 r4.safe.design.materials.steel++;
 assert.throws(()=>takeoff(r4),/Metrado/);
});
test('Una omisión mantiene el balance parcial y cualquier fallo prevalece',()=>{
 const s=sample();
 assert.equal(assess(s).status,'Parcial');
 s.r4.idea.checks[0].skipped='false';
 assert.equal(assess(s).status,'Cumple');
 s.r4.safe.design.X.shearRatio=1.2;
 assert.equal(assess(s).status,'Incumple');
 s.r4.idea.state='failed';
 assert.equal(assess(s).idea,'Incumple');
});