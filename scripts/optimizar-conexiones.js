'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
(async()=>{
 const args=process.argv.slice(2),preview=args[0]!=='--generar';
 if(!preview)args.shift();
 const reference=args.shift();
 if(!reference||!args.length||args.length%2)throw Error('Indica la carpeta de conexiones calculadas y parejas de modelo .estruct e informe de cimentación JSON.');
 const read=async file=>JSON.parse((await fs.readFile(file,'utf8')).replace(/^\uFEFF/,''));
 const models=[];
 while(args.length)models.push({model:await read(args.shift()),foundation:await read(args.shift())});
 const root=path.resolve(__dirname,'..');
 console.log(JSON.stringify(await require('../connectors/etabs/service').createService({root}).optimizeConnections(models,reference,preview)));
})().catch(e=>{console.error(e.message);process.exitCode=1});
