'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {rigid,insidePressure,cut,reinforce,punching}=require('../connectors/safe/design');
const {chooseThickness}=require('../connectors/safe/transfer');
const pedestal={width:.65,depth:.65,height:.6};
function equal(a,b){assert.ok(Math.abs(a-b)<1e-8,a+' frente a '+b)}
test('Zapata concéntrica · voladizos en ambas direcciones y perímetro a d/2',()=>{
 const f={side:3,thickness:.4,pedestal:{width:.6,depth:.8}};
 const {X,Y,punch}=rigid(f,[0,0,-900,0,0,0]);
 equal(X.moment,100*1.1**2/2);
 equal(Y.moment,100*1.2**2/2);
 equal(X.shear,100*(1.1-.312));
 equal(Y.shear,100*(1.2-.296));
 equal(punch.vu,900-100*1.096*.896);
 equal(punch.perimeter,2*(1.096+.896));
 equal(punch.demand,punch.vu/(punch.perimeter*296));
});
test('El punzonamiento incorpora ambos momentos y conserva la simetría al invertirlos',()=>{
 const q=(mx,my)=>punching(pedestal,.3,215,mx,my,{force:15,x:0,y:0}).demand;
 assert.ok(q(10,10)>q(10,0)&&q(10,0)>q(0,0));
 equal(q(-10,10),q(10,-10));
});
test('Integra presión lineal y recupera esfuerzos en los dos lados del corte de SAFE',()=>{
 const mesh=[[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>({x,y,q:10+2*x-3*y,M11:2*x,M22:4*y,M12:-1,V13:5*x,V23:-10*y}))];
 const r=insidePressure(mesh,.5,.5);
 equal(r.force,10);equal(r.x,2/12);equal(r.y,-3/12);
 equal(cut(mesh,'x',.3,.2).moment,1.6);
 equal(cut(mesh,'y',.3,.2).shear,5);
 assert.throws(()=>insidePressure(mesh,2,2),/incompleta/);
});
test('Armadura de ambas caras respeta mínimo, separación, flexión y cortante',()=>{
 const a=reinforce(2,.35,246,90,75);
 assert.ok(a.steel>=a.minimum&&a.spacing<=250&&a.spacing>=100);
 assert.ok(a.flexRatio<=1&&a.shearRatio<=1);
 assert.equal(reinforce(2,.35,246,1e5,75),null);
 assert.equal(reinforce(2,.35,246,90,1e5),null);
});
test('Descarta el primer espesor por punzonamiento y no acumula cargas al cambiarlo',()=>{
 const input={supports:[{base:'A',x:0,y:0,z:0,detail:{pedestal}}],combinations:[
  {id:'S',purpose:'service',supports:[{node:'A',action:[0,0,-20,0,0,0]}]},
  {id:'U2',purpose:'strength',terms:[{case:'D',factor:1}],supports:[{node:'A',action:[-42,20,-100,-60,-126,0]}]}
 ]};
 const soil={settlementLimit:1.4,allowable:150,modulus:20000,gamma:24,source:'Ensayo',design:{deadCase:'D'}};
 const a=chooseThickness(input,soil);
 assert.equal(a.soil.thickness,.46);assert.ok(a.trials[0].checks[0].punch>1);
 assert.equal(a.optimization.baseline.cm,55);
 const fixed=chooseThickness(input,{...soil,thickness:.46,fixedThickness:true,fixedSide:a.supports[0].footing.side,design:{...soil.design,manualDivisor:true,divisor:725}});
 assert.equal(fixed.soil.thickness,.46);
 assert.equal(fixed.soil.design.divisor,725);
 assert.equal(fixed.supports[0].footing.side,a.supports[0].footing.side);
 assert.throws(()=>chooseThickness(input,{...soil,thickness:.46,fixedThickness:true},51),/aumentar/);
 assert.throws(()=>chooseThickness(input,{...soil,thickness:.46,fixedThickness:true,fixedSide:.5}),/lado manual/);
 assert(a.optimization.selected.steel<a.optimization.baseline.steel);
 assert(a.optimization.selected.concrete<a.optimization.baseline.concrete);
 assert.equal(a.trials.at(-1).checks[0].count,24);
 assert.equal(a.trials.at(-2).checks[0].ok,false);
 equal(a.combinations[1].supports[0].action[2],-106.084);
 equal(a.combinations[1].supports[0].action[4],-126-42*1.06);
 assert.equal(input.combinations[1].supports[0].action[2],-100);
 assert.throws(()=>chooseThickness(input,{...soil,design:{deadCase:'NO'}}),/Factor/);
});
test('Panel de SAFE · distingue caso permanente y factor de ensayo, muestra parrillas y cortes',()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
 const html=read('index.html'),js=read('workspace-ui.js'),controls={};
 function $(selector){
  assert.ok(html.includes('id="'+selector.slice(1)+'"'),selector);
  const rows=[];
  return controls[selector]??={rows,value:'',replaceChildren(){this.rows.length=0},insertRow(){
   const row=[];this.rows.push(row);
   return {insertCell(){const cell={};row.push(cell);return cell}};
  }};
 }
 const ctx={model:{},$};
 vm.runInNewContext(js.slice(js.indexOf('function showSafeSupports'),js.indexOf("for(const id of ['import'")),ctx);
 $('#sizeFootings').checked=true;
 $('#safeReinforce').checked=true;
 $('#safeDead').value='D';
 $('#soil_aggregate').value='20';
 ctx.toggleDesign();
 assert.equal(ctx.safeInput().soil.design.deadCase,'D');
 assert.equal(ctx.safeInput().soil.design.aggregate,20);
 assert.equal(ctx.safeInput().soil.design.divisor,1000);
 $('#soil_divisor').value='160';
 $('#soil_ultimate').value='240';
 $('#soil_removed').value='0';
 assert.equal(ctx.safeInput().soil.design.divisor,160);
 assert.equal(ctx.safeInput().soil.design.bearing.removed,0);
 const base={cm:55,concrete:10,steel:500},sel={cm:46,straight:true,concrete:9,steel:450};
 ctx.showMaterials({optimization:{baseline:base,selected:sel,candidates:[base,sel],allowable:120}});
 assert.match($('#safeSavings').textContent,/10.0 %/);
 assert.equal($('#safeAlternatives').rows.length,2);
 assert(html.indexOf('id="safeMaterials"')<html.indexOf('id="safeRun"'));
 assert.match(html,/<div class="desk-foot"><button type="button" id="safeRun"/);
 assert.equal($('#safeMaterials').hidden,false);
 assert.equal($('#soil_thickness').disabled,true);
 $('#soil_weightFactor').value=html.match(/id="soil_weightFactor"[^>]*value="([^"]+)"/)[1];
 $('#safeUnitWeight').checked=true;
 ctx.toggleDesign();
 assert.equal(ctx.safeInput().soil.design.weightFactor,1);
 $('#soil_weightFactor').value='1.35';
 assert.equal(ctx.safeInput().soil.design.weightFactor,1.35);
 $('#soil_divisor').value='manual';$('#soil_customDivisor').value='725';ctx.toggleDesign();
 assert.equal(ctx.safeInput().soil.design.divisor,725);assert.equal(ctx.safeInput().soil.design.manualDivisor,true);
 assert.equal($('#soil_customDivisor').hidden,false);
 assert.equal($('#safeDead').disabled,true);
 const f={pedestal,side:2.4,thickness:.35};
 const r=rigid(f,[0,0,-40,2,-1,0]);
 const axis={diameter:16,bars:10,spacing:247.1,shearRatio:.1,flexRatio:.2,momentCase:'U1',shearCase:'U2'};
 const a={net:{M:12,V:24},strip:{M:12,V:21}},stats={M:{change:.01},V:{change:.01,rawChange:.12,net:24,raw:21,gradient:24.1,difference:.004}};
 const native={top:200,bottom:400,shearRatio:.2,shearCase:'U2'};
 const detail=require('../connectors/safe/detailing').detailFooting({...f,cover:80,fc:27.57,fy:413.68,
  X:reinforce(f.side,.35,262,10,5),Y:reinforce(f.side,.35,246,10,5)});
 const cage=require('../connectors/safe/starters').starters({...f,pedestal:{...pedestal,height:.6},cover:80,fc:27.57,fy:413.68},detail);
 ctx.renderSafeDesign([{...f,detail,cage,base:'B',warnings:['Cortante Y'],X:axis,Y:axis,punch:{ratio:.4,id:'U1'},
  open:[],sensitivity:{X:stats,Y:stats,punch:.015789},native:{X:native,Y:native,punch:{ratio:.2,id:'U2',perimeter:3.416,location:'Edge'},
   alternatives:{cases:[{mode:'Edge 2',ratio:null}],matches:[]}},
  cases:[{id:'U1',rigid:r,safe:{punch:r.punch,X:a,Y:a}}]}]);
 assert.match($('#safeMeshNotice').textContent,/Revisión requerida.*Cortante Y/s);
 assert.equal($('#safeNative').rows[0][3].textContent,'Borde · 3.4160');
 assert.equal($('#safeNative').rows[0][8].textContent,'12.00 %');
 assert.equal($('#safeNative').rows[0][9].textContent,'1.58 %');
 assert.equal($('#safeShear').rows[0][3].textContent,'24.100');
 assert.equal($('#safePerimeters').rows[0][5].textContent,'Sin cálculo');
 assert.equal($('#safeDetailRows').rows.length,4);
 assert.match($('#safeDetailSketch').innerHTML,/Anclaje X · 795 mm/);
 assert.match($('#safeOffsets').textContent,/2312 mm/);
 assert.match($('#safeOffsets').textContent,/Empalme en contacto.*clase B/);
 assert.match($('#safeOffsets').textContent,/BP1 sin verificar/);
 assert.equal($('#safeDetailRows').rows[0][7].textContent,367);
 assert.equal($('#safeDetailRows').rows[0][8].textContent,'795 / 795');
 assert.equal($('#safeDetailRows').rows[0][9].textContent,428);
 assert.match($('#safeDemands').rows[0][4].textContent,/10.000 \/ 8.750/);
 assert.equal($('#safeBars').rows.length,2);
 assert.equal($('#safeBars').rows[1][3].textContent,'Y');
 assert.equal($('#safeDemands').rows[0][1].textContent,'U1');
 const joint={...f,thickness:.55,cover:80,aggregate:19,fc:27.57,fy:413.68,
  demands:[{id:'U2',top:[2,3,-80,4,5,0],base:[2,3,-86,2.2,6.2,0]}],
  X:reinforce(f.side,.55,462,10,5),Y:reinforce(f.side,.55,446,10,5)};
 joint.detail=require('../connectors/safe/detailing').detailFooting(joint);
 joint.cage=require('../connectors/safe/pedestal').designPedestal(joint,joint.detail);
 ctx.renderFootingSketch([{...joint,base:'P0BL'}]);
 assert.equal($('#safePedestalRows').rows.length,2);
 assert.equal($('#safePedestalRows').rows[1][0].textContent,'U2');
 assert.equal($('#safePedestalRows').rows[1][1].textContent,'base');
 assert.equal($('#safePedestalRows').rows[1][2].textContent,'86.00');
 assert.match($('#safeOffsets').textContent,/Estribos Ø13/);
 assert.match($('#safeOffsets').textContent,/Compresión recta 348 \/ 303/);
 assert.doesNotMatch($('#safeDetailSketch').innerHTML,/undefined|NaN/);
 delete joint.cage.ties.schedule;
 ctx.renderFootingSketch([{...joint,base:'P0BL'}]);
 assert.match($('#safeOffsets').textContent,/Detalle de estribos no disponible/);
 assert.equal($('#safePedestalRows').rows.length,2);
});
