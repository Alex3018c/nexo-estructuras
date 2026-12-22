'use strict';
// Uso sin interfaz ni instalación de IDEA. Solo lee estáticas verificadas de Nexo.
const fs=require('node:fs/promises'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const {connectionCatalog}=require('../connectors/etabs/service').createService({root});
async function run(file){
 const model=JSON.parse((await fs.readFile(file,'utf8')).replace(/^\uFEFF/,''));
 const catalog=await connectionCatalog(model);
 const base=path.join(root,'results-local','idea-catalog');
 await fs.mkdir(base,{recursive:true});
 const dir=await fs.mkdtemp(path.join(base,'revision-'+catalog.revision+'-'));
 const save=(name,data)=>fs.writeFile(path.join(dir,name),data,{flag:'wx'});
 const summary=['Columna\tNudo\tFamilia\tSerie\tOrigen\tEstado\tControl\tD/C'];
 for(const [i,entry] of catalog.entries.entries()){
  const prefix=(i+1)+'-'+entry.member.replace(/[^a-z0-9_-]/gi,'_')+'-';
  for(const f of entry.files)await save(prefix+f.name,f.data);
  for(const [source,cases] of [['columna',entry.columnCases],['nudo',entry.jointCases],['requerida',entry.requiredCases]]){
   for(const c of cases)for(const [check,value] of Object.entries(c.checks)){
    if(!Number.isFinite(value))continue;
    summary.push([entry.member,entry.node.id,entry.family,entry.series,source,c.combination,check,value]
     .map(v=>String(v??'').replace(/[\r\n\t]/g,' ').replace(/^[=+@-]/,"'$&")).join('\t'));
   }
  }
 }
 await save('catalogo.json',JSON.stringify(catalog,null,2));
 await save('controles-nexo.tsv',summary.join('\r\n'));
 console.log(JSON.stringify({dir,columns:catalog.entries.length,checks:summary.length-1,engine:'Nexo · preliminar'}));
}
(async()=>{
 if(!process.argv[2])throw Error('Indica un proyecto .estruct con placas asignadas y estática aprobada.');
 for(const file of process.argv.slice(2))await run(file);
})().catch(error=>{console.error(error.message);process.exitCode=1});
