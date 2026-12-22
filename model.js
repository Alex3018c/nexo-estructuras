/**
 * Modelo portable nexo-structural 0.1–0.8. Longitud: m; fuerza: kN; tensión: MPa.
 * Sin dependencias de interfaz ni motor de cálculo. Contratos: docs/arquitectura.md.
 * Las validaciones son preliminares; no demuestran cumplimiento estructural.
 */
(function(root){
  'use strict';
  const types={column:'Columna',beam:'Viga',brace:'Arriostramiento'};
  /** Crea un modelo nuevo e ilustrativo; no es un dimensionamiento validado. */
  function demo(){
    const nodes=[],elements=[];let c=0,b=0,r=0;
    const id=(i,j,k)=>`N${k}${j}${i}`;
    for(let k=0;k<3;k++)for(let j=0;j<2;j++)for(let i=0;i<3;i++)nodes.push({id:id(i,j,k),x:i*5,y:j*5,z:k*3,support:k===0?'fixed':'free'});
    for(let k=0;k<2;k++)for(let j=0;j<2;j++)for(let i=0;i<3;i++)elements.push({id:`C${++c}`,type:'column',start:id(i,j,k),end:id(i,j,k+1),section:'COL-01'});
    for(let k=1;k<3;k++){
      for(let j=0;j<2;j++)for(let i=0;i<2;i++)elements.push({id:`V${++b}`,type:'beam',start:id(i,j,k),end:id(i+1,j,k),section:'VIG-01'});
      for(let i=0;i<3;i++)elements.push({id:`V${++b}`,type:'beam',start:id(i,0,k),end:id(i,1,k),section:'VIG-01'});
    }
    for(let k=0;k<2;k++)for(let j=0;j<2;j++)elements.push({id:`D${++r}`,type:'brace',start:id(0,j,k),end:id(1,j,k+1),section:'ARR-01'});
    return {format:'nexo-structural',version:'0.1',project:{name:'Edificio piloto · Acero',country:'EC',units:{length:'m',force:'kN',stress:'MPa'},purpose:'demonstration',code:{family:'NEC',edition:null},site:{city:null,soilProfile:null},notes:'Geometría ilustrativa. Secciones sin dimensionamiento validado. No utilizar como diseño constructivo.'},materials:[{id:'AC-01',name:'Acero de ejemplo',type:'steel',E:200000,fy:250,source:'illustrative'},{id:'HA-01',name:'Hormigón de ejemplo',type:'concrete',E:24000,fc:28,source:'illustrative'}],sections:[{id:'COL-01',name:'Columna I · ejemplo',material:'AC-01',shape:'I',depth:.3,width:.3,webThickness:.01,flangeThickness:.015},{id:'VIG-01',name:'Viga I · ejemplo',material:'AC-01',shape:'I',depth:.3,width:.15,webThickness:.008,flangeThickness:.012},{id:'ARR-01',name:'Tubo cuadrado · ejemplo',material:'AC-01',shape:'RHS',depth:.15,width:.15,thickness:.006},{id:'HA-C01',name:'Columna de hormigón · ejemplo',material:'HA-01',shape:'RECT',depth:.4,width:.4}],nodes,elements,loadPatterns:[],loads:[],combinations:[],analysis:{requested:['linear_static','modal','response_spectrum'],massSource:null,diaphragms:[],designSystem:null},review:{status:'draft',pending:['Confirmar norma y edición','Definir uso y ubicación','Definir cargas y combinaciones','Definir fuente de masas y parámetros sísmicos','Revisar apoyos, rigideces y sistema resistente']}};
  }
  /**
   * Valida geometría, unidades y referencias. Devuelve la misma instancia, sin mutarla.
   * @param {object} m Modelo deserializado; cargas y combinaciones no se evalúan.
   * @returns {object} El modelo recibido si cumple el contrato implementado.
   * @throws {Error} Ante datos incompatibles, antes de reemplazar el proyecto abierto.
   */
  const profileFields={
  "I": [
    "webThickness",
    "flangeThickness"
  ],
  "RHS": [
    "thickness"
  ],
  "RECT": [],
  "ROUND": [],
  "CHS": [
    "thickness"
  ],
  "U": [
    "webThickness",
    "flangeThickness"
  ],
  "L": [
    "webThickness",
    "flangeThickness"
  ],
  "C": [
    "thickness",
    "radius",
    "lip"
  ],
  "Z": [
    "thickness",
    "radius",
    "lip"
  ],
  "BUILT_I": [
    "webThickness",
    "flangeThickness",
    "bottomWidth",
    "bottomThickness"
  ]
};
  function checkProfile(s,mat,fail){
    const {depth:h,width:b,shape:k,thickness:t,webThickness:tw,flangeThickness:tf,radius:r,lip:l}=s;
    const invalid=()=>fail('Dimensiones o material incompatibles con '+k+' en '+s.id+'.');
    if(mat.type!=='steel'&&!(k==='ROUND'&&mat.type==='concrete'))invalid();
    const keys=profileFields[k];
    if(!keys.every(p=>Number.isFinite(s[p])&&s[p]>0))invalid();
    for(const p of new Set(Object.values(profileFields).flat()))if(s[p]!==undefined&&!keys.includes(p))invalid();
    if(['ROUND','CHS'].includes(k)&&(h!==b||k==='CHS'&&2*t>=h))invalid();
    if(['L','U'].includes(k)&&(tw>=b||tf*(k==='U'?2:1)>=h))invalid();
    if(k==='BUILT_I'&&(tw>=Math.min(b,s.bottomWidth)||tf+s.bottomThickness>=h||s.bottomWidth>20))invalid();
    if(['C','Z'].includes(k)&&(2*(r+t)>=Math.min(b,h)||l<=r+t||2*l>=h))invalid();
  }
  function assertModel(m){
    const fail=s=>{throw new Error(s)};
    if(!m||m.format!=='nexo-structural'||!['0.1','0.2','0.3','0.4','0.5','0.6','0.7','0.8'].includes(m.version))fail('Formato o versión no compatible. Se requiere nexo-structural 0.1 a 0.8.');
    if(!m.project||typeof m.project.name!=='string'||!m.project.name.trim())fail('El proyecto necesita un nombre.');
    if(m.project.site?.seismic!==undefined){
      if(!m.project.site.seismic)fail('Configuración sísmica inválida.');
      (typeof module!=='undefined'?require('./connectors/etabs/nec-spectrum'):root.NexoSpectrum).checkSite(m.project);
    }
    if(m.project.units?.length!=='m'||m.project.units?.force!=='kN'||m.project.units?.stress!=='MPa')fail('Esta versión admite únicamente m, kN y MPa.');
    for(const key of ['nodes','elements','sections','materials','loads','loadPatterns','combinations'])if(!Array.isArray(m[key]))fail(`Falta la lista ${key}.`);
    if(m.nodes.length<2||m.elements.length<1)fail('El modelo necesita al menos dos nodos y un elemento.');
    if(m.nodes.length>20000||m.elements.length>30000)fail('El modelo excede el límite del prototipo.');
    for(const key of ['nodes','elements','sections','materials','loadPatterns']){const seen=new Set();for(const v of m[key]){if(!v||typeof v.id!=='string'||!v.id.trim()||seen.has(v.id))fail(`Identificador ausente o repetido en ${key}.`);seen.add(v.id)}}
    const nodes=new Map(m.nodes.map(n=>[n.id,n])),sections=new Map(m.sections.map(s=>[s.id,s])),materials=new Map(m.materials.map(a=>[a.id,a]));
    const imported=m.project.purpose==='imported_draft'&&m.analysis?.etabsImport?.status==='review_required';
    for(const n of m.nodes){
      if(!['x','y','z'].every(k=>Number.isFinite(n[k])&&Math.abs(n[k])<=1e6))fail(`Coordenadas inválidas en ${n.id}.`);
      if(n.support==='custom'){
        if(!Array.isArray(n.restraints)||n.restraints.length!==6||!n.restraints.every(v=>typeof v==='boolean')||
           !Array.isArray(n.springs)||n.springs.length!==6||!n.springs.every((v,i)=>Number.isFinite(v)&&v>=0&&(!n.restraints[i]||v===0))||
           !n.restraints.some(Boolean)&&!n.springs.some(Boolean))fail(`Apoyo personalizado inválido en ${n.id}. Usa seis grados de libertad y asigna resortes solo a los libres.`);
      }else if(!['fixed','pinned','free'].includes(n.support)||n.restraints!==undefined||n.springs!==undefined)fail(`Apoyo inválido en ${n.id}.`);
    }
    for(const a of m.materials){
      if(!Number.isFinite(a.E)||a.E<=0)fail(`Material inválido: ${a.id}.`);
      if(a.type==='etabs_no_design'&&imported){if(![a.poisson,a.thermal,a.gamma,a.massDensity].every(Number.isFinite)||a.gamma<0||a.massDensity<0)fail(`Propiedades de material ETABS inválidas: ${a.id}.`);continue}
      if(!['steel','concrete'].includes(a.type))fail(`Material inválido: ${a.id}.`);
      if(a.poisson!==undefined&&(!Number.isFinite(a.poisson)||a.poisson<0||a.poisson>=.5))fail('Poisson debe estar entre 0 y 0,5 sin incluir 0,5 en '+a.id+'.');
      if(a.thermal!==undefined&&(!Number.isFinite(a.thermal)||a.thermal<0||a.thermal>0.001))fail('Dilatación fuera del intervalo admitido en '+a.id+' (1/°C).');
      if(a.fu!==undefined&&(a.type!=='steel'||!Number.isFinite(a.fu)||a.fu<a.fy))fail('Fu debe corresponder a acero y ser al menos Fy en '+a.id+'.');
      const strength=a.type==='steel'?a.fy:a.fc;if(!Number.isFinite(strength)||strength<=0)fail(`Resistencia inválida: ${a.id}.`);
    }
    for(const s of m.sections){if(!materials.has(s.material))fail(`Material inexistente en ${s.id}.`);if(["ROUND","CHS","U","L","C","Z","BUILT_I"].includes(s.shape))checkProfile(s,materials.get(s.material),fail);if(!Object.hasOwn(profileFields,s.shape)&&!['CONCRETE_T','ETABS_GENERAL','ETABS_SD'].includes(s.shape))fail(`Forma de sección no soportada: ${s.id}.`);
      const reference=['ETABS_GENERAL','ETABS_SD'].includes(s.shape);
      if(reference&&!imported)fail(`La sección ${s.id} requiere un borrador de ETABS.`);
      if(reference||s.etabsProperties!==undefined){
        const p=s.etabsProperties;
        if(!imported||!p||!['area','as2','as3','torsion','i22','i33','s22','s33','z22','z33','r22','r33'].every(k=>Number.isFinite(p[k])&&p[k]>=0)||p.area===0)fail(`Propiedades de sección ETABS inválidas: ${s.id}.`);
      }
      if(s.shape==='ETABS_SD'){
        const d=s.etabsDesigner;
        if(s.depth!==null||s.width!==null||!d||!Number.isInteger(d.designType)||!Array.isArray(d.shapes)||!d.shapes.length||!d.shapes.every(v=>typeof v?.name==='string'&&v.name&&Number.isInteger(v.type)))fail(`Inventario de Section Designer inválido: ${s.id}.`);
        continue;
      }
      if(![s.depth,s.width].every(v=>Number.isFinite(v)&&v>0&&v<=20))fail(`Dimensiones inválidas en ${s.id}.`);if(s.shape==='I'&&(![s.webThickness,s.flangeThickness].every(v=>Number.isFinite(v)&&v>0)||s.webThickness>=s.width||2*s.flangeThickness>=s.depth))fail(`Espesores inválidos en ${s.id}.`);if(s.shape==='RHS'&&(!Number.isFinite(s.thickness)||s.thickness<=0||2*s.thickness>=Math.min(s.depth,s.width)))fail(`Espesor inválido en ${s.id}.`);
      if(s.shape==='CONCRETE_T'){
        if(!imported||materials.get(s.material)?.type!=='concrete')fail(`La sección T ${s.id} requiere un borrador de ETABS y material de hormigón.`);
        if(![s.flangeThickness,s.webWidthAtFlange,s.webWidthAtTip].every(v=>Number.isFinite(v)&&v>0)||s.flangeThickness>=s.depth||Math.max(s.webWidthAtFlange,s.webWidthAtTip)>s.width||typeof s.mirrorAbout3!=='boolean')fail(`Dimensiones u orientación inválidas en ${s.id}.`);
      }
    }
    for(const e of m.elements){if(!types[e.type]||!nodes.has(e.start)||!nodes.has(e.end)||!sections.has(e.section))fail(`Referencias o tipo inválidos en ${e.id}.`);if(length(e,nodes)<1e-6)fail(`Elemento de longitud nula: ${e.id}.`)}
    if(m.basePlates!==undefined){
      const columns=new Set(m.elements.filter(e=>e.type==='column').map(e=>e.id));
      if(Array.isArray(m.basePlates)&&m.basePlates.some(p=>p?.baseSeries!==undefined&&
         !(p.family==='BP8R'||(p.family==='BP4R'&&p.baseSeries==='C'))))fail('Serie incompatible con la familia de placa.');
      if(Array.isArray(m.basePlates)&&m.basePlates.some(p=>p?.castInHead&&
         !(p.castInHead.diameter_mm>(['BP4R','BP8R'].includes(p.family)?31.75:19.05))))
        fail('La cabeza debe ser mayor que el diámetro del perno.');
      if(Array.isArray(m.basePlates)&&m.basePlates.some(p=>
         (p?.castInHead?.rodTolerance_mm===undefined)!==(p?.castInHead?.cageTolerance_mm===undefined)))
        fail('Define juntas las tolerancias radiales de perno y armado.');
      if(Array.isArray(m.basePlates)&&m.basePlates.some(p=>Array.isArray(p?.requiredBaseActions)&&
         new Set(p.requiredBaseActions.map(c=>String(c?.id).toUpperCase())).size!==p.requiredBaseActions.length))
        fail('Identificador repetido en acciones requeridas de la base.');
      if(m.version==='0.1'||!Array.isArray(m.basePlates)||!m.basePlates.length||
         new Set(m.basePlates.map(p=>p?.member)).size!==m.basePlates.length||
         m.basePlates.some(p=>!columns.has(p?.member)))fail('Las placas base requieren columnas existentes y una sola asignación por columna.');
    }
    for(const e of m.elements)if(e.releases!==undefined){
      if(!['0.4','0.5','0.6','0.7','0.8'].includes(m.version))fail('Las liberaciones requieren formato 0.4 para evitar pérdidas en aplicaciones anteriores.');
      const r=e.releases;if(!r||Array.isArray(r)||typeof r!=='object'||Object.keys(r).length!==2||!['i','j'].every(k=>Object.hasOwn(r,k)))fail('Liberaciones inválidas en '+e.id+'.');
      for(const end of ['i','j']){const v=r[end];if(!v||Array.isArray(v)||typeof v!=='object'||Object.keys(v).length!==2||!['m2','m3'].every(k=>typeof v[k]==='boolean'))fail('Solo se admiten liberaciones booleanas M2/M3 en '+e.id+'.');}
    }
    for(const e of m.elements)if(e.modifiers!==undefined){
      if(!['0.6','0.7','0.8'].includes(m.version))fail('Los modificadores requieren formato 0.6 para evitar omisiones.');
      const v=e.modifiers,keys=['area','shear2','shear3','torsion','i2','i3'];
      if(!v||Array.isArray(v)||typeof v!=='object'||Object.keys(v).length!==7||!keys.every(k=>Number.isFinite(v[k])&&v[k]>0&&v[k]<=1)||typeof v.source!=='string'||!v.source.trim())fail('Modificadores inválidos en '+e.id+': seis factores mayores que cero y hasta uno, con fuente obligatoria.');
    }
    for(const e of m.elements)if(e.placement!==undefined){if(m.version!=='0.8')fail('La disposición de barras requiere formato 0.8.');(typeof module!=='undefined'?require('./placement'):root.NexoPlacement).validate(e.placement);}
    if(!m.analysis||!Array.isArray(m.analysis.requested))fail('Falta la configuración de análisis.');
    if(['0.2','0.3','0.4','0.5','0.6','0.7','0.8'].includes(m.version)){
      if(!m.metadata||!Number.isSafeInteger(m.metadata.revision)||m.metadata.revision<0||typeof m.metadata.resultsValid!=='boolean'||!['createdAt','updatedAt'].every(k=>typeof m.metadata[k]==='string'&&Number.isFinite(Date.parse(m.metadata[k]))))fail('Metadatos de revisión inválidos.');
      for(const key of ['levels','grids']){
        if(!Array.isArray(m[key]))fail(`Falta la lista ${key}.`);
        const ids=new Set(),positions=new Set();for(const item of m[key]){
          if(!item||typeof item.id!=='string'||!item.id.trim()||ids.has(item.id)||typeof item.name!=='string'||!item.name.trim())fail(`Identificador o nombre inválido en ${key}.`);ids.add(item.id);
          const v=key==='levels'?item.z:item.position;
          if(!Number.isFinite(v)||Math.abs(v)>1e6||(key==='grids'&&!['x','y'].includes(item.axis)))fail(`Coordenada inválida en ${key}.`);
          const position=key==='levels'?String(v):`${item.axis}:${v}`;if(positions.has(position))fail(`Coordenada repetida en ${key}.`);positions.add(position);
        }
      }
      for(const item of [m.project,...m.nodes,...m.elements,...m.materials,...m.sections,...m.levels,...m.grids])if(item.provenance){const p=item.provenance;if(typeof p!=='object'||!['author','reference','assumptions'].every(k=>typeof p[k]==='string')||!['pending','provided','assumed','reviewed'].includes(p.status)||p.status==='reviewed'&&!p.author.trim())fail('Datos de procedencia inválidos.');}
      if(m.project.country!=='EC'||m.project.code?.family!=='NEC')fail('Esta versión del editor está configurada para Ecuador y NEC.');
      const contract=typeof module!=='undefined'?require('./contract'):root.NexoContract;
      contract.validate(m);
    }
    if(['0.3','0.4','0.5','0.6','0.7','0.8'].includes(m.version)&&!m.loadSetup)fail('El formato 0.3 a 0.8 requiere configuración de cargas.');
    if(m.loadSetup&&!['0.3','0.4','0.5','0.6','0.7','0.8'].includes(m.version))fail('La configuración de cargas requiere formato 0.3 a 0.8 para evitar pérdidas en versiones antiguas.');
    const modernLoads=['0.2','0.3','0.4','0.5'].includes(m.loadSetup?.version),modernModel=['0.5','0.6','0.7','0.8'].includes(m.version);
    if(modernLoads!==modernModel)fail('Las configuraciones de cargas 0.2 a 0.5 requieren un proyecto 0.5 a 0.8 y viceversa.');
    if(m.loadSetup){const loading=typeof module!=='undefined'?require('./loading'):root.NexoLoading;loading.validate(m.loadSetup,m);if(m.loads.length||m.loadPatterns.length||m.combinations.length)fail('No se pueden mezclar cargas heredadas sin contrato con la nueva configuración.');}
    if(m.floorSystem!==undefined){if(!['0.7','0.8'].includes(m.version))fail('Las losas requieren formato 0.7 o posterior.');const slabs=typeof module!=='undefined'?require('./slabs'):root.NexoSlabs;slabs.validate(m.floorSystem,m);}
    const native=m.analysis?.etabsImport;
    if(native?.frameAssignments!==undefined)(typeof module!=='undefined'?require('./placement'):root.NexoPlacement).validateNativeAssignments(native.frameAssignments,m.elements);
    if(native?.areas||native?.nullLines){
      const areaSections=new Set((native.areaSections||[]).map(v=>v.id));
      for(const area of native.areas||[])if(!areaSections.has(area.section)||!['Wall','Floor'].includes(area.orientation)||!Array.isArray(area.nodes)||new Set(area.nodes).size!==area.nodes.length||area.nodes.length<3||area.nodes.some(id=>!nodes.has(id)))fail('Área de referencia ETABS inválida.');
      for(const line of native.nullLines||[])if(!Array.isArray(line.nodes)||line.nodes.length!==2||line.nodes[0]===line.nodes[1]||line.nodes.some(id=>!nodes.has(id))||!Array.isArray(line.distributed)||!Array.isArray(line.points))fail('Línea auxiliar ETABS inválida.');
    }
    return m;
  }
  /** Distancia entre extremos en m. Requiere IDs existentes en el mapa de nodos. */
  function length(e,nodes){const a=nodes.get(e.start),b=nodes.get(e.end);return Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)}
  /**
   * Genera alertas de datos/conectividad sobre un modelo previamente validado.
   * No modifica entradas ni calcula resistencia, estabilidad o respuesta dinámica.
   * @returns {Array<{severity:string,title:string,message:string,element?:string}>}
   */
  function review(m){
    const alerts=[];const add=(severity,title,message,element)=>alerts.push({severity,title,message,element});
    if(m.elements.some(e=>e.placement))add('warning','Disposición de barras','Hay barras con enrase, giro o desplazamientos. La revisión previa de ETABS comprueba si las asignaciones se pueden transferir.');
    if(m.analysis.etabsImport)add('warning','Importación ETABS pendiente','Borrador importado. Masas, dinámica, mallado y otras asignaciones requieren revisión; el cálculo y reenvío a ETABS están bloqueados. Consulta el informe de importación.');
    if(Array.isArray(m.analysis.etabsImport?.issues))for(const issue of m.analysis.etabsImport.issues)add('warning','Importación · '+issue.entity,issue.message);
    if(!m.project.code?.edition)add('warning','Normativa pendiente','Selecciona y verifica la edición normativa del proyecto.');
    if(!m.project.site?.city||!m.project.site?.soilProfile)add('warning','Emplazamiento pendiente','Faltan ubicación y perfil de suelo.');
    if(!m.loadSetup&&!m.loads.length)add('warning','Sin cargas asignadas','Faltan acciones y distribución de cargas. El peso propio también debe configurarse explícitamente.');
    else if(!m.loadSetup) add('warning','Cargas sin verificar','Las cargas importadas se conservan, pero este prototipo todavía no valida su esquema, magnitudes ni asignación.');
    if(!m.loadSetup&&!m.combinations.length)add('warning','Sin combinaciones','Define combinaciones de análisis y diseño.');
    else if(!m.loadSetup) add('warning','Combinaciones sin verificar','Las combinaciones importadas requieren revisión; aún no se comprueba su contenido.');
    if(!m.loadSetup&&!m.analysis.massSource)add('warning','Fuente de masas pendiente','Define la masa que participará en el análisis dinámico.');
    if(!m.analysis.designSystem)add('warning','Sistema resistente pendiente','Define sistema, diafragmas, liberaciones y criterios de rigidez.');
    if(m.loadSetup){const loading=typeof module!=='undefined'?require('./loading'):root.NexoLoading;const r=loading.review(m.loadSetup,m);for(const message of [...r.pending,...r.warnings])add('warning','Preparación de cargas',message);}
    const attached=new Set(),pairs=new Map(),map=new Map(m.nodes.map(n=>[n.id,n]));
    const adjacency=new Map(m.nodes.map(n=>[n.id,[]]));
    for(const e of m.elements){attached.add(e.start);attached.add(e.end);adjacency.get(e.start).push(e.end);adjacency.get(e.end).push(e.start);const key=[e.start,e.end].sort().join('|');if(pairs.has(key))add('error','Elemento duplicado',`${e.id} comparte nodos con ${pairs.get(key)}.`,e.id);else pairs.set(key,e.id);const a=map.get(e.start),b=map.get(e.end);if(e.type==='column'&&Math.hypot(a.x-b.x,a.y-b.y)>1e-4)add('warning','Columna inclinada',`Revisa la clasificación de ${e.id}.`,e.id);if(e.type==='beam'&&Math.abs(a.z-b.z)>1e-4)add('warning','Viga inclinada',`Confirma la pendiente de ${e.id}.`,e.id)}
    const coords=new Map();for(const n of m.nodes){const key=[n.x,n.y,n.z].join('|');if(coords.has(key))add('error','Nodos coincidentes',`${n.id} y ${coords.get(key)} tienen las mismas coordenadas y no se fusionan automáticamente.`);else coords.set(key,n.id);if(!attached.has(n.id))add('warning','Nodo aislado',`${n.id} no está conectado a elementos.`)}
    const visited=new Set();let groups=0;for(const node of m.nodes){if(visited.has(node.id)||!attached.has(node.id))continue;groups++;const queue=[node.id];let supported=false;visited.add(node.id);while(queue.length){const id=queue.pop();if(map.get(id).support!=='free')supported=true;for(const next of adjacency.get(id))if(!visited.has(next)){visited.add(next);queue.push(next)}}if(!supported)add('error','Grupo sin apoyos',`El grupo conectado a ${node.id} no tiene apoyos declarados.`)}
    if(groups>1)add('warning','Grupos desconectados',`Se encontraron ${groups} grupos de elementos sin conexión entre sí.`);
    add('warning','Análisis y diseño pendientes','No hay resultados de cálculo. La conectividad y los apoyos declarados no demuestran estabilidad ni cumplimiento.');return alerts;
  }
  /**
   * Exporta ejes LINE en metros; no representa perfiles ni detalles constructivos.
   * @param {object} m Modelo compatible; se valida antes de exportar.
   * @param {'3d'|'plan'|'front'} view XYZ, proyección XY o proyección XZ.
   * @param {number|null} level Cota en m; ambos extremos deben pertenecer a ella.
   * @returns {string} Contenido DXF con finales de línea CRLF.
   */
  function dxf(m,view='3d',level=null){
    assertModel(m);const nodes=new Map(m.nodes.map(n=>[n.id,n]));const out=['0','SECTION','2','HEADER','9','$ACADVER','1','AC1015','9','$INSUNITS','70','6','0','ENDSEC','0','SECTION','2','ENTITIES'];
    for(const e of m.elements){const a=nodes.get(e.start),b=nodes.get(e.end);if(level!==null&&(Math.abs(a.z-level)>1e-5||Math.abs(b.z-level)>1e-5))continue;const p=n=>view==='front'?[n.x,n.z,0]:view==='plan'?[n.x,n.y,0]:[n.x,n.y,n.z];const axis=e.placement?(typeof module!=='undefined'?require('./placement'):root.NexoPlacement).centerline(m,e):{i:a,j:b};const x=p(axis.i),y=p(axis.j);out.push('0','LINE','8',e.type.toUpperCase(),'10',String(x[0]),'20',String(x[1]),'30',String(x[2]),'11',String(y[0]),'21',String(y[1]),'31',String(y[2]));}
    out.push('0','ENDSEC','0','EOF');return out.join('\r\n')+'\r\n';
  }
  const api={profileFields,types,demo,assertModel,review,length,dxf};if(typeof module!=='undefined')module.exports=api;else root.NexoModel=api;
})(typeof window!=='undefined'?window:globalThis);
