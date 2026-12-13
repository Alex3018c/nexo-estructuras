'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const {sizeBasePlate, reviewBasePlate} = require('./base-sizing');

const outputName = 'placa-base-U1.ideaCon';
const exportRoot = root => path.join(root, 'results-local', 'idea-exports');
const sha256 = data => crypto.createHash('sha256').update(data).digest('hex');

function readCombination(report, member, combination) {
  const results = report.staticResults;
  const effects = results?.combinations?.filter(effect => effect.case === combination) || [];
  const rows = effects[0]?.frameForces?.filter(row => row.frame === member && Number.isFinite(row.station) && Math.abs(row.station) < 1e-7) || [];
  const row = rows[0];
  if (results?.status !== 'passed' || results.units !== 'kN_m_C' || effects.length !== 1 ||
      effects[0].status !== 'finished' || rows.length !== 1 || !Number.isFinite(row.elementStation) ||
      Math.abs(row.elementStation) >= 1e-7 || row.localAxesAngle !== 0 ||
      !Array.isArray(row.force) || row.force.length !== 6 || !row.force.every(Number.isFinite)) {
    throw Error(`Se requiere una combinación ${combination} calculada con un único vector en el extremo I y giro local 0°.`);
  }
  const [p, v2, v3, t, m2, m3] = row.force.map(value => value * 1000);
  // Ejes ETABS (Z, X, Y) y ejes de la columna BP1 en IDEA (Z, −Y, X).
  return {N: p, Vy: -v3, Vz: v2, Mx: t, My: -m3, Mz: m2};
}

function buildBaseExport(model, plan, report, member) {
  const element = plan.elements.find(bar => bar.id === member);
  if (element?.type !== 'column' || element.insertion) {
    throw Error('Selecciona una columna de acero centrada para exportar su base.');
  }
  const node = plan.nodes.find(point => point.id === element.start);
  const top = plan.nodes.find(point => point.id === element.end);
  if (!node.restraint.every(Boolean) || node.springs?.some(Boolean) ||
      node.x !== top.x || node.y !== top.y || node.z >= top.z ||
      plan.elements.some(bar => bar !== element && [bar.start, bar.end].includes(node.id))) {
    throw Error('BP1 requiere una columna vertical ascendente y sola en el apoyo empotrado de su extremo I.');
  }
  const { id, shape, depth, width, flangeThickness, webThickness, material } =
    plan.sections.find(section => section.id === element.section);
  const steel = model.materials.find(item => item.id === material);
  if (shape !== 'I' || steel?.type !== 'steel' || Math.abs(steel.fy - 345) > 0.01 ||
      Math.abs(steel.E - 200000) > 1 ||
      ![depth, width, flangeThickness, webThickness].every(value => Number.isFinite(value) && value > 0) ||
      2 * flangeThickness >= depth || webThickness >= width) {
    throw Error('El detalle BP1 validado admite perfiles I de acero con Fy 345 MPa y E 200 000 MPa.');
  }
  const forces = readCombination(report, member, 'U1');
  const input = {
    project: plan.project, member, node: {id: node.id, x: node.x, y: node.y, z: node.z},
    section: {id, depth, width, flangeThickness, webThickness},
    forces,
    etabsVersion: report.etabsFileVersion || report.etabsVersion || report.apiVersion, sourceHash: plan.sourceHash
  };
  const assignment = model.basePlates?.find(item => item.member === member);
  if (assignment) {
    const combinations = (plan.static?.combinations || []).filter(item => item.purpose === 'strength');
    const ids = [...new Set(['U1', ...combinations.map(item => item.id)])];
    const cases = ids.map(id => ({id, forces: id === 'U1' ? forces : readCombination(report, member, id)}));
    input.preliminary = sizeBasePlate(input.section, forces, assignment);
    input.preliminary.review = reviewBasePlate(input.section, input.preliminary, cases, assignment);
  }
  return input;
}

async function exportBaseList({root, execute, powershell}, inputs, batch) {
  let config;
  try {
    config = JSON.parse((await fs.readFile(path.join(root, 'results-local', 'idea-local.json'), 'utf8')).replace(/^\uFEFF/, ''));
  } catch (error) {
    if (error.code === 'ENOENT') throw Error('Falta la configuración local de IDEA y la plantilla BP1.');
    throw error;
  }
  if (typeof config.installation !== 'string' || !path.isAbsolute(config.installation) ||
      typeof config.template !== 'string' || !path.isAbsolute(config.template)) {
    throw Error('Configura rutas absolutas para IDEA y la plantilla local BP1.');
  }

  const ids = inputs.map(() => crypto.randomUUID());
  const base = exportRoot(root);
  const folders = ids.map(id => path.join(base, id));
  await fs.mkdir(base, {recursive: true});
  for (const [index, folder] of folders.entries()) {
    await fs.mkdir(folder);
    await fs.writeFile(path.join(folder, 'entrada.json'), JSON.stringify(inputs[index]), {flag: 'wx'});
  }
  const batchFolder = batch ? await fs.mkdtemp(path.join(base, 'lote-')) : folders[0];
  if (batch) await fs.writeFile(path.join(batchFolder, 'lote.json'), JSON.stringify(ids));
  let stdout;
  try {
    stdout = await execute(powershell, [
      '-NoProfile', '-NonInteractive', '-File', path.join(root, 'connectors', 'idea', 'export-base.ps1'),
      '-IdeaDir', config.installation, '-Plantilla', config.template, '-Carpeta', batchFolder, ...(batch ? ['-Lote'] : [])
    ], {timeout: 90000 + 15000 * (inputs.length - 1)});
  } catch (error) {
    if (!error.message.includes('NEXO_IDEA_SEAT_UNAVAILABLE:')) throw error;
    return inputs.map(({project, member, node, section, forces, etabsVersion, sourceHash, reportHash, preliminary}) =>
      ({manual: {project, member, plate: 'BP1', effect: 'U1', node_m: node, section_m: section,
      forces_kN_kNm: Object.fromEntries(Object.entries(forces).map(([key, value]) => [key, value / 1000])),
      etabsVersion, sourceHash, reportHash, ...(preliminary ? {preliminary} : {})}}));
  }
  const decoded = JSON.parse(stdout);
  const reports = batch ? decoded : [decoded];
  if (!Array.isArray(reports) || reports.length !== inputs.length) throw Error('IDEA no devolvió todos los resultados de BP1/U1.');
  const results = [];
  for (const [index, evidence] of reports.entries()) {
    const file = path.join(folders[index], outputName);
    if (sha256(await fs.readFile(file)) !== evidence.archivoSha256?.toLowerCase() ||
        evidence.efecto !== 'U1' || evidence.placa !== 'BP1' || evidence.columna !== inputs[index].member) {
      throw Error('IDEA no devolvió un proyecto BP1/U1 verificado.');
    }
    results.push({id: ids[index], file, evidence});
  }
  for (const [index, folder] of folders.entries()) {
    await fs.writeFile(path.join(folder, 'resultado.json'), JSON.stringify(results[index].evidence, null, 2), {flag: 'wx'});
  }
  return results;
}

async function exportBase(options, input) { return (await exportBaseList(options, [input], false))[0]; }
const exportBaseBatch = (options, inputs) => exportBaseList(options, inputs, true);

async function readBaseExport(root, id) {
  const folder = path.join(exportRoot(root), id);
  const metadata = JSON.parse(await fs.readFile(path.join(folder, 'resultado.json'), 'utf8'));
  const data = await fs.readFile(path.join(folder, outputName));
  if (sha256(data) !== metadata.archivoSha256?.toLowerCase()) throw Error('El .ideaCon cambió después de verificarse.');
  return data;
}

module.exports = {buildBaseExport, exportBase, exportBaseBatch, readBaseExport, outputName};
