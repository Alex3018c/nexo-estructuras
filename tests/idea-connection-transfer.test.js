'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { mkdtemp, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');

const execute = promisify(execFile);
const clientId = '850405c0-563f-4ec9-ae73-9400d534d561';
const projectId = '0149135e-a23c-4551-b17e-b03a68fcc294';
const effectName = 'NX_BD_V_U4_XM_XM';

async function runTransfer(t, handle, template) {
  const folder = await mkdtemp(path.join(tmpdir(), 'nexo-idea-'));
  t.after(() => rm(folder, { recursive: true }));
  const server = http.createServer(handle);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const iom = path.join(folder, 'modelo.xml');
  const output = path.join(folder, 'base.ideaCon');
  await writeFile(iom, '<OpenModelContainer/>');
  const cmd = path.resolve(__dirname, '../scripts/send-idea-connection.js');
  const args = [cmd, iom, output, effectName, String(server.address().port)];
  if (template) {
    const templatePath = path.join(folder, 'base.contemp');
    await writeFile(templatePath, '\uFEFF' + template, 'utf16le');
    args.push(templatePath);
  }
  const result = execute(process.execPath, args);
  return { result, output };
}

test('envía un IOM, verifica el efecto, guarda el proyecto y cierra solo su sesión', async t => {
  const requests = [];
  const template = '<ConnectionTemplate>Placa base</ConnectionTemplate>';
  const mapping = { conversions: [] };
  const prefix = `/api/5/projects/${projectId}`;
  const { result, output } = await runTransfer(t, async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    requests.push({ route: req.url, method: req.method, client: req.headers.clientid, body: Buffer.concat(chunks).toString() });
    const responses = {
      '/heartbeat': 'OK',
      '/api/5/clients/connect-client': clientId,
      '/api/5/projects/import-iom-file': JSON.stringify({ projectId }),
      [`${prefix}/connections`]: JSON.stringify([{ id: 21, name: 'NX_P0BL' }]),
      [`${prefix}/connections/21/get-default-mapping`]: JSON.stringify(mapping),
      [`${prefix}/connections/21/apply-template`]: JSON.stringify({ appliedWithoutIssues: true, templateModel: { operations: [{ id: 1 }] } }),
      [`${prefix}/connections/21/load-effects?isPercentage=false`]: JSON.stringify([{ name: effectName, loadings: [{ memberId: 7 }] }]),
      [`${prefix}/download`]: 'proyecto de ensayo',
      [`${prefix}/close`]: ''
    };
    res.end(responses[req.url]);
  }, template);
  assert.equal(JSON.parse((await result).stdout).efecto, effectName);
  assert.equal(await readFile(output, 'utf8'), 'proyecto de ensayo');
  assert.equal(requests[2].method, 'POST');
  assert.match(requests[2].body, /name="containerXmlFile"/);
  assert.match(requests[2].body, /<OpenModelContainer\/>/);
  assert.deepEqual(JSON.parse(requests[4].body), { template });
  assert.deepEqual(JSON.parse(requests[5].body), { connectionTemplate: template, mapping });
  assert.ok(requests.slice(2).every(request => request.client === clientId));
  assert.equal(requests.at(-1).route, `${prefix}/close`);
});

test('si Connection rechaza la sesión, el IOM no se envía y la salida no se crea', async t => {
  const routes = [];
  const { result, output } = await runTransfer(t, (req, res) => {
    routes.push(req.url);
    if (req.url === '/heartbeat') return res.end('OK');
    res.writeHead(503, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ title: 'Token quota could not be verified', blockReason: 'ServiceUnavailable' }));
  });
  await assert.rejects(result, /HTTP 503.*Token quota could not be verified/);
  await assert.rejects(readFile(output), { code: 'ENOENT' });
  assert.deepEqual(routes, ['/heartbeat', '/api/5/clients/connect-client']);
});
