'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path').posix;
const S=require('../session'),M=require('../model'),{version}=require('../package.json');
const {use,developmentOnly}=require('../scripts/paquete-portable.json');
const read=file=>fs.readFileSync(file,'utf8');

test('La recuperación identifica la versión activa y sigue leyendo copias anteriores',()=>{
 const model=S.migrate(M.demo());
 let raw;
 const storage={setItem:(_,value)=>raw=value,getItem:()=>raw};
 S.persist(storage,model,true);
 assert.equal(S.recover(storage).application,version);
 assert.ok(read('index.html').includes('class="version-tag">'+version+'<'));
 raw=JSON.stringify({...JSON.parse(raw),application:'0.22.0'});
 assert.deepEqual(S.recover(storage).model,model);
});

test('Las descargas distinguen proyecto y revisión con nombres válidos para Windows',()=>{
 const model=S.migrate(M.demo());
 model.project.name='Galpón: A/B*?  . ';
 assert.equal(S.projectFilename(model),'Galpón A B-r0.estruct');
 model.metadata.revision=3;
 assert.equal(S.projectFilename(model,'-Cimentaciones.fdb'),'Galpón A B-r3-Cimentaciones.fdb');
 model.project.name='NUL.txt';
 assert.equal(S.projectFilename(model),'_NUL.txt-r3.estruct');
 model.project.name='...';
 assert.equal(S.projectFilename(model),'Proyecto-r3.estruct');
});

test('El inventario incluye dependencias del servidor, visor, conectores y pruebas',()=>{
 const all=[...use,...developmentOnly];
 assert.equal(new Set(all).size,all.length);
 for(const file of use.filter(f=>f.endsWith('.js'))){
  for(const [,ref] of read(file).matchAll(/require\(['"](\.[^'"]+)['"]\)/g)){
   const dep=path.join(path.dirname(file),ref);
   assert.ok(use.includes(dep)||use.includes(dep+'.js'),file+' necesita '+dep);
  }
 }
 for(const [,ref] of read('index.html').matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g))assert.ok(use.includes(ref),ref);
 for(const name of fs.readdirSync('connectors/safe').filter(f=>f.endsWith('.ps1')))assert.ok(use.includes('connectors/safe/'+name),name);
 for(const name of fs.readdirSync('tests').filter(f=>f.endsWith('.test.js')))assert.ok(developmentOnly.includes('tests/'+name),name);
});

test('El lanzador respeta la ruta elegida y detecta ETABS 23 fuera de las carpetas habituales',()=>{
 const vm=require('node:vm'),win=require('node:path').win32;
 function detect(files,registered,env={}){
  const process={platform:'win32',env,argv:[]};
  const modules={'node:path':win,'node:fs':{existsSync:f=>files.includes(f)},
   'node:child_process':{execFileSync:()=>registered()}};
  vm.runInNewContext(read('scripts/launch-nexo.js').split("if(process.argv.includes('--diagnostico-etabs'))")[0],
   {__dirname:'C:\\Nexo\\scripts',require:id=>modules[id],process});
  return env.NEXO_ETABS_PATH;
 }
 const folder='D:\\Aplicaciones\\ETABS',exe=folder+'\\ETABS.exe';
 assert.equal(detect([exe,folder+'\\ETABSv1.dll'],()=>folder+'\\\r\n'),exe);
 assert.equal(detect([exe],()=>folder),undefined);
 assert.equal(detect([],()=>{throw Error('No disponible')}),undefined);
 let queried=false;
 assert.equal(detect([],()=>{queried=true},{NEXO_ETABS_PATH:exe}),exe);
 assert.equal(queried,false);
});
