/** Recomendación preliminar para la geometría del pedestal BP1. */
(function (root) {
 'use strict';

 const embedment_mm = 190.5;
 const anchorOffset_mm = 50;
 const concreteFc_MPa = 27.58;
 const bearingLimit_MPa = .65 * .85 * concreteFc_MPa;
 const round = value => Math.ceil(value / 50) * 50 / 1000;

 function suggest(section, detail) {
  if (section?.shape && section.shape !== 'I') return null;
  if (![section?.width, section?.depth].every(value => Number.isFinite(value) && value > 0)) return null;
  const width = section.width * 1000, depth = section.depth * 1000;
  const edgeFromAnchor = 1.5 * embedment_mm;
  const widthGeometry = Math.max((detail?.width_mm ?? width + 200) + 100, width + 2 * (anchorOffset_mm + edgeFromAnchor));
  const depthGeometry = Math.max((detail?.depth_mm ?? depth + 200) + 100, depth + 2 * (anchorOffset_mm + edgeFromAnchor));
  const bearingSide = Math.sqrt((detail?.compression_kN ?? 0) * 1000 / bearingLimit_MPa);
  return {pedestalWidth: round(Math.max(widthGeometry, bearingSide)),
   pedestalDepth: round(Math.max(depthGeometry, bearingSide)), pedestalHeight: round(2 * embedment_mm),
   edgeFromAnchor_mm: edgeFromAnchor, concentricBearingSide_mm: bearingSide,
   governing: bearingSide > Math.min(widthGeometry, depthGeometry) ? 'presion_media' : 'geometria_de_anclajes'};
 }

 function reinforcedGeometry(family, series) {
  if (!['BP4R','BP8R'].includes(family)) return null;
  const count = family === 'BP4R' ? 4 : 8, embedment = 300;
  // Catálogo experimental en mm. Cada fila conserva el patrón entre exportación y armado.
  if (series !== undefined) {
   const row = {
    BP4RC:[760,305,0,350,.95,.95],
    BP8RC:[850,345,270,320,.95,.95],
    BP8RD:[850,364,273,320,.95,.95],
    BP8RE:[900,375,275,400,1,1],
    BP8RM:[1450,635,490,685,1.65,1.25],
    BP8RL:[1490,650,510,710,1.70,1.25]
   }[family+series];
   if (!row) throw Error('Serie incompatible con la familia de placa.');
   const [side,outer,inner,ribHeight,size,height] = row;
   return {side,count,embedment,outer,inner,ribHeight,
    pedestal:{pedestalWidth:size,pedestalDepth:size,pedestalHeight:height}};
  }
  const side = family === 'BP4R' ? 900 : 1550;
  const size = round(side - 180 + 3 * embedment);
  return {side, count: family === 'BP4R' ? 4 : 8, embedment,
   pedestal: {pedestalWidth: size, pedestalDepth: size, pedestalHeight: .6}};
 }

 const api = {suggest, reinforcedGeometry, embedment_mm, anchorOffset_mm, concreteFc_MPa, bearingLimit_MPa};
 if (typeof module !== 'undefined') module.exports = api;
 else root.NexoIdeaPedestal = api;
})(typeof window !== 'undefined' ? window : globalThis);
