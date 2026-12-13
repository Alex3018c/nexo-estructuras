'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {validateSteelStaticReview}=require('../connectors/etabs/steel-static-review');

function fixture(){
 const id='ensayo',sourceHash='entrada',etabsVersion='23.3.2.4670';
 const terms=[{id:'U1',purpose:'strength'}];
 const sections=[{id:'CORREA',section:'CUB'}];
 const job={id,sourceHash,plan:{elements:sections,static:{combinations:terms}},
  report:{etabsFileVersion:etabsVersion,staticResults:{combinations:[{
   case:'U1',frameForces:[{frame:'CORREA',station:0,force:[1,2,3,4,5,6]}]
  }]}}};
 const envelope=Object.fromEntries(['P','V2','V3','T','M2','M3'].map((name,i)=>{
  const extreme={value:i+1,station:0,case:'NX_B_U1'};
  return [name,{min:{...extreme},max:{...extreme}}];
 }));
 const report={sourceHash,staticJob:id,etabsVersion,analysis:'first_order',code:'AISC 360-10',method:'LRFD',designReady:false,
  artifact:{file:'galpon-diseno.edb'},combinations:[{name:'NX_B_U1'}],
  bars:[{...sections[0],interaction:.4,shearMajor:.2,shearMinor:.1,envelope}]};
 return {job,report};
}

test('revisión del galpón: coteja los extremos de esfuerzos de la misma revisión',()=>{
 const {job,report}=fixture();
 assert.deepEqual(validateSteelStaticReview(job,report),{count:12,maximumDifference:0,absoluteTolerance:1e-5});
 report.bars[0].envelope.M3.max.value+=.01;
 assert.throws(()=>validateSteelStaticReview(job,report),/envolvente.*difiere/);
 report.sourceHash='otra entrada';
 assert.throws(()=>validateSteelStaticReview(job,report),/no pertenece/);
});

test('revisión del galpón: verifica combinación y estación aunque el valor sea correcto',()=>{
 const {job,report}=fixture();
 job.plan.static.combinations.push({id:'U2',purpose:'strength'});
 job.report.staticResults.combinations.push({case:'U2',frameForces:[{frame:'CORREA',station:2,force:[1,2,3,4,5,6]}]});
 report.combinations.push({name:'NX_B_U2'});
 const extreme=report.bars[0].envelope.M3.max;
 extreme.case='NX_B_U2';
 assert.throws(()=>validateSteelStaticReview(job,report),/envolvente.*difiere/);
 extreme.station=2;
 assert.equal(validateSteelStaticReview(job,report).count,12);
 extreme.station=-1000;
 assert.throws(()=>validateSteelStaticReview(job,report),/envolvente.*difiere/);
});

test('análisis directo del galpón: exige los cuatro sentidos y equilibrio con la carga nocional',()=>{
 const {job,report}=fixture();
 job.plan.static.outputRequests=[{id:'U1',purpose:'strength',expectedForce:[3,0,-10.1],terms:[{case:'D',factor:1},{case:'WX',factor:1}]}];
 job.report.staticResults.cases=[{case:'D',appliedForce:[0,0,-12]},{case:'WX',appliedForce:[3,0,2]}];
 job.report.staticResults.combinations[0].appliedForce=[3,0,-10];
 report.analysis='direct_second_order_wind';
 report.combinations=[];
 report.analysisMesh={CORREA:4};
 report.stability={method:'AISC 360-10 C2',scope:'gravity_roof_live_wind',notional:.003,tauB:1,
  stiffness:{factor:.8,bars:1},minimumSegments:4,
  nativeComparison:{bars:1,values:3,interactionTableOnly:0,maximumDifference:.0002},reactionChecks:[]};
 for(const [index,axis] of ['X','Y'].entries())for(const sign of [1,-1]){
  const suffix=`U1_${axis}${sign===1?'P':'M'}`,name=`NX_BD_${suffix}`,id=`NX_D_${suffix}`;
  report.combinations.push({case:id,name,axis,sign,base:'U1'});
  const reaction=[-3,0,10];reaction[index]-=.036*sign;
  report.stability.reactionChecks.push({case:id,reaction});
 }
 const member=report.bars[0];
 member.combination='NX_BD_U1_XP(C)';member.status='No Message';
 member.stability={Taub:1,EAFactor:.8,EIFactor:.8};
 for(const pair of Object.values(member.envelope))for(const point of Object.values(pair))point.case='NX_BD_U1_XP';
 assert.equal(validateSteelStaticReview(job,report,true).count,3);
 report.stability.reactionChecks[0].reaction[0]= -3;
 assert.throws(()=>validateSteelStaticReview(job,report,true),/sin equilibrio/);
});
