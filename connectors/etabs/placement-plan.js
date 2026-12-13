'use strict';

const placementShapes = new Set(['RECT', 'I', 'RHS']);
const cardinal = { center: 10, top: 8, bottom: 2 };

function isPositiveX(start, end) {
 return start && end && end.x > start.x && end.y === start.y && end.z === start.z;
}

function compileInsertions(model, loading) {
 const insertions = new Map();
 const nodes = new Map(model.nodes.map(node => [node.id, node]));
 const sections = new Map(model.sections.map(section => [section.id, section]));
 const materials = new Map(model.materials.map(material => [material.id, material]));
 // Los desplazamientos de inserción admitidos son verticales. Las cargas
 // distribuidas en Z no cambian de momento global al desplazarlas en Z.
 const compatibleLoads = !model.floorSystem &&
  loading.loads.every(load => load.type === 'nodal' || load.type === 'uniform' && load.direction === 'Z') &&
  loading.cases.every(analysis => analysis.type === 'linear_static');
 for (const element of model.elements) {
  const placement = element.placement;
  if (!placement) continue;
  const start = nodes.get(element.start);
  const end = nodes.get(element.end);
  const section = sections.get(element.section);
  const [vertical, transverse] = placement.offsetI;
  if (!compatibleLoads || element.type !== 'beam' || !placementShapes.has(section.shape) ||
      materials.get(section.material).type !== 'steel' || element.releases || element.modifiers ||
      !isPositiveX(start, end) ||
      !Object.hasOwn(cardinal, placement.point) || placement.angle !== 0 ||
      transverse !== 0 || placement.offsetJ[0] !== vertical || placement.offsetJ[1] !== 0) {
   throw Error(`Disposición excéntrica de ${element.id} fuera del alcance ETABS. Se admiten vigas de acero rectangulares, I simétricas o tubulares rectangulares en +X, con enrase superior, inferior o centrado, desplazamiento vertical igual en ambos extremos, sin giro, liberaciones ni modificadores en esa viga. El modelo requiere análisis lineal sin losas, con cargas nodales o uniformes en Z global.`);
  }
  insertions.set(element.id, {
   cardinal: cardinal[placement.point],
   offsetI: [0, 0, vertical],
   offsetJ: [0, 0, vertical],
   system: 'Global',
   mirror: false,
   stiffTransform: true,
   source: placement.source
  });
 }
 return insertions;
}

function readInsertion(frame, start, end, section, material, source) {
 const offsets = frame.offsets;
 if (!offsets || !isPositiveX(start, end) || frame.orientation !== 'Beam' ||
     !placementShapes.has(section?.shape) || material?.type !== 'steel' || frame.angle !== 0 || frame.advancedAxes ||
     offsets.mirror !== false || offsets.stiffTransform !== true || offsets.system !== 'Global') return null;

 const point = Object.keys(cardinal).find(key => cardinal[key] === offsets.cardinal);
 const [i, j] = [offsets.offset1, offsets.offset2];
 if (!point || ![i, j].every(value => Array.isArray(value) && value.length === 3 &&
     value[0] === 0 && value[1] === 0 && Number.isFinite(value[2]) && Math.abs(value[2]) <= 10) ||
     i[2] !== j[2] || point === 'center' && i[2] === 0) return null;
 return { version: '0.1', point, angle: 0, offsetI: [i[2], 0], offsetJ: [j[2], 0], source };
}

module.exports = { compileInsertions, readInsertion };
