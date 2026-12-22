'use strict';
const path=require('node:path'),fs=require('node:fs/promises');
(async()=>{
 const [trial,calculated,project,foundation,mode]=process.argv.slice(2);
 if(!mode)throw Error('Indica ensayo R4, carpeta calculada, modelo, informe SAFE anterior y ruta del informe SAFE R4 o --analizar.');
 const root=path.resolve(__dirname,'..');
 const model=JSON.parse((await fs.readFile(project,'utf8')).replace(/^\uFEFF/,''));
 const service=require('../connectors/etabs/service').createService({root});
 console.log(await service.integrateR4(model,{trial,calculated,foundation,replay:mode==='--analizar'?null:mode}));
})().catch(e=>{console.error(e.stack.slice(0,1200));process.exitCode=1});
