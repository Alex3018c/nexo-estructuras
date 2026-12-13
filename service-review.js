(function(root){
 'use strict';
 const V=typeof module!=='undefined'?require('./viewer-results'):root.NexoViewerResults;
 const beam=typeof module!=='undefined'?require('./beam-curvature'):root.NexoBeamCurvature;
 const reactionTolerance=1e-5;
 const peak=(rows,key)=>rows.reduce((a,b)=>Math.abs(b[key])>Math.abs(a[key])?b:a);

 function support(outputs,id,loadSetup){
  const linear=outputs.filter(o=>o.analysisType==='linear_static');
  const expected=loadSetup?[
   ...loadSetup.cases.filter(c=>c.type==='linear_static').map(c=>({id:c.id,kind:'case'})),
   ...loadSetup.combinations.map(c=>({id:c.id,kind:'combination'}))
  ]:linear.map(o=>({id:o.case,kind:o.kind}));
  const rows=[],missing=[];
  for(const item of expected){
   const matching=linear.filter(o=>o.case===item.id&&o.kind===item.kind);
   const reactions=matching[0]?.supportReactions;
   const matches=Array.isArray(reactions)?reactions.filter(r=>r.node===id):[];
   const [row]=matches;
   if(matching.length!==1||!matches.length){missing.push(item);continue}
   if(matches.length!==1||![row.force,row.moment].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)))throw Error('Faltan reacciones unívocas del apoyo.');
   rows.push({...row,case:item.id,kind:item.kind});
  }
  if(missing.length)return {rows,missing};
  const combinations=rows.filter(r=>r.kind==='combination');
  return {rows,missing,compression:combinations.filter(r=>r.force[2]>reactionTolerance).sort((a,b)=>b.force[2]-a.force[2])[0],
   uplift:combinations.filter(r=>r.force[2]<-reactionTolerance).sort((a,b)=>a.force[2]-b.force[2])[0]};
 }

 function movements(model,outputs,mechanics,{kind,id,axis}){
  const definitions=new Map((model.loadSetup?.combinations||[]).filter(c=>c.purpose==='service').map(c=>[c.id,c]));
  const rows=[],missing=[],seen=new Set();
  for(const o of outputs){
   if(o.kind!=='combination'||o.analysisType!=='linear_static'||!definitions.has(o.case))continue;
   const combination=definitions.get(o.case);
   seen.add(o.case);
   try{
    if(kind==='node'){
     const value=V.displacements(model,o).get(id)?.u[axis];
     if(!Number.isFinite(value))throw Error('Desplazamiento nodal ausente.');
     rows.push({combination,value:value*1000});
    }else{
     const curve=beam.build(model,o,id,mechanics,{samples:257});
     const e=model.elements.find(e=>e.id===id),nodes=new Map(model.nodes.map(n=>[n.id,n]));
     const localAxis=beam.axes(nodes.get(e.start),nodes.get(e.end),curve.localAxesAngle)[axis];
     const samples=curve.points.map(p=>({station:p.station,value:1000*localAxis.reduce((sum,v,i)=>sum+v*p.relativeToChord[i],0)}));
     rows.push({combination,length:curve.length,...peak(samples,'value')});
    }
   }catch(e){missing.push({combination,message:e.message})}
  }
  for(const [id,combination] of definitions)if(!seen.has(id))missing.push({combination,message:'Combinación lineal de servicio sin resultados.'});
  return {rows,missing,governing:rows.length?peak(rows,'value'):null};
 }

 function compareLimit(review,limit,source){
  if(!Number.isFinite(limit)||limit<=0||!source.trim()||!review.governing||review.missing.length)return 'Pendiente';
  return Math.abs(review.governing.value)<=limit?'Cumple límite declarado':'Supera límite declarado';
 }

 const api={support,movements,compareLimit,reactionTolerance};
 if(typeof module!=='undefined')module.exports=api;else root.NexoServiceReview=api;
})(typeof window!=='undefined'?window:globalThis);
