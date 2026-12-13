'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const {prepareRebuildProject}=require('../connectors/etabs/rebuild-project');

async function main(){
 const [snapshotPath,labelsPath,trialPath,name='Semirrígido de dos pisos']=process.argv.slice(2);
 if(!snapshotPath||!labelsPath||!trialPath)throw Error('Indica captura, etiquetas y carpeta del cotejo nativo.');
 if(!/^[^\\/:*?"<>|\x00-\x1f]+$/.test(name)||name.trim()!==name||name==='.'||name==='..')throw Error('Nombre de ensayo inválido.');
 const parse=bytes=>JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
 const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
 const [snapshot,labels,comparison,baseline,exchange]=await Promise.all([
  fs.readFile(snapshotPath).then(parse),fs.readFile(labelsPath).then(parse),
  fs.readFile(path.join(trialPath,'comparison.json')).then(parse),
  fs.readFile(path.join(trialPath,'native-results.json')),fs.readFile(path.join(trialPath,'modelo.e2k'),'utf8')
 ]);
 const root=path.resolve(__dirname,'../results-local/etabs/native-tests');
 const original=path.parse(snapshot.source.file);
 const origin=await fs.realpath(path.join(original.dir,original.name+'.edb'));
 if(!/^semi-import-[a-z0-9-]+[\\/]origen\.edb$/i.test(path.relative(root,origin))||
    comparison.differences.length||comparison.etabsVersion!==snapshot.source.fileVersion||
    digest(await fs.readFile(origin))!==comparison.sourceSha256)throw Error('La captura o el ensayo no pertenecen al EDB de referencia.');
 const id=randomUUID();
 const {model,seal}=prepareRebuildProject(snapshot,labels,exchange,id,{editableFrameAssignments:true});
 const file=path.join(root,id,name+'.estruct');
 await fs.mkdir(path.dirname(file));
 const manifest={format:'nexo-semirigid-fixture',version:1,name:name+'.edb',sourceSha256:comparison.sourceSha256,
  baselineSha256:digest(baseline),etabsVersion:comparison.etabsVersion,spectrum:comparison.spectrum};
 await Promise.all([
  fs.writeFile(file,JSON.stringify(model,null,2),{flag:'wx'}),
  fs.writeFile(path.join(root,id,'baseline.json'),baseline,{flag:'wx'}),
  fs.writeFile(path.join(root,id,'rebuild-seal.json'),JSON.stringify({id,seal}),{flag:'wx'}),
  fs.writeFile(path.join(root,id,'manifest.json'),JSON.stringify(manifest,null,2),{flag:'wx'})
 ]);
 process.stdout.write(file+'\n');
}

main().catch(error=>{process.stderr.write(error.message+'\n');process.exitCode=1});
