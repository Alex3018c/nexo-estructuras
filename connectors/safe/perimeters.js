'use strict';
const {records,number}=require('./analysis');
const modes=['Interior','Edge 1','Edge 2','Edge 3','Edge 4','Corner 1','Corner 2','Corner 3','Corner 4'];
const close=(x,y,tol)=>Math.abs(number(x)-number(y))<=tol;

// Zapata cuadrada y pedestal centrado. En el corte abierto se excluyen los lados
// coincidentes con bordes libres. Un borde deja una U y dos bordes contiguos una L.
function lengthAt(location,f,d){
 const sum=f.pedestal.depth+f.pedestal.width+2*d;
 if(location==='Interior')return 2*sum;
 if(location==='Edge')return f.side+sum;
 if(location==='Corner')return f.side+sum/2;
 throw Error('Ubicación de punzonamiento desconocida en SAFE.');
}
function unique(rows,fn,label){
 const found=rows.filter(fn);
 if(found.length!==1)throw Error('Dato de punzonamiento ausente o duplicado · '+label);
 return found[0];
}
function readPunch(r,s,ids,location){
 const depth=number(r.Depth),perimeter=number(r.Perimeter),ratio=number(r.Ratio);
 const expectedPerimeter=lengthAt(location,s.footing,depth);
 if(r.Location!==location||!ids.includes(r.Combo)||!r.Status||ratio<0||
    !close(depth,s.footing.thickness-.096,.0001)||!close(r.GlobalX,s.x,.00001)||!close(r.GlobalY,s.y,.00001)||
    number(r.ShrStrCap)<=0||!close(number(r.ShrStrMax)/number(r.ShrStrCap),ratio,.0001))
  throw Error('Punzonamiento incoherente en '+s.base+' · '+location);
 return {depth,perimeter,expectedPerimeter,ratio,location,id:r.Combo,status:r.Status,
  gammaX:number(r.Gamma_v2),gammaY:number(r.Gamma_v3),capacity:number(r.ShrStrCap),stress:number(r.ShrStrMax),
  ok:ratio<=1&&r.Status==='OK'&&r.ReinfType==='None'};
}
function verifyAlternatives(input,tables,ids){
 const variants=tables.alternatives;
 if(!input.soil?.checkPerimeters&&!variants)return null;
 if(!Array.isArray(variants)||variants.length!==modes.length)throw Error('Se requieren nueve alternativas de punzonamiento.');
 const balance=records(tables.balance).filter(r=>r.CaseType==='LinStatic');
 const all=modes.map(mode=>{
  const v=unique(variants,r=>r.mode===mode,mode);
  const settings=records(v.settings),combos=records(v.combos),punch=records(v.punch);
  const reactions=records(v.balance).filter(r=>r.CaseType==='LinStatic');
  if(records(v.messages).some(r=>r.Type!=='Information')||punch.length!==input.supports.length||
     settings.length!==input.supports.length||combos.length!==ids.length||
     reactions.length!==input.combinations.length||balance.length!==reactions.length||
     ids.some(id=>combos.filter(r=>r.ComboType==='Strength'&&r.ComboName===id).length!==1))
   throw Error('Análisis alternativo incompleto en '+mode);
  for(const c of input.combinations){
   const match=r=>r.OutputCase===c.pattern;
   const ref=unique(balance,match,c.id),alt=unique(reactions,match,mode+' '+c.id);
   if(['FZ','MX','MY','X','Y','Z'].some(k=>!close(ref[k],alt[k],.002)))
    throw Error('Cambió el equilibrio en '+mode+' · '+c.id);
  }
  return {mode,punch,settings};
 });
 return (s,auto)=>{
  const cases=all.map(({mode,punch,settings})=>{
   const label=mode+' · '+s.base;
   const config=unique(settings,r=>r.UniqueName===s.base,label);
   if(config.LocationType!==mode||config.Perimeter!=='Auto'||config.EffDepthType!=='Auto'||
      config.OpeningDef!=='Auto'||config.RebarType!=='None'||config.CheckPunchingShear!=='Program Determined')
    throw Error('Configuración distinta en '+label);
   const row=unique(punch,r=>r.Point===s.base,label);
   if(row.Status==='Not Calculated'&&mode!=='Interior'&&row.Ratio==null){
    return {mode,location:mode.split(' ')[0],status:row.Status,ratio:null,ok:false,
     expectedPerimeter:lengthAt(mode.split(' ')[0],s.footing,auto.depth)};
   }
   const result=readPunch(row,s,ids,mode.split(' ')[0]);
   if(!close(result.perimeter,result.expectedPerimeter,.001)||!close(result.depth,auto.depth,.0001))
    throw Error('Perímetro o canto útil distinto en '+label);
   return {mode,...result};
  });
  const matches=cases.filter(p=>p.ratio!==null&&p.location===auto.location&&p.id===auto.id&&close(p.perimeter,auto.perimeter,.001)&&
   close(p.ratio,auto.ratio,.0001)&&close(p.stress,auto.stress,.02)&&close(p.capacity,auto.capacity,.02)).map(p=>p.mode);
  const critical=[{mode:'Auto',...auto},...cases.filter(p=>p.ratio!==null)].reduce((a,b)=>a.ratio>=b.ratio?a:b);
  return {cases,matches,critical};
 };
}
// Cribado elástico independiente. El contorno rodea la carga central y se
// prolonga hasta las caras libres indicadas. No se asigna cortante al borde libre.
function openPunching(f,action,polygons,d,integrate,fc){
 const {side,pedestal:p}=f,b=side/2,x=(p.depth+d)/2,y=(p.width+d)/2;
 if(!(x<b&&y<b&&d>0))throw Error('Perímetro fuera de la zapata.');
 const results=[];
 for(const sx of [-1,0,1])for(const sy of [-1,0,1]){
  if(!sx&&!sy)continue;
  const l=sx<0?-b:-x,r=sx>0?b:x,lo=sy<0?-b:-y,hi=sy>0?b:y;
  const inside=integrate(polygons,r,hi,l,lo);
  const lines=[];
  if(sx>=0)lines.push([l,lo,l,hi]);
  if(sx<=0)lines.push([r,lo,r,hi]);
  if(sy>=0)lines.push([l,lo,r,lo]);
  if(sy<=0)lines.push([l,hi,r,hi]);
  // Integrales lineales respecto al centroide del perímetro, incluido Ixy en L.
  let perimeter=0,cx=0,cy=0,xx=0,yy=0,xy=0;
  for(const [x0,y0,x1,y1] of lines){
   const length=Math.hypot(x1-x0,y1-y0),mx=(x0+x1)/2,my=(y0+y1)/2;
   perimeter+=length;
   cx+=length*mx;cy+=length*my;
   xx+=length*(mx*mx+(x1-x0)**2/12);
   yy+=length*(my*my+(y1-y0)**2/12);
   xy+=length*mx*my;
  }
  cx/=perimeter;cy/=perimeter;
  xx-=perimeter*cx*cx;yy-=perimeter*cy*cy;xy-=perimeter*cx*cy;
  const det=xx*yy-xy*xy;
  if(!(det>0))throw Error('Perímetro degenerado.');
  const vu=-action[2]-inside.force;
  const qx=action[4]-inside.x-cx*vu,qy=-action[3]-inside.y-cy*vu;
  const ax=(yy*qx-xy*qy)/det,ay=(xx*qy-xy*qx)/det;
  const stress=(u,v)=>Math.abs(vu/perimeter+ax*(u-cx)+ay*(v-cy))/(1000*d);
  const demand=Math.max(...lines.flatMap(([u,v,w,z])=>[stress(u,v),stress(w,z)]));
  const location=sx&&sy?'Corner':'Edge';
  const capacity=punchCapacity(p,d,perimeter,location==='Corner'?20:30,fc);
  results.push({location,sx,sy,perimeter,vu,cx,cy,demand,capacity,ratio:demand/capacity});
 }
 return results;
}
function punchCapacity(p,d,perimeter,alpha,fc){
 const beta=Math.max(p.width/p.depth,p.depth/p.width);
 const size=Math.min(1,Math.sqrt(2/(1+4*d)));
 return .75*size*Math.sqrt(fc)*Math.min(.33,.17+.33/beta,.17+.083*alpha*d/perimeter);
}
module.exports={openPunching,punchCapacity,lengthAt,readPunch,verifyAlternatives};
