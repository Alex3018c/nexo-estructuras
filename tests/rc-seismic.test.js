'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {prepare,omega,joints,column,capacity}=require('../connectors/etabs/rc-seismic');
function fixture(u=.03){
 const patterns=['D','X','Y'].map(id=>({id,category:id==='D'?'dead':'seismic'}));
 const cases=patterns.map(p=>({id:p.id,type:'linear_static',terms:[{pattern:p.id,factor:1}]}));
 const loads=['X','Y'].map((direction,k)=>({pattern:direction,type:'nodal',direction,target:'a',vector:k?[0,10,0]:[10,0,0]}));
 const combinations=loads.flatMap(l=>[-1,1].map(factor=>({id:l.pattern+factor,purpose:'strength',terms:[{case:'D',factor:1},{case:l.pattern,factor}]})));
 const plan={nodes:[{id:'b',z:0,restraint:[true,true,true]},{id:'a',z:3}],elements:[{id:'C',start:'b',end:'a',type:'column'}],static:{patterns,cases,loads,combinations}};
 const row=(id,force)=>({case:id,status:'finished',frameForces:[{frame:'C',station:0,localAxesAngle:0,force}],displacements:[{node:'a',u:[u,u]}]});
 return [plan,{cases:[row('D',[-200,0,0,0,0,0]),row('X',[0,10,0,0,0,30]),row('Y',[0,0,10,0,30,0])],
 combinations:combinations.map(c=>row(c.id,[-200,10*c.terms[1].factor,0,0,0,0]))}];
}
test('P–Δ conserva gravedad, signo y fuente. DBD sustituye al R del proyecto',()=>{
 const [plan,s]=fixture(),a=prepare(plan,s,{mu:3},{r:8});
 assert.equal(a.mu,3);assert.equal(a.r,null);
 assert.deepEqual(a.adjusted.combinations[0].frameForces[0].force.map(x=>+x.toFixed(10)),[-200,-12.5,0,0,0,-7.5]);
 assert.equal(s.combinations[0].frameForces[0].force[1],-10);
 assert.equal(prepare(plan,s,{}, {r:8}).mu,4);
 assert.equal(prepare(plan,s).active,false);
 assert.throws(()=>prepare(plan,s,{r:8,mu:4}),/solo/);
 s.cases.pop();assert.throws(()=>prepare(plan,s,{r:8}),/unitario/);
});
test('Límites Qi y amplificación por altura, base y cubierta',()=>{
 for(const [u,expected] of [[.01,1],[.015,1/.9],[.045,1/.7],[.046,null]]){
  const r=prepare(...fixture(u),{r:8});
  assert.equal(r.stories[0].amplification,expected);assert.equal(!!r.adjusted,expected!==null);
 }
 assert.equal(omega(4,0,.2),1);assert.equal(omega(4,1,.2),1);
 assert.equal(omega(4,.75,.2),1.15+.13*(4/1.8-1));
 assert.equal(omega(1,.5,.2),1.15);
});
test('Momentos probables del armado dispuesto, SCP y límite de doble curvatura',()=>{
 const [p]=fixture();Object.assign(p.nodes[1],{x:0,y:0});p.nodes.push({id:'r',x:5,y:0,z:3});
 p.rcBeams={fy:400};p.elements.push({id:'B',type:'beam',start:'a',end:'r',section:'S'});p.sections=[{id:'S',depth:.5}];
 const actions=[{axis:'X',combinations:['A','B']}];
 const lines=[2,3].map(n=>({dia:20,n,groups:[]}));
 const cuts=['A','B'].map((combination,i)=>({combination,station:0,seismic:{axis:'X',factor:i?1:-1,elasticM3:40},force:[0,0,0,0,0,i?40:-40]}));
 const nodes=joints(p,[{...p.elements[1],detail:{available:true,h:500,cover:40,tie:10,lines},length:5,cuts}],{actions}).filter(j=>j.node==='a');
 assert.ok(Math.abs(nodes[0].phi-1.25*300*Math.PI*400*380/4e7)<1e-8);
 for(const total of [-1,-1e-9,0,1e-9,1]){
  cuts[1].force[5]=total;
  const n=joints(p,[{...p.elements[1],detail:{available:true,h:500,cover:40,tie:10,lines},length:5,cuts}],{actions})[0];
  assert.equal(n.phi,nodes[0].phi);
  assert.equal(n.directions[1].states[0].faces[0].total,total);
 }
 const baseCuts=['A','B'].map(combo=>({combo,id:'C',e:[0,10,0,0,0,30]}));
 const rows=baseCuts.flatMap(t=>[0,3].map(station=>({station,combo:t.combo,force:[-20],seismic:t})));
 const d=column(p,p.elements[0],rows,{stable:true,base:0,height:3,mu:4,actions,nodes,baseCuts});
 assert.equal(rows[0].scp.value,nodes[0].directions[0].phi*30);
 assert.equal(rows[2].scp.value,nodes[0].phi*30);
 assert.equal(capacity(d,{nominal:()=>100},false)[0].control.required,nodes[0].phi*10+4);
 assert.equal(capacity(d,{nominal:()=>100},true)[0].control.required,80);
 assert.equal(capacity(d,{nominal:()=>10},false)[0].control.required,8);
});
test('La relectura nodal no tipa como vectores los escalares de armadura de ETABS',()=>{
 const script=require('node:fs').readFileSync(require.resolve('../connectors/etabs/static-run.ps1'),'utf8');
 assert.doesNotMatch(script,/\[double\[\]\]\$f[123]\b/i);
});

test('Dos caras en Y, armado asimétrico, orden de barras y acciones con coeficientes distintos',()=>{
 const plan={nodes:[{id:'a',x:2,y:4},{id:'b',x:2,y:8},{id:'c',x:2,y:1}],elements:[]};
 const actions=[{axis:'Y',combinations:['P','M','R']}];
 function beam(id,end,m,top,bottom){
  const b={id,start:'a',end,length:3,type:'beam'};
  plan.elements.push(b);
  return {...b,cuts:actions[0].combinations.map((combination,i)=>({combination,station:0,
   force:[0,0,0,0,0,-33],seismic:{axis:'Y',factor:[1,-1,.5][i],elasticM3:m}})),
   detail:{available:true,lines:[{groups:[]},{groups:[]}],curvature:{notes:[],faces:[top,bottom].map(m=>({probable:{peak:{m}}}))}}};
 }
 const beams=[beam('N','b',-12,80,50),beam('S','c',8,40,30)];
 const check=()=>joints(plan,beams,{actions})[0];
 assert.deepEqual(check().directions.map(d=>d.phi),[90/20,110/20]);
 beams.reverse();
 assert.deepEqual(check().directions.map(d=>d.phi),[90/20,110/20]);
 for(const c of beams[0].cuts)c.seismic.elasticM3=0;
 assert.equal(check().phi,undefined);
 assert.match(check().reason,/no resoluble/);
 for(const c of beams[0].cuts)c.seismic.elasticM3=-8;
 assert.match(check().reason,/compatible/);
 delete beams[0].cuts[0].seismic;
 assert.throws(check,/acción elástica/);
});
test('Sismo unitario conserva su escala al aplicar Qi y el signo de combinación',()=>{
 const [plan,s]=fixture();
 const a=prepare(plan,s,{r:8}).adjusted.combinations[0].frameForces[0];
 assert.equal(a.seismic.elasticM3,30);
 assert.equal(a.seismic.factor,-1);
 assert.equal(a.seismic.e[5],-37.5);
 plan.static.combinations[0].terms.push({case:'X',factor:1});
 assert.throws(()=>prepare(plan,s,{r:8}),/repetida/);
});
test('La siguiente sección también responde al cortante del nudo aunque la columna tenga armado',()=>{
 const plan={sections:[{id:'S',width:.4,depth:.4}],elements:[{type:'column',section:'S'}]};
 const cols=[{id:'C',section:'S',valid:true,available:true}];
 const joint={id:'A',columns:['C'],directions:[{dir:'X',shearRatio:1.1,ratio:.5}]};
 const go=()=>require('../connectors/etabs/rc-resize').propose(plan,cols,{stable:true},{},[joint]);
 assert.equal(go().changes[0].width,.45);
 joint.directions[0].shearRatio=.95;
 assert.equal(go().changes.length,0);
});
