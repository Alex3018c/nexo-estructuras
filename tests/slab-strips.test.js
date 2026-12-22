'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {strips,convergence}=require('../connectors/etabs/slab-strips');
const {compare,read}=require('../connectors/safe/slabs');
function sample(n=1,angle=0){
 const mesh={elements:n*n,cells:{},points:{}},moments=[];
 for(let i=0;i<n;i++)for(let j=0;j<n;j++){
  const key='E'+i+'-'+j;
  mesh.cells[key]=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]].map(([a,b])=>{
   const id=a+'-'+b,x=4*a/n,y=4*b/n;
   mesh.points[id]=[x,y,3];
   moments.push([key,id,2+x,-3,y-2]);
   return id;
  });
 }
 const run=()=>strips({bounds:[0,4,0,4],angle},mesh,{moments},[.3,.3,.3,.3]);
 return {moments,run};
}
test('Franjas rectangulares · campo lineal, cruce de M12, caras, giro y refinamiento',()=>{
 const a=sample().run(),b=sample(8).run();
 assert.deepEqual(a.map(t=>t.width),[1,2,1,1,2,1]);
 assert.ok(Math.abs(a[0].bottom-7.35)<1e-8);
 assert.ok(Math.abs(a[1].bottom-6.35)<1e-8);
 assert.equal(a[3].top,4.85);
 assert.equal(sample(4,90).run()[0].top,4.5);
 const panel=strips=>({cases:[{combo:'R',strips}]});
 assert.ok(convergence(panel(a),panel(b)).converged);
 b[2].top=2;assert.equal(convergence(panel(a),panel(b)).converged,false);
});
test('Franjas · rechaza campos incompletos, repetidos o sin valor',()=>{
 for(const alter of [m=>m.pop(),m=>m[0]=m[1],m=>m[1][3]=NaN]){
  const {run,moments}=sample(3);alter(moments);assert.throws(run);
 }
});
test('SAFE · no confunde convergencia de momento con convergencia de acero',()=>{
 const face={moment:5,as:300};
 const base={version:'23',bands:[{name:'SA1',cases:[{combo:'R',top:5,bottom:4}],top:face,bottom:face}]};
 const next=structuredClone(base);next.bands[0].top.as=360;
 assert.equal(compare(base,next).converged,false);
 assert.throws(()=>read({id:'P1'},{id:'P2'},{},.25),/otra revisión/);
});
test('Centro de vano · compara flexión por metro sin sumar torsión ni mezclar combinaciones',()=>{
 const {centers}=require('../connectors/safe/slabs');
 const p={cases:[{combo:'R',strips:[{name:'SA2',length:4,width:2,cuts:[{station:2,moment:10,twist:3}]}]}]};
 const band={name:'SA2',width:2,cases:[{combo:'R',stations:[{x:2,m:4}]}]};
 assert.equal(centers(p,{bands:[band]})[0].delta,-1);
 band.cases[0].stations[0].x=1;
 assert.equal(centers(p,{bands:[band]})[0].delta,null);
 band.cases[0].combo='S';assert.throws(()=>centers(p,{bands:[band]}));
});
