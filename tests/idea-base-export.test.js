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

test('BP8R · conserva la serie C, detecta el solape de montaje y verifica la D',()=>{
 const {model,plan,report}=sample();
 plan.sections[0].depth=.30;
 const p={member:'C1',family:'BP8R',baseSeries:'C',pedestalWidth:.95,pedestalDepth:.95,pedestalHeight:.95};
 model.basePlates=[p];
 const review=()=>buildBaseExport(model,plan,report,'C1').preliminary.review;
 assert.ok(review().combinations[0].checks.anchorGeometry>1);
 assert.equal(p.baseSeries,'C');
 p.castInHead={diameter_mm:44,thickness_mm:20,cover_mm:75,torqued:false,source:'Ensayo'};
 p.baseSeries='D';
 const d=review();
 assert.equal(d.anchorage.edge_mm,111);
 assert.equal(d.anchorage.minSpacing_mm,127);
 assert.ok(d.combinations[0].checks.anchorGeometry<1);
 assert.ok(d.combinations[0].anchorage.modes.rotura_lateral);
 p.castInHead.torqued=true;
 assert.equal(review().anchorage.status,'geometria_incompatible');
});

test('Fase 2.2 · COL conserva R y selecciona el primer filete que alcanza la reserva',()=>{
 const {model,plan,report}=sample();
 const head={diameter_mm:52,thickness_mm:20,cover_mm:75,torqued:false,rodTolerance_mm:2,cageTolerance_mm:6,source:'Ensayo'};
 const a={member:'C1',family:'BP8R',baseSeries:'M',pedestalWidth:1.65,pedestalDepth:1.65,pedestalHeight:1.25,castInHead:head};
 model.basePlates=[a];
 plan.static={combinations:['U1','U2'].map(id=>({id,purpose:'strength'}))};
 const [u]=report.staticResults.combinations;
 u.frameForces[0].force=[-35,12,-7,0,-21,36];
 const u2=structuredClone(u);u2.case='U2';u2.frameForces[0].force=[-100,-42,20,0,60,-126];
 report.staticResults.combinations.push(u2);
 const original=structuredClone(plan.sections[0]);
 const build=()=>buildBaseExport(model,plan,report,'C1');
 const p=build().preliminary,r=p.review,detail=r.combinations[1].weldDetail;
 assert.deepEqual(original,plan.sections[0]);
 assert.equal(p.weld_mm,14);
 assert.equal(r.weldDesign.max_mm,14);
 assert.deepEqual(r.weldDesign.trials.map(t=>t.ratio.toFixed(4)),['0.9793','0.9103','0.8512']);
 assert.equal(r.governing.combination,'U2');
 assert.equal(detail.line,'placa');
 assert.ok(Math.abs(detail.capacity_N_mm-4365.018)<1e-5);
 assert.ok(Math.abs(detail.demand_N_mm-3715.324)<.001);
 assert.ok(Math.abs(r.combinations[1].threadedSteel.tension_kN-383.445)<.001);
 assert.equal(r.anchorage.mounting.clearHole_mm,1.125);
 head.rodTolerance_mm=4;
 assert.equal(build().preliminary.review.anchorage.status,'geometria_incompatible');
 head.rodTolerance_mm=2;
 const before=build();
 a.requiredBaseActions=[{id:'SRCS',values:[-180,-36,-75.6,0,226.8,108],source:'Ensayo adverso'}];
 const after=build();
 assert.deepEqual(before.forces,after.forces);
 assert.equal(after.preliminary.review.combinations.length,2);
 assert.equal(after.preliminary.review.requiredCombinations[0].reference,'Ensayo adverso');
 assert.equal(after.preliminary.review.governing.source,'requerida');
 assert.equal(after.preliminary.review.status,'requiere_ajuste');
});
test('Fase 2.2 · BP8R C y D no admiten la dispersión del montaje, E sí',()=>{
 const {model,plan,report}=sample();plan.sections[0].depth=.30;
 const a={member:'C1',family:'BP8R',pedestalWidth:1,pedestalDepth:1,pedestalHeight:1,
  castInHead:{diameter_mm:44,thickness_mm:20,cover_mm:75,torqued:false,rodTolerance_mm:2,cageTolerance_mm:6,source:'Ensayo'}};
 model.basePlates=[a];
 for(const baseSeries of ['C','D','E']){
  a.baseSeries=baseSeries;
  const r=buildBaseExport(model,plan,report,'C1').preliminary.review;
  assert.equal(r.combinations[0].checks.anchorGeometry<1,baseSeries==='E');
  assert.equal(r.anchorage.mounting.reserve_mm,8);
  if(baseSeries==='E')assert.equal(r.anchorage.mounting.edge_mm,123);
 }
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

test('Placas · dimensiones manuales por columna en BP1 y BP8R',()=>{
 const {model,plan,report}=sample();
 const p={member:'C1',pedestalWidth:1.65,pedestalDepth:1.65,pedestalHeight:1.25,plateThickness_mm:42,fillet_mm:7,projection_mm:125};
 model.basePlates=[p];
 const build=()=>buildBaseExport(model,plan,report,'C1').preliminary;
 const a=build();assert.deepEqual([a.thickness_mm,a.weld_mm,a.projection_mm,a.width_mm],[42,7,125,480]);
 p.family='BP8R';p.pedestalDepth=p.pedestalWidth=2.3;assert.throws(build,/vuelo/);delete p.projection_mm;
 assert.throws(build,/Longitud de filete/);
 p.fillet_mm=13;
 const b=build();assert.equal(b.thickness_mm,42);assert.equal(b.weld_mm,13);
 p.fillet_mm=2;assert.throws(build,/Filete/);
});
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
      const p = input.preliminary, head = p.review.anchorage.head;
      const apoyoBP1 = {pedestal_m:p.pedestal_m, semipasos_mm:Array(4).fill(p.anchorPitch_mm/2),
        diametro_mm:p.anchorDiameter_mm, agujero_mm:p.hole_mm, empotramiento_mm:p.anchorEmbedment_mm,
        cabeza_mm:head ? [head.diameter_mm, head.thickness_mm] : null};
      return {apoyoBP1, columna: input.member, efecto: 'U1', placa: 'BP1', archivoSha256: crypto.createHash('sha256').update(file).digest('hex')};
    })));
  };
  const exported = await exportBaseBatch({root, execute}, inputs);
  assert.equal(calls, 1);
  assert.deepEqual(exported.map(item => item.evidence.columna), ['C1', 'C2']);
  assert.notEqual(exported[0].id, exported[1].id);
  assert.equal(String(await readBaseExport(root, exported[1].id)), 'C2');
  const {workspace}=require('../connectors/idea/workspace');
  let opened;
  const work=(action,member)=>workspace({root,execute,openDirectory:dir=>{opened=dir}},inputs,action,member);
  const prepared=await work('prepare');
  assert.equal(prepared.rows.length,2);
  const folder=path.join(prepared.folder,prepared.rows[0].name);
  await work('open','C1');
  assert.equal(opened,folder);
  await assert.rejects(work('open','../C1'),/no asignada/);
  await assert.rejects(work('sheet','C1'),/Primero modela/);
  const file=path.join(folder,prepared.rows[0].name+'.ideaCon');
  fs.appendFileSync(file,' editada');
  const current=(await work('sheet','C1')).rows[0];
  const tsv=path.join(folder,current.file);
  const raw=fs.readFileSync(tsv,'utf8');
  fs.writeFileSync(tsv,raw.replace('U1\t','U1\t83,4'));
  const csv=path.join(folder,'salida.csv');
  fs.writeFileSync(csv,'Columna;Uso;Observación\r\nC1;83,4;"a;b"');
  const received=await work('read','C1');
  assert.deepEqual(received.rows[0].results[0].values,[83.4,null,null,null,null]);
  assert.deepEqual(received.csv[0].rows,[['C1','83,4','a;b']]);
  await work('prepare');
  assert.equal(calls,2);
  assert.equal(fs.readFileSync(file,'utf8'),'C1 editada');
  fs.writeFileSync(tsv,raw.replace('C1\t','C2\t'));
  assert.match((await work('read','C1')).rows[0].error,/ajenos/);
  fs.appendFileSync(file,' segunda edición');
  assert.equal((await work('read','C1')).rows[0].sheet,undefined);
  for (const old of [{agujero_mm:20.64}, {pedestal_m:[.8,.9,.6]}, {semipasos_mm:[150,200,150,200]}, {cabeza_mm:[99,99]}]) {
    const stale = async (...args) => {
      const rows = JSON.parse(await execute(...args));
      Object.assign(rows[1].apoyoBP1, old);
      return JSON.stringify(rows);
    };
    await assert.rejects(exportBaseBatch({root,execute:stale}, inputs), /anclajes de BP1/);
  }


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
 const cross=optimizeBases(model,plan,{report},soil,true);
 assert.deepEqual(new Set(cross.trials.map(t=>t.family)),new Set(['BP4R','BP8R']));
 assert.equal(cross.selected.basePlates[0].concreteAnchorage,undefined);
 assert.deepEqual(model,before);
 const {prepareSafe}=require('../connectors/safe/transfer');
 const {projectFamilies}=require('../connectors/safe/families');
 const other={...model,basePlates:cross.selected.basePlates};
 const proposal=prepareSafe(other,plan,{report},soil,true);
 const [first]=projectFamilies(other,plan,proposal,report);
 assert.deepEqual(first.codes,{Z:'Z1',P:'P1',B:'B1',M:'M1',J:'J1'});
 assert.equal(first.side,proposal.supports[0].footing.side);
 assert(first.bars>0);
 assert.deepEqual(projectFamilies(other,plan,{...proposal,layout:[]},report),[]);
});

test('Proyecto · cálculo local con nombres propios y sin asignar una carga ajena a U1',()=>{
 const {model,plan,report}=sample();
 const {buildBaseDesign}=require('../connectors/idea/export-base');
 model.basePlates=[{member:'C1',family:'BP8R',baseSeries:'M',pedestalWidth:1.65,pedestalDepth:1.65,pedestalHeight:1.25}];
 plan.static={combinations:[{id:'U1',purpose:'service'},...['RES_A','RES_B'].map(id=>({id,purpose:'strength'}))]};
 const row=report.staticResults.combinations[0];
 report.staticResults.combinations=['RES_A','RES_B'].map(id=>({...row,case:id}));
 const local=buildBaseDesign(model,plan,report,'C1');
 assert.deepEqual(local.preliminary.review.combinations.map(c=>c.combination),['RES_A','RES_B']);
 assert.equal(local.preliminary.sourceCombination,'RES_A');
 assert.throws(()=>buildBaseExport(model,plan,report,'C1'),/U1/);
 report.staticResults.combinations.pop();
 assert.throws(()=>buildBaseDesign(model,plan,report,'C1'),/RES_B/);
});

test('Proyecto · búsqueda acotada con distintas familias en muchos apoyos',()=>{
 const {searchSets}=require('../connectors/safe/optimize-bases');
 const options=Array.from({length:50},(_,i)=>['BP4R','BP8R'].map((family,j)=>({
  candidate:{family,baseSeries:'C'},changed:i%2!==j,trial:{steel:100+j,governing:{ratio:j?.3:.75}}
 })));
 const {sets,scope}=searchSets(options);
 assert.equal(scope,'acotada');
 assert(sets.length<=12&&sets.some(s=>s.every(c=>!c.changed)));
 assert(sets.some(s=>s.filter(c=>c.candidate.family==='BP8R').length===1));
 assert.equal(searchSets(options.slice(0,3)).sets.length,8);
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

test('Catálogo local · BP4R y BP8R conservan U1 y U2 sin atribuir una placa al archivo de inicio',()=>{
 const {catalogEntry,columnProject,verifyColumn}=require('../connectors/idea/catalog');
 const {model,plan,report}=sample();
 plan.static={combinations:['U1','U2'].map(id=>({id,purpose:'strength'}))};
 const [u1]=report.staticResults.combinations,u2=structuredClone(u1);
 u1.frameForces[0].force=[-35,12,-7,0,-21,36];
 u2.case='U2';u2.frameForces[0].force=[-100,-42,20,0,60,-126];
 report.staticResults.combinations.push(u2);
 for(const family of ['BP4R','BP8R']){
  const n=family==='BP4R'?4:8;
  model.basePlates=[{member:'C1',family,pedestalWidth:2.3,pedestalDepth:2.3,pedestalHeight:.6}];
  const input=buildBaseExport(model,plan,report,'C1');
  const c=catalogEntry(input);
  assert.equal(c.anchors.length,n);
  assert.equal(c.ribs.length,n);
  assert.equal(c.files.length,n+2);
  for(const f of c.files.slice(0,-1))assert.equal(f.data.split('\r\nLINE\r\n').length,5);
  assert.equal(c.files.at(-1).data,'-35\t7\t12\t0\t-36\t-21\r\n-100\t-20\t-42\t0\t126\t60');
  const {reinforcedProject}=require('../connectors/idea/catalog');
  const trial=structuredClone(input);
  trial.preliminary.review.anchorage={head:{diameter_mm:52,thickness_mm:20}};
  const full=reinforcedProject(trial);
  const read={placa:family,nodo:input.node.id,modeloSha256:input.sourceHash,efectos:structuredClone(full.effects),
    operaciones:{origenIOM:true,vinculos:2*n,cartelas:n,anclajes:n,soldaduras:n*2,grado:'F1554 Gr.105',estado:'operaciones_releidas_sin_calcular'}};
  if(family==='BP4R'){
   assert.throws(()=>verifyColumn(full,read),/cartesiana/);
   const h=Math.abs(c.anchors[0].x);
   read.operaciones.apoyoCartesiano={semipasos_mm:[h,h,h,50]};
   assert.throws(()=>verifyColumn(full,read),/cartesiana/);
   read.operaciones.apoyoCartesiano.semipasos_mm.fill(h);
   const rotated=structuredClone(trial);
   // Mantener los cuatro agujeros dentro de la placa para aislar el fallo de orientación.
   const radius=h;
   rotated.preliminary.anchors_mm.forEach((a,i)=>Object.assign(a,{x:[radius,0,-radius,0][i],y:[0,radius,0,-radius][i]}));
   assert.throws(()=>reinforcedProject(rotated),/piloto/);
  }
  if(family==='BP8R'){
   assert.throws(()=>verifyColumn(full,read),/anclajes BP8R/);
   const points=c.anchors.map(({x,y})=>({x,y})).reverse();
   read.operaciones.apoyoCartesiano={puntos_mm:points};
   const radius=Math.hypot(points[0].x,points[0].y);
   const regular=points.map((_,i)=>({x:radius*Math.cos(i*Math.PI/4),y:radius*Math.sin(i*Math.PI/4)}));
   for(const wrong of [regular,points.slice(1),[points[1],...points.slice(1)]]){
    const invalid=structuredClone(read);
    invalid.operaciones.apoyoCartesiano.puntos_mm=wrong;
    assert.throws(()=>verifyColumn(full,invalid),/anclajes BP8R/);
   }
  }
  verifyColumn(full,read);
  for(const key of ['origenIOM','vinculos','cartelas','anclajes','soldaduras','grado','estado']){
   const invalid=structuredClone(read);
   delete invalid.operaciones[key];
   assert.throws(()=>verifyColumn(full,invalid),/incompletas/);
  }
  trial.preliminary.anchors_mm[0].x+=2;
  assert.throws(()=>reinforcedProject(trial),/piloto/);
  const project=columnProject(input);
  const saved={placa:'SIN_PLACA',nodo:input.node.id,modeloSha256:input.sourceHash,efectos:structuredClone(project.effects)};
  assert.equal(project.scope,'column-loads');
  verifyColumn(project,saved);
  saved.placa='BP1';
  assert.throws(()=>verifyColumn(project,saved),/conserva/);
  saved.placa='SIN_PLACA';
  saved.efectos[1].forces.My*=-1;
  assert.throws(()=>verifyColumn(project,saved),/conserva/);
  saved.efectos.pop();
  assert.throws(()=>verifyColumn(project,saved),/conserva/);
  input.preliminary.anchors_mm[0]=input.preliminary.anchors_mm[1];
  assert.throws(()=>catalogEntry(input),/Geometría/);
 }
});

test('CalculationBulkTool · aísla las copias, excluye inicios vacíos y vincula CSV y fallos al lote',async t=>{
 const {bulk}=require('../connectors/idea/bulk');
 const root=await fs.promises.mkdtemp(path.join(os.tmpdir(),'nexo-bulk-'));
 t.after(()=>fs.promises.rm(root,{recursive:true,force:true}));
 const folder=path.join(root,'trabajo'),rows=[],entries=[];
 for(const member of ['CONTROL','COL']){
  const dir=path.join(folder,member);
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,member+'.ideaCon'),member);
  rows.push({member,name:member,sha:crypto.createHash('sha256').update(member).digest('hex'),changed:false});
  entries.push({family:member==='CONTROL'?'BP1':'BP8R'});
 }
 let dir;
 const run=action=>bulk({root,launchBulk:async(_,d)=>{dir=d}},{folder,rows,key:'ensayo',entries},action);
 assert.equal((await run('bulkRead')).status,'none');
 const prepared=await run('bulk');
 assert.equal(prepared.status,'waiting');
 assert.deepEqual(prepared.excluded,['COL']);
 assert(!fs.existsSync(path.join(dir,'COL.ideaCon')));
 assert.equal(fs.readFileSync(path.join(dir,'CONTROL.ideaCon'),'utf8'),'CONTROL');
 fs.writeFileSync(path.join(dir,'summary.csv'),'Project;Weld\r\nCONTROL;0,70');
 const report=await run('bulkRead');
 assert.equal(report.status,'received');
 assert.deepEqual(report.tables[0].members,['CONTROL']);
 const {matchProjects}=require('../connectors/idea/bulk');
 assert.deepEqual(matchProjects({head:['ProjectFile','FileName'],rows:[['C:\\caso\\CONTROL.ideaCon','COL'],['CONTROL-2',''],['CONTROL.ideaCon','']]},[{name:'CONTROL',member:'A'},{name:'COL',member:'B'}]),[null,null,'A']);
 assert.deepEqual(report.tables[0].rows,[['CONTROL','0,70']]);
 fs.writeFileSync(path.join(dir,'FailedProjects-1.txt'),'CONTROL');
 assert.equal((await run('bulkRead')).status,'failed');
 fs.appendFileSync(path.join(dir,'CONTROL.ideaCon'),'alterado');
 assert.equal((await run('bulkRead')).status,'stale');
 entries[0].family='BP4R';
 assert.equal((await run('bulk')).status,'empty');
});

test('Lectura guardada · coteja los seis esfuerzos, detecta cambios y conserva omisiones',()=>{
 const {assess}=require('../connectors/idea/saved');
 const forces={N:-18000,Vy:-3000,Vz:-4000,Mx:0,My:12000,Mz:9000};
 const c={node:{id:'BASE2'},member:'CONTROL',family:'BP1',effects:[{name:'U1',forces},{name:'U2'}]};
 const w={operation:'BP1',property:'25',mm:6,type:'DoubleFillet'};
 const r={node:'BASE2',member:'CONTROL',effects:[{name:'U1',forces,id:'1'}],operations:['BP1'],
  originalWelds:[w],welds:[{...w,mm:9}],checks:[{name:'Anclajes',load:'0',status:'true',skipped:'false'},
   {name:'Pandeo',load:'0',status:'true',skipped:'true'}],details:[{load:'1',status:'true'}]};
 const result=assess(c,r);
 assert.equal(result.state,'review');assert(result.modified);
 assert.equal(result.changes[0].before,6);assert.equal(result.changes[0].mm,9);
 assert.equal(result.checks[1].skipped,'true');assert.equal(result.checks[0].effect,'Global');
 assert.equal(result.details[0].effect,'U1');
 assert.equal(assess(c,{...r,checks:[]}).state,'missing');
 assert.throws(()=>assess(c,{...r,operations:[]}),/sin detalle/);
 assert.throws(()=>assess(c,{...r,member:'COL'}),/incompatibles/);
 assert.throws(()=>assess({...c,family:'BP8R'},r),/incompatibles/);
 assert.throws(()=>assess(c,{...r,details:[{status:'true',load:'2'}]}),/desconocido/);
 for(const k of Object.keys(forces)){
  const other=structuredClone(r);other.effects[0].forces[k]+=.006;
  assert.throws(()=>assess(c,other),/Vector/);
 }
 r.details[0].status='false';assert.equal(assess(c,r).state,'failed');
});
test('Tamiz de filetes · admite otros espesores, electrodos, caras y demanda independiente',()=>{
 const weld=require('../weld-screen');
 const base={thickness:12,fy:345,fexx:490,sides:2,leg:6,demand:900};
 const both=weld(base),single=weld({...base,sides:1});
 assert.equal(both.capacity,2*single.capacity);assert.equal(both.byDemand,3);
 assert.equal(single.byDemand,6);assert.equal(both.reference,12);
 assert(weld({...base,fexx:410}).reference>both.reference);
 assert.equal(weld({...base,demand:null}).byDemand,null);
 for(const v of [{sides:3},{leg:0},{thickness:NaN},{fy:0},{fexx:-1},{demand:-2}])assert.equal(weld({...base,...v}),null);
});

test('Ensayo de optimización · no usa resúmenes alterados ni extrapola los índices de IDEA',()=>{
 const {limits}=require('../connectors/idea/optimize-trial');
 const r={state:'review',originalDataMatch:true,modified:false,details:
  ['CheckResAnchor','CheckResWeld','CheckResConcreteBlock'].map(group=>({group,status:'true',unity:'18'}))};
 assert.equal(limits(r).compact,true);
 for(const bad of [{modified:true},{state:'missing'},{originalDataMatch:false},{details:r.details.slice(1)}])
  assert.throws(()=>limits({...r,...bad}));
 r.details[0].unity='70.67';
 assert.equal(limits(r).compact,false);
 r.details[0].unity='NaN';
 assert.throws(()=>limits(r));
});

test('Ensayo BP4R · recalcula espesores y filetes sin modificar el catálogo original',()=>{
 const {reinforced}=require('../connectors/idea/reinforced');
 const section={depth:.3,width:.25,flangeThickness:.016,webThickness:.010};
 const a={family:'BP4R',baseSeries:'C',pedestalWidth:.95,pedestalDepth:.95,pedestalHeight:.95};
 const u={id:'U1',forces:{N:-28000,Vy:-800,Vz:3100,Mx:0,My:-5300,Mz:980}};
 const variant={rib:12,height:275,plate:19,firstLeg:8};
 const initial=reinforced(section,a,[u]),p=reinforced(section,a,[u],[u],variant);
 assert.deepEqual([p.thickness_mm,p.weld_mm,p.stiffeners_mm[0].height,p.stiffeners_mm[0].thickness],[19,8,275,12]);
 assert.deepEqual(p.anchors_mm,initial.anchors_mm);
 assert.equal(p.review.jointCombinations.length,1);
 assert.ok(p.steelEstimate_kg<initial.steelEstimate_kg);
 assert.deepEqual(reinforced(section,a,[u]),initial);
 assert.throws(()=>reinforced(section,a,[u],[],{...variant,height:350}),/Cartela/);
});
