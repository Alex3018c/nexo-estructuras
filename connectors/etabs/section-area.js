/** Áreas geométricas en m². En RHS se usa radio exterior 2t, coherente con el plan ilustrativo. */
'use strict';
function sectionArea(s){
 const {depth:h,width:b,thickness:t,webThickness:tw,flangeThickness:tf}=s;
 let a;
 if(s.shape==='ROUND')a=Math.PI*h*h/4;
 else if(s.shape==='CHS')a=Math.PI*t*(h-t);
 else if(s.shape==='L')a=h*tw+(b-tw)*tf;
 else if(s.shape==='U')a=h*tw+2*(b-tw)*tf;
 else if(s.shape==='BUILT_I')a=b*tf+s.bottomWidth*s.bottomThickness+(h-tf-s.bottomThickness)*tw;
 else if(['C','Z'].includes(s.shape))a=t*(h+2*b+2*s.lip-8*(s.radius+t)+2*Math.PI*(s.radius+t/2));
 else if(s.shape==='RECT')a=s.depth*s.width;
 else if(s.shape==='I')a=2*s.width*s.flangeThickness+(s.depth-2*s.flangeThickness)*s.webThickness;
 else if(s.shape==='RHS'){const t=s.thickness,ro=2*t,ri=t;a=s.depth*s.width-(s.depth-2*t)*(s.width-2*t)-(4-Math.PI)*(ro*ro-ri*ri)}
 else throw Error('No se puede calcular el área de esta sección.');
 if(!Number.isFinite(a)||a<=0)throw Error('Área geométrica no válida.');return a;
}
if(typeof module!=='undefined')module.exports={sectionArea};else window.NexoSectionArea=sectionArea;
