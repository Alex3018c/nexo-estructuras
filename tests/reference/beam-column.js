/** Viga-columna de Euler–Bernoulli: voladizo con H transversal y P compresivo en punta.
 * Referencia esbelta independiente; no incluye cortante, plasticidad ni grandes giros.
 */
'use strict';
function beamColumn({E,I,L,P,H},s=L){if(![E,I,L].every(v=>Number.isFinite(v)&&v>0)||!Number.isFinite(P)||P<0||!Number.isFinite(H)||!Number.isFinite(s)||s<0||s>L)throw Error('Parámetros de referencia inválidos');const critical=Math.PI**2*E*I/(4*L*L);if(P>=critical)throw Error('Referencia fuera de rama subcrítica');let u,rotation;if(P===0){u=H*s*s*(3*L-s)/(6*E*I);rotation=H*s*(2*L-s)/(2*E*I)}else{const k=Math.sqrt(P/(E*I));u=H/(P*k)*(Math.tan(k*L)*(1-Math.cos(k*s))+Math.sin(k*s)-k*s);rotation=H/P*(Math.tan(k*L)*Math.sin(k*s)+Math.cos(k*s)-1)}return {u,rotation,critical}}
module.exports={beamColumn};
