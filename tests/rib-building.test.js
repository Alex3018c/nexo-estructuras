'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {build,compare,curve,inertia}=require('../rib-building');
const model=(name='nervada')=>JSON.parse(fs.readFileSync('examples/continua-'+name+'.estruct'));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' frente a '+b);
function simulated(p,engine){
 const base={},forces={},steel={};
 for(const [i,c] of p.cases.entries())base[c.id]=p.nodes.reduce((s,n)=>s+n.load[i],0);
 for(const r of p.ribs)for(let j=0;j<r.line.length-1;j++){
  const k=r.frame+j;
  forces[k]={};
  for(const c of p.cases)forces[k][c.id]=[1,1,0,0,r.design.len/(r.line.length-1),0];
  steel[k]={top:120,bottom:120,errors:'',warnings:'',combos:'UNX4'};
 }
 return {model:p.modelHash,input:'simulado',version:'23.3.2',beamJ:engine==='SAFE'?10:1,engine,base,forces,steel};
}
test('Edificio completo, continuidad real y peso tributario de los dos vanos',()=>{
 for(const id of ['nervada','casetonada','aligerada']){
  const m=model(id),p=build(m);
  assert.ok(m.elements.every(e=>p.frames.some(f=>f.original===e.id)));
  const x=p.ribs.filter(r=>r.axis==='X');
  assert.equal(x.length,14);
  for(let j=0;j<7;j++)assert.equal(x[j].line.at(-1),x[j+7].line[0]);
  const sum=i=>p.nodes.reduce((a,v)=>a+v.load[i],0);
  close(sum(0)-sum(7),5*8*(id==='aligerada'?5:4));
  close(sum(1)+sum(2),sum(0)+sum(7));
  if(id==='nervada')close(sum(0),515.7568);
 }
});
test('Bloquea discontinuidades y cargas sin transferencia',()=>{
 const m=model();
 m.floorSystem.panels[1].spanAxis='Y';
 assert.throws(()=>build(m),/desalineados/);
 const n=model();n.floorSystem.diaphragms[0].rigid=false;
 assert.throws(()=>build(n));
});
test('Curvatura constante reproduce M L² / 8 EI y la fisuración depende del signo',()=>{
 const p=build(model()),r=p.ribs[0],x=simulated(p,'ETABS');
 const {Ig,Ie}=inertia(p,r,1);
 close(Ig,Ie);
 const a=curve(p,r,x,'NX0').mm;
 close(Math.max(...a.map(Math.abs)),r.design.len**2/(8*p.E*Ig));
 for(const m of [20,-20]){
  const v=inertia(p,r,m);
  assert.ok(v.Icr<v.Ie&&v.Ie<v.Ig);
 }
 assert.notEqual(inertia(p,r,20).Icr,inertia(p,r,-20).Icr);
});
test('Contraste simulado, refuerzo superior por familia y bloqueo ante avisos',()=>{
 const p=build(model('aligerada')),x=simulated(p,'ETABS'),y=simulated(p,'SAFE');
 x.steel[0].top=277;
 const result=compare(p,x,y);assert.equal(result.checks[0].top.count,3);
 assert.equal(result.checks[0].safe.providedTop,result.checks[0].etabs.providedTop);
 assert.equal(p.ribs[0].design.top.count,2);
 y.steel[0].errors='Torsión';assert.equal(compare(p,x,y).checks[0].safe.areaOK,false);
 delete y.steel[0];assert.equal(compare(p,x,y).checks[0].safe.areaOK,false);
});
test('Rechaza datos obsoletos, nulos, desequilibrados o sin estaciones',()=>{
 const p=build(model()),x=simulated(p,'ETABS');
 for(const change of [y=>y.model='otro',y=>y.base.NX0+=2,y=>delete y.forces[0].NX4,y=>y.forces[0].NX4[0]+=1,
  y=>y.beamJ=1,y=>Object.values(y.forces).forEach(a=>Object.values(a).forEach(v=>v[0]=v[1]=0))]){
  const y=simulated(p,'SAFE');change(y);assert.throws(()=>compare(p,x,y));
 }
});
test('Formulario simulado, contraste del proyecto aplicado y descarte de una respuesta antigua',async()=>{
 const vm=require('node:vm'),controls={},$=id=>controls[id]??={};
 const m=model('aligerada'),p=build(m),x=simulated(p,'ETABS'),y=simulated(p,'SAFE');
 x.steel[0].top=277;
 const data={id:'simulado',...compare(p,x,y)};
 const ctx={model:m,$,esc:String,confirm:()=>true,requestEtabs:async(route,body)=>{
  assert.equal(route,'/api/project/rib-building');assert.equal(body.model.project.name,m.project.name);
  return data;
 }};
 vm.runInNewContext(fs.readFileSync('slabs-ui.js','utf8'),ctx);
 vm.runInNewContext('slabSnapshot=JSON.stringify(model)',ctx);
 await $('#ribBuilding').onclick();
 assert.match($('#ribResult').innerHTML,/3Ø12 arriba/);
 assert.match($('#ribResult').innerHTML,/28 de 28/);
 const pending=$('#ribBuilding').onclick();
 m.project.name+=' modificado';await pending;
 assert.match($('#ribResult').textContent,/cambió/);
 assert.equal($('#ribBuilding').disabled,false);
});
