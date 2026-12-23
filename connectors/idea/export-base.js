'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const {sizeBasePlate, reviewBasePlate} = require('./base-sizing');

const starterName='columna-SIN-PLACA.ideaCon';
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

// En un nudo compartido se comprueba también la resultante completa de cada
// estado de ETABS. No se suma a la columna ni sustituye el vector exportado.
function jointCases(report,base,cases) {
  return cases.map(({id})=>{
    const rows=report.staticResults.combinations.find(c=>c.case===id)?.supportReactions?.filter(r=>r.node===base);
    if(rows?.length!==1||![rows[0].force,rows[0].moment].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)))
      throw Error('Reacción de apoyo incompleta o ambigua en '+base+' / '+id);
    const [x,y,z]=rows[0].force, [mx,my,mz]=rows[0].moment;
    return {id,forces:{N:-z*1000,Vy:y*1000,Vz:-x*1000,Mx:-mz*1000,My:-my*1000,Mz:mx*1000}};
  });
}

function buildBaseExport(model, plan, report, member, trial) {
  return prepareBase(model, plan, report, member, trial, false);
}

// El cálculo local usa todas las combinaciones de resistencia, sin renombrarlas.
// La plantilla de exportación mantiene su contrato U1 independiente.
function buildBaseDesign(model, plan, report, member) {
  const {node, preliminary} = prepareBase(model, plan, report, member, undefined, true);
  return {node, preliminary};
}
function prepareBase(model, plan, report, member, trial, local) {
  const element = plan.elements.find(bar => bar.id === member);
  if (element?.type !== 'column' || element.insertion) {
    throw Error('Selecciona una columna de acero centrada para exportar su base.');
  }
  const node = plan.nodes.find(point => point.id === element.start);
  const top = plan.nodes.find(point => point.id === element.end);
  const assignment = model.basePlates?.find(item => item.member === member);
  const adjacent = plan.elements.filter(bar => bar !== element && [bar.start, bar.end].includes(node.id));
  if (!node.restraint.every(Boolean) || node.springs?.some(Boolean) ||
      node.x !== top.x || node.y !== top.y || node.z >= top.z ||
      adjacent.some(bar => !assignment || !['beam','brace'].includes(bar.type))) {
    throw Error('BP1 requiere una columna vertical ascendente y única en su apoyo empotrado. Asigna la placa si concurren vigas o diagonales.');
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
  const combinations = plan.static?.combinations || [];
  const source = local && !combinations.some(c => c.purpose === 'strength' && ['U1','V_U1'].includes(c.id))
    ? combinations.find(c => c.purpose === 'strength')?.id ?? 'U1'
    : combinations.some(c => c.id === 'U1' && (!local || c.purpose === 'strength')) ? 'U1' :
    combinations.some(c => c.id === 'V_U1' && c.purpose === 'strength') ? 'V_U1' : 'U1';
  const ids = combinations.filter(c => c.purpose === 'strength').map(c => c.id);
  if (local && combinations.length && !ids.length) throw Error('Falta una combinación de resistencia.');
  if (new Set(ids).size !== ids.length) throw Error('Combinación de resistencia repetida en el plan.');
  const cases = assignment ? (ids.length ? ids : [source]).map(id => ({id, forces: readCombination(report, member, id)})) : [];
  // Los proyectos antiguos permiten transferir U1 individual sin predimensionar ni asignar BP1.
  const legacy = !assignment && source === 'U1' && combinations.some(c => c.id === 'U1' && c.purpose === 'other');
  if (combinations.length && (combinations.filter(c => c.id === source).length !== 1 || (!legacy && !ids.includes(source))))
    throw Error('Falta una combinación de resistencia única U1 o V_U1.');
  const forces = cases.find(c => c.id === source)?.forces ?? readCombination(report, member, source);
  const input = {
    project: plan.project, member, sourceCombination: source, node: {id: node.id, x: node.x, y: node.y, z: node.z},
    section: {id, depth, width, flangeThickness, webThickness},
    forces,
    etabsVersion: report.etabsFileVersion || report.etabsVersion || report.apiVersion, sourceHash: plan.sourceHash
  };
  if (assignment) {
    // Estados documentados por el proyectista en ejes de IDEA. Nunca se
    // combinan con las reacciones ETABS ni se asignan al efecto exportado.
    const extra=(assignment.requiredBaseActions||[]).map(({id,values,source})=>{
      if(values.length!==6||!values.every(Number.isFinite)||!source.trim())throw Error('Acción requerida incompleta.');
      const [N,Vy,Vz,Mx,My,Mz]=values.map(v=>1000*v);
      return {id:'REQ/'+id,forces:{N,Vy,Vz,Mx,My,Mz},source};
    });
    const designCases=cases.concat(extra);
    if(new Set(designCases.map(c=>c.id.toUpperCase())).size!==designCases.length)throw Error('Estado requerido ambiguo.');
    if (assignment.family !== undefined && assignment.family !== 'BP1') {
      input.preliminary = require('./reinforced').reinforced(input.section, assignment, designCases,
        assignment.baseSeries && adjacent.length ? jointCases(report,node.id,cases) : [], trial);
    } else {
      input.preliminary = sizeBasePlate(input.section, forces, assignment, designCases);
      input.preliminary.review = reviewBasePlate(input.section, input.preliminary, designCases, assignment);
    }
    require('./anchor-design').reviewAnchors(input.preliminary,assignment);
    const {review}=input.preliminary;
    if(extra.length){
      review.requiredCombinations=review.combinations.splice(cases.length);
      review.requiredCombinations.forEach((row,i)=>{row.source='requerida';row.reference=extra[i].source});
      if(review.requiredCombinations.some(c=>c.combination===review.governing.combination))review.governing.source='requerida';
      review.additionalStrength=cases.length>1;
      input.preliminary.pending.push('Confirmar suficiencia de los estados requeridos declarados y su transmisión a la cimentación.');
    }else input.preliminary.pending.push('Sin estados adicionales documentados de resistencia requerida de la base.');
    input.preliminary.sourceCombination = source;
    if (adjacent.length) {
      input.preliminary.sharedSupport = adjacent.map(b => b.id);
      if (input.preliminary.review.jointCombinations?.length) input.preliminary.pending.push(
        'Resultante del nudo contrastada por separado. Faltan las resistencias requeridas del sistema sismorresistente y sus conexiones.');
      else input.preliminary.pending.push('Solo extremo I de columna. Revisar transferencia de vigas y diagonales en el nudo compartido.');
      if (input.preliminary.review.status !== 'requiere_ajuste') input.preliminary.review.status = 'revision_incompleta';
    }
  }
  return input;
}

function manualData({project, member, node, section, forces, etabsVersion, sourceHash, reportHash, preliminary, sourceCombination}) {
  return {manual: {project, member, plate: preliminary?.family ?? 'BP1', effect: 'U1', sourceCombination,
    ...(preliminary?.family ? {reason:'familia_sin_plantilla'} : {}), node_m: node, section_m: section,
    forces_kN_kNm: Object.fromEntries(Object.entries(forces).map(([key, value]) => [key, value / 1000])),
    etabsVersion, sourceHash, reportHash, ...(preliminary ? {preliminary} : {})}};
}

function verifyBaseSupport(p, support) {
  const head = p.review?.anchorage?.head;
  const match = (values, expected, tolerance = 1e-5) => Array.isArray(values) && values.length === expected.length &&
    values.every((v, i) => Number.isFinite(v) && Math.abs(v - expected[i]) <= tolerance);
  if (!support || !match(support.pedestal_m, p.pedestal_m, 1e-8) ||
      !match(support.semipasos_mm, Array(4).fill(p.anchorPitch_mm / 2)) ||
      !match([support.diametro_mm, support.agujero_mm, support.empotramiento_mm],
        [p.anchorDiameter_mm, p.hole_mm, p.anchorEmbedment_mm]) ||
      (head ? !match(support.cabeza_mm, [head.diameter_mm, head.thickness_mm]) : support.cabeza_mm !== null)) {
    throw Error('La relectura del pedestal o los anclajes de BP1 difiere del catálogo.');
  }
}

async function exportBaseList({root, execute, powershell}, inputs, batch) {
  const native = inputs.filter(input => input.scope==='column-loads'||!input.preliminary?.family);
  if (native.length !== inputs.length) {
    const results = native.length ? await exportBaseList({root, execute, powershell}, native, batch) : [];
    let i = 0;
    return inputs.map(input => input.preliminary?.family && !input.scope ? manualData(input) : results[i++]);
  }
  let config;
  try {
    config = JSON.parse((await fs.readFile(path.join(root, 'results-local', 'idea-local.json'), 'utf8')).replace(/^\uFEFF/, ''));
  } catch (error) {
    if (error.code === 'ENOENT') throw Error('Falta la configuración local de IDEA. Configura installation en results-local/idea-local.json para usar la plantilla Nexo BP1.');
    throw error;
  }
  if (config.template === undefined) config.template = path.resolve(root, 'connectors', 'idea', 'Nexo-BP1.xml');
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
    return inputs.map(manualData);
  }
  const decoded = JSON.parse(stdout);
  const reports = batch ? decoded : [decoded];
  if (!Array.isArray(reports) || reports.length !== inputs.length) throw Error('IDEA no devolvió todos los resultados de BP1/U1.');
  const results = [];
  for (const [index, evidence] of reports.entries()) {
    const file = path.join(folders[index], inputs[index].reinforcement?'reforzada.ideaCon':inputs[index].scope==='column-loads'?starterName:outputName);
    const starter=inputs[index].scope==='column-loads';
    if(starter)require('./catalog').verifyColumn(inputs[index],evidence);
    else if(inputs[index].preliminary) verifyBaseSupport(inputs[index].preliminary, evidence.apoyoBP1);
    if (sha256(await fs.readFile(file)) !== evidence.archivoSha256?.toLowerCase() ||
        evidence.efecto !== 'U1' || evidence.placa !== (inputs[index].reinforcement?.family||(starter?'SIN_PLACA':'BP1')) || evidence.columna !== inputs[index].member) {
      throw Error('IDEA no devolvió un proyecto verificado para la columna.');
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
  const data = await fs.readFile(path.join(folder, metadata.placa==='SIN_PLACA'?starterName:metadata.operaciones?'reforzada.ideaCon':outputName));
  if (sha256(data) !== metadata.archivoSha256?.toLowerCase()) throw Error('El .ideaCon cambió después de verificarse.');
  return data;
}

module.exports = {readCombination, buildBaseExport, buildBaseDesign, exportBase, exportBaseBatch, readBaseExport, outputName};
