'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8'),source=fs.readFileSync('workspace-ui.js','utf8');
const stages=['project','model','analysis','review'];

test('Los scripts de parámetros y vigas están publicados por el servidor y en el manifiesto',()=>{
 const server=fs.readFileSync('server.js','utf8'),manifest=JSON.parse(fs.readFileSync('scripts/paquete-portable.json'));
 for(const file of ['project-inputs.js','rc-beams-ui.js']){
  assert.ok(html.includes('<script src="'+file+'">'));
  assert.ok(server.includes("'"+file+"'"));
  assert.ok(manifest.use.includes(file));
 }
});

test('Navegación superior enlaza cada etapa a un único panel y deja accesible el explorador',()=>{
 const nav=html.match(/<nav id="workspaceStages"[\s\S]*?<\/nav>/)[0];
 assert.ok(html.indexOf(nav)<html.indexOf('<aside id="explorer"'));
 const links=[...nav.matchAll(/data-stage="(\w+)" aria-controls="(\w+)"/g)];
 assert.deepEqual(links.map(m=>m[1]),stages);
 for(const [,stage,id] of links){
  assert.equal(html.split('id="'+id+'" data-stage-panel="'+stage+'"').length,2);
 }
 for(const id of ['elements','findSelection','focusWorkspace','workspaceAlerts','projectHealth']){
  assert.equal(html.split('id="'+id+'"').length,2);
 }
});

test('Cambiar de tarea conserva la selección y termina las capturas fuera de su etapa',()=>{
 const controls={},$=id=>controls[id]??={};
 const buttons=stages.map(stage=>({dataset:{stage},setAttribute(k,v){this[k]=v}}));
 const panels=stages.map(stage=>({dataset:{stagePanel:stage}}));
 $('#workspaceStages').querySelectorAll=()=>buttons;
 const context={$,document:{body:{dataset:{}},querySelectorAll:()=>panels,
  querySelector:q=>panels.find(p=>q.includes('"'+p.dataset.stagePanel+'"'))},
  selected:'CONTROL',barSelectionMode:false,draw(){},geometryPick:null,windPick:null,
  cancelGeometryPick(){context.geometryPick=null},cancelWindPicking(){context.windPick=null}};
 vm.runInNewContext(source.slice(source.indexOf('const stageTitles='),source.indexOf('stageNav.onclick=')),context);
 for(const stage of stages){
  context.setWorkspaceStage(stage);
  assert.deepEqual(panels.filter(p=>!p.hidden).map(p=>p.dataset.stagePanel),[stage]);
  assert.deepEqual(buttons.filter(b=>b['aria-pressed']==='true').map(b=>b.dataset.stage),[stage]);
  assert.equal(context.selected,'CONTROL');
  if(stage==='model'){context.geometryPick={};context.barSelectionMode=true}
  if(stage==='analysis'){assert.equal(context.geometryPick,null);assert.equal(context.barSelectionMode,false);context.windPick={}}
 }
 assert.equal(context.windPick,null);
 assert.equal($('#stageTitle').textContent,'Resultados y diseño');
});

test('Las tablas de los diálogos tienen encabezados de columna y una región accesible',()=>{
 const tables=[...html.matchAll(/<table\b[\s\S]*?<\/table>/g)];
 assert.ok(tables.length>0);
 for(const match of tables){
  const [table]=match;
  const parent=html.slice(0,match.index).trimEnd().split('<').at(-1);
  assert.match(parent,/role="region"/);
  assert.match(parent,/tabindex="0"/);
  assert.match(parent,/aria-label="[^"]+"/);
  assert.match(table,/<th scope="col">/);
  assert.doesNotMatch(table,/<th>/);
 }
 const portable=JSON.parse(fs.readFileSync('scripts/paquete-portable.json','utf8'));
 assert.ok(portable.use.includes('components.css'));
 assert.match(html,/href="components.css"/);
});

test('Los espacios IDEA y SAFE tienen una página para cada destino y recursos en el portable',()=>{
 for(const [id,total] of [['ideaBaseDialog',4],['safeDialog',7]]){
  const markup=html.split('id="'+id+'"')[1].split('</dialog>')[0];
  const keys=attr=>[...markup.matchAll(new RegExp('data-'+attr+'="(\\w+)"','g'))].map(m=>m[1]);
  assert.equal(keys('go').length,total);
  assert.deepEqual(new Set(keys('go')),new Set(keys('page')));
 }
 const portable=JSON.parse(fs.readFileSync('scripts/paquete-portable.json','utf8'));
 for(const file of ['design-desk.js','design-desk.css']){
  assert.ok(html.includes(file));
  assert.ok(portable.use.includes(file));
 }
});

test('La navegación distingue una propuesta de SAFE, un análisis y un informe sin armado',()=>{
 const controls=new Map();
 function control(key){
  if(!controls.has(key))controls.set(key,{
   open:true,hidden:true,querySelector:control,querySelectorAll:()=>[],lastChild:{textContent:key},
   scrollIntoView(){},replaceChildren(){}
  });
  return controls.get(key);
 }
 const context={$:control,MutationObserver:class{observe(){}}};
 vm.runInNewContext(fs.readFileSync('design-desk.js','utf8'),context);
 const available=(id,key)=>{
  context.designDesk.go(id,key);
  return control('.desk-empty').hidden;
 };
 assert.equal(available('idea','reports'),false);
 control('#ideaBaseBatchResults').hidden=false;
 assert.equal(available('idea','reports'),true);
 assert.equal(available('safe','proposal'),false);
 control('#soilResults').hidden=false;
 assert.equal(available('safe','proposal'),true);
 assert.equal(available('safe','service'),false);
 assert.equal(available('safe','actions'),false);
 control('#safeComparison').hidden=false;
 control('#safeValues').hidden=false;
 assert.equal(available('safe','actions'),true);
 assert.equal(available('safe','service'),true);
 assert.equal(available('safe','detail'),false);
 control('#safeDesignResults').hidden=false;
 assert.equal(available('safe','strength'),true);
 assert.equal(available('safe','detail'),true);
 control('#safeComparison').hidden=true;
 assert.equal(available('safe','detail'),false);
});

test('El diseño sigue al paño y mantiene los valores al alternar las vistas',()=>{
 const nodes={},$=id=>nodes[id]??={};
 const steps=['setup','loads','design'].map(step=>({dataset:{step},setAttribute(k,v){this[k]=v}}));
 $('#slabSteps').children=steps;
 const ctx={$};
 vm.runInNewContext(source.slice(source.indexOf('function showSlabStep('),source.indexOf("$('#slabSteps').onclick")),ctx);
 $('#slabPanel').value='P1';
 $('#slabSource').value='Ficha manual';
 for(const type of ['solid_one_way','solid_two_way','ribbed','waffle','filled_deck']){
  $('#slabType').value=type;
  ctx.showSlabStep('design');
  assert.equal($('#slabDesign').hidden,!type.startsWith('solid'));
  assert.equal($('#slabChecks').hidden,type.startsWith('solid'));
  ctx.showSlabStep('loads');
  assert.equal($('#slabLoads').hidden,false);
  assert.equal($('#slabSource').value,'Ficha manual');
  assert.equal(steps.filter(b=>b['aria-pressed']==='true').length,1);
 }
 $('#slabType').value='unfilled_deck';
 ctx.showSlabStep('design');
 assert.equal(steps[2].hidden,true);
 assert.equal($('#slabSetup').hidden,false);
 $('#slabPanel').value='';
 ctx.showSlabStep('loads');
 assert.equal($('#slabEmpty').hidden,false);
 assert.equal($('#slabApply').hidden,true);
});

test('Los destinos de búsqueda y diseño son únicos y la navegación no envía el formulario',()=>{
 for(const id of ['toolFinder','finderDialog','finderQuery','finderList','browseExamples','reviewSlabs','slabSteps','slabSetup','slabLoads','slabChecks','slabCommit']){
  assert.equal(html.split('id="'+id+'"').length,2,id);
 }
 assert.ok(html.indexOf('id="slabSteps"')<html.indexOf('id="slabForm"'));
 assert.ok(html.indexOf('id="slabCommit"')<html.indexOf('id="slabDesign"'));
});
