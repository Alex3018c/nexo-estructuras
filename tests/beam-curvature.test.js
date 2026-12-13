'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),C=require('../beam-curvature');
const {fixture}=require('./reference/elastic-curve-fixture');
const near=(a,b,tol=1e-11)=>assert(Math.abs(a-b)<tol,`${a} / ${b}`);
for(const kind of ['cantilever','simple','fixed'])test('curvatura: '+kind+' en dos planos coincide con solución cerrada con cortante',()=>{
 const f=fixture({kind}),before=JSON.stringify(f),curve=C.build(f.model,f.output,'B',f.mechanics);for(const p of curve.points){const reference=f.reference(p.station);p.u.forEach((v,i)=>near(v,reference[i]));}assert.equal(JSON.stringify(f),before);assert.equal(curve.points.length,65);assert(curve.maxSampledRelativeToChord>0);if(kind!=='cantilever'){assert.deepEqual(f.output.displacements[1].u,[0,-0,0]);assert(Math.hypot(...curve.points[32].u)>0);}
});
test('curvatura: rigidez modificada entra una vez y conserva las contribuciones de cortante',()=>{
 const f=fixture({factor:.35}),curve=C.build(f.model,f.output,'B',f.mechanics);for(const p of curve.points)p.u.forEach((v,i)=>near(v,f.reference(p.station)[i]));
});
test('curvatura: fuerza puntual de voladizo sin distribución conserva la función cúbica y los giros',()=>{
 const f=fixture({q2:0,q3:0}),curve=C.build(f.model,f.output,'B',f.mechanics);for(const p of curve.points)p.u.forEach((v,i)=>near(v,f.reference(p.station)[i]));assert(curve.checks.every(c=>c.error<c.tolerance));
});
test('curvatura: rechaza P-Delta, datos alterados, giros inconsistentes, offsets y unidades sin conversión',()=>{
 for(const alter of [f=>f.output.analysisType='p_delta_static',f=>f.mechanics.units='kip_ft',f=>f.output.displacements[1].rotation[1]+=.01,f=>f.output.frameForces[2].force[5]+=1,f=>f.mechanics.configuration[0].offsets[0]=.2,f=>f.mechanics.modifiers[0].factors[4]=0]){const f=fixture();alter(f);assert.throws(()=>C.build(f.model,f.output,'B',f.mechanics));}
});
test('curvatura: bases espaciales siguen I→J y la regla de mano derecha con rotación local',()=>{
 const basis=C.axes({x:0,y:0,z:0},{x:0,y:0,z:3},90);near(basis[0][2],1);near(basis[1][1],1);near(basis[2][0],-1);near(basis[1][0],0);
});
test('curvatura: la rotación local de 90 grados transforma desplazamientos y giros sin permutarlos',()=>{
 const f=fixture();f.output.frameForces.forEach(s=>s.localAxesAngle=90);for(const n of f.output.displacements){const y=n.u[1],z=n.u[2],ry=n.rotation[1],rz=n.rotation[2];n.u=[0,-z,y];n.rotation=[0,-rz,ry];}const curve=C.build(f.model,f.output,'B',f.mechanics);for(const p of curve.points){const ref=f.reference(p.station);near(p.u[1],-ref[2]);near(p.u[2],ref[1]);}
});

test('curvatura: carga puntual interior conserva el salto de cortante y la flecha de solución cerrada',()=>{
 const f=fixture({kind:'simple',q2:0,q3:0}),L=f.L,F=-10,E=f.mechanics.materials[0].E,G=E/(2*1.3),section=f.mechanics.sections[0],mid=L/2;
 f.output.frameForces=[{s:0,v:F/2},{s:mid,v:F/2},{s:mid,v:-F/2},{s:L,v:-F/2}].map(({s,v})=>({frame:'B',station:s,element:'E',localAxesAngle:0,force:[0,v,0,0,0,-F*Math.min(s,L-s)/2]}));
 const before=JSON.stringify(f.output),curve=C.build(f.model,f.output,'B',f.mechanics);for(const p of curve.points){const s=Math.min(p.station,L-p.station),expected=F*s*(3*L*L-4*s*s)/(48*E*section.i3)+F*s/(2*G*section.shear2);near(p.u[2],expected);near(p.u[1],0);}assert.equal(JSON.stringify(f.output),before);assert.equal(f.output.frameForces[1].station,f.output.frameForces[2].station);
});
