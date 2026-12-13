'use strict';

function verifyInsertions(report, plan) {
 const elements = (plan.elements || []).filter(element => element.insertion);
 if (!elements.length) return;
 for (const stage of ['insertionReadback', 'reopenedInsertion']) {
  const rows = report[stage];
  if (!Array.isArray(rows) || rows.length !== elements.length) throw Error(`Lectura de enrase incompleta: ${stage}`);
  for (const element of elements) {
   const matches = rows.filter(row => row?.element === element.id);
   const row = matches[0];
   const expected = element.insertion;
   if (matches.length !== 1 || !row.frame || row.frame !== report.elementMap?.[element.id] ||
       ['cardinal', 'system', 'mirror', 'stiffTransform'].some(field => row[field] !== expected[field]) ||
       ['offsetI', 'offsetJ'].some(field => !Array.isArray(row[field]) || row[field].length !== 3 ||
        !row[field].every((value, axis) => Number.isFinite(value) && Math.abs(value - expected[field][axis]) <= 1e-8))) {
    throw Error(`Enrase distinto de lo solicitado: ${stage} · ${element.id}`);
   }
  }
 }
}

module.exports = { verifyInsertions };
