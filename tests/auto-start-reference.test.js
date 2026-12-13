'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto'),{verify}=require('../scripts/verify-auto-start-result');
function referenceReport(){
 const model=JSON.parse(fs.readFileSync('examples/voladizo-estatico-0.5.estruct','utf8'));
 const output=id=>({case:id,status:'finished',analysisType:'linear_static',reaction:[-16,0,0],reactionMoment:[0,-39,0],displacements:[{node:'BASE',u:[0,0,0],rotation:[0,0,0]},{node:'TIP',u:[.004149585,0,0],rotation:[0,.002025,0]}],frameForces:[0,.75,1.5,2.25,3].map(s=>({frame:'COL',station:s,localAxesAngle:0,force:[0,16-2*s,0,0,0,39-16*s+s*s]}))});
 return {status:'passed',sourceHash:crypto.createHash('sha256').update(JSON.stringify(model)).digest('hex'),serviceValidation:{status:'passed'},createdProcessId:456,originalProcessIds:[123],comparisons:[{pass:true}],staticResults:{status:'passed',cases:[output('C')],combinations:[output('B')]}};
}
test('referencia de arranque: reproduce solución cerrada con cortante y giro, fuerzas en cinco estaciones e identidad',()=>{const r=verify(referenceReport());assert.equal(r.status,'passed');assert.equal(r.independentChecks,116);assert(Math.abs(r.expected.tipDisplacement-.004149585)<1e-14);assert(Math.abs(r.expected.tipRotation-.002025)<1e-14)});
test('referencia de arranque: rechaza movimiento alterado, estación duplicada, origen distinto y ventana reutilizada',()=>{
 for(const mutate of [r=>r.staticResults.cases[0].displacements[1].u[0]+=.0001,r=>r.staticResults.combinations[0].frameForces[1].station=0,r=>r.sourceHash='otra',r=>r.originalProcessIds.push(456)]){const r=referenceReport();mutate(r);assert.throws(()=>verify(r))}
});
