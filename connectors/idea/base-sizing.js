'use strict';

const {solveBaseContact} = require('../etabs/base-contact');
const {baseWeldGroup} = require('../etabs/galpon-details');
const {useRatio} = require('../etabs/galpon-anchors');
const {suggest, embedment_mm: embedment, anchorOffset_mm: anchorOffset, concreteFc_MPa: concreteFc,
  bearingLimit_MPa: bearingLimit} = require('../../idea-pedestal');

// Materiales y anclajes de la plantilla BP1 identificada por SHA-256. mm y MPa.
const plateFy = 345, weldFu = 490;
const anchorDiameter = 19.05, anchorArea = 215.5, anchorFu = 830;
const anchorHole = 22;
const plateSizes = [12, 15, 16, 19, 20, 22, 25, 28, 32, 36, 40, 45, 50];
const tensionResistance = .75 * .60 * anchorFu * anchorArea / 1000;
const shearResistance = .75 * .35 * anchorFu * anchorArea / 1000;
const weldResistance = .75 * .60 * weldFu;
const sum = values => values.reduce((total, value) => total + value, 0);

function loadState(section, forces) {
  const {N, Vy, Vz, Mx, My, Mz} = forces;
  const actions = [Vy, Vz, -N, My, Mz, Mx].map(value => value / 1000);
  const [fx, fy,,,, mz] = actions;
  // Cuadrado inscrito con los brazos menores de la plantilla. Se conserva el orden del solver de contacto.
  const pitch = Math.min(section.depth, section.width) * 1000 + 2 * anchorOffset;
  const h = pitch / 2, polar = 8 * h ** 2;
  const shears = [[-h,-h],[h,-h],[h,h],[-h,h]].map(([x,y]) =>
    Math.hypot(fx / 4 - mz * 1000 * y / polar, fy / 4 + mz * 1000 * x / polar));
  return {actions, pitch, shears};
}

function bearingAndStrip(side, projection, pitch, actions) {
  const contact = solveBaseContact({side: side / 1000, pitch: pitch / 1000,
    anchorArea: anchorArea / 1e6 * 200000 * 500 / (25000 * embedment)}, actions);
  const strip = 2 * (projection - anchorOffset) - anchorHole;
  // Trayectoria ortogonal desde el perno a la esquina del ala.
  const moment = contact.maximumPressure * projection ** 2 / 2 + contact.anchorTension * 1000 * 2 * anchorOffset / strip;
  return {contact, strip, bearingRatio: contact.maximumPressure / bearingLimit,
    requiredThickness: Math.sqrt(4 * moment / (.90 * plateFy))};
}

function weldRatioFor(section, size, thickness, [fx, fy, axial, mx, my, mz]) {
  const weld = baseWeldGroup(section, size);
  const stress = Math.max(...weld.points.map(([x, y]) => Math.hypot(
    Math.abs(axial) * 1000 / weld.area +
      (Math.abs(mx) * 1e6 + Math.abs(fy) * 1000 * thickness) * Math.abs(y) / weld.ix +
      (Math.abs(my) * 1e6 + Math.abs(fx) * 1000 * thickness) * Math.abs(x) / weld.iy,
    fx * 1000 / weld.area - mz * 1e6 * y / weld.polar,
    fy * 1000 / weld.area + mz * 1e6 * x / weld.polar)));
  return stress / weldResistance;
}

function sizeBasePlate(section, forces, assignment, cases = []) {
  let fallback;
  const depth = section.depth * 1000, width = section.width * 1000;
  const dimensions = [assignment.pedestalWidth, assignment.pedestalDepth, assignment.pedestalHeight];
  if (!dimensions.every(Number.isFinite) || dimensions[2] * 1000 < embedment + 60) {
    throw Error('Define las dimensiones del pedestal con espacio para el empotramiento de la plantilla.');
  }
  const {actions, pitch, shears} = loadState(section, forces);
  const shear = Math.max(...shears);
  const demands = cases.map(c => loadState(section, c.forces));
  const {projection_mm:fixed,plateThickness_mm:plate,fillet_mm:leg}=assignment;
  if(fixed!==undefined&&(!Number.isFinite(fixed)||fixed<100||fixed>200)||
     plate!==undefined&&(!Number.isFinite(plate)||plate<12||plate>50)||
     leg!==undefined&&(!Number.isFinite(leg)||leg<5||leg>8))throw Error('Revisa BP1. Vuelo 100–200, espesor 12–50 y filete 5–8 mm.');
  for (let projection = fixed??100; projection <= (fixed??200); projection += 10) {
    const plateDepth = depth + 2 * projection, plateWidth = width + 2 * projection;
    if (Math.max(plateDepth, plateWidth) + 100 > Math.min(dimensions[0], dimensions[1]) * 1000) break;
    const {contact, bearingRatio, requiredThickness} = bearingAndStrip(Math.min(plateDepth, plateWidth), projection, pitch, actions);
    const anchorRatio = contact.anchorTension / tensionResistance + shear / shearResistance;
    if (bearingRatio > 1 || anchorRatio > 1) continue;
    const required = Math.max(requiredThickness, ...demands.map(d =>
      bearingAndStrip(Math.min(plateDepth, plateWidth), projection, pitch, d.actions).requiredThickness));
    const thickness = plate ?? plateSizes.find(size => size >= required) ?? plateSizes.find(size => size >= requiredThickness);
    if (!thickness||thickness<requiredThickness) continue;
    const minimumWeld = thickness <= 19 ? 5 : 6;
    for (const size of (leg===undefined?[5,6,8]:[leg]).filter(value => value >= minimumWeld &&
      value <= (Math.min(section.webThickness, section.flangeThickness) * 1000 - 2))) {
      const weldRatio = weldRatioFor(section, size, thickness, actions);
      if (weldRatio > 1) continue;
      const candidate = {depth_mm: plateDepth, width_mm: plateWidth, projection_mm: projection, thickness_mm: thickness,
        weld_mm: size, anchorPitch_mm: pitch, hole_mm: anchorHole, anchorDiameter_mm: anchorDiameter, anchorEmbedment_mm: embedment,
        concreteFc_MPa: concreteFc, plateFy_MPa: plateFy, pedestal_m: dimensions,
        bearing_MPa: contact.maximumPressure, bearingRatio, anchorTension_kN: contact.anchorTension,
        anchorShear_kN: shear, anchorSteelRatio: anchorRatio, requiredThickness_mm: required,
        weldRatio, pending: ['Modelo local de contacto y deformación de placa, anclajes y soldaduras en IDEA.',
          'Cotejo documental de las resistencias del anclaje y requisitos sísmicos del proyecto.']};
      if (!cases.length) return candidate;
      const review = reviewBasePlate(section, candidate, cases, assignment);
      if (review.governing.ratio <= 1) return candidate;
      if (!fallback || review.governing.ratio < fallback.ratio) fallback = {candidate, ratio: review.governing.ratio};
    }
  }
  if (fallback) return fallback.candidate;
  throw Error('BP1 no tiene un candidato de predimensionamiento dentro del pedestal y la familia de plantilla.');
}

function concreteReview(anchors, capacity) {
  const tension = sum(anchors.map(anchor => anchor.totalTension_kN));
  // Suma de magnitudes, sin cancelar el cortante que exige la torsión a cada perno.
  const shear = sum(anchors.map(anchor => anchor.shear_kN));
  if (!capacity) return {status: 'sin_resistencia_documentada', groupTension_kN: tension, groupShear_kN: shear};
  const groupRatio = useRatio(tension / capacity.groupTension, shear / capacity.groupShear);
  const anchorRatio = Math.max(...anchors.map(anchor =>
    useRatio(anchor.totalTension_kN / capacity.anchorTension, anchor.shear_kN / capacity.anchorShear)));
  const ratio = Math.max(groupRatio, anchorRatio);
  return {status: ratio > 1 ? 'requiere_ajuste' : 'dentro_de_resistencias_declaradas',
    groupTension_kN: tension, groupShear_kN: shear, groupRatio, anchorRatio, ratio};
}

function reviewBasePlate(section, detail, cases, assignment) {
  const projection = detail.projection_mm, thickness = detail.thickness_mm;
  const side = Math.min(detail.depth_mm, detail.width_mm);
  const grossStrip = 2 * (projection - anchorOffset);
  const a = projection - anchorOffset + anchorDiameter / 2;
  const b = 2 * anchorOffset - anchorDiameter / 2;
  const delta = (grossStrip - anchorHole) / grossStrip;
  // Análogo T-stub de doble curvatura (alpha = 1), con contacto supuesto en la puntera.
  const pryingFactor = delta / (1 + delta) * b / a;
  const checked = cases.map(({id, forces}) => {
    const {actions, pitch, shears} = loadState(section, forces);
    const {contact, strip, bearingRatio, requiredThickness} = bearingAndStrip(side, projection, pitch, actions);
    const anchors = contact.tensions.map((direct, index) => ({
      anchor: index + 1, directTension_kN: direct, prying_kN: direct * pryingFactor,
      totalTension_kN: direct * (1 + pryingFactor), shear_kN: shears[index]
    }));
    const anchorSteel = Math.max(...anchors.map(anchor =>
      anchor.totalTension_kN / tensionResistance + anchor.shear_kN / shearResistance));
    const pryingBoltLine = Math.max(...anchors.map(anchor => anchor.prying_kN)) * 1000 * a /
      (.90 * plateFy * thickness ** 2 * strip / 4);
    const concrete = concreteReview(anchors, assignment.concreteAnchorage);
    const checks = {bearing: bearingRatio, plateStrip: (requiredThickness / thickness) ** 2,
      weld: weldRatioFor(section, detail.weld_mm, thickness, actions), anchorSteel, pryingBoltLine};
    if (concrete.ratio !== undefined) checks.anchorConcrete = concrete.ratio;
    const compression = Math.max(0, actions[2] + sum(anchors.map(anchor => anchor.totalTension_kN)));
    return {combination: id, forces_N_Nm: forces, bearingCompression_kN: compression, anchors, concrete, checks};
  });
  const governing = checked.flatMap(item => Object.entries(item.checks).map(([check, ratio]) =>
    ({combination: item.combination, check, ratio}))).reduce((worst, item) => item.ratio > worst.ratio ? item : worst);
  const additionalStrength = new Set(cases.map(item => item.id)).size > 1;
  const peak = checked.reduce((max, item) => item.bearingCompression_kN > max.bearingCompression_kN ? item : max);
  const pedestal = suggest(section, {...detail, compression_kN: peak.bearingCompression_kN});
  return {status: governing.ratio > 1 ? 'requiere_ajuste' : !assignment.concreteAnchorage || !additionalStrength ?
    'revision_incompleta' : 'dentro_del_modelo_de_revision',
    additionalStrength, governing, concreteDesignResistance_kN: assignment.concreteAnchorage ?? null,
    recommendedPedestal: {...pedestal, compression_kN: peak.bearingCompression_kN, compressionCombination: peak.combination},
    prying: {model: 'Franja T-stub con doble curvatura y contacto supuesto en la puntera', toeArm_mm: a,
      loadArm_mm: b, netWidthRatio: delta, pryingFactor, reference: 'Thornton, AISC Engineering Journal, 1985'},
    combinations: checked};
}

module.exports = {sizeBasePlate, reviewBasePlate, concreteReview};
