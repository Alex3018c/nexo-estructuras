'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {exportBase} = require('../connectors/idea/export-base');

test('Nexo BP1 contiene una única fuerza U1 nula y excluye historial y datos de cuenta', () => {
  const dir = path.resolve(__dirname, '../connectors/idea');
  const xml = fs.readFileSync(path.join(dir, 'Nexo-BP1.xml'), 'utf8');
  const hash = crypto.createHash('sha256').update(xml).digest('hex').toUpperCase();
  assert.ok(fs.readFileSync(path.join(dir, 'export-base.ps1'), 'utf8').includes(hash));
  assert.doesNotMatch(xml, /UsersHistory|SecurityString|Token|ProjectSettingsSerialization|NX_P0|@/);
  for (const name of ['BASE','COLUMNA','BP1','U1']) assert.ok(xml.includes('>'+name+'<'));
  for (const key of ['N','Vy','Vz','Mx','My','Mz']) {
    const values = [...xml.matchAll(new RegExp('<[^<>:]+:'+key+'>([^<]*)<','g'))];
    assert.deepEqual(values.map(m => m[1]), ['0']);
  }
});

test('Sin template el exportador selecciona Nexo BP1 y respeta una ruta explícita', async t => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'nexo-bp1-'));
  t.after(() => fs.rmSync(root,{recursive:true, force:true}));
  fs.mkdirSync(path.join(root,'results-local'));
  for(const template of [undefined, path.join(root,'anterior.ideaCon')]){
    fs.writeFileSync(path.join(root,'results-local','idea-local.json'),JSON.stringify({installation:root,template}));
    const execute = async (_,args) => {
      assert.equal(args[args.indexOf('-Plantilla')+1],template ?? path.join(root,'connectors','idea','Nexo-BP1.xml'));
      throw Error('fin de simulación');
    };
    await assert.rejects(exportBase({root,execute},{}),/fin de simulación/);
  }
});
