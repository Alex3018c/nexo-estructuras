'use strict';
// Datos sintéticos de API; no son resultados de ETABS ni datos de un cliente.
const node=(id,x,y,z,fixed=false)=>({id,x,y,z,restraint:Array(6).fill(fixed),mass:Array(6).fill(0),spring:[],special:false,connectivity:1,diaphragm:'',diaphragmOption:'Disconnect',axes:[0,0,0],advancedAxes:false,forces:[]});
const frame=(id,start,end,orientation='Beam')=>({id,start,end,section:'I300',autoSection:'',orientation,angle:0,advancedAxes:false,releases:{i:Array(6).fill(false),j:Array(6).fill(false),springI:Array(6).fill(0),springJ:Array(6).fill(0)},modifiers:Array(8).fill(1),offsets:{automatic:false,i:0,j:0,rigidZone:0,cardinal:10,mirror:false,offset1:[0,0,0],offset2:[0,0,0]},curveType:0,distributed:[],pointLoadCount:0});
function snapshot({deck=false}={}){
 const s={format:'nexo-etabs-snapshot',version:'0.1',units:'kN_m_C',capturedAt:'2026-11-20T12:00:00.000Z',source:{processId:123,startedAt:'2026-11-20T10:00:00.0000000Z',file:'C:\\ejemplos\\ejemplo.edb',locked:true,fileVersion:'23.3.2.4670',originalUnits:'Ton_m_C',unitsRestored:true},nodes:[node('1',0,0,0,true),node('2',0,0,3),node('3',4,0,3)],frames:[frame('1','1','2','Column'),frame('2','2','3')],sections:[{id:'I300',type:'I',material:'Steel',depth:.3,width:.15,flangeThickness:.01,webThickness:.008,bottomWidth:.15,bottomThickness:.01,cornerRadius:0,modifiers:Array(8).fill(1)}],materials:[{id:'Steel',type:'Steel',symmetry:0,E:200000,fy:345,fc:0,gamma:77}],areas:[],floorSections:[],diaphragms:[],patterns:[{id:'G',type:'Dead',selfWeightMultiplier:1,autoSeismic:'',autoWind:''},{id:'Q',type:'Live',selfWeightMultiplier:0,autoSeismic:'',autoWind:''}],cases:[{id:'G',type:'LinearStatic',terms:[{type:'Load',pattern:'G',factor:1}]},{id:'Q',type:'LinearStatic',terms:[{type:'Load',pattern:'Q',factor:1}]}],combinations:[{id:'S',type:0,terms:[{type:'LoadCase',case:'G',factor:1},{type:'LoadCase',case:'Q',factor:1}]}],links:[],tableInventory:[],warnings:[]};
 s.nodes[2].forces=[{pattern:'Q',system:'Global',step:0,values:[2,0,-10,0,0,0]}];s.frames[1].distributed=[{pattern:'Q',type:1,system:'Global',direction:10,start:0,end:1,value1:3,value2:3}];
 if(deck){
  s.nodes.push(node('4',4,2,3),node('5',0,2,3));s.frames.push(frame('3','3','4'),frame('4','4','5'),frame('5','5','2'));s.nodes.filter(n=>n.z===3).forEach(n=>{n.diaphragm='D1';n.diaphragmOption='DefinedDiaphragm'});
  s.materials.push({id:'Concrete',type:'Concrete',symmetry:0,E:24000,fy:0,fc:28,gamma:24});s.floorSections.push({id:'D110',type:'Filled',shell:'Membrane',material:'Concrete',deckMaterial:'Steel',modifiers:Array(10).fill(1),parameters:{topping:.06,ribDepth:.05,ribWidthTop:.12,ribWidthBottom:.08,ribSpacing:.2,shearThickness:.0008,deckWeight:.1,studDiameter:.019,studHeight:.1,studFu:450}});
  s.areas.push({id:'1',nodes:['4','3','2','5'],section:'D110',angle:90,advancedAxes:false,diaphragm:'D1',modifiers:Array(10).fill(1),loads:[{pattern:'Q',system:'Global',direction:10,value:2}]});s.diaphragms.push({id:'D1',rigid:true});
  s.nodes.push({...node('CM',2,1,3),special:true,connectivity:0,diaphragm:'D1',diaphragmOption:'DefinedDiaphragm'});
 }
 return s;
}
module.exports={snapshot};
