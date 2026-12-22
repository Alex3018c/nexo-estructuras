'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {generate,check,cad}=require('../connectors/etabs/drawings');
function fixture(){
 const anchors=[-150,150].flatMap(x=>[-150,150].map(y=>({x,y,diameter:19,embedment:190})));
 const layers=['X','Y'].flatMap(axis=>['bottom','top'].map(face=>({
  axis,face,bars:2,diameter:16,cut:1840,z:face==='bottom'?88:512,positions:[88,1912]
 })));
 const pedestal={width:.65,depth:.65,height:.6};
 const cage={diameter:14,count:1,legs:[{x:250,y:250,diameter:14,dx:0,dy:0,start:-500,end:550}],
  hook:{angle:0,cut:1050},ties:{schedule:[{z:50,diameter:10},{z:530,diameter:14}],xs:[],ys:[],a:264,b:264}};
 const design={base:'B',side:2,thickness:.6,pedestal,detail:{layers},cage,
  anchors:anchors.map(a=>({...a,headThickness:12,headDiameter:32}))};
 const safe={sha256:'sello',meshChecked:true,design,footing:{side:2,thickness:.6,pedestal}};
 return {base:'B',member:'C',x:0,y:0,z:0,section:{shape:'I'},r4:{family:'BP1',plate:{width:400,depth:500,thickness:28,hole:22},ribs:[],anchors,safe}};
}
test('Planos · las vistas usan posiciones reales, dos diámetros de estribo y esperas rectas',()=>{
 const item=check(fixture());
 assert.deepEqual(item.bars.filter(x=>x.kind==='tie').map(x=>Math.round(x.diameter*1000)),[10,14]);
 assert.equal(item.bars.find(x=>x.kind==='vertical').points.length,2);
 assert.equal(item.bars.filter(x=>x.face).length,8);
 assert.equal(item.bars.filter(x=>x.kind==='anchor').length,4);
});
test('Planos · no emite geometría con pernos desplazados, capas duplicadas o armadura incompleta',()=>{
 for(const change of [
  s=>s.r4.anchors[0].x++,
  s=>s.r4.safe.design.detail.layers[0].positions.pop(),
  s=>s.r4.safe.design.detail.layers[0].face='top',
  s=>s.r4.safe.design.cage.ties.schedule.length=0,
  s=>s.r4.safe.meshChecked=false,
  s=>delete s.r4
 ]){
  const s=fixture();change(s);
  assert.throws(()=>check(s),/incompatible|R4/);
 }
 assert.throws(()=>generate({r4Issue:'Caducado'},{}),/Caducado/);
 assert.throws(()=>generate({}, {},'otro'),/Formato/);
});
test('Planos · DXF conserva ejes, radio y capa sin admitir saltos de línea en rótulos',()=>{
 const result=cad([{type:'CIRCLE',layer:'PERNOS',x:-125,y:75,r:9.525},{type:'TEXT',layer:'ROTULOS',x:0,y:0,size:4,text:'A\n0\nEOF'}]);
 assert.ok(result.includes('CIRCLE\r\n8\r\nPERNOS\r\n10\r\n-125\r\n20\r\n75\r\n30\r\n0\r\n40\r\n9.525'));
 assert.equal(result.split('\r\nEOF\r\n').length,2);
});