'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
(async()=>{
 const args=process.argv.slice(2);
 const preview=args[0]==='--plan';
 if(preview)args.shift();
 if(!args.length)throw Error('Indica proyectos .estruct con placas asignadas y estática sellada.');
 const root=path.resolve(__dirname,'..');
 const models=await Promise.all(args.map(async file=>JSON.parse((await fs.readFile(file,'utf8')).replace(/^\uFEFF/,''))));
 const service=require('../connectors/etabs/service').createService({root});
 console.log(JSON.stringify(await service.trialConnections(models,preview)));
})().catch(e=>{console.error(e.message);process.exitCode=1});