'use strict';
// Distancias I/J desde las caras en m. Detallado en mm. Envolvente en ambos sentidos.
function verify(detail,check,shifts){
 const {stations,span,h,lines,tight}=detail;
 const p=check.probable;
 const ends=shifts.map((shift,i)=>{
  const x=i?span-1000*shift:1000*shift;
  const lo=Math.max(0,x-2*h),hi=Math.min(span,x+2*h);
  const confined=stations[0]<=50&&stations.at(-1)>=span-50&&stations.every((s,j)=>
   !j||s<=lo||stations[j-1]>=hi||s-stations[j-1]<=tight+1e-6);
  const lapsClear=lines.every(l=>l.groups?.every(g=>g.start==null||g.end<=lo||g.start>=hi));
  const face=p?.moments.map(m=>m+p.vu*shift);
  const axis=face?.map(m=>m+p.vu*check.offsets[i]);
  // El armado continuo aporta la misma resistencia probable en cara y rótula.
  const reserve=face?.map((m,k)=>p.moments[k]-m);
  return {shift,x,lo,hi,confined,lapsClear,face,axis,reserve,
   ok:!!reserve&&reserve.every(r=>r>=-1e-8)&&confined&&lapsClear&&check.withinSpacingAndStrength};
 });
 return {ends,ok:ends.every(e=>e.ok)};
}
module.exports={verify};
