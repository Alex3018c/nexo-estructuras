'use strict';

const { readFile, writeFile } = require('node:fs/promises');
const { basename } = require('node:path');

async function main([input, output, expectedLoad, port = '5000', templatePath]) {
  if (!input || !output || !expectedLoad || !/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error('Uso: npm run idea:enviar -- archivo.xml proyecto.ideaCon efecto [puerto] [plantilla.contemp]');
  }
  if (!/\.ideaCon$/i.test(output)) throw new Error('La salida debe tener extensión .ideaCon.');

  const iom = await readFile(input);
  const templateBytes = templatePath && await readFile(templatePath);
  const template = templateBytes && (templateBytes[0] === 0xff && templateBytes[1] === 0xfe
    ? templateBytes.subarray(2).toString('utf16le')
    : templateBytes.toString('utf8').replace(/^\uFEFF/, ''));
  const base = `http://127.0.0.1:${Number(port)}`;
  const prefix = '/api/5';

  async function request(route, options = {}) {
    let response;
    try {
      response = await fetch(base + route, { ...options, redirect: 'error', signal: AbortSignal.timeout(30_000) });
    } catch (error) {
      throw new Error(`IDEA StatiCa ${route}: ${error.cause?.code || error.message}`, { cause: error });
    }
    if (!response.ok) {
      const raw = (await response.text()).trim();
      let detail = raw;
      try {
        const problem = JSON.parse(raw);
        detail = [problem.title, problem.detail, problem.blockReason].filter(Boolean).join('. ') || raw;
      } catch {
        // El servicio también devuelve algunos errores en texto plano.
      }
      throw new Error(`IDEA StatiCa ${route}: HTTP ${response.status}${detail ? ` — ${detail.slice(0, 600)}` : ''}`);
    }
    return response;
  }

  await request('/heartbeat');
  const client = (await (await request(`${prefix}/clients/connect-client`)).text()).trim();
  const guid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  if (!guid.test(client)) throw new Error('Connection no devolvió un identificador de sesión válido.');
  const headers = { ClientId: client };
  const form = new FormData();
  form.set('containerXmlFile', new Blob([iom], { type: 'application/xml' }), basename(input));
  const project = await (await request(`${prefix}/projects/import-iom-file`, { method: 'POST', headers, body: form })).json();
  if (!guid.test(project.projectId)) throw new Error('Connection no devolvió un identificador de proyecto válido.');

  const route = `${prefix}/projects/${project.projectId}`;
  try {
    const connections = await (await request(`${route}/connections`, { headers })).json();
    if (connections.length !== 1 || !Number.isInteger(connections[0].id)) {
      throw new Error('Este envío requiere un IOM con una sola unión importada.');
    }
    const [connection] = connections;
    const connectionRoute = `${route}/connections/${connection.id}`;
    if (template) {
      const postJson = async (endpoint, data) => (await request(`${connectionRoute}/${endpoint}`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      })).json();
      const mapping = await postJson('get-default-mapping', { template });
      const applied = await postJson('apply-template', { connectionTemplate: template, mapping });
      if (applied.appliedWithoutIssues !== true || !applied.templateModel?.operations?.length) {
        throw new Error('Connection no confirmó la aplicación de la plantilla y sus operaciones.');
      }
    }
    const effects = await (await request(`${connectionRoute}/load-effects?isPercentage=false`, { headers })).json();
    const effect = effects.find(item => item.name === expectedLoad);
    if (!effect || !Array.isArray(effect.loadings) || !effect.loadings.length) {
      throw new Error(`Connection no devolvió esfuerzos para ${expectedLoad}. Efectos recibidos: ${effects.map(item => item.name).join(', ')}.`);
    }
    const file = await request(`${route}/download`, { headers });
    const projectData = Buffer.from(await file.arrayBuffer());
    if (!projectData.length) throw new Error('Connection devolvió un archivo de proyecto vacío.');
    await writeFile(output, projectData, { flag: 'wx' });
    console.log(JSON.stringify({ proyecto: output, union: connection.name, efecto: effect.name, esfuerzos: effect.loadings }, null, 2));
  } finally {
    try {
      await request(`${route}/close`, { headers });
    } catch (error) {
      console.error(`No se pudo cerrar el proyecto temporal. ${error.message}`);
      process.exitCode = 1;
    }
  }
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
