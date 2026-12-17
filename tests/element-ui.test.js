'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto'),M=require('../model'),S=require('../session'),VR=require('../viewer-results');
test('Estado del proyecto descarta consultas tardías y separa el visor, el lote y el borrador SAFE',async()=>{
 const {context,control}=setup();
 const rows=control('#healthRows');
 rows.append=function(row){this.children.push(row)};
 context.document.createElement=()=>({dataset:{},append(...items){this.children=items}});
 Object.assign(context,{session:{generation:1},steelReview:null,dynamicProject:null});
 const source=fs.readFileSync('workspace-ui.js','utf8');
 vm.runInContext(source.slice(source.indexOf('let healthRequest='),source.indexOf('function selectSoilDraft')),context);
 control('#healthDialog').open=true;
 let finish;
 context.requestEtabs=()=>new Promise(resolve=>{finish=resolve});
 const old=context.refreshProjectHealth();
 context.model=structuredClone(context.model);
 context.model.metadata.revision++;
 const available={available:true,sealed:true,detail:'Verificado',jobId:'123456789'};
 context.requestEtabs=async()=>({sourceHash:'nuevo',static:available,idea:{available:false,detail:'Asigna placas'},safe:available});
 await context.refreshProjectHealth();
 finish({sourceHash:'anterior',static:available,idea:available,safe:available});
 await old;
 const row=key=>rows.children.find(item=>item.dataset.module===key).children;
 assert.match(control('#healthSummary').textContent,/nuevo/);
 assert.equal(row('viewer')[1].textContent,'Disponible');
 assert.equal(row('idea')[1].textContent,'Pendiente');
 assert.equal(row('safe')[1].textContent,'Datos listos');
 control('#sizeFootings').checked=true;
 vm.runInContext('soilGeneration=session.generation',context);
 await context.refreshProjectHealth();
 assert.match(row('safe')[2].textContent,/Borrador/);
 context.requestEtabs=async()=>{throw Error('Servicio desconectado')};
 await context.refreshProjectHealth();
 assert.match(control('#healthSummary').textContent,/Servicio desconectado/);
 assert.equal(row('safe')[1].textContent,'Pendiente');
 assert.equal(control('#healthUpdate').disabled,false);
});
function setup(){
 const model=S.migrate(M.demo());model.nodes=[{id:'I',x:0,y:0,z:0,support:'fixed'},{id:'J',x:0,y:0,z:3,support:'free'}];model.elements=[{id:'B',type:'column',start:'I',end:'J',section:'COL-01'}];
 const output={case:'G',kind:'case',status:'finished',analysisType:'linear_static',displacements:[{node:'I',u:[0,0,0],rotation:[0,0,0]},{node:'J',u:[.002,0,-.001],rotation:[0,0,0]}],frameForces:[{frame:'B',element:'E',station:0,localAxesAngle:0,force:[0,5,0,0,0,-15]},{frame:'B',element:'E',station:3,localAxesAngle:0,force:[0,5,0,0,0,0]}]};
 const bundle={id:'native-job',status:'passed',sourceHash:crypto.createHash('sha256').update(JSON.stringify(model)).digest('hex'),analysis:{status:'passed',units:'kN_m_C',cases:[output],combinations:[{...structuredClone(output),case:'S',kind:'combination'}]}};
 const controls=new Map(),control=id=>{if(!controls.has(id))controls.set(id,{value:'',textContent:'',innerHTML:'',hidden:false,disabled:false,open:false,style:{},attrs:{},classList:{toggle(){}},setAttribute(k,v){this.attrs[k]=v},replaceChildren(...v){this.children=v},showModal(){this.open=true},close(){this.open=false},addEventListener(){},getBoundingClientRect(){return {width:200,height:150,left:0,top:0}},querySelectorAll(){return []},contains(){return false},focus(){}});return controls.get(id)};control('#elementScale').value='100';
 const calls=[],context={$:control,model,selected:'B',canvas:control('#canvas'),NexoViewerResults:VR,NexoSlabs:require('../slabs'),M,esc:VR.escape,nodesMap:()=>new Map(context.model.nodes.map(n=>[n.id,n])),draw(){},visible(){return true},select(id){context.selected=id},crypto:crypto.webcrypto,TextEncoder,window:{addEventListener(){},innerWidth:900,innerHeight:700},document:{createElement:()=>({value:'',textContent:''}),addEventListener(){}},requestEtabs:async route=>{calls.push(route);return bundle}};
 vm.createContext(context);vm.runInContext(fs.readFileSync('element-ui.js','utf8'),context);return {context,control,bundle,output,calls};
}
test('elemento UI: propiedades no consultan cálculo; resultados muestran caso, unidades, signos y tabla por estación',async()=>{
 const f=setup();vm.runInContext("openElementDetails('properties')",f.context);assert.equal(f.calls.length,0);assert.match(f.control('#elementProperties').innerHTML,/COL-01|Columna/);await vm.runInContext('readElementResults()',f.context);assert.equal(f.calls.length,1);assert.match(f.calls[0],/sourceHash=[a-f0-9]{64}/);assert.equal(f.control('#elementResultContent').hidden,false);assert.equal(f.control('#statResultsState').textContent,'Estática guardada');assert.match(f.control('#elementExtrema').textContent,/-15 kN·m/);assert.match(f.control('#elementTable').innerHTML,/V2 \(kN\)/);assert.match(f.control('#elementPlot').innerHTML,/Momento M3/);
});
test('elemento UI: caso/combinación y componente cambian juntos; deformada muestra escala real y mm sin amplificar',async()=>{
 const f=setup();await vm.runInContext('readElementResults()',f.context);vm.runInContext("changeElementCase('1')",f.context);assert.equal(f.control('#viewerCase').value,'1');assert.match(f.control('#elementMessage').textContent,/Combinación S/);f.control('#elementComponent').onchange({target:{value:'V2'}});assert.match(f.control('#elementExtrema').textContent,/5 kN/);f.control('#elementComponent').onchange({target:{value:'deformation'}});f.control('#elementScale').value='2000';f.control('#elementScale').oninput();assert.match(f.control('#elementPlot').innerHTML,/escala ×2000/);assert.equal(f.control('#viewerScale').value,'2000');await f.control('#elementShowDeformed').onclick();assert.equal(f.control('#viewerDeformed').attrs['aria-pressed'],'true');assert.equal(f.control('#elementScale').value,'2000');assert.match(f.control('#elementPlot').innerHTML,/escala ×2000/);f.control('#viewerScale').value='500';f.control('#viewerScale').oninput();assert.equal(f.control('#elementScale').value,'500');assert.match(f.control('#elementPlot').innerHTML,/escala ×500/);assert.match(f.control('#elementTable').innerHTML,/2<\/td>/);assert.match(f.control('#elementResultNote').textContent,/no mide la flecha máxima interior/);
});
test('elemento UI: modificar el modelo retira gráfico, tabla y deformada; consultar otro hash no los recupera',async()=>{
 const f=setup();await vm.runInContext('readElementResults()',f.context);await f.control('#viewerDeformed').onclick();f.context.model.project.name='Otra entrada';vm.runInContext('updateElementViewer()',f.context);assert.equal(f.control('#statResultsState').textContent,'Sin cargar');assert.equal(f.control('#elementPlot').innerHTML,'');assert.equal(f.control('#elementTable').innerHTML,'');assert.equal(f.control('#elementResultContent').hidden,true);assert.equal(vm.runInContext('getViewerDeformedNodes().length',f.context),0);await vm.runInContext('readElementResults()',f.context);assert.equal(f.control('#elementResultContent').hidden,true);assert.match(f.control('#elementMessage').textContent,/No hay resultados aprobados/);
});
test('elemento UI: captura del modelo antes de consultar impide aceptar respuestas que llegan después de una edición',async()=>{
 const f=setup();let release;f.context.requestEtabs=()=>new Promise(resolve=>release=resolve);const pending=vm.runInContext('readElementResults()',f.context);for(let i=0;i<100&&!release;i++)await new Promise(r=>setTimeout(r,1));assert(release);f.context.model.nodes[1].z=4;release(f.bundle);await pending;assert.equal(f.control('#elementResultContent').hidden,true);assert.match(f.control('#elementMessage').textContent,/modelo cambió/);assert.equal(f.control('#elementRefresh').disabled,false);
});
test('elemento UI: borradores importados, resultados no aprobados y estaciones incompletas no producen curvas',async()=>{
 for(const alter of [f=>f.context.model.analysis.etabsImport={status:'review_required'},f=>f.bundle.status='failed',f=>f.bundle.analysis.units='kip_ft',f=>f.output.frameForces.pop()]){const f=setup();alter(f);await vm.runInContext('readElementResults()',f.context);assert.equal(f.control('#elementResultContent').hidden,true);assert.notEqual(f.control('#elementMessage').textContent,'');}
});
test('elemento UI: orientación, barras y comparación cambian presentación sin alterar entradas o caso',async()=>{
 const f=setup(),before=JSON.stringify(f.context.model);await vm.runInContext('readElementResults()',f.context);assert.match(f.control('#elementPlot').innerHTML,/columna vertical/);f.control('#elementOrientation').onchange({target:{value:'beam'}});f.control('#elementChartStyle').onchange({target:{value:'bars'}});f.control('#elementComponent').onchange({target:{value:'V3'}});assert.match(f.control('#elementPlot').innerHTML,/V3 \/ M2/);assert.match(f.control('#elementPlot').innerHTML,/viga horizontal/);f.control('#elementCompare').onchange({target:{checked:false}});assert(!f.control('#elementPlot').innerHTML.includes('diagram-pair'));assert.equal(JSON.stringify(f.context.model),before);assert.match(f.control('#elementMessage').textContent,/Caso G/);
});
test('elemento UI: representa flecha interior aun con nodos inmóviles y la incluye en el mapa global',async()=>{
 const f=setup(),reference=require('./reference/elastic-curve-fixture').fixture({kind:'fixed'});f.context.model={...reference.model,project:{name:'Ensayo empotrado'},analysis:{requested:[]}};f.context.NexoBeamCurvature=require('../beam-curvature');f.bundle.sourceHash=crypto.createHash('sha256').update(JSON.stringify(f.context.model)).digest('hex');f.bundle.mechanics=reference.mechanics;f.bundle.analysis.cases=[{...reference.output,case:'G',status:'finished'}];f.bundle.analysis.combinations=[];await vm.runInContext('readElementResults()',f.context);f.control('#elementComponent').onchange({target:{value:'deformation'}});assert.match(f.control('#elementResultNote').textContent,/Curva elástica reconstruida/);await f.control('#viewerDeformed').onclick();assert.equal(vm.runInContext('getViewerCurvePoints().length',f.context),65);assert(vm.runInContext('elementView.displayCurves[0].maxSampledDisplacement',f.context)>0);await f.control('#viewerField').onchange({target:{value:'UMAG'}});assert(vm.runInContext('elementView.field.max',f.context)>0);assert.match(f.control('#viewerResultStatus').textContent,/1\/1 barras/);
});
