'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {buildBaseExport, exportBase, exportBaseBatch, readBaseExport, outputName} = require('../connectors/idea/export-base');
const {suggest} = require('../idea-pedestal');
const crypto = require('node:crypto');

test('El ejemplo de cuatro BP1 mantiene las combinaciones y los apoyos del ensayo',()=>{
  const file='examples/galpon-placas-base.estruct';
  const raw=fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
  const catalog=require('../scripts/paquete-portable.json');
  assert(catalog.use.includes(file));
  assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),catalog.exampleSha256[file]);
  const m=JSON.parse(raw),plan=require('../connectors/etabs/static-plan').createStaticPlan(m);
  assert.equal(plan.static.combinations.filter(c=>c.purpose==='strength').length,15);
  assert.equal(plan.static.combinations.filter(c=>c.purpose==='service').length,5);
  assert.deepEqual(m.basePlates.map(a=>plan.elements.find(e=>e.id===a.member).start),['P0BL','P0BR','P1BL','P1BR']);
  assert(m.basePlates.every(a=>!a.concreteAnchorage));
});

function sample() {
  return {
    model: {materials: [{id: 'AC50', type: 'steel', E: 200000, fy: 345}]},
    plan: {
      sourceHash: 'model-new', project: 'Galpón de prueba',
      elements: [{id: 'C1', type: 'column', start: 'N1', end: 'N2', section: 'P1'}],
      nodes: [
        {id: 'N1', x: 2, y: 3, z: 0, restraint: Array(6).fill(true)},
        {id: 'N2', x: 2, y: 3, z: 5}
      ],
      sections: [{id: 'P1', shape: 'I', material: 'AC50', depth: .33, width: .23, flangeThickness: .017, webThickness: .011}]
    },
    report: {etabsFileVersion: '23.3.2.4670', staticResults: {status: 'passed', units: 'kN_m_C', combinations: [
      {case: 'U1', status: 'finished', frameForces: [
        {frame: 'C1', station: 0, elementStation: 0, localAxesAngle: 0, force: [-10, 2, 3, 4, 5, 6]}
      ]}
    ]}}
  };
}

test('exportación BP1: usa la geometría nueva y transforma el vector simultáneo de U1', () => {
  const {model, plan, report} = sample();
  const result = buildBaseExport(model, plan, report, 'C1');
  assert.deepEqual(result.node, {id: 'N1', x: 2, y: 3, z: 0});
  assert.equal(result.section.depth, .33);
  assert.deepEqual(result.forces, {N: -10000, Vy: -3000, Vz: 2000, Mx: 4000, My: -6000, Mz: 5000});
});

test('exportación BP1: rechaza otro eje, esfuerzos ambiguos o un detalle fuera del alcance', () => {
  const {model, plan, report} = sample();
  const effect = report.staticResults.combinations[0];
  effect.frameForces[0].localAxesAngle = 90;
  assert.throws(() => buildBaseExport(model, plan, report, 'C1'), /U1.*giro local/);
  effect.frameForces[0].localAxesAngle = 0;
  effect.frameForces.push({...effect.frameForces[0]});
  assert.throws(() => buildBaseExport(model, plan, report, 'C1'), /único vector/);
  plan.sections[0].shape = 'RHS';
  assert.throws(() => buildBaseExport(model, plan, report, 'C1'), /perfiles I/);
});

test('un clic envía la columna del proyecto actual y descarga el .ideaCon verificado', async () => {
  const model = {elements: [{id: 'C1', type: 'column'}]};
  const button = {};
  const file = new Blob(['ensayo']);
  const downloads = [];
  const source = fs.readFileSync(require.resolve('../idea-export-ui.js'), 'utf8');
  vm.runInNewContext(source, {
    document: {querySelector: () => button}, selected: 'C1', model, etabsToken: 'local',
    requestEtabs: async (route, body) => {
      assert.equal(route, '/api/idea/base-u1');
      assert.equal(body.model, model);
      assert.equal(body.member, 'C1');
      return {id: 'exportado'};
    },
    fetch: async (route, options) => {
      assert.equal(route, '/api/idea/base-u1/exportado');
      assert.equal(options.headers.Authorization, 'Bearer local');
      return {ok: true, blob: async () => file};
    },
    download: (...args) => downloads.push(args),
    toast: message => assert.match(message, /verificados/)
  });
  await button.onclick();
  assert.deepEqual(downloads, [['Placa-C1-U1.ideaCon', file, 'application/octet-stream']]);
  assert.equal(button.disabled, false);
});

test('si IDEA no reserva plaza, se descargan los datos de BP1/U1 con unidades y huellas', async t => {
  const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'nexo-idea-seat-'));
  t.after(() => fs.promises.rm(root, {recursive: true}));
  const results = path.join(root, 'results-local');
  await fs.promises.mkdir(results);
  await fs.promises.writeFile(path.join(results, 'idea-local.json'), JSON.stringify({
    installation: root, template: path.join(root, 'plantilla.ideaCon')
  }));
  const {model, plan, report} = sample();
  const input = {...buildBaseExport(model, plan, report, 'C1'), reportHash: 'a'.repeat(64)};
  const reportError = Error('La relectura de IDEA difiere en la sección.');
  await assert.rejects(exportBase({root, execute: async () => { throw reportError; }}, input), reportError);

  const result = await exportBase({root, execute: async () => { throw Error('NEXO_IDEA_SEAT_UNAVAILABLE: sin plaza'); }}, input);
  assert.equal(result.id, undefined);
  assert.equal(result.manual.plate, 'BP1');
  assert.equal(result.manual.effect, 'U1');
  assert.deepEqual(result.manual.node_m, input.node);
  assert.deepEqual(result.manual.section_m, input.section);
  assert.deepEqual(result.manual.forces_kN_kNm, {N: -10, Vy: -3, Vz: 2, Mx: 4, My: -6, Mz: 5});
  assert.equal(result.manual.sourceHash, input.sourceHash);
  assert.equal(result.manual.reportHash, input.reportHash);

  const button = {}, downloads = [], messages = [];
  const source = fs.readFileSync(require.resolve('../idea-export-ui.js'), 'utf8');
  vm.runInNewContext(source, {
    document: {querySelector: () => button}, selected: 'C1', model: {elements: plan.elements},
    requestEtabs: async () => result,
    fetch: async () => assert.fail('No se debe solicitar un .ideaCon que no existe.'),
    download: (...args) => downloads.push(args), toast: message => messages.push(message)
  });
  await button.onclick();
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0][0], 'Placa-C1-U1-datos.json');
  assert.deepEqual(JSON.parse(downloads[0][1]), result.manual);
  assert.equal(downloads[0][2], 'application/json');
  assert.match(messages[0], /no confirmó una plaza/);
  assert.equal(button.disabled, false);
});

test('lote BP1/U1 genera dos archivos diferenciados en una sola llamada local', async t => {
  const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'nexo-idea-lote-'));
  t.after(() => fs.promises.rm(root, {recursive: true}));
  const results = path.join(root, 'results-local');
  await fs.promises.mkdir(results);
  await fs.promises.writeFile(path.join(results, 'idea-local.json'), JSON.stringify({installation: root, template: path.join(root, 'bp1.ideaCon')}));
  const {model, plan, report} = sample();
  plan.nodes.push({id: 'N3', x: 7, y: 3, z: 0, restraint: Array(6).fill(true)}, {id: 'N4', x: 7, y: 3, z: 5});
  plan.elements.push({id: 'C2', type: 'column', start: 'N3', end: 'N4', section: 'P2'});
  plan.sections.push({...plan.sections[0], id: 'P2', depth: .30, width: .20});
  model.basePlates = ['C1','C2'].map(member => ({member, pedestalDepth: .65, pedestalWidth: .65, pedestalHeight: .6}));
  model.basePlates[1].concreteAnchorage = {anchorTension: 30, anchorShear: 15, groupTension: 50, groupShear: 30, source: 'Capacidades ficticias'};
  plan.static = {combinations: [{id: 'U1', purpose: 'strength'}, {id: 'U2', purpose: 'strength'}, {id: 'S1', purpose: 'service'}]};
  Object.assign(report.staticResults.combinations[0].frameForces[0], {force: [-35, 12, -7, 0, -21, 36]});
  report.staticResults.combinations[0].frameForces.push({frame: 'C2', station: 0, elementStation: 0, localAxesAngle: 0, force: [-18, -4, 3, 0, 9, -12]});
  report.staticResults.combinations.push({case: 'U2', status: 'finished', frameForces: [
    {frame: 'C1', station: 0, elementStation: 0, localAxesAngle: 0, force: [-45, 14, -10, 0, -30, 50]},
    {frame: 'C2', station: 0, elementStation: 0, localAxesAngle: 0, force: [-50, -10, 6, 0, 30, -25]}
  ]});
  const inputs = model.basePlates.map(({member}) => buildBaseExport(model, plan, report, member));
  assert.notEqual(inputs[0].preliminary.thickness_mm, inputs[1].preliminary.thickness_mm);
  assert.deepEqual(inputs[1].forces, {N: -18000, Vy: -3000, Vz: -4000, Mx: 0, My: 12000, Mz: 9000});
  const firstReview = inputs[0].preliminary.review, review = inputs[1].preliminary.review;
  assert.deepEqual(firstReview.combinations.map(item => item.combination), ['U1', 'U2']);
  assert.equal(firstReview.combinations[0].concrete.status, 'sin_resistencia_documentada');
  assert.equal(review.governing.combination, 'U2');
  assert.equal(review.recommendedPedestal.compressionCombination, 'U2');
  assert.ok(review.recommendedPedestal.pedestalWidth > model.basePlates[1].pedestalWidth);
  assert.equal(review.status, 'requiere_ajuste');
  const loaded = review.combinations[1];
  assert.equal(loaded.forces_N_Nm.N, -50000);
  const active = loaded.anchors.find(anchor => anchor.directTension_kN > 0);
  assert.ok(active.prying_kN > 0);
  assert.ok(Math.abs(active.totalTension_kN - active.directTension_kN - active.prying_kN) < 1e-10);
  assert.ok(loaded.concrete.ratio > 1);
  assert.throws(() => buildBaseExport(model, {...plan, static: {combinations: [{id: 'U3', purpose: 'strength'}]}}, report, 'C2'), /U3.*único vector/);
  let calls = 0;
  const execute = async (exe, args) => {
    calls++;
    assert.ok(args.includes('-Lote'));
    const batch = args[args.indexOf('-Carpeta') + 1];
    const ids = JSON.parse(await fs.promises.readFile(path.join(batch, 'lote.json'), 'utf8'));
    return JSON.stringify(await Promise.all(ids.map(async (id, index) => {
      const folder = path.join(path.dirname(batch), id);
      const input = JSON.parse(await fs.promises.readFile(path.join(folder, 'entrada.json'), 'utf8'));
      assert.deepEqual(input.forces, inputs[index].forces);
      const file = Buffer.from(input.member);
      await fs.promises.writeFile(path.join(folder, outputName), file);
      return {columna: input.member, efecto: 'U1', placa: 'BP1', archivoSha256: crypto.createHash('sha256').update(file).digest('hex')};
    })));
  };
  const exported = await exportBaseBatch({root, execute}, inputs);
  assert.equal(calls, 1);
  assert.deepEqual(exported.map(item => item.evidence.columna), ['C1', 'C2']);
  assert.notEqual(exported[0].id, exported[1].id);
  assert.equal(String(await readBaseExport(root, exported[1].id)), 'C2');
});

test('el pedestal recomendado cambia con el perfil y con la demanda de apoyo', () => {
  const a = {shape: 'I', width: .23, depth: .33};
  const b = {shape: 'I', width: .20, depth: .30};
  const geometry = suggest(a), smaller = suggest(b);
  assert.deepEqual([geometry.pedestalWidth, geometry.pedestalDepth, geometry.pedestalHeight], [.95, 1.05, .4]);
  assert.deepEqual([smaller.pedestalWidth, smaller.pedestalDepth, smaller.pedestalHeight], [.90, 1.00, .4]);
  const loaded = suggest(b, {width_mm: 400, depth_mm: 500, compression_kN: 20000});
  assert.equal(loaded.governing, 'presion_media');
  assert.ok(loaded.pedestalWidth > smaller.pedestalWidth && loaded.pedestalDepth > smaller.pedestalDepth);
  assert.equal(suggest({...b, shape: 'RECT'}), null);
});

test('Galpón · V_U1 identifica el efecto, el viento gobierna el espesor y el apoyo compartido queda pendiente',()=>{
  const {model,plan,report}=sample();
  model.basePlates=[{member:'C1',pedestalWidth:.65,pedestalDepth:.65,pedestalHeight:.6}];
  plan.elements.push({id:'B1',type:'brace',start:'N1',end:'N3'});
  plan.static={combinations:['V_U1','V_U4_XM'].map(id=>({id,purpose:'strength'}))};
  const gravity=report.staticResults.combinations[0];
  gravity.case='V_U1';
  gravity.frameForces[0].force=[-29,-3,1,0,1,-5];
  const wind=structuredClone(gravity);
  wind.case='V_U4_XM';
  wind.frameForces[0].force=[-35,12,-7,0,-21,36];
  report.staticResults.combinations.push(wind);
  const out=buildBaseExport(model,plan,report,'C1');
  assert.equal(out.sourceCombination,'V_U1');
  assert.equal(out.forces.N,-29000);
  assert.equal(out.preliminary.review.combinations.length,2);
  assert.deepEqual(out.preliminary.sharedSupport,['B1']);
  assert(out.preliminary.thickness_mm>12);
  assert.notEqual(out.preliminary.review.status,'dentro_del_modelo_de_revision');
  plan.elements[1].type='column';
  assert.throws(()=>buildBaseExport(model,plan,report,'C1'),/única/);
  plan.elements.pop();
  plan.static.combinations[0].purpose='service';
  assert.throws(()=>buildBaseExport(model,plan,report,'C1'),/resistencia/);
});

test('COL · conserva capacidades y cargas, y distingue el límite del perfil original de la variante ficticia',()=>{
  const {model,plan,report}=sample();
  const concreteAnchorage={anchorTension:70,anchorShear:45,groupTension:120,groupShear:90,source:'Ensayo ficticio'};
  model.basePlates=[{member:'C1',pedestalWidth:.65,pedestalDepth:.65,pedestalHeight:.6,concreteAnchorage}];
  plan.static={combinations:['U1','U2'].map(id=>({id,purpose:'strength'}))};
  const u1=report.staticResults.combinations[0];
  u1.frameForces[0].force=[-35,12,-7,0,-21,36];
  const u2=structuredClone(u1);
  u2.case='U2';
  u2.frameForces[0].force=[-100,-42,20,0,60,-126];
  report.staticResults.combinations.push(u2);
  const original=buildBaseExport(model,plan,report,'C1');
  assert.equal(original.preliminary.review.status,'requiere_ajuste');
  Object.assign(plan.sections[0],{width:.95,depth:.95,webThickness:.020,flangeThickness:.035});
  Object.assign(model.basePlates[0],{pedestalWidth:1.65,pedestalDepth:1.65,pedestalHeight:1.25});
  const variant=buildBaseExport(model,plan,report,'C1');
  assert.deepEqual(variant.forces,original.forces);
  const {review}=variant.preliminary;
  assert.deepEqual(review.concreteDesignResistance_kN,concreteAnchorage);
  assert.equal(review.governing.combination,'U2');
  assert.equal(review.governing.check,'anchorConcrete');
  assert(Math.abs(review.governing.ratio-.9865857)<1e-5);
  assert.equal(variant.preliminary.projection_mm,200);
});

test('BP8R · COL conserva perfil, vectores y límites de grupo. La revisión es experimental', async () => {
  const {model, plan, report} = sample();
  const section = structuredClone(plan.sections[0]);
  const concreteAnchorage = {anchorTension:70,anchorShear:45,groupTension:120,groupShear:90,source:'Ensayo ficticio'};
  const assignment = {member:'C1',family:'BP4R',pedestalWidth:2.3,pedestalDepth:2.3,pedestalHeight:.6,concreteAnchorage};
  model.basePlates = [assignment];
  plan.static = {combinations:['U1','U2'].map(id=>({id,purpose:'strength'}))};
  const [u1] = report.staticResults.combinations;
  u1.frameForces[0].force = [-35,12,-7,0,-21,36];
  const u2 = structuredClone(u1);
  u2.case = 'U2';
  u2.frameForces[0].force = [-100,-42,20,0,60,-126];
  report.staticResults.combinations.push(u2);
  const build = () => buildBaseExport(model,plan,report,'C1');
  const four = build();
  assert.equal(four.preliminary.anchors_mm.length,4);
  assert.equal(four.preliminary.review.status,'requiere_ajuste');
  assignment.family = 'BP8R';
  const eight = build(), p = eight.preliminary, r = p.review;
  assert.deepEqual(plan.sections[0],section);
  assert.deepEqual(eight.forces,four.forces);
  assert.deepEqual(r.combinations[1].forces_N_Nm,{N:-100000,Vy:-20000,Vz:-42000,Mx:0,My:126000,Mz:60000});
  assert.deepEqual(r.concreteDesignResistance_kN,concreteAnchorage);
  assert.equal(r.status,'revision_incompleta');
  assert.equal(r.governing.combination,'U2');
  assert.equal(r.governing.check,'anchorConcrete');
  assert(Math.abs(r.governing.ratio-.87276557)<1e-6);
  assert.equal(p.thickness_mm,60);
  assert.equal(p.stiffeners_mm.length,8);
  for(const c of r.combinations){
    assert(c.residual<1e-7);
    assert.equal(c.anchors.length,8);
    assert(c.checks.weld>0 && c.checks.stiffener>0);
    assert.equal(c.concrete.groupTension_kN,c.anchors.reduce((s,b)=>s+b.totalTension_kN,0));
  }
  const results = await exportBaseBatch({},[eight,four]);
  assert.deepEqual(results.map(e=>e.manual.plate),['BP8R','BP4R']);
  assert(results.every(e=>!e.id && e.manual.reason==='familia_sin_plantilla'));
  plan.nodes[1].restraint = Array(6).fill(false);
  const [support] = require('../connectors/safe/transfer').supportGeometry(model,plan,report);
  assert.deepEqual(support.detail.anchors,p.anchors_mm);
  const item = require('../foundation-view').build(support);
  assert.equal(item.boxes.filter(b=>b.kind==='plate').length,9);
  assert.equal(item.bars.length,8);
  const {checkBolts} = require('../connectors/safe/starters');
  const legs = [{...p.anchors_mm[7],id:'V1',start:0,end:580}];
  const clash = checkBolts(p.anchors_mm,legs,600,25);
  assert.equal(clash.closest.bolt,8);
  assert.equal(clash.ok,false);
  assert.equal(checkBolts([...p.anchors_mm.slice(0,7),p.anchors_mm[0]],legs,600,25).verified,false);
  assignment.concreteAnchorage = {...concreteAnchorage,groupTension:10};
  assert.equal(build().preliminary.review.status,'requiere_ajuste');
  delete assignment.concreteAnchorage;
  assert.equal(build().preliminary.review.combinations[1].checks.anchorConcrete,undefined);
  assignment.pedestalWidth = .65;
  assert.throws(build,/pedestal mínimo/);
  assignment.family = 'BP12';
  assert.throws(build,/desconocida/);
});

test('Contacto con ocho pernos · equilibrio axial, simetría y rechazo de posiciones repetidas',()=>{
  const {solveBaseContact} = require('../connectors/etabs/base-contact');
  const coordinates = [-1,1].flatMap(i=>[-1,1].flatMap(j=>[[i*.6,j*.4],[i*.4,j*.6]]));
  const base = {side:1.5,anchorArea:.008,coordinates};
  const uplift = solveBaseContact(base,[0,0,-80,0,0,0]);
  assert(uplift.tensions.every(t=>Math.abs(t-10)<1e-7));
  const a = solveBaseContact(base,[0,0,50,12,120,0]);
  const b = solveBaseContact(base,[0,0,50,12,-120,0]);
  a.tensions.forEach((v,i)=>assert(Math.abs(v-b.tensions[(i+4)%8])<1e-7));
  coordinates[7]=coordinates[0];
  assert.throws(()=>solveBaseContact(base,[0,0,0,0,0,0]),/inválido/);
});

test('Optimización conjunta · COL conserva R y los efectos, descarta la ficha anterior y verifica ocho pernos',()=>{
 const {model,plan,report}=sample();
 const {optimizeBases}=require('../connectors/safe/optimize-bases');
 model.basePlates=[{member:'C1',family:'BP8R',pedestalWidth:2.3,pedestalDepth:2.3,pedestalHeight:.6,
  concreteAnchorage:{anchorTension:70,anchorShear:45,groupTension:120,groupShear:90,source:'Ensayo ficticio'}}];
 const before=structuredClone(model);
 plan.nodes[1].restraint=Array(6).fill(false);
 Object.assign(report,{sourceHash:plan.sourceHash,status:'passed',serviceValidation:{status:'passed'}});
 plan.static={combinations:['U1','U2','S1','S2'].map(id=>({id,terms:[],purpose:id[0]==='U'?'strength':'service'}))};
 const vectors=[[-12,7,35,-21,-36],[42,-20,100,60,126],[4.5,-1.5,42.5,4.5,13.5],[-13.8,7.6,18,-22.8,-41.4]];
 report.staticResults.combinations=plan.static.combinations.map(({id},i)=>{
  const [x,y,z,mx,my]=vectors[i];
  return {case:id,kind:'combination',status:'finished',analysisType:'linear_static',
   supportReactions:[{node:'N1',force:[x,y,z],moment:[mx,my,0]}],
   frameForces:[{frame:'C1',station:0,elementStation:0,localAxesAngle:0,force:[-z,-x,-y,0,mx,-my]}]};
 });
 const soil={source:'Ensayo',allowable:150,modulus:20000,gamma:24,thickness:.45,settlementLimit:1.4,
  design:{aggregate:19,divisor:1000,weightFactor:1}};
 const {selected,layouts}=optimizeBases(model,plan,{report},soil);
 assert.deepEqual(model,before);
 assert.equal(selected.key,'M');
 assert.equal(selected.cm,70);
 assert(selected.clearances[0].mm>=4*19/3);
 assert(selected.steel<layouts.find(l=>l.key==='L').steel);
 const [a]=selected.basePlates;
 assert.equal(a.pedestalWidth,1.65);
 assert.equal(a.concreteAnchorage,undefined);
 const p=buildBaseExport({...model,basePlates:[a]},plan,report,'C1').preliminary;
 assert.equal(p.edge_mm,190);
 assert.equal(p.review.status,'revision_incompleta');
 assert.equal(p.review.combinations[1].checks.anchorConcrete,undefined);
 assert.equal(p.review.combinations[1].concrete.projection.active,5);
 assert.throws(()=>optimizeBases(model,plan,{report},{}),/armado/);
});

test('Nudo compartido · resultante adicional simultánea, sin sumar dos veces la columna',()=>{
 const {model,plan,report}=sample();
 model.basePlates=[{member:'C1',family:'BP4R',baseSeries:'C',pedestalWidth:.95,pedestalDepth:.95,pedestalHeight:.95}];
 plan.elements.push({id:'B',type:'brace',start:'N1',end:'N3'});
 plan.static={combinations:[{id:'U1',purpose:'strength'}]};
 const build=()=>buildBaseExport(model,plan,report,'C1');
 assert.throws(build,/Reacción/);
 const reactions=report.staticResults.combinations[0].supportReactions=[{node:'N1',force:[-12,7,35],moment:[-21,-36,1]}];
 const out=build(),r=out.preliminary.review;
 assert.equal(out.forces.N,-10000);
 assert.equal(r.combinations.length,1);
 assert.deepEqual(r.jointCombinations[0].forces_N_Nm,{N:-35000,Vy:7000,Vz:12000,Mx:-1000,My:36000,Mz:-21000});
 assert.equal(r.governing.source,'reaccion_nudo');
 reactions.push(reactions[0]);
 assert.throws(build,/ambigua/);
});

test('Proyección de tracción · recorta el borde, excluye pernos descargados y evita solape',()=>{
 const {projectedArea}=require('../connectors/idea/reinforced');
 const anchors=[{x:0,y:0},{x:100,y:0},{x:-200,y:0}];
 const bolts=[10,5,0].map(totalTension_kN=>({totalTension_kN}));
 assert.deepEqual(projectedArea(anchors,bolts,[.6,.4],100),{active:2,union_mm2:350*300,isolatedSum_mm2:180000});
});
