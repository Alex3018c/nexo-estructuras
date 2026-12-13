/** Valida el subconjunto de JSON Schema usado por Nexo; referencias cruzadas en model.js. */
(function(root){
  'use strict';
  const schema=typeof module!=='undefined'?require('./schema.json'):root.NexoSchema;
  const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const type=(v,t)=>t==='null'?v===null:t==='array'?Array.isArray(v):t==='object'?v!==null&&typeof v==='object'&&!Array.isArray(v):t==='integer'?Number.isSafeInteger(v):t==='number'?typeof v==='number'&&Number.isFinite(v):typeof v===t;
  function check(v,r,p){
    if(r===false)throw new Error(p+': campo no permitido para esta versión.');if(r===true)return;
    if(r.$ref){let target=schema;for(const k of r.$ref.slice(2).split('/'))target=target[k];return check(v,target,p)}
    if(r.type&&!(Array.isArray(r.type)?r.type:[r.type]).some(t=>type(v,t)))throw new Error(p+': tipo de dato inválido.');
    if(Object.hasOwn(r,'const')&&!eq(v,r.const)||r.enum&&!r.enum.some(x=>eq(x,v)))throw new Error(p+': valor incompatible.');
    if(typeof v==='string'){
      if(r.minLength&&v.length<r.minLength||r.pattern&&!new RegExp(r.pattern).test(v))throw new Error(p+': texto vacío o inválido.');
      if(r.format==='date-time'&&(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(v)||!Number.isFinite(Date.parse(v))))throw new Error(p+': fecha inválida.');
    }
    if(typeof v==='number'&&(r.minimum!==undefined&&v<r.minimum||r.maximum!==undefined&&v>r.maximum||r.exclusiveMinimum!==undefined&&v<=r.exclusiveMinimum))throw new Error(p+': número fuera de rango.');
    if(Array.isArray(v)){if(r.minItems!==undefined&&v.length<r.minItems||r.maxItems!==undefined&&v.length>r.maxItems)throw new Error(p+': cantidad inválida.');if(r.items)v.forEach((x,i)=>check(x,r.items,p+'['+i+']'))}
    if(type(v,'object')){if(r.additionalProperties===false)for(const k of Object.keys(v))if(!Object.hasOwn(r.properties||{},k))throw new Error(p+'.'+k+': campo adicional no permitido.');for(const k of r.required||[])if(!Object.hasOwn(v,k))throw new Error(p+': falta '+k+'.');for(const [k,s] of Object.entries(r.properties||{}))if(Object.hasOwn(v,k))check(v[k],s,p+'.'+k)}
    for(const s of r.allOf||[])check(v,s,p);
    if(r.if){let match=true;try{check(v,r.if,p)}catch{match=false}if(match&&r.then)check(v,r.then,p);if(!match&&r.else)check(v,r.else,p)}
  }
  const api={validate(model){check(model,schema,'modelo');return model}};if(typeof module!=='undefined')module.exports=api;else root.NexoContract=api;
})(typeof window!=='undefined'?window:globalThis);
