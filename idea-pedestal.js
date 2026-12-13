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

 const api = {suggest, embedment_mm, anchorOffset_mm, concreteFc_MPa, bearingLimit_MPa};
 if (typeof module !== 'undefined') module.exports = api;
 else root.NexoIdeaPedestal = api;
})(typeof window !== 'undefined' ? window : globalThis);
