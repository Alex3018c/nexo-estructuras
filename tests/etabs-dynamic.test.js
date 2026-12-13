'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {prepareSpectrum}=require('../connectors/etabs/nec-spectrum');
const {compareDynamic,stabilityRows}=require('../connectors/etabs/dynamic-compare');
const {mapModeShapes}=require('../connectors/etabs/mode-shapes');
const {normalizedOffsets,modalFactor}=require('../modal-viewer');
const {prepareNecDesign}=require('../connectors/etabs/nec-design');
const {prepareStoryReview}=require('../connectors/etabs/nec-story-review');

test('Qi usa la deriva en metros y aplica los umbrales de estabilidad NEC por piso y eje',()=>{
 const row={story:'P1',height:3,gravity:300,shear:100};
 const rows=[{...row,axis:'X',drift:.099},{...row,axis:'Y',drift:.3}];
 const [x,y]=stabilityRows(rows).values();
 assert.equal(x.amplification,1);
 assert.equal(y.qi,.3);
 assert.equal(y.withinLimit,true);
 assert.equal(stabilityRows([rows[0],{...rows[1],drift:.301}]).get('["P1","Y"]').amplification,null);
 assert.throws(()=>stabilityRows([rows[0]]),/X e Y/);
 assert.throws(()=>stabilityRows([rows[0],{...rows[1],shear:0}]),/inválidos/);
});

test('NEC-SE-DS: ordenadas y límites para Sierra, zona V y suelo D',()=>{
 const result=prepareSpectrum({family:'NEC',profile:'D',region:'sierra',zone:5});
 assert.deepEqual([result.z,result.fa,result.fd,result.fs,result.eta,result.r],[.4,1.2,1.19,1.28,2.48,1]);
 assert(Math.abs(result.t0-.1269333333333333)<1e-12);
 assert(Math.abs(result.tc-.6981333333333334)<1e-12);
 assert.deepEqual(result.points.slice(0,3),[[0,.48],[result.t0,1.1904],[result.tc,1.1904]]);
 assert(Math.abs(result.points.at(-1)[1]-.0083105792)<1e-12);
 assert.throws(()=>prepareSpectrum({family:'NEC',profile:'F',region:'sierra',zone:5}),/estudio|espectro de sitio/);
});

test('configuración manual: conserva valores explícitos y rechaza períodos duplicados',()=>{
 const manual={family:'international',damping:.04,points:[[0,.25],[.5,.8],[2,.2]]};
 assert.deepEqual(prepareSpectrum(manual),manual);
 assert.throws(()=>prepareSpectrum({...manual,points:[[0,.25],[0,.9]]}),/crecientes/);
});

test('cotejo dinámico: informa diferencias de masa y compara salidas espectrales por dirección',()=>{
 const modes=[{mode:1,period:.5,ratios:[.95,.9,0,0,0,0],cumulative:[.95,.9,0,0,0,0]}];
 const spectrum=['NEXO_SPECTRAL_X','NEXO_SPECTRAL_Y'].map(name=>({name,base:[{step:'Max',number:0,values:[10,12,0,0,0,0]}],peak:[.01,.02,0,0,0,0]}));
 const ref={modes,spectrum,warnings:[]},actual=structuredClone(ref);
 assert.equal(compareDynamic(ref,actual,true).checks,37);
 actual.modes[0].cumulative[1]=.89;
 actual.spectrum[1].base[0].values[1]=14;
 const result=compareDynamic(ref,actual,true);
 assert.equal(result.mismatchCount,2);
 assert.equal(result.horizontalMass90,false);
 assert.equal(result.designReady,false);
});

test('formas modales: conserva vectores por etiqueta y piso aunque ETABS renumere los nodos',()=>{
 const model={elements:[{start:'N1',end:'N2'}],analysis:{etabsRebuild:{labels:{nodes:[
  {modelId:'N1',label:'P1',story:'Base'},{modelId:'N2',label:'P1',story:'Cubierta'}
 ]}}}};
 const raw={labels:{51:['P1','Cubierta'],52:['P1','Base'],53:['Otro','Base']},
  modes:[[['51',2,0,0],['53',1,0,0],['52',0,0,0]]]};
 assert.deepEqual(mapModeShapes(model,raw,[{mode:1}]),{
  nodeIds:['N1','N2'],shapes:[{mode:1,vectors:[[0,0,0],[2,0,0]]}]
 });
 raw.modes[0].pop();
 assert.throws(()=>mapModeShapes(model,raw,[{mode:1}]),/nodo N1/);
});

test('animación: normaliza conservando dirección y magnitud relativa y recorre fases opuestas',()=>{
 assert.deepEqual(normalizedOffsets([[0,0,0],[3,4,0],[-1.5,0,0]]),[[0,0,0],[.6,.8,0],[-.3,0,0]]);
 assert.equal(modalFactor(0,3),0);
 assert.equal(modalFactor(90,3),3);
 assert.equal(modalFactor(270,3),-3);
});

test('NEC §6.1.7: incluye el peso propio una vez y agrega 25 % de carga viva para bodegas',()=>{
 const patterns=[{id:'PP',type:'Dead',selfWeight:1},{id:'D',type:'SuperDead',selfWeight:0},{id:'L',type:'Live',selfWeight:0}];
 const input={occupancy:'general',regularity:'regular',dead:['PP','D'],live:['L'],r:5,phiP:1,phiE:1,taX:.4,taY:.5};
 const general=prepareNecDesign(input,patterns);
 assert.deepEqual(general.weight,[{pattern:'PP',factor:1},{pattern:'D',factor:1}]);
 assert.equal(general.minimumRatio,.8);
 const warehouse=prepareNecDesign({...input,occupancy:'storage',regularity:'irregular',phiP:.9},patterns);
 assert.deepEqual(warehouse.weight.at(-1),{pattern:'L',factor:.25});
 assert.equal(warehouse.minimumRatio,.85);
 assert.equal(warehouse.dynamicFactor,1/4.5);
 assert.throws(()=>prepareNecDesign({...input,dead:['D']},patterns),/peso propio/);
 assert.throws(()=>prepareNecDesign({...input,occupancy:'storage',live:[]},patterns),/carga viva/);
 const secondOrder=prepareNecDesign({...input,pDeltaLive:['L']},patterns);
 assert.deepEqual(secondOrder.weight,general.weight);
 assert.deepEqual(secondOrder.gravity,[{pattern:'PP',factor:1},{pattern:'D',factor:1},{pattern:'L',factor:1}]);
 assert.throws(()=>prepareNecDesign({...input,pDeltaLive:['PP']},patterns),/sobrecarga gravitatoria/);
 assert.throws(()=>prepareNecDesign({...input,applyAx:true},patterns),/P–Δ/);
 assert.equal(prepareNecDesign({...input,pDeltaLive:['L'],applyAx:true,driftClass:'framed'},patterns).driftClass,'framed');
});

test('cotejo NEC: incluye peso, seis espectros y el sentido del traslado de masa',()=>{
 const modes=[{mode:1,period:.5,ratios:[.95,.94,0,0,0,0],cumulative:[.95,.94,0,0,0,0]}];
 const spectrum=['X','Y','XPOS','XNEG','YPOS','YNEG'].map(suffix=>({
  name:'NEXO_SPECTRAL_'+suffix,base:[{step:'Max',number:0,values:[10,12,0,0,0,0]}],peak:[.01,.02,0,0,0,0],
  adjustment:{unscaled:7,static:10,minimum:8,factor:8/7},centerShift:suffix.endsWith('NEG')?-.5:.5,assembled:{mass:1},massParticipation:[.95,.94]
 }));
 const ref={modes,spectrum,weight:9.80665,warnings:[]},actual=structuredClone(ref);
 const ok=compareDynamic(ref,actual,true);
 assert.equal(ok.designChecks,1);assert.equal(ok.spectralChecks,120);assert.equal(ok.mismatchCount,0);
 actual.spectrum[3].centerShift=.5;
 assert.equal(compareDynamic(ref,actual,true).differences[0].quantity,'centerShift');
});

test('revisión por piso: distingue masa centrada, aplica el límite de Ax y convierte la deriva',()=>{
 const cases=[
  {name:'X',axis:0,shift:[0,0]},
  {name:'X+',axis:0,shift:[0,.05]},
  {name:'X-',axis:0,shift:[0,-.05]}
 ];
 const values=[[.012,.01],[.024,.01],[0,0]];
 const raw={
  displacements:cases.map((c,i)=>({story:'P1',case:c.name,axis:'X',values:values[i]})),
  drifts:cases.map(c=>({story:'P1',case:c.name,axis:'X',values:[.004]}))
 };
 const result=prepareStoryReview(raw,cases,5);
 assert.deepEqual(result.map(r=>r.ax),[null,3,null]);
 assert.equal(result[1].ratio,2.4);
 assert.equal(result[1].targetShift,.05*3);
 assert.equal(result[1].inelasticDrift,.015);
 assert.throws(()=>prepareStoryReview({...raw,drifts:raw.drifts.slice(1)},cases,5),/Falta deriva/);
 raw.displacements[1].values=[.011,.01];
 assert.equal(prepareStoryReview(raw,cases,5)[1].ax,1);
});

test('cotejo SRSS: exige las cuatro combinaciones y ambas componentes de cada piso',()=>{
 const modes=[{mode:1,period:.5,ratios:[.95,.94,0,0,0,0],cumulative:[.95,.94,0,0,0,0]}];
 const spectrum=['X','Y','XPOS','XNEG','YPOS','YNEG'].map(tag=>{
  const axis=tag[0]==='X'?0:1,offset=tag.endsWith('POS')?.05:tag.endsWith('NEG')?-.05:0;
  return {name:'NEXO_SPECTRAL_'+tag,axis,shift:axis?[offset,0]:[0,offset],
   base:[{step:'Max',number:0,values:[10,12,0,0,0,0]}],peak:[.01,.02,0,0,0,0],
   adjustment:{unscaled:7,static:10,minimum:8,factor:8/7},centerShift:offset,assembled:{mass:1},massParticipation:[.95,.94]};
 });
 const rows=spectrum.map(c=>({story:'P1',case:c.name,axis:c.axis?'Y':'X'}));
 const directional=['POS','NEG'].flatMap(x=>['POS','NEG'].flatMap(y=>['X','Y'].map(axis=>({
  story:'P1',case:'NEXO_SRSS_X'+x+'_Y'+y,axis,values:[.004]
 }))));
 const ref={modes,spectrum,weight:9.80665,warnings:[],storyReview:{
  directional,drifts:rows.map(row=>({...row,values:[.003]})),displacements:rows.map(row=>({...row,values:[.012,.008]}))
 }};
 const actual=structuredClone(ref);
 const result=compareDynamic(ref,actual,true,{r:5});
 assert.equal(result.directional.length,8);
 assert.equal(result.directional[0].inelasticDrift,.015);
 actual.storyReview.directional[0].values[0]=.005;
 assert.equal(compareDynamic(ref,actual,true,{r:5}).differences[0].quantity,'directionalDrift');
 actual.storyReview.directional.pop();
 assert.throws(()=>compareDynamic(ref,actual,true,{r:5}),/Deriva SRSS ausente/);
 const suffixes=['XPOS','XNEG','YPOS','YNEG'];
 const verified=suffixes.map(suffix=>({story:'P1',diaphragm:'D1',suffix,ax:1.5,span:15,maximum:.02,edgeAverage:.014,
  dx:0,dy:.3,actualX:4,actualY:5,actualMass:40,actualInertia:200}));
 ref.ax={
  verified,
  directional:directional.map(row=>({...row,case:row.case.replace('NEXO_','NEXO_AX_'),values:[...row.values]})),
  spectrum:spectrum.slice(2).map(row=>({...row,name:row.name.replace('SPECTRAL_','SPECTRAL_AX_')})),
  gravity:suffixes.map(suffix=>({case:'NEXO_INICIAL_AX_'+suffix,reaction:100}))
 };
 const options={r:5,applyAx:true,driftClass:'framed'};
 assert.equal(compareDynamic(ref,structuredClone(ref),true,options).driftLimit.withinLimit,true);
 assert.equal(compareDynamic(ref,structuredClone(ref),true,{...options,driftClass:'masonry'}).driftLimit.withinLimit,false);
 const different=structuredClone(ref);
 different.ax.directional[0].values[0]+=.001;
 const axRun=compareDynamic(ref,different,true,options);
 assert.equal(axRun.driftLimit,null);
 assert.equal(axRun.differences[0].quantity,'axDrift');
 const cracking=[{label:'V1',story:'P1',kind:'beam',axis:'I22/I33',factor:.5}];
 ref.cracking=[{label:'V1',story:'P1',kind:'beam',effective:[.5,.5]}];
 const cracked=structuredClone(ref);
 assert.deepEqual(compareDynamic(ref,cracked,true,{...options,cracking}).crackingCounts,{beam:1});
 cracked.cracking[0].effective[1]=.8;
 assert.throws(()=>compareDynamic(ref,cracked,true,{...options,cracking}),/Factor agrietado efectivo incorrecto/);
});
