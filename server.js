'use strict';
const http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path'),{createService}=require('./connectors/etabs/service');
function createServer({port=4173,root=__dirname,execute,powershell}={}){
 const api=createService({root,port,execute,powershell});
 const allowed=new Set(['examples/losas-mixtas-0.20.estruct','examples/enrase-perfiles-0.20.estruct','examples/portico-maciza-0.19.estruct','examples/encuentro-viga-correa-0.17.estruct','placement.js','geometry-tools.js','geometry-ui.js','connectors/etabs/section-area.js','bar-properties.js','bar-edit-ui.js','bar-edit.css','beam-curvature.js','service-review.js','service-review-ui.js','project-inputs.js','rc-beams-ui.js','examples/galpon-dos-porticos-viento.estruct','examples/galpon-viento-nec.estruct','examples/galpon-viento-completo.estruct','workspace-ui.js','workspace.css','viewer-results.js','element-ui.js','element-ui.css','etabs-import-ui.js','dynamic-ui.js','seismic-site-ui.js','steel-review-ui.js','steel-sizing-ui.js','modal-viewer.js','connectors/etabs/nec-spectrum.js',"examples/losa-nervada.estruct","examples/losa-casetonada.estruct","examples/losa-aligerada.estruct","ribbed-slabs.js",'slabs.js','slabs-ui.js','examples/vivienda-deck-0.13.estruct','index.html','styles.css','editor.css','etabs.css','etabs-ui.js','loading.js','loading-ui.js','examples/acero-cargas-0.4.estruct','examples/voladizo-estatico-0.5.estruct','examples/voladizo-peso-propio-0.6.estruct','examples/estatica-tres-secciones-0.6.estruct','examples/porticos-estaticos-0.7.estruct','examples/p-delta-0.8.estruct','examples/porticos-p-delta-0.9.estruct','examples/rigideces-estaticas-0.10.estruct','examples/torsion-estatica-0.11.estruct','app.js','model.js','session.js','editor-ui.js','schema.json','schema-data.js','contract.js','examples/acero-piloto.estruct','examples/acero-piloto-0.2.estruct','examples/hormigon-piloto-0.2.estruct']);
 allowed.add('examples/galpon-placas-base.estruct');
 allowed.add('examples/continua-nervada.estruct');
 allowed.add('examples/continua-casetonada.estruct');
 allowed.add('examples/continua-aligerada.estruct');
 allowed.add('deck-catalog.js');
 allowed.add('deck-design.js');
 allowed.add('idea-export-ui.js');
 allowed.add('idea-pedestal.js');
 allowed.add('weld-screen.js');
 allowed.add('components.css');
 allowed.add('design-desk.css');
 allowed.add('design-desk.js');
 allowed.add('foundation-view.js');
 allowed.add('foundation-ui.js');
 allowed.add('support-link.js');
 allowed.add('support-review-ui.js');
 allowed.add('support-memo.js');
 allowed.add('support-review.css');
 allowed.add('foundation-view.css');
 return http.createServer(async(req,res)=>{try{if(await api(req,res))return;const name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';if(req.method!=='GET'||!allowed.has(name)){res.writeHead(404);res.end('No encontrado');return}const data=await fs.readFile(path.join(root,name));res.setHeader('Content-Type',({'html':'text/html; charset=utf-8','css':'text/css; charset=utf-8','js':'text/javascript; charset=utf-8','json':'application/json','estruct':'application/json'})[name.split('.').pop()]||'application/octet-stream');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.end(data)}catch{res.writeHead(500);res.end('No se pudo completar la solicitud.')}});
}
if(require.main===module){const port=Number(process.env.PORT||4173);createServer({port}).listen(port,'127.0.0.1',()=>console.log(`Nexo disponible en http://127.0.0.1:${port}`))}
module.exports={createServer};
