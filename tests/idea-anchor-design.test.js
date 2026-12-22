'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {reviewAnchors}=require('../connectors/idea/anchor-design');
const {checkBolts}=require('../connectors/safe/starters');
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b);
const head={diameter_mm:40,thickness_mm:15,cover_mm:40,source:'Ensayo',torqued:false};

function trial({pitch=100,side=1,h=100,spec=head,loads=[5,5,5,5],V=0,T=0}={}) {
 const anchors=loads.map(totalTension_kN=>({totalTension_kN,shear_kN:V/4}));
 const row={combination:'U1',forces_N_Nm:{Vy:0,Vz:V*1000,Mx:T},anchors,checks:{}};
 const review={combinations:[row],governing:{ratio:0}};
 reviewAnchors({anchorDiameter_mm:20,anchorPitch_mm:pitch,anchorEmbedment_mm:h,concreteFc_MPa:25,
   pedestal_m:[side,side,.6],review,pending:[]},{castInHead:spec});
 return {...row,review};
}

test('D.5 · cuatro conos solapados, extracción neta y tracción sin pernos descargados',()=>{
 const {cono,extraccion}=trial().anchorage.modes;
 close(cono.area_mm2,400*400);
 close(cono.capacity_kN,.7*50*16/9);
 close(extraccion.capacity_kN,.7*8*300*Math.PI*25/1000);
 const single=trial({loads:[12,0,0,0]}).anchorage.tension;
 close(single.capacity_kN,35);
 assert.deepEqual(single.anchors,[1]);
 const eccentric=trial({loads:[6,6,4,4]}).anchorage.modes.cono;
 close(eccentric.ec,1/(1+20/300));
});

test('D.5 y D.6 · caras recortadas, cortante de fila, par y desprendimiento sin tracción',()=>{
 const {modes:m}=trial({side:.3,V:8}).anchorage;
 close(m.cono.area_mm2,90000);
 close(m.cono.capacity_kN,35*.9);
 close(m.borde.area_mm2,300*150);
 close(m.borde.capacity_kN,.7*3.7*5*.9);
 close(m.borde.demand_kN,8);
 close(m.desprendimiento.capacity_kN,2*35*.9);
 const row=trial({side:.3,V:8,T:100,loads:[0,0,0,0]});
 assert.equal(row.anchorage.tension.ratio,0);
 close(row.anchorage.shear.demand_kN,10);
 assert.ok(row.anchorage.modes.desprendimiento.demand_kN>0);
 assert.ok(trial({side:.3,h:300}).anchorage.modes.rotura_lateral.ratio>0);
});

test('D.7 y D.8 · interacción, torque, geometría inviable y ausencia de cabeza',()=>{
 const a=trial({side:.3,V:8}).anchorage;
 close(a.ratio,(20/31.5+8/(.7*3.7*5*.9))/1.2);
 const tightened=trial({spec:{...head,torqued:true}});
 close(tightened.checks.anchorGeometry,1.2);
 assert.equal(tightened.review.status,'requiere_ajuste');
 assert.equal(trial({spec:null}).checks.anchorCCD,undefined);
 assert.equal(trial({spec:null,pitch:70}).review.status,'requiere_ajuste');
 assert.equal(trial({spec:null}).review.anchorage.status,'faltan_datos');
 assert.throws(()=>trial({spec:{...head,diameter_mm:19}}),/inválida/);
});

test('Montaje · las reservas se descuentan una vez de la distancia libre a la jaula',()=>{
 const anchors=[0,100,200,300].map(x=>({x,y:0,diameter:20,embedment:100,headDiameter:40,headThickness:10}));
 const legs=[{x:0,y:60,start:0,end:480,diameter:16}];
 const nominal=checkBolts(anchors,legs,550,25);
 assert.equal(nominal.closest.clear,32);
 const actual=checkBolts(anchors.map(p=>({...p,reserve:8})),legs,550,25);
 assert.equal(actual.closest.clear,24);
 assert.equal(actual.ok,false);
});

test('Las esperas consideran el diámetro y el espesor de la cabeza',()=>{
 const bolts=[0,100,200,300].map(x=>({x,y:0,diameter:20,embedment:100}));
 const legs=[{x:0,y:38,start:0,end:485,diameter:16}];
 assert.ok(checkBolts(bolts,legs,600,25).ok);
 const full=bolts.map(b=>({...b,headDiameter:40,headThickness:15}));
 close(checkBolts(full,legs,600,25).closest.clear,10);
 assert.equal(checkBolts(full,legs,600,25).ok,false);
});
