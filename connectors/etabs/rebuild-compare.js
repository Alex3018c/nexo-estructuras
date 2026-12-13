'use strict';
const {labelKey}=require('./rebuild-project');
const tables=['base','joints','frames','shells'];
const shellComponents=[0,1,2,7,8,9,13,14];
const tolerance=1e-6;

function mapLabels(labels){
 const all={};
 for(const kind of ['nodes','frames','areas']){
  all[kind]=new Map(labels[kind].map(({id,label,story})=>[id,labelKey(label,story)]));
  if(all[kind].size!==labels[kind].length||new Set(all[kind].values()).size!==labels[kind].length)throw Error('Etiquetas repetidas en '+kind+'.');
 }
 return all;
}

function groupRows(rows,table,labels){
 const groups=new Map(),unidentified=new Set();
 const label=(kind,id)=>labels[kind].get(id);
 for(const {key,values} of rows){
  const step=key.slice(-2);
  const identity=table==='base'?[]:table==='joints'?[label('nodes',key[0])]:table==='frames'?[label('frames',key[0])]:[label('areas',key[0]),label('nodes',key[2])];
  if(identity.some(value=>value===undefined)){unidentified.add(JSON.stringify(table==='shells'?[key[0],key[2]]:[key[0]]));continue}
  const group=JSON.stringify([...identity,...step]);
  const position=table==='frames'?[key[1],key[3]]:[];
  if(!position.every(Number.isFinite))throw Error('Estación inválida.');
  if(!groups.has(group))groups.set(group,[]);
  groups.get(group).push({position,values:table==='shells'?shellComponents.map(i=>values[i]):values});
 }
 if(table==='frames')for(const rows of groups.values())rows.sort((a,b)=>a.position[0]-b.position[0]||a.position[1]-b.position[1]);
 return {groups,unidentified:[...unidentified]};
}

function compareReconstruction(baseline,rebuild,originalLabels,newLabels){
 const first=mapLabels(originalLabels),second=mapLabels(newLabels);
 const checks=Object.fromEntries(tables.map(table=>[table,0]));
 const maximum=Object.fromEntries(tables.map(table=>[table,0]));
 const differences=[],unavailable=[];
 let mismatchCount=0,numericMismatchCount=0,stationChecks=0;
 const note=(detail)=>{mismatchCount++;if(differences.length<20)differences.push(detail)};
 const physicalNodes=new Set(originalLabels.nodes.filter(n=>!n.generated).map(n=>first.nodes.get(n.id)));
 const generatedCandidates=newLabels.nodes.filter(n=>!physicalNodes.has(second.nodes.get(n.id)));
 const remainingGenerated=new Set(generatedCandidates.map(n=>n.id));
 for(const node of generatedCandidates)second.nodes.set(node.id,JSON.stringify(['generado',node.label,node.story]));
 for(const node of originalLabels.nodes.filter(n=>n.generated)){
  const matches=generatedCandidates.filter(n=>remainingGenerated.has(n.id)&&n.story===node.story&&n.coordinates?.length===3&&node.coordinates?.length===3
   &&n.coordinates.every((coord,i)=>Math.abs(coord-node.coordinates[i])<=tolerance));
  if(matches.length===1){second.nodes.set(matches[0].id,first.nodes.get(node.id));remainingGenerated.delete(matches[0].id)}
 }
 for(const kind of Object.keys(first)){
  const expected=new Set(first[kind].values()),actual=new Set(second[kind].values());
  const missing=[...expected].filter(key=>!actual.has(key)),extra=[...actual].filter(key=>!expected.has(key));
  if(missing.length||extra.length)note({table:kind,reason:'etiquetas/pisos no equivalentes',missing,extra});
 }
 const id=row=>labelKey(row.kind,row.name);
 const remaining=new Map(rebuild.outputs.map(row=>[id(row),row]));
 for(const reference of baseline.outputs){
  const actual=remaining.get(id(reference));
  remaining.delete(id(reference));
  if(reference.name==='~LLRF'&&!tables.some(key=>reference[key])&&(!actual||!tables.some(key=>actual[key]))){
   unavailable.push(reference.name);continue;
  }
  if(!actual){note({output:reference.name,reason:'salida ausente'});continue}
  for(const table of tables){
   const a=reference[table],b=actual[table];
   if(!a&&!b){
    if(table==='shells'&&!reference.unavailable[table]&&!actual.unavailable[table])continue;
    unavailable.push(reference.name+' · '+table);continue;
   }
   if(!a&&reference.unavailable[table]||!b&&actual.unavailable[table]){unavailable.push(reference.name+' · '+table);continue}
   if(!a?.length||!b?.length){note({output:reference.name,table,reason:'salida incompleta',reference:a?.length,actual:b?.length});continue}
   if(a.length!==b.length)note({output:reference.name,table,reason:'conteo de filas distinto',reference:a.length,actual:b.length});
   const referenceRows=groupRows(a,table,first),actualRows=groupRows(b,table,second);
   if(referenceRows.unidentified.length||actualRows.unidentified.length)note({output:reference.name,table,reason:'faltan etiquetas de resultados',reference:referenceRows.unidentified,reconstructed:actualRows.unidentified});
   const left=referenceRows.groups,right=actualRows.groups;
   if(left.size!==right.size)note({output:reference.name,table,reason:'conteo de objetos distinto'});
   for(const [object,rows] of left){
    const other=right.get(object);
    if(rows.length!==other?.length){note({output:reference.name,table,object,reason:'objeto/estación no equivalente'});continue}
    for(const [i,row] of rows.entries()){
     const candidate=other[i];
     for(const [k,station] of row.position.entries()){
      stationChecks++;
      if(Math.abs(station-candidate.position[k])>tolerance)note({output:reference.name,table,object,station,actualStation:candidate.position[k]});
     }
     if(row.values.length!==candidate.values.length||![...row.values,...candidate.values].every(Number.isFinite))throw Error('Resultado no finito o incompleto.');
     for(const [k,value] of row.values.entries()){
      const delta=Math.abs(value-candidate.values[k]);
      maximum[table]=Math.max(maximum[table],delta);checks[table]++;
      if(delta>tolerance*(1+Math.abs(value))){numericMismatchCount++;note({output:reference.name,table,object,position:row.position,component:k,value,actual:candidate.values[k]})}
     }
    }
   }
  }
 }
 for(const extra of remaining.values())note({output:extra.name,reason:'salida adicional'});
 return {comparison:mismatchCount?'different':unavailable.length?'partial':'matched',checks,maximum,stationChecks,mismatchCount,numericMismatchCount,differences,unavailable,
  sourceWarnings:baseline.warnings,rebuildWarnings:rebuild.warnings,skippedCases:baseline.skippedCases,skippedCombinations:baseline.skippedCombinations,tolerance,designReady:false};
}

function tagGeneratedPoints(labels,tables){
 const modelPoints=new Set(tables.find(t=>t.name==='POINT COORDINATES').records.map(r=>r.tokens[1].replace(/^"|"$/g,'')));
 return {...labels,nodes:labels.nodes.map(n=>({...n,generated:!modelPoints.has(n.label)}))};
}

module.exports={compareReconstruction,tagGeneratedPoints};
