'use strict';
const R=require('./ribbed-slabs'),F=require('./slabs'),M=require('./model');
const hash=data=>require('node:crypto').createHash('sha256').update(JSON.stringify(data)).digest('hex');
function check(ok,msg){if(!ok)throw Error(msg)}
function build(model){
 M.assertModel(model);
 const l=model.loadSetup,sys=model.floorSystem;
 check(sys?.panels.length&&sys.panels.length<=12&&!model.loads?.length&&l?.selfWeight==='from_materials'&&!l.loads.length&&!l.windPanels?.length&&!l.spectra?.length,'Solo gravedad uniforme sin otras acciones');
 const all=F.classify(model),first=all[0],{fc,E,gamma,material}=first;
 check(all.every(row=>row.edges.every(e=>e.beam&&!e.ambiguous)),'Viga de borde ambigua');
 const nodes=[],index=new Map(),frames=[],sections=[],ribs=[],ends=new Map();
 const cases=[],levels=new Map();
 for(const d of sys.diaphragms){
  check(d.rigid&&!levels.has(d.z),'Se requiere un diafragma rígido por nivel');
  levels.set(d.z,'D'+levels.size);
 }
 for(const c of l.combinations){
  check(['service','strength'].includes(c.purpose),'Combinación incompatible');
  let g=0,q=0;
  for(const term of c.terms){
   const k=l.cases.find(x=>x.id===term.case);
   check(k?.type==='linear_static','Caso incompatible');
   for(const t of k.terms){
    const p=l.patterns.find(x=>x.id===t.pattern),f=t.factor*term.factor;
    check(f>=0&&['dead','live'].includes(p.category),'Solo G y L descendentes');
    if(p.category==='dead')g+=f*p.selfWeightMultiplier;
    else q+=f;
   }
  }
  check(g>0&&l.patterns.length===2&&l.patterns.some(p=>p.category==='dead'&&p.selfWeightMultiplier===1)&&l.patterns.some(p=>p.category==='live'&&!p.selfWeightMultiplier),'Se requiere G y L');
  const add=active=>cases.push({id:'NX'+cases.length,source:c.id,strength:c.purpose==='strength',g,q,active});
  add(-1);
  if(q&&all.length>1)for(let i=0;i<all.length;i++)add(i);
 }
 check(cases.some(c=>!c.strength&&c.g===1&&c.q===1),'Falta combinación de servicio G + L');
 cases.push({id:'NG',source:'G',strength:false,g:1,q:0,active:-1});
 function node(x,y,z){
  const key=[x,y,z].map(v=>v.toFixed(8)).join('/');
  if(!index.has(key)){
   index.set(key,nodes.length);
   nodes.push({x,y,z,d:levels.get(z),load:cases.map(()=>0)});
  }
  return index.get(key);
 }
 const ids=new Map();
 for(const n of model.nodes){
  const i=node(n.x,n.y,n.z);
  check(!nodes[i].support&&['fixed','free'].includes(n.support),'Nudo duplicado o apoyo incompatible');
  nodes[i].support=n.support;ids.set(n.id,i);
 }
 for(const [pi,row] of all.entries()){
  const p=sys.panels.find(p=>p.id===row.id),a=R.design(model,p.id,{auto:false});
  check(row.material===material,'Hormigones diferentes');
  const {nx,ny,dx,dy}=a.plan,{bounds:[x,,y],z}=row.geometry;
  const pt=(i,j)=>node(x+i*dx,y+j*dy,z);
  let dead=a.weight,live=0;
  for(const u of p.loads){
   if(l.patterns.find(v=>v.id===u.pattern).category==='dead')dead-=u.value;
   else live-=u.value;
  }
  for(let i=0;i<=nx;i++)for(let j=0;j<=ny;j++){
   const v=nodes[pt(i,j)],area=dx*dy*(i&&i<nx?1:.5)*(j&&j<ny?1:.5);
   cases.forEach((c,k)=>v.load[k]+=area*(dead*c.g+(c.active<0||c.active===pi?live*c.q:0)));
  }
  for(const b of a.ribs){
   const X=b.axis==='X',n=X?nx:ny,m=X?ny:nx;
   const s={id:'T'+sections.length,h:a.h,t:a.t,b:b.b,f:b.flange,ct:a.h-b.top.d/1000,cb:a.h-b.bottom.d/1000};
   sections.push(s);
   for(let i=1;i<m;i++){
    const line=Array.from({length:n+1},(_,k)=>X?pt(k,i):pt(i,k));
    const r={panel:p.id,axis:b.axis,i,line,section:s,design:b,frame:frames.length};
    ribs.push(r);
    for(const v of [line[0],line[n]]){
     const key=v+'/'+b.axis;
     if(ends.has(key)){
      const other=ends.get(key);
      check(Math.abs(other.section.h-s.h)<1e-7,'Salto de canto en nervios continuos');
      (other.shared??=[]).push(v);(r.shared??=[]).push(v);
     }
     ends.set(key,r);
    }
    for(let k=0;k<n;k++)frames.push({a:line[k],b:line[k+1],s:s.id,rib:true});
   }
  }
 }
 for(const r of ribs){
  const edges=all.find(row=>row.id===r.panel).edges;
  for(const [i,j] of (r.axis==='X'?[[3,0],[1,r.line.length-1]]:[[0,0],[2,r.line.length-1]])){
   if(edges[i].neighbors.length)check([r.shared].flat().includes(r.line[j]),'Nervios desalineados en la viga común');
  }
 }
 const roles=new Map();
 for(const e of model.elements){
  check(Object.keys(e).every(k=>['id','type','start','end','section','name','source'].includes(k)),'Propiedad de barra sin transferencia');
  check(!roles.has(e.section)||roles.get(e.section)===e.type,'Usa secciones distintas para vigas y columnas');
  check(!sections.some(s=>s.t&&s.id.toLowerCase()===e.section.toLowerCase()),'Identificador reservado de sección T');
  roles.set(e.section,e.type);
  const s=model.sections.find(s=>s.id===e.section);
  check(s.shape==='RECT'&&s.material===material&&!e.releases&&!e.modifiers&&!e.offsets&&!e.rotation&&['column','beam'].includes(e.type),'Solo pórtico rectangular sin modificaciones');
  if(!sections.some(v=>v.id===s.id))sections.push({id:s.id,b:s.width,h:s.depth});
  const a=nodes[ids.get(e.start)],b=nodes[ids.get(e.end)];
  const axis=['x','y','z'].filter(k=>a[k]!==b[k]);
  check(axis.length===1&&(axis[0]==='z')===(e.type==='column'),'Barras ortogonales requeridas');
  const k=axis[0],len=b[k]-a[k];
  const line=nodes.map((v,i)=>({i,t:(v[k]-a[k])/len,v})).filter(({v,t})=>t>=-1e-8&&t<=1+1e-8&&['x','y','z'].every(j=>j===k||Math.abs(a[j]-v[j])<1e-8)).sort((x,y)=>x.t-y.t);
  for(let j=1;j<line.length;j++){
   const u=line[j-1],v=line[j];
   frames.push({a:u.i,b:v.i,s:s.id,original:e.id});
   const w=gamma*s.depth*s.width*Math.abs(len)*(v.t-u.t)/2;
   for(const pt of [u.v,v.v])cases.forEach((c,i)=>pt.load[i]+=w*c.g);
  }
 }
 check(nodes.every((v,i)=>frames.some(f=>f.a===i||f.b===i)),'Nudo aislado');
 for(const r of ribs)if(r.shared?.length===1)r.shared=r.shared[0];
 return {modelHash:hash(model),fc,E,nodes,frames,sections,cases,ribs};
}

// Centroide desde arriba. Se integra el bloque comprimido real para ambos signos.
function inertia(p,r,m){
 const {b,h,t,f}=r.section,positive=m>=0;
 const y=(b*h*h+(f-b)*t*t)/(2*(b*h+(f-b)*t));
 const Ig=b*h**3/12+b*h*(h/2-y)**2+(f-b)*(t**3/12+t*(y-t/2)**2);
 const Mcr=.62*Math.sqrt(p.fc)*1000*Ig/(positive?h-y:y);
 const steel=positive?r.design.bottom:r.design.top,d=steel.d/1000,N=200000/p.E*steel.As/1e6;
 function Q(c,k){
  const u=positive?c:Math.max(0,c-h+t),v=positive?Math.max(0,c-t):0;
  return (b*c**k+(f-b)*(u**k-v**k))/k;
 }
 let lo=0,hi=d;
 for(let j=0;j<55;j++){
  const c=(hi+lo)/2;
  if(Q(c,2)>N*(d-c))hi=c;else lo=c;
 }
 const Icr=Math.min(Ig,Q(hi,3)+N*(d-hi)**2);
 const Ie=Math.abs(m)<=2*Mcr/3?Ig:Icr/(1-(2*Mcr/(3*m))**2*(1-Icr/Ig));
 return {Ig,Icr,Ie,Mcr};
}
// Curvatura de servicio por tramo. Se elimina la recta entre los dos apoyos móviles.
function curve(p,r,result,id,gross=false){
 let rot=0,z=0,ratio=1;
 const pts=[0],n=r.line.length-1,dx=r.design.len/n/8;
 for(let i=0;i<n;i++){
  const [a,b]=result.forces[r.frame+i][id];
  for(let k=0;k<8;k++){
   const m=a+(b-a)*(k+.5)/8,{Ig,Ie}=inertia(p,r,m);
   ratio=Math.min(ratio,Ie/Ig);
   const kappa=m/(p.E*(gross?Ig:Ie));
   z+=rot*dx+kappa*dx*dx/2;rot+=kappa*dx;pts.push(z);
  }
 }
 return {ratio,mm:pts.map((v,i)=>v-z*i/(pts.length-1))};
}
const peak=a=>Math.max(...a.map(Math.abs));
function evaluate(p,x){
 check(x.model===p.modelHash&&x.version==='23.3.2'&&x.beamJ===(x.engine==='SAFE'?10:1),'Resultados incompatibles');
 const dead=p.cases.at(-1),service=p.cases.filter(c=>!c.strength&&c.id!==dead.id);
 for(const [i,c] of p.cases.entries()){
  const weight=p.nodes.reduce((sum,n)=>sum+n.load[i],0);
  check(Number.isFinite(x.base?.[c.id])&&Math.abs(x.base[c.id]-weight)<.0001,'Desequilibrio vertical '+c.id);
 }
 const rows=p.ribs.map(r=>{
  const n=r.line.length-1,b=r.design;
  let positive=0,negative=0,torsion=0,shear=0,top=0,bottom=0,joint=0,missing=false;
  const issues=new Set(),moments=[];
  for(let j=0;j<n;j++){
   const i=r.frame+j,s=x.steel?.[i];
   if(!s||!s.combos||![s.top,s.bottom].every(v=>Number.isFinite(v)&&v>=0))missing=true;
   else{
    top=Math.max(top,s.top);bottom=Math.max(bottom,s.bottom);
    for(const msg of [s.errors,s.warnings].flat().filter(Boolean))issues.add(msg);
    for(const combo of [s.combos].flat().filter(Boolean))if(!p.cases.some(c=>c.strength&&'U'+c.id===combo))issues.add('Combinación ajena al plan');
   }
   for(const c of p.cases){
    const v=x.forces[i]?.[c.id];
    check(v?.length===6&&v.every(Number.isFinite)&&Math.abs(v[3])<1e-6&&Math.abs(v[4]-b.len/n)<1e-5,'Estaciones incompletas');
    if(!c.strength)continue;
    const [a,z,v2]=v;
    check(Math.abs(z-a+v2*(v[4]-v[3]))<.0001,'Equilibrio local incompatible');
    torsion=Math.max(torsion,Math.abs(v[5]));moments.push(a,z,v2,v[5]);
    positive=Math.max(positive,a,z);negative=Math.max(negative,-a,-z);shear=Math.max(shear,Math.abs(v2));
    if(j===0&&[r.shared].flat().includes(r.line[0]))joint=Math.max(joint,-a);
    if(j===n-1&&[r.shared].flat().includes(r.line[n]))joint=Math.max(joint,-z);
   }
  }
  check(peak(moments)>0,'Esfuerzos nulos');
  const g=curve(p,r,x,dead.id).mm;
  let immediate=0,gross=0,live=0,longTerm=0,minI=1;
  for(const c of service){
   const a=curve(p,r,x,c.id);
   minI=Math.min(minI,a.ratio);
   immediate=Math.max(immediate,peak(a.mm));gross=Math.max(gross,peak(curve(p,r,x,c.id,true).mm));
   if(c.g===1&&c.q===1){
    live=Math.max(live,peak(a.mm.map((v,i)=>v-g[i])));
    longTerm=Math.max(longTerm,peak(a.mm.map((v,i)=>v+2*g[i])));
   }
  }
  if(top+bottom<=0)missing=true;
  if(missing)issues.add(x.problem||'Armado incompleto');
  const capacity=positive<=b.bottom.capacity&&negative<=b.top.capacity&&shear<=b.vc;
  return {panel:r.panel,axis:r.axis,rib:r.i,positive,negative,joint,shear,torsion,top,bottom,
   providedTop:b.top.As,providedBottom:b.bottom.As,capacity,areaOK:!missing&&!issues.size&&top<=b.top.As&&bottom<=b.bottom.As,
   immediate,gross,minI,live,longTerm,liveLimit:b.len*1000/360,issues:[...issues],moments};
 });
 return rows;
}
// Conserva diámetro y posición de los centroides declarados a los dos programas.
// Homogeneiza el armado en cada familia de nervios del mismo nivel.
function reconcile(p,engines){
 const plan=JSON.parse(JSON.stringify(p)),groups=new Map();
 for(const r of plan.ribs){
  const key=JSON.stringify([plan.nodes[r.line[0]].z,r.axis,r.section.b,r.section.h,r.section.f,r.section.t,r.section.ct,r.section.cb]);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(r);
 }
 for(const rows of groups.values())for(const face of ['top','bottom']){
  let required=0,valid=true;
  for(const r of rows)for(let i=0;i<r.line.length-1;i++)for(const x of engines){
   const s=x.steel?.[r.frame+i];
   if(!s||[s.errors,s.warnings].flat().some(Boolean)||!Number.isFinite(s[face]))valid=false;
   else required=Math.max(required,s[face]);
  }
  if(!valid)continue;
  for(const r of rows){
   const b=r.design,u=b[face],width=b.b*1000;
   const count=Math.ceil(required/(Math.PI*u.dia**2/4));
   if(count<=u.count||count>5||count*u.dia+27*(count-1)+60>width+1e-6)continue;
   const As=count*Math.PI*u.dia**2/4;
   let a=As*420/(.85*p.fc*(face==='top'?width:b.flange*1000));
   if(a>r.section.t*1000)a=As*420/(.85*p.fc*width);
   const beta=Math.max(.65,.85-.05*Math.max(0,p.fc-28)/7);
   if(.003*(beta*u.d/a-1)<.005)continue;
   const capacity=.9*As*420*(u.d-a/2)/1e6;
   b[face]={...u,count,As,capacity,ratio:b.mu/capacity};
  }
 }
 return plan;
}
function compare(p,etabs,safe){
 const engines=[etabs,safe];
 check(engines.every((x,i)=>x.engine===['ETABS','SAFE'][i]&&x.input===etabs.input&&x.input),'Origen incompatible');
 const updated=reconcile(p,engines);
 const [a,b]=engines.map(x=>evaluate(updated,x));
 const checks=a.map((r,i)=>{
  const s=b[i],delta=r.moments.map((m,k)=>Math.abs(m-s.moments[k]));
  const maxV=Math.max(...delta.filter((v,j)=>j%4===2));
  const ok=delta.every((v,k)=>v<=.05+.02*Math.max(Math.abs(r.moments[k]),Math.abs(s.moments[k])));
  delete r.moments;delete s.moments;
  const {top,bottom}=updated.ribs[i].design;
  return {top,bottom,initialTop:p.ribs[i].design.top.As,initialBottom:p.ribs[i].design.bottom.As,etabs:r,safe:s,deltaM:Math.max(...delta.filter((v,j)=>j%4<2)),deltaT:Math.max(...delta.filter((v,j)=>j%4===3)),deltaV:maxV,forcesOK:ok};
 });
 return {model:p.modelHash,input:etabs.input,versions:engines.map(x=>x.version),checks,designReady:false};
}

async function transfer({root,execute,powershell,etabsPath},model){
 const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
 const locate=async(e,hint)=>{
  for(const f of [hint,path.join('C:/Program Files/Computers and Structures',e+' 23',e+'.exe')]){
   if(f&&path.basename(f).toLowerCase()===e.toLowerCase()+'.exe'&&await fs.stat(f).catch(()=>null))return f;
  }
  throw Error('Configura NEXO_'+e+'_PATH con la ruta del ejecutable.');
 };
 const plan=build(model),raw=JSON.stringify([plan]),digest=crypto.createHash('sha256').update(raw).digest('hex').toUpperCase();
 const engines={ETABS:await locate('ETABS',etabsPath),SAFE:await locate('SAFE',process.env.NEXO_SAFE_PATH)};
 const id=crypto.randomUUID(),dir=path.join(root,'results-local','rib-buildings',id);
 await fs.mkdir(dir,{recursive:true});
 const filename=path.join(dir,'input.json');
 await fs.writeFile(filename,raw,{flag:'wx'});
 const results=[];
 for(const [engine,exe] of Object.entries(engines)){
  await execute(powershell,['-NoProfile','-NonInteractive','-File',path.join(root,'scripts','rib-building.ps1'),'-Engine',engine,'-InputPath',filename,'-Exe',exe],{timeout:1800000});
  const file=engine+'-1.'+(engine==='ETABS'?'edb':'fdb');
  const x=JSON.parse(await fs.readFile(path.join(dir,file+'.json'),'utf8'));
  check(x.input===digest&&x.engine===engine,'El ensayo no corresponde al proyecto');
  results.push(x);
 }
 const report={id,...compare(plan,...results)};
 await fs.writeFile(path.join(dir,'contraste.json'),JSON.stringify(report,null,2));
 return report;
}

module.exports={build,hash,compare,inertia,curve,transfer};
