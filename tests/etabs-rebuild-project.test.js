'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {snapshot}=require('./reference/etabs-import');
const {prepareRebuildProject,compileExchange,compileRebuildSettings,compileSteelRebuild}=require('../connectors/etabs/rebuild-project');

test('reconstrucción ETABS: transfiere X/Y editadas, conserva registros y termina el intercambio',()=>{
 const raw=snapshot();
 const labels={nodes:raw.nodes.map(n=>({id:n.id,label:n.id,story:'Base'})),frames:[],areas:[]};
 const native=['$ File prueba.$et saved','$ CONTROLS','  UNITS  "KN" "MM" "C"','$ POINT COORDINATES',
  '  POINT "1"  0 0 ','  POINT "2"  0 0 ','  POINT "3"  4000 0 ','$ LINE CONNECTIVITIES',
  '  LINE  "B1"  BEAM  "2"  "3"  0','$ LOG','  STARTCOMMENTS','Ruta y metadatos de la sesión','  ENDCOMMENTS',
  '  END','$ END OF MODEL FILE'].join('\r\n');
 const {model,seal}=prepareRebuildProject(raw,labels,native,'5c09825c-a045-476b-b260-76b9edd89865');
 model.nodes[2].x=4.125;
 model.nodes[2].y=.5;
 const exchange=compileExchange(model,seal);
 assert.match(exchange,/POINT "3"  4125 500 /);
 assert.match(exchange,/LINE  "B1"  BEAM  "2"  "3"  0/);
 assert.match(exchange,/\r\n  END\r\n\$ END OF MODEL FILE\r\n$/);
 assert.doesNotMatch(exchange,/Ruta y metadatos/);
 model.nodes[2].z+=1;
 assert.throws(()=>compileExchange(model,seal),/aún no admite reconstrucción/);
});

test('reconstrucción ETABS: recupera los diafragmas por etiqueta y piso y las fuentes de masa declaradas',()=>{
 const raw=snapshot({deck:true});
 raw.nodes=raw.nodes.filter(n=>n.id!=='CM');
 raw.materials[0].massDensity=7.8;
 raw.materials[1].massDensity=2.4;
 raw.floorSections=[{id:'W1',type:'Wall',material:'Concrete',thickness:.2,modifiers:Array(10).fill(1)}];
 raw.areas=[{...raw.areas[0],nodes:['1','2','3'],section:'W1',orientation:'Wall'}];
 const labels={nodes:raw.nodes.map(n=>({id:n.id,label:n.id,story:'Base'})),frames:[],areas:[]};
 const exchange=['$ CONTROLS','  UNITS "KN" "M" "C"','$ POINT COORDINATES',
  ...raw.nodes.map(n=>`  POINT "${n.id}" ${n.x} ${n.y}`),'$ POINT ASSIGNS',
  '  POINTASSIGN "2" "Piso 1" DIAPH "D1"','$ MASS SOURCE',
  '  MASSSOURCE "Masa" ISDEFAULT "Yes"','  MASSSOURCELOAD "Masa" "Dead" 1',
  '  MASSSOURCE "MX+" INCLUDEMOVE "Yes"','$ END OF MODEL FILE'].join('\n');
 const {model}=prepareRebuildProject(raw,labels,exchange,'5c09825c-a045-476b-b260-76b9edd89865');
 assert.deepEqual(compileRebuildSettings(model),{
  massSources:['Masa','MX+'],pointDiaphragms:[{label:'2',story:'Piso 1',diaphragm:'D1'}],
  frameSections:[{name:'I300',id:'Steel',weight:77,mass:7.8}],
  areaSections:[{name:'W1',type:'Wall',id:'Concrete',weight:24,mass:2.4}]
 });
});

test('reconstrucción semirrígida: el .estruct conserva y permite modificar las asignaciones ETABS por barra',()=>{
 const raw=snapshot();
 const frame=raw.frames[1];
 for(const f of raw.frames)Object.assign(f.offsets,{system:'Local',stiffTransform:false});
 Object.assign(frame.offsets,{cardinal:8,automatic:true,i:.12,j:.15});
 frame.autoSection='Lista original';
 raw.sections.push({...raw.sections[0],id:'I400',depth:.4});
 frame.releases.i[3]=frame.releases.j[3]=true;
 const labels={
  nodes:raw.nodes.map(n=>({id:n.id,label:n.id,story:'Base'})),
  frames:raw.frames.map(f=>({id:f.id,label:'B'+f.id,story:'Piso 1'})),areas:[]
 };
 const exchange=['$ CONTROLS','  UNITS "KN" "M" "C"','$ POINT COORDINATES',
  ...raw.nodes.map(n=>`  POINT "${n.id}" ${n.x} ${n.y}`),'$ END OF MODEL FILE'].join('\n');
 const {model,seal}=prepareRebuildProject(raw,labels,exchange,'5c09825c-a045-476b-b260-76b9edd89865',{editableFrameAssignments:true});
 const row=model.analysis.etabsImport.frameAssignments[1];
 assert.equal(row.autoSection,'Lista original');
 assert.equal(row.insertion.cardinal,8);
 assert.deepEqual(row.torsion,{i:true,j:true});
 assert.equal(require('../placement').centerline(model,model.elements[1]).i.z,2.85);
 Object.assign(row,{autoSection:'Lista alternativa',torsion:{i:false,j:false}});
 Object.assign(row.endOffsets,{automatic:false,i:.1,j:.2});
 row.insertion.cardinal=2;
 assert.doesNotThrow(()=>compileExchange(model,seal));
 assert.deepEqual(compileRebuildSettings(model).frameAssignments[1],{...row,label:'B2',story:'Piso 1',section:'I300'});
 const reference=structuredClone(model);
 model.elements[1].section='S:I400';
 assert.throws(()=>compileExchange(model,seal),/aún no admite reconstrucción/);
 const steel=compileSteelRebuild(model,reference,seal);
 assert.equal(steel.assignments[1].autoSection,'');
 assert.equal(steel.assignments[1].section,'I400');
 row.insertion.cardinal=99;
 assert.throws(()=>compileExchange(model,seal),/Asignaciones de barra ETABS inválidas/);
});
