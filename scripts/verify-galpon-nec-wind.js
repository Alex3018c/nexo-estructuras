'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const Loading=require('../loading');
const {jobRoot}=require('../connectors/etabs/job-storage');
const root=path.resolve(__dirname,'..');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function build(manual=false){
 const model=read(path.join(root,'examples/galpon-dos-porticos-viento.estruct'));
 model.project.name='Galpón ficticio de dos pórticos · viento NEC';
 model.project.notes='Ensayo de presiones de fachada y faldón, en cuatro sentidos. Testeros rectangulares hasta el alero; hastiales triangulares y presión en faldones por viento longitudinal quedan fuera.';
 model.project.provenance.assumptions='Luz 12 m, crujía 6 m, alero 5 m, cumbrera 6,5 m y bases empotradas. Velocidad, Ce y presiones interiores de ensayo.';
 const c=model.loadSetup;
 c.version='0.4';
 c.reference='Piloto ficticio de viento en cuatro sentidos. Presión exterior según NEC-SE-CG §3.2.4 y presión interior declarada por paño.';
 c.cases=c.cases.filter(row=>['D','R','WX','WN'].includes(row.id));
 for(const [id,name] of [['WY','Viento +Y'],['WS','Viento −Y']]){
  const source='Dirección longitudinal de ensayo';
  c.patterns.push({id,name,source,category:'wind',selfWeightMultiplier:0});
  c.cases.push({id,source,type:'linear_static',terms:[{pattern:id,factor:1}]});
 }
 c.combinations=Loading.roofWindCombinations(c,{dead:'D',roof:'R',xPlus:'WX',xMinus:'WN',yPlus:'WY',yMinus:'WS'});
 c.windSite={location:'Ubicación ficticia',source:'V = 30 m/s adoptada para el contraste numérico',speed:30,density:1.25,exposure:'B',
  enclosure:'Fachadas y testeros hasta alero. Presión interior supuesta explícitamente por zona.'};
 const pressureSource='NEC-SE-CG §3.2.4. Ce = 1 de ensayo. Cf vertical de barlovento 0,8 y de sotavento −0,4 de ensayo. Faldones 0 a barlovento y −0,6 a sotavento. P interior 0,04 kN/m² en cubierta y cero en paredes, supuestos del contraste.';
 c.windPanels=c.windPanels.map(({id,pattern,edgeA,edgeB})=>{
  const roof=id[2]==='C',west=roof?Number(id.at(-1))<3:id[2]==='O',upwind=(pattern==='WX')===west;
  const nec=roof?{name:'Faldón '+(west?'oeste':'este'),height:6.5,ce:1,cf:upwind?0:-.6,interiorPressure:.04,outward:-1}:
   {name:'Fachada '+(west?'oeste':'este'),height:5,ce:1,cf:upwind?.8:-.4,interiorPressure:0,outward:west?-1:1};
  return {id,pattern,edgeA,edgeB,nec,source:pressureSource};
 });
 for(const pattern of ['WY','WS'])for(const end of [0,1]){
  const upwind=(pattern==='WY')===(end===0);
  for(const [index,[left,right]] of [['BLML','BRMR'],['MLEL','MRER']].entries()){
   c.windPanels.push({id:pattern+'T'+end+index,pattern,edgeA:'P'+end+left,edgeB:'P'+end+right,source:pressureSource,
    nec:{name:'Testero '+(end===0?'sur':'norte'),height:5,ce:1,cf:upwind?.8:-.4,interiorPressure:0,outward:end===0?-1:1}});
  }
 }
 if(!manual)return model;
 // Cargas de referencia calculadas sobre anchos y normales conocidos del galpón.
 const qWall=.416025,qRoof=.427716;
 for(const p of c.windPanels){
  const roof=p.id[2]==='C',west=Number(p.id.at(-1))<3;
  const pressure=-p.nec.outward*((roof?qRoof:qWall)*p.nec.cf-p.nec.interiorPressure);
  const q=roof?[(west?1:-1)*pressure*.375,0,-pressure*1.5]:p.id[2]==='T'?[0,6*pressure,0]:[1.25*pressure,0,0];
  [p.edgeA,p.edgeB].forEach((target,edge)=>q.forEach((value,i)=>{
   if(value)c.loads.push({id:'REF_'+p.id+edge+i,type:'uniform',target,pattern:p.pattern,direction:'XYZ'[i],value,
    includesSelfWeight:false,source:'Presión analítica por ancho tributario y normal geométrica conocida del ensayo'});
  }));
 }
 delete c.windPanels;
 delete c.windSite;
 model.project.name+=' · referencia lineal';
 return model;
}
function buildComplete(manual=false){
 const model=build(manual),c=model.loadSetup;
 model.project.name='Galpón de dos pórticos · hastiales y viento completo'+(manual?' · referencia lineal':'');
 model.project.notes='Ensayo ficticio de paños de fachada, hastial y cubierta para ±X y ±Y, con dos travesaños de hastial en los aleros.';
 c.version='0.5';
 c.reference='Piloto ficticio de viento con hastiales completos, faldones en cuatro sentidos y distribución sobre barras.';
 if(!manual)c.windSite.enclosure='Testeros cerrados hasta cumbrera y cubierta a dos aguas. Presión interior de ensayo por zona.';
 const source='Supuestos del piloto con fórmula NEC-SE-CG §3.2.4: Ce 1; Cf de hastial +0,8/−0,4 e interior 0; Cf de faldón en viento paralelo a cumbrera −0,6 e interior +0,04 kN/m².';
 function add(panel,manualLoads){
  if(!manual)c.windPanels.push({...panel,source});
  else manualLoads.forEach(([target,vector],index)=>vector.forEach((value,axis)=>{
   if(value)c.loads.push({id:panel.id+'M'+index+axis,type:'uniform',target,pattern:panel.pattern,direction:'XYZ'[axis],value,
    includesSelfWeight:false,source:'Contraste analítico por áreas, anchos y longitudes existentes'});
  }));
 }
 for(const end of [0,1]){
  const p='P'+end,tie='TIR'+end;
  model.elements.push({id:tie,start:p+'EL',end:p+'ER',type:'beam',section:'IV'});
  for(const pattern of ['WY','WS']){
   const outward=end===0?-1:1,cf=(pattern==='WY')===(end===0)?.8:-.4;
   const slopes=['ELOL','OLC','EROE','OEC'].map(id=>p+id),receivers=[...slopes,tie];
   const f=-outward*.427716*cf*3;
   add({id:pattern+'H'+end,pattern,geometry:{shape:'triangle',vertices:[p+'EL',p+'C',p+'ER'],receivers},
    nec:{name:'Hastial '+(end===0?'sur':'norte'),height:6.5,ce:1,cf,interiorPressure:0,outward}},
    [...slopes.map(id=>[id,[0,f/Math.hypot(6,1.5),0]]),[tie,[0,f/12,0]]]);
  }
 }
 for(const pattern of ['WY','WS'])for(const [offset,a,b,bars,side] of [
  [1,'EL','C',['LEL','LOL','LC'],'oeste'],[-1,'C','ER',['LC','LOE','LER'],'este']
 ]){
  const pressure=-.2966296;
  add({id:pattern+'F'+(offset===1?'O':'E'),pattern,geometry:{shape:'rectangle',vertices:['P0'+a,'P1'+a,'P1'+b,'P0'+b],receivers:bars},
   nec:{name:'Faldón '+side+' · viento longitudinal',height:6.5,ce:1,cf:-.6,interiorPressure:.04,outward:-1}},
   bars.map((bar,i)=>[bar,[offset*pressure*.375,0,-pressure*1.5].map(v=>i===1?2*v:v)]));
 }
 return model;
}
function capture(id){
 assert.match(id,/^[a-f0-9-]{36}$/);
 const dir=path.join(jobRoot(root),'ui-'+id),report=read(path.join(dir,'report.json'));
 assert.equal(report.status,'passed');
 assert.equal(sha(dir+'.input.json'),report.sourceHash);
 assert.equal(sha(path.join(dir,report.modelArtifact.file)),report.modelArtifact.sha256);
 return report;
}
function verify(a,b,complete=false){
 const actual=capture(a),ref=capture(b);
 assert.equal(actual.etabsFileVersion,ref.etabsFileVersion);
 assert.equal(actual.windPanels.length,complete?32:24);
 assert.equal(actual.windPanelObjects.length,complete?16:12);
 if(complete){
  assert.equal(actual.windPanelObjects.filter(o=>o.points.length===3).length,2);
  assert.deepEqual([...new Set(actual.windPanels.filter(p=>p.shape).map(p=>p.receivers.length))].sort(),[3,5]);
 }
 assert.equal(actual.reopenedWindPanelObjects,true);
 assert.equal(ref.windPanels,undefined);
 const metrics={reactions:{count:0,max:0,tolerance:1e-5},movements:{count:0,max:0,tolerance:1e-9},forces:{count:0,max:0,tolerance:1e-5}};
 if(complete)metrics.applied={count:0,max:0,tolerance:1e-5};
 function compare(bucket,left,right){
  assert.equal(left.length,right.length);
  const metric=metrics[bucket];
  for(const [i,value] of left.entries()){
   const error=Math.abs(value-right[i]);assert.ok(error<=metric.tolerance,`${bucket}: ${value} vs ${right[i]}`);
   metric.max=Math.max(metric.max,error);metric.count++;
  }
 }
 const all=r=>[...r.staticResults.cases,...r.staticResults.combinations];
 const rows=all(actual),other=all(ref);
 assert.equal(rows.length,26);
 for(const row of rows){
  const matching=other.find(x=>x.case===row.case&&x.kind===row.kind);
  if(complete)compare('applied',row.appliedForce.concat(row.appliedMomentAtOrigin),matching.appliedForce.concat(matching.appliedMomentAtOrigin));
  compare('reactions',row.reaction.concat(row.reactionMoment),matching.reaction.concat(matching.reactionMoment));
  for(const r of row.supportReactions){
   const o=matching.supportReactions.find(x=>x.node===r.node);compare('reactions',r.force.concat(r.moment),o.force.concat(o.moment));
  }
  for(const r of row.displacements){
   const o=matching.displacements.find(x=>x.node===r.node);compare('movements',r.u.concat(r.rotation),o.u.concat(o.rotation));
  }
  for(const r of row.frameForces){
   const o=matching.frameForces.find(x=>x.frame===r.frame&&x.station===r.station&&x.elementStation===r.elementStation);
   compare('forces',r.force,o.force);
  }
 }
 const jobs=[actual,ref].map((r,i)=>({id:[a,b][i],inputSha256:r.sourceHash,edbSha256:r.modelArtifact.sha256}));
 return {etabs:actual.etabsFileVersion,jobs,metrics,winds:rows.filter(row=>['WX','WN','WY','WS'].includes(row.case)).map(row=>({case:row.case,force:row.appliedForce,moment:row.appliedMomentAtOrigin})),
  pressures:actual.windPanels.filter(p=>['WXO1','WXC3','WYT00'].includes(p.id)).map(p=>[p.id,p.pressure,p.pressureCalculation.net])};
}
if(require.main===module){
 const [action,a,b]=process.argv.slice(2);
 const result=action==='verify'||action==='verify-complete'?verify(a,b,action==='verify-complete'):
  action==='complete'||action==='complete-reference'?buildComplete(action==='complete-reference'):build(action==='reference');
 console.log(JSON.stringify(result,null,2));
}
module.exports={build,buildComplete,verify};
