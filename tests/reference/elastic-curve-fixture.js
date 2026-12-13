'use strict';
// Soluciones cerradas de vigas prismáticas con flexión y cortante.
function fixture({kind='cantilever',F2=-10,F3=4,q2=-2,q3=1,factor=1}={}){
 const L=3,E=210e6,nu=.3,G=E/(2*(1+nu)),I2=5e-5,I3=8e-5,As2=.008,As3=.007;
 const model={nodes:[{id:'I',x:0,y:0,z:0},{id:'J',x:L,y:0,z:0}],elements:[{id:'B',start:'I',end:'J',section:'S',type:'beam'}],sections:[{id:'S',material:'M'}]};
 const mechanics={version:'0.1',units:'kN_m_C',elements:[{id:'B',section:'S',releases:{i:{m2:kind==='simple',m3:kind==='simple'},j:{m2:kind==='simple',m3:kind==='simple'}}}],sections:[{section:'S',area:.01,shear2:As2,shear3:As3,i2:I2,i3:I3}],materials:[{id:'M',E,poisson:nu}],modifiers:[{frame:'B',factors:[1,1,1,1,factor,factor,1,1]}],configuration:[{frame:'B',offsets:[0,0],rigidZone:0}]};
 const value=(s,F,q,I,As)=>kind==='cantilever'?F*s*s*(3*L-s)/(6*E*I*factor)+q*s*s*(6*L*L-4*L*s+s*s)/(24*E*I*factor)+(F*s+q*(L*s-s*s/2))/(G*As):kind==='simple'?q*s*(L**3-2*L*s*s+s**3)/(24*E*I*factor)+q*s*(L-s)/(2*G*As):q*s*s*(L-s)**2/(24*E*I*factor)+q*s*(L-s)/(2*G*As);
 const theta=(F,q,I)=>F*L*L/(2*E*I*factor)+q*L**3/(6*E*I*factor),u2=kind==='cantilever'?value(L,F2,q2,I3,As2):0,u3=kind==='cantilever'?value(L,F3,q3,I2,As3):0;
 const output={analysisType:'linear_static',displacements:[{node:'I',u:[0,0,0],rotation:[0,0,0]},{node:'J',u:[0,-u3,u2],rotation:kind==='cantilever'?[0,-theta(F2,q2,I3),-theta(F3,q3,I2)]:[0,0,0]}],frameForces:[]};
 for(let i=0;i<5;i++){const s=L*i/4;let v2,v3,m2,m3;if(kind==='cantilever'){v2=F2+q2*(L-s);v3=F3+q3*(L-s);m3=F2*(L-s)+q2*(L-s)**2/2;m2=F3*(L-s)+q3*(L-s)**2/2;}else{v2=q2*(L/2-s);v3=q3*(L/2-s);m3=kind==='simple'?-q2*s*(L-s)/2:q2*(L*L/12-L*s/2+s*s/2);m2=kind==='simple'?-q3*s*(L-s)/2:q3*(L*L/12-L*s/2+s*s/2);}
  output.frameForces.push({frame:'B',station:s,element:'E',elementStation:s,localAxesAngle:0,force:[0,v2,v3,0,m2,m3]});}
 return {model,output,mechanics,L,reference:s=>[0,-value(s,F3,q3,I2,As3),value(s,F2,q2,I3,As2)]};
}
module.exports={fixture};
