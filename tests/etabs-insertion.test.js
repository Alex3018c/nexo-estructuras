'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { createStaticPlan } = require('../connectors/etabs/static-plan');
const { verifyInsertions } = require('../connectors/etabs/insertion-review');

const example = () => JSON.parse(fs.readFileSync(path.join(__dirname, '../examples/enrase-estatico-0.8.estruct')));

test('ETABS conserva el enrase en perfiles I simétricos y tubulares', () => {
 const example = JSON.parse(fs.readFileSync(path.join(__dirname, '../examples/enrase-perfiles-0.20.estruct')));
 const plan = createStaticPlan(example);
 for (const section of ['I300','RHS250']) {
  const elements = plan.elements.filter(element => element.section===section);
  assert.deepEqual(elements.map(element=>element.insertion.cardinal),[10,8,2,10]);
  assert.deepEqual(elements.at(-1).insertion.offsetJ,[0,0,.1]);
 }
});

test('ETABS exporta enrase vertical, cardinal y transformación de rigidez', () => {
 const plan = createStaticPlan(example());
 assert.equal(plan.version, '0.8');
 assert.deepEqual(plan.elements.slice(1).map(element => element.insertion.cardinal), [10, 8, 2, 10]);
 assert.deepEqual(plan.elements.at(-1).insertion.offsetI, [0, 0, 0.1]);
 assert.deepEqual(plan.elements.at(-1).insertion.offsetJ, [0, 0, 0.1]);
 assert.equal(plan.elements.at(-1).insertion.stiffTransform, true);
 assert.equal(plan.elements[0].insertion, undefined);
});

test('ETABS rechaza offsets asimétricos y cargas distribuidas en el alcance de enrase', () => {
 const asymmetric = example();
 asymmetric.elements.at(-1).placement.offsetJ[0] = 0.2;
 assert.throws(() => createStaticPlan(asymmetric), /Disposición excéntrica de DESPLAZADO/);
 const distributed = example();
 Object.assign(distributed.loadSetup.loads[0], { type: 'uniform', target: 'CENTRO' });
 assert.throws(() => createStaticPlan(distributed), /Disposición excéntrica de CENTRO/);
});

test('ETABS requiere confirmar el enrase de cada barra tras reabrir', () => {
 const plan = createStaticPlan(example());
 const elements = plan.elements.filter(element => element.insertion);
 const elementMap = Object.fromEntries(elements.map(element => [element.id, `NX_${element.id}`]));
 const rows = elements.map(element => ({ element: element.id, frame: elementMap[element.id], ...element.insertion }));
 const report = { elementMap, insertionReadback: rows, reopenedInsertion: structuredClone(rows) };
 assert.doesNotThrow(() => verifyInsertions(report, plan));
 report.reopenedInsertion[1].cardinal = 10;
 assert.throws(() => verifyInsertions(report, plan), /reopenedInsertion · SUPERIOR/);
 delete report.reopenedInsertion;
 assert.throws(() => verifyInsertions(report, plan), /Lectura de enrase incompleta/);
});
