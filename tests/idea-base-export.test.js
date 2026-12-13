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
