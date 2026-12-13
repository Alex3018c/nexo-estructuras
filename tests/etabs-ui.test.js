'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
test('interfaz ETABS: distingue derivas sin criterio y conserva el aviso de entradas diferentes',async()=>{
 const controls=new Map(),control=id=>{if(!controls.has(id))controls.set(id,{textContent:'',dataset:{}});return controls.get(id)};
 const result={status:'passed',checks:3,sourceHash:'otra',revision:0,analysis:{cases:[{case:'TORSION',reaction:[0,0,0],displacements:[{u:[0,0,0],rotation:[0,0,.002]}]}]},review:{drifts:[{status:'unassessed'},{status:'within_declared_limit'},{status:'exceeds_declared_limit'}]}};
 const context={$:control,model:{version:'0.6'},crypto:crypto.webcrypto,TextEncoder,fetch:async route=>({ok:true,json:async()=>route==='/api/session'?{token:'prueba'}:result})};vm.createContext(context);vm.runInContext(fs.readFileSync('etabs-ui.js','utf8'),context);await vm.runInContext("etabsJob='prueba';pollEtabs()",context);
 assert.match(control('#etabsPreview').textContent,/3 revisiones; 2 con límite declarado; 1 sin evaluar; 1 superan/);assert.match(control('#etabsPreview').textContent,/máximo \|giro\| = 0.0020000 rad/);assert.match(control('#etabsStatus').textContent,/otras entradas/);assert.equal(control('#etabsDownloadModel').disabled,false);
 result.status='failed';result.error='Lectura de rigidez incompleta';await vm.runInContext("etabsJob='fallo';pollEtabs()",context);assert.equal(control('#etabsDownloadModel').disabled,true);assert.match(control('#etabsStatus').textContent,/Lectura de rigidez incompleta/);
});

function automaticUI(onPrepare){
 const controls=new Map(),control=id=>{if(!controls.has(id))controls.set(id,{textContent:'',value:'',dataset:{},checked:false,disabled:false});return controls.get(id)},calls=[],timers=[];
 control('#etabsTarget').value='new';control('#etabsMode').value='geometry';
 let status='running';const context={$:control,model:{version:'0.6'},crypto:crypto.webcrypto,TextEncoder,setTimeout:f=>timers.push(f),fetch:async(route,options)=>{
  const body=options?.body?JSON.parse(options.body):null;calls.push({route,body});let data;
  if(route==='/api/session')data={token:'local'};
  else if(route.endsWith('/prepare')){data={ticket:'ticket',target:'new',revision:0,nodes:18,elements:30,warnings:[]};if(onPrepare)onPrepare(context)}
  else if(route.endsWith('/transfer'))data={id:'job'};
  else data={status,progress:{phase:'waiting_notice'},checks:192,sourceHash:'otra',revision:0};
  return {ok:true,json:async()=>data};
 }};vm.createContext(context);vm.runInContext(fs.readFileSync('etabs-ui.js','utf8'),context);
 return {context,control,calls,timers,finish:()=>status='passed'};
}
test('interfaz: un clic abre el flujo nuevo sin buscar ventanas; aviso espera y resultado permite otra transferencia',async()=>{
 const f=automaticUI();await f.control('#etabsTransfer').onclick();const p=f.calls.find(c=>c.route.endsWith('/prepare'));assert.equal(p.body.target,'new');assert(!('pid' in p.body));assert(!f.calls.some(c=>c.route.endsWith('/instances')));assert.equal(f.calls.filter(c=>c.route.endsWith('/transfer')).length,1);
 assert.match(f.control('#etabsStatus').textContent,/Esperando que cierres el aviso/);assert.equal(f.control('#etabsTransfer').disabled,true);assert.equal(f.control('#etabsTarget').disabled,true);assert.equal(f.timers.length,1);
 f.finish();await f.timers[0]();assert.equal(f.control('#etabsTransfer').disabled,false);assert.equal(f.control('#etabsTarget').disabled,false);assert.equal(f.control('#etabsDownloadModel').disabled,false);
});
test('interfaz: cambiar entradas durante la revisión automática impide enviar un plan anterior',async()=>{
 const f=automaticUI(c=>c.model.version='cambio');await f.control('#etabsTransfer').onclick();assert(!f.calls.some(c=>c.route.endsWith('/transfer')));assert.match(f.control('#etabsStatus').textContent,/cambió/);assert.equal(f.control('#etabsTransfer').disabled,false);
});
test('interfaz: una ventana existente conserva la revisión y autorización explícitas',async()=>{
 const f=automaticUI();f.control('#etabsTarget').value='existing';await f.control('#etabsTransfer').onclick();assert.equal(f.calls.length,0);
});
