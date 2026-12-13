'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { edit, geometry } = require('../slabs');

const sha256 = data => createHash('sha256').update(data).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));

function verify(model, panelId, originalPath, rotatedPath) {
  const panel = model.floorSystem.panels.find(p => p.id === panelId);
  if (!panel || panel.spanAxis !== 'Y') throw Error('El ensayo requiere un paño original con vano Y.');
  const changed = edit(model, { panelId, spanAxis: 'X' });
  const a = read(originalPath), b = read(rotatedPath);
  for (const [report, input, file] of [[a, model, originalPath], [b, changed, rotatedPath]]) {
    if (report.status !== 'passed' || report.staticResults?.status !== 'passed' ||
        report.reopenCheck?.status !== 'passed' || report.sourceHash !== sha256(JSON.stringify(input)) ||
        !report.comparisons?.length || report.comparisons.some(c => !c.pass)) {
      throw Error('El informe no corresponde a un ensayo nativo aprobado de esas entradas.');
    }
    const artifact = fs.readFileSync(path.join(path.dirname(file), 'nexo-geometria.edb'));
    if (sha256(artifact) !== report.modelArtifact?.sha256) throw Error('El EDB no coincide con el informe.');
  }
  const checks = [];
  function near(field, actual, expected, tolerance = 1e-5) {
    if (!Number.isFinite(actual) || Math.abs(actual - expected) > tolerance) {
      throw Error(field + ': ' + actual + ' / ' + expected);
    }
    checks.push({ field, actual, expected, tolerance });
  }
  const panels = b.reopenedFloors.panels;
  if (panels.length !== a.reopenedFloors.panels.length || panels.length !== model.floorSystem.panels.length) {
    throw Error('Cambió la cantidad de paños.');
  }
  for (const row of panels) {
    const previous = a.reopenedFloors.panels.find(p => p.id === row.id);
    near(row.id + ' eje', row.angle, row.id === panelId ? 0 : previous.angle);
    if (JSON.stringify({ ...row, angle: previous.angle }) !== JSON.stringify(previous)) {
      throw Error('Cambió otra asignación del paño ' + row.id);
    }
  }
  const outputs = report => [...report.staticResults.cases, ...report.staticResults.combinations];
  if (outputs(a).length !== outputs(b).length) throw Error('Cambió la cantidad de salidas.');
  for (const result of outputs(a)) {
    const rotated = outputs(b).find(r => r.case === result.case && r.kind === result.kind);
    for (const field of ['reaction', 'reactionMoment']) {
      result[field].forEach((value, i) => near(result.case + ' ' + field + ' ' + i, rotated[field][i], value));
    }
  }
  const pressure = panel.loads.find(l => l.pattern === 'SDL').value;
  const {width, depth} = geometry(panel, model);
  const {nodes: [sw, se, ne, nw]} = panel;
  const edges = [[sw,se,-pressure*depth/2], [nw,ne,-pressure*depth/2],
    [sw,nw,pressure*width/2], [se,ne,pressure*width/2]];
  function inferredLoad(report, id) {
    const response = report.staticResults.cases.find(r => r.case === 'SDL');
    const stations = response.frameForces.filter(r => r.frame === id).sort((x,y) => x.station-y.station);
    const first = stations[0], last = stations.at(-1);
    return -(last.force[1]-first.force[1])/(last.station-first.station);
  }
  for (const [i,j,delta] of edges) {
    const bar = model.elements.find(e => e.start === i && e.end === j || e.start === j && e.end === i);
    near(bar.id + ' Δ carga por cortante (kN/m)', inferredLoad(b, bar.id)-inferredLoad(a, bar.id), delta);
  }
  return { status:'passed', engine:b.etabsFileVersion, panel:panelId, originalAngle:90, rotatedAngle:0,
    unaffectedPanels:panels.length-1, outputs:outputs(b).length, nativeChecks:b.comparisons.length,
    referenceChecks:checks.length, artifact:b.modelArtifact, checks };
}

if (require.main === module) {
  const [model, panel, before, after, output] = process.argv.slice(2);
  if (!output) throw Error('Indica modelo, paño, informe original, informe girado y archivo de evidencia.');
  const evidence = verify(read(model), panel, before, after);
  fs.writeFileSync(output, JSON.stringify(evidence, null, 2)+'\n', { flag:'wx' });
  console.log(JSON.stringify({...evidence, checks:undefined}));
}
module.exports = { verify };
