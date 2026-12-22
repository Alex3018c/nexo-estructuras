'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {key,attach,summary}=require('../connectors/etabs/optimized-review');
const {transferSafe}=require('../connectors/safe/transfer');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
async function temp(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'nexo-r4-'));
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 return root;
}
test('R4 separa los máximos por efecto y descarta cambios de detalle',()=>{
 const r={state:'review',originalDataMatch:true,modified:false,details:[
  {group:'CheckResAnchor',effect:'U1',unity:'9'},
  {group:'CheckResAnchor',effect:'U2',unity:'12'},
  {group:'CheckResWeld',effect:'U1',unity:'30'},
  {group:'CheckResConcreteBlock',effect:'U3',unity:'3'}]};
 assert.deepEqual(summary(r).critical.map(c=>c.effect),['U2','U1','U3']);
 assert.throws(()=>summary(r,4),/anclajes/);
 assert.throws(()=>summary({...r,modified:true}));
 assert.throws(()=>summary({...r,originalDataMatch:false}));
 assert.throws(()=>summary({...r,details:r.details.slice(0,-1)}));
 assert.equal(summary({...r,state:'failed'}).state,'failed');
});
test('R4 conserva la asignación y bloquea cambios en placa, sello o evidencia',async t=>{
 const root=await temp(t),file=path.join(root,'modelo.fdb');
 await fs.writeFile(file,'A');
 const model={basePlates:[{member:'C',family:'BP8R'}]};
 const review={sourceHash:'modelo',jobId:'id',reportSha256:'sello',supports:[{base:'B',member:'C'}]};
 const dir=path.join(root,'results-local','revision-r4',hash(review.sourceHash));
 await fs.mkdir(dir,{recursive:true});
 const manifest=path.join(root,'optimizacion.json'),source=JSON.stringify({projects:[{summary:[
  {member:'C',assignment:{family:'BP4R'},control:{governing:{ratio:.8}}}]}]});
 await fs.writeFile(manifest,source);
 const bytes=JSON.stringify({key:key(model,review),files:[{file,digest:hash('A')},{file:manifest,digest:hash(source)}],
  proposals:[{base:'B',member:'C',family:'BP4R',governing:{ratio:.8}}]});
 await fs.writeFile(path.join(dir,'actual'),hash(bytes));
 await fs.writeFile(path.join(dir,hash(bytes)+'.json'),bytes);
 const load=async(m=model,r=review)=>{const x=structuredClone(r);await attach(root,m,x);return x};
 assert.equal((await load()).supports[0].r4.family,'BP4R');
 assert.equal((await load()).supports[0].r4.control.governing.ratio,.8);
 assert.equal(model.basePlates[0].family,'BP8R');
 assert.ok((await load({basePlates:[]})).r4Issue);
 assert.ok((await load(model,{...review,reportSha256:'otro'})).r4Issue);
 await fs.writeFile(file,'B');
 assert.ok((await load()).r4Issue);
});
test('R4 rechaza mallas con otro suelo antes de leer resultados',async t=>{
 const root=await temp(t);
 await fs.writeFile(path.join(root,'transferencia.json'),'{"soil":{"modulus":10000}}');
 await assert.rejects(transferSafe({}, {}, {soil:{modulus:20000}},[{file:path.join(root,'Cimentaciones.fdb')}]),/no corresponde/);
});