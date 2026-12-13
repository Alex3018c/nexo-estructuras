/** Referencia de asignación de cargas; usa el mismo solver de barras/membranas.
 * Para cada paño rectangular, carga cada viga de apoyo con q*anchoDeVano/2.
 */
'use strict';
function tributaryModel(input){
 const m=JSON.parse(JSON.stringify(input));m.project.name+=' · referencia tributaria';m.project.notes+=' Referencia de distribución: mismas membranas y diafragmas, cargas explícitas en vigas calculadas por áreas tributarias. No es otro solver.';
 const groups=new Map();for(const p of m.floorSystem.panels){const n=p.nodes.map(id=>m.nodes.find(n=>n.id===id)),width=p.spanAxis==='Y'?n[3].y-n[0].y:n[1].x-n[0].x,edges=p.spanAxis==='Y'?[[p.nodes[0],p.nodes[1]],[p.nodes[3],p.nodes[2]]]:[[p.nodes[0],p.nodes[3]],[p.nodes[1],p.nodes[2]]];
  for(const [a,b]of edges){const e=m.elements.find(e=>e.type==='beam'&&(e.start===a&&e.end===b||e.start===b&&e.end===a));if(!e)throw Error('Falta viga tributaria.');for(const l of p.loads){const key=e.id+':'+l.pattern;if(!groups.has(key))groups.set(key,{id:'TRIB_'+key.replace(':','_'),type:'uniform',target:e.id,pattern:l.pattern,direction:'Z',value:0,includesSelfWeight:false,source:'Referencia independiente de asignación por ancho tributario: q*a/2 por cada borde de apoyo. Misma física de barras y diafragmas en ETABS.'});groups.get(key).value+=l.value*width/2}}
  p.loads=[];
 }m.loadSetup.loads.push(...groups.values());return m;
}
module.exports={tributaryModel};
