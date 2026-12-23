/** Historial transaccional y recuperación. No depende del DOM ni del motor de cálculo. */
(function(root){
  'use strict';
  const M=typeof module!=='undefined'?require('./model'):root.NexoModel;
  const clone=value=>JSON.parse(JSON.stringify(value));
  const stamp=()=>new Date().toISOString();
  const coordinate=v=>Number.isFinite(v)&&Math.abs(v)<=1e6;

  /** Convierte 0.1 a 0.2 sin modificar el original ni eliminar campos desconocidos. */
  function migrate(input){
    M.assertModel(input);const m=clone(input);
    if(m.version==='0.1'){
      m.version='0.2';
      m.levels=[...new Set(m.nodes.map(n=>n.z))].sort((a,b)=>a-b).map((z,i)=>({id:`L${i}`,name:i===0?'Base':`Nivel ${i}`,z}));
      m.grids=['x','y'].flatMap(axis=>[...new Set(m.nodes.map(n=>n[axis]))].sort((a,b)=>a-b).map((position,i)=>({id:`${axis.toUpperCase()}${i+1}`,name:`${axis.toUpperCase()}${i+1}`,axis,position})));
      m.metadata={revision:0,createdAt:stamp(),updatedAt:stamp(),migratedFrom:'0.1',resultsValid:false};
      m.project.provenance=m.project.provenance||{author:'',reference:'Importado de formato 0.1',assumptions:'Origen de los datos pendiente de revisar',status:'pending'};
    }
    return M.assertModel(m);
  }

  /** Una modificación se aplica a una copia; si falla la validación, nada cambia. */
  // Las opciones de revisión viajan con el archivo, fuera de las entradas de ETABS.
  function unpack(input){
    const m=migrate(input),inputs=m.reviewInputs??{};
    if(typeof inputs!=='object'||Array.isArray(inputs)||Object.values(inputs).some(group=>
      !group||typeof group!=='object'||Array.isArray(group)||Object.values(group).some(v=>!['string','boolean'].includes(typeof v))))
      throw Error('Parámetros de revisión inválidos.');
    delete m.reviewInputs;
    return {m,inputs};
  }
  class Session{
    constructor(input){const {m,inputs}=unpack(input);this.inputs=inputs;this.savedInputs=JSON.stringify(inputs);this.current=m;this.past=[];this.future=[];this.counter=this.current.metadata.revision;this.saved=JSON.stringify(this.current);this.generation=0;}
    fileModel(){return Object.keys(this.inputs).length?{...this.current,reviewInputs:clone(this.inputs)}:this.current}
    get dirty(){return JSON.stringify(this.current)!==this.saved||JSON.stringify(this.inputs)!==this.savedInputs}
    reset(input,{unsaved=false}={}){const {m,inputs}=unpack(input);this.inputs=inputs;this.savedInputs=JSON.stringify(inputs);this.current=m;this.past=[];this.future=[];this.counter=m.metadata.revision;this.saved=unsaved?'':JSON.stringify(m);this.generation++;return m}
    markSaved(){this.savedInputs=JSON.stringify(this.inputs);this.saved=JSON.stringify(this.current)}
    revise(m){this.counter++;m.metadata={...m.metadata,revision:this.counter,updatedAt:stamp(),resultsValid:false};m.review={...m.review,status:'draft'};return M.assertModel(m)}
    change(label,fn){const next=clone(this.current);fn(next);M.assertModel(next);if(JSON.stringify(next)===JSON.stringify(this.current))return false;const revised=this.revise(next);this.past.push({label,model:clone(this.current)});if(this.past.length>60)this.past.shift();this.future=[];this.current=revised;return true}
    undo(){if(!this.past.length)return false;const entry=this.past.pop();this.future.push({label:entry.label,model:clone(this.current)});this.current=this.revise(entry.model);return true}
    redo(){if(!this.future.length)return false;const entry=this.future.pop();this.past.push({label:entry.label,model:clone(this.current)});this.current=this.revise(entry.model);return true}
  }

  /** Bloquea borrados con referencias; no elimina elementos relacionados en cascada. */
  function remove(m,kind,id){
    if(m.loads.length&&['nodes','elements','sections','materials'].includes(kind))throw new Error('El modelo contiene cargas cuyo contrato aún no se verifica. No se permite eliminar registros que podrían estar referenciados.');
    const rules={nodes:()=>m.elements.some(e=>e.start===id||e.end===id)||m.floorSystem?.panels.some(p=>p.nodes.includes(id)),sections:()=>m.elements.some(e=>e.section===id),materials:()=>m.sections.some(s=>s.material===id)||m.floorSystem?.sections.some(s=>s.material===id)};
    if(rules[kind]?.())throw new Error('No se puede eliminar: otros datos utilizan este identificador.');
    if(!['nodes','elements','materials','sections','levels','grids'].includes(kind))throw new Error('Tipo no editable.');
    const i=m[kind].findIndex(v=>v.id===id);if(i<0)throw new Error('Registro inexistente.');m[kind].splice(i,1);
  }

  /** Actualizar un nivel/eje mueve todos los nodos en la coordenada original (tolerancia 1e-8 m). */
  function upsert(m,kind,value,oldId=null){
    if(!['nodes','elements','materials','sections','levels','grids'].includes(kind))throw new Error('Tipo no editable.');
    if(oldId!==null&&value.id!==oldId)throw new Error('Los identificadores existentes son estables.');
    const list=m[kind],i=oldId===null?-1:list.findIndex(v=>v.id===oldId);
    if(oldId!==null&&i<0)throw new Error('Registro inexistente.');
    if(oldId===null&&list.some(v=>v.id===value.id))throw new Error('El identificador ya existe.');
    if(i>=0){const old=list[i];if(kind==='levels'&&old.z!==value.z){if(!coordinate(value.z))throw new Error('Cota inválida.');for(const n of m.nodes)if(Math.abs(n.z-old.z)<1e-8){n.z=value.z;if(value.provenance)n.provenance=clone(value.provenance)}}
      if(kind==='grids'&&(old.axis!==value.axis||old.position!==value.position)){if(old.axis!==value.axis)throw new Error('Para cambiar la dirección crea otro eje.');if(!coordinate(value.position))throw new Error('Posición inválida.');for(const n of m.nodes)if(Math.abs(n[old.axis]-old.position)<1e-8){n[old.axis]=value.position;if(value.provenance)n.provenance=clone(value.provenance)}}
      list[i]=clone(value);
    }else list.push(clone(value));
  }
  const APP_VERSION='0.29.0';
  function projectFilename(model,suffix='.estruct'){
    const clean=model.project.name.replace(/[<>:"/\\|?*\x00-\x1f]/g,' ').replace(/\s+/g,' ').trim();
    let name=Array.from(clean).slice(0,84).join('').replace(/[ .]+$/,'')||'Proyecto';
    if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9]) *(?:\.|$)/i.test(name))name='_'+name;
    return name+'-r'+model.metadata.revision+suffix;
  }
  const RECOVERY_KEY='nexo.recovery.v1';
  /** La recuperación contiene el archivo de proyecto con sus parámetros, sin cámara ni historial. Errores visibles al llamador. */
  function persist(storage,model,dirty){M.assertModel(model);storage.setItem(RECOVERY_KEY,JSON.stringify({application:APP_VERSION,savedAt:stamp(),dirty,model}))}
  function recover(storage){const raw=storage.getItem(RECOVERY_KEY);if(raw===null)return null;const item=JSON.parse(raw);if(!item||typeof item.dirty!=='boolean'||typeof item.savedAt!=='string')throw new Error('La copia local no tiene un formato válido.');return {...item,model:migrate(item.model)}}
  const api={Session,migrate,remove,upsert,projectFilename,persist,recover,RECOVERY_KEY,clone};if(typeof module!=='undefined')module.exports=api;else root.NexoSession=api;
})(typeof window!=='undefined'?window:globalThis);
