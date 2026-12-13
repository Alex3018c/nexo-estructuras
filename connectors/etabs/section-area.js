/** Áreas geométricas en m². En RHS se usa radio exterior 2t, coherente con el plan ilustrativo. */
'use strict';
function sectionArea(s){
 let a;if(s.shape==='RECT')a=s.depth*s.width;
 else if(s.shape==='I')a=2*s.width*s.flangeThickness+(s.depth-2*s.flangeThickness)*s.webThickness;
 else if(s.shape==='RHS'){const t=s.thickness,ro=2*t,ri=t;a=s.depth*s.width-(s.depth-2*t)*(s.width-2*t)-(4-Math.PI)*(ro*ro-ri*ri)}
 else throw Error('No se puede calcular el área de esta sección.');
 if(!Number.isFinite(a)||a<=0)throw Error('Área geométrica no válida.');return a;
}
module.exports={sectionArea};
