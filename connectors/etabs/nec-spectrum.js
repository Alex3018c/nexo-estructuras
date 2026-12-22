(function(root){
'use strict';
// NEC-SE-DS 2015, §3.2.2, tablas 3–5. Columnas en orden de zona I a VI.
const soil={
 A:[[.9,.9,.9,.9,.9,.9],[.9,.9,.9,.9,.9,.9],[.75,.75,.75,.75,.75,.75]],
 B:[[1,1,1,1,1,1],[1,1,1,1,1,1],[.75,.75,.75,.75,.75,.75]],
 C:[[1.4,1.3,1.25,1.23,1.2,1.18],[1.36,1.28,1.19,1.15,1.11,1.06],[.85,.94,1.02,1.06,1.11,1.23]],
 D:[[1.6,1.4,1.3,1.25,1.2,1.12],[1.62,1.45,1.36,1.28,1.19,1.11],[1.02,1.06,1.11,1.19,1.28,1.4]],
 E:[[1.8,1.4,1.25,1.1,1,.85],[2.1,1.75,1.7,1.65,1.6,1.5],[1.5,1.6,1.7,1.8,1.9,2]]
};
const etaByRegion={coast:1.8,sierra:2.48,east:2.6};
const zByZone=[.15,.25,.3,.35,.4];

function prepareSpectrum(config){
 if(config.family==='international'){
  const {points,damping}=config;
  if(!Array.isArray(points)||points.length<2||points.length>1200||!Number.isFinite(damping)||damping<0||damping>=1||
    points.some((pair,i)=>!Array.isArray(pair)||pair.length!==2||!pair.every(Number.isFinite)||pair[0]<0||pair[1]<0||i>0&&pair[0]<=points[i-1][0])||!points.some(pair=>pair[1]>0)){
   throw Error('Ingresa períodos crecientes en segundos, aceleración como fracción de g y amortiguamiento válido.');
  }
  return {family:'international',damping,points};
 }
 const {zone,profile}=config;
 if(config.family!=='NEC' || !Number.isInteger(zone)||zone<1||zone>6||!Object.hasOwn(soil,profile)||!Object.hasOwn(etaByRegion,config.region))throw Error('Selecciona zona sísmica, región y suelo NEC A–E. El suelo F requiere un espectro de sitio.');
 const z=zone===6?config.z:zByZone[zone-1];
 if(zone===6&&(!Number.isFinite(z)||z<.5))throw Error('Para zona VI ingresa Z del sitio como fracción de g (≥ 0,50).');
 const [fa,fd,fs]=soil[profile].map(row=>row[zone-1]);
 const eta=etaByRegion[config.region],t0=.1*fs*fd/fa,tc=.55*fs*fd/fa,r=profile==='E'?1.5:1;
 const plateau=z*fa*eta;
 const points=[[0,z*fa],[t0,plateau],[tc,plateau]];
 for(let period=tc*1.02;period<100;period*=1.02)points.push([period,plateau*(tc/period)**r]);
 points.push([100,plateau*(tc/100)**r]);
 return {family:'NEC',edition:'NEC-SE-DS 2015',region:config.region,zone,profile,z,fa,fd,fs,eta,t0,tc,r,damping:.05,points};
}
// NEC-SE-DS 2015 §10.2. Selección de poblaciones, no capitales extrapoladas al cantón.
// Cada número identifica la columna de las tablas de sitio, desde I hasta VI.
const locations=[
 ["Azuay","sierra",{"Cuenca":2,"Chordeleg":2,"Gualaceo":2,"Sevilla de Oro":2,"El Pan":2}],
 ["Bolívar","sierra",{"Guaranda":4,"Las Naves":3,"Echeandía":3,"Chillanes":5}],
 ["Cañar","sierra",{"Cañar":3,"El Tambo":3,"La Troncal":5,"Déleg":2,"Azogues":2,"Biblián":2}],
 ["Carchi","sierra",{"Tulcán":5,"Bolívar":5}],
 ["Chimborazo","sierra",{"Pallatanga":5,"Guano":5,"Penipe":5,"Riobamba":5,"Chambo":5,"Guamote":5,"Chunchi":4}],
 ["Cotopaxi","sierra",{"La Maná":3,"Sigchos":3,"Latacunga":5,"Pujilí":5}],
 ["El Oro","coast",{"Portovelo":3,"Chilla":3,"Piñas":3,"Huaquillas":5,"Santa Rosa":5,"Arenillas":5,"Machala":5,"Balsas":4,"Marcabelí":4,"Pasaje":4,"El Guabo":5}],
 ["Esmeraldas","sierra",{"Atacames":6,"Esmeraldas":6,"San Lorenzo":6,"Muisne":6}],
 ["Galápagos","sierra",{}],
 ["Guayas","coast",{"Samborondón":4,"Milagro":4,"Naranjito":4,"Palestina":5,"Balzar":5,"Santa Lucía":5,"Daule":5,"Colimes":5,"Pedro Carbo":5,"Isidro Ayora":5,"Balao":5,"Naranjal":5,"El Triunfo":5,"Guayaquil":5}],
 ["Imbabura","sierra",{"Pimampiro":5,"Cotacachi":5,"Ibarra":5}],
 ["Loja","sierra",{"Chaguarpamba":3,"Macará":4,"Celica":4,"Sozoranga":4,"Quilanga":2,"Loja":2}],
 ["Los Ríos","coast",{"Baba":4,"Quevedo":4,"Vinces":4,"Palenque":4,"Valencia":3,"Montalvo":3,"Quinsaloma":3,"Mocache":3,"Puebloviejo":3,"Babahoyo":3,"Ventanas":3}],
 ["Manabí","coast",{"Flavio Alfaro":6,"Rocafuerte":6,"San Vicente":6,"Jaramijó":6,"Chone":6,"Portoviejo":6,"Jipijapa":6,"Paján":6,"Puerto López":6,"Montecristi":6,"Pedernales":6,"Junín":6,"Tosagua":6,"Jama":6,"Manta":6,"El Carmen":5,"Olmedo":5,"Pichincha":5}],
 ["Morona Santiago","east",{"Pablo Sexto":3,"Macas":3}],
 ["Napo","east",{"El Chaco":5,"Archidona":4,"Tena":4}],
 ["Orellana","east",{"El Coca":2,"Taracoa":1}],
 ["Pastaza","east",{"Puyo":3,"Mera":4}],
 ["Pichincha","sierra",{"Cayambe":5,"Sangolquí":5,"Puerto Quito":5,"Quito":5}],
 ["Santa Elena","coast",{"Santa Elena":6,"Salinas":6}],
 ["Santo Domingo de los Tsáchilas","coast",{"Santo Domingo":5}],
 ["Sucumbíos","east",{"Shushufindi":1,"Nueva Loja":1}],
 ["Tungurahua","sierra",{"Ambato":5,"Patate":5,"Tisaleo":5,"Cevallos":5,"Quero":5,"Mocha":5}],
 ["Zamora Chinchipe","east",{"Zamora":2}]
];
const importance={ordinary:1,special:1.3,essential:1.5};
function siteParameters(site){
 const s=site?.seismic;
 const province=locations.find(row=>row[0]===s?.province);
 if(!province||typeof site.city!=='string'||!site.city.trim())throw Error('Selecciona provincia y población.');
 const [name,region,cities]=province;
 if(s.edition!=='NEC-SE-DS 2015'||!['table','manual'].includes(s.method))throw Error('Indica la fuente de zonificación NEC.');
 if(s.method==='table'&&(!Object.hasOwn(cities,site.city)||cities[site.city]!==s.zone))
  throw Error('La zona no coincide con la población. Revisa Parámetros sísmicos.');
 if(!Number.isInteger(s.zone)||s.zone<1||s.zone>6)throw Error('Selecciona una zona sísmica de I a VI.');
 const z=s.zone===6?s.z:zByZone[s.zone-1];
 if(!Number.isFinite(z)||z!==s.z||s.zone===6&&(z<.5||s.method==='table'&&z!==.5))
  throw Error('Z no corresponde a la zona. Para VI usa el valor del sitio ≥ 0,50 g.');
 if(typeof s.category!=='string'||!Object.hasOwn(importance,s.category))throw Error('Indica la categoría de importancia según la tabla 6.');
 if(typeof s.reference!=='string'||!s.reference.trim())throw Error('Documenta el suelo y, si corresponde, la zonificación manual.');
 if(s.structure!==undefined){
  const {system,r,phiP,phiE,regularity}=s.structure||{};
  if(typeof system!=='string'||!system.trim()||!['regular','irregular'].includes(regularity)||!Number.isFinite(r)||r<1||
    ![phiP,phiE].every(v=>Number.isFinite(v)&&v>0&&v<=1)||regularity==='regular'&&(phiP!==1||phiE!==1))
   throw Error('Revisa el sistema, R y las irregularidades. Una estructura regular requiere ΦP y ΦE iguales a 1.');
 }
 if(s.analysis!==undefined){
  const bars=s.analysis?.floorMechanics;
  if(bars!==undefined&&(!s.analysis.autoRegularity||s.analysis.floorChecks||!Array.isArray(bars)||!bars.length||
    bars.some(b=>typeof b?.section!=='string'||!b.section.trim()||
    ![b.bar,b.tie,b.spacing,b.cover,b.fy].every(x=>Number.isFinite(x)&&x>0)||b.fy>420)||
    new Set(bars.map(b=>b.section)).size!==bars.length))
   throw Error('Revisa las secciones y el armado para el ensayo automático de piso, sin datos manuales simultáneos.');
  const checks=s.analysis?.floorChecks;
  if(checks!==undefined&&(!s.analysis?.autoRegularity||!Array.isArray(checks)||
    checks.some(row=>typeof row?.id!=='string'||!row.id.trim()||!Array.isArray(row.values)||row.values.length!==3||
     row.values.some(x=>x!==null&&(!Number.isFinite(x)||x<=0)))||new Set(checks.map(r=>r.id)).size!==checks.length))
   throw Error('Datos de rigidez o resistencia de piso inválidos o repetidos.');
  const systems=s.analysis?.periodSystems;
  if(s.analysis?.autoRegularity!==undefined&&(!s.analysis.driftMaterial||!['roof','floor'].includes(s.analysis.autoRegularity)))
   throw Error('La clasificación automática requiere activar la revisión por piso y declarar el último nivel.');
  if(s.analysis?.driftMaterial!==undefined&&(!systems||!['frame','masonry'].includes(s.analysis.driftMaterial)))
   throw Error('Define ambos sistemas del método 1 y el material para revisar las derivas.');
  if(systems!==undefined&&(!Array.isArray(systems)||systems.length!==2||
   !systems.every(k=>['steelFrame','steelBraced','rcFrame','walls'].includes(k))))
   throw Error('Selecciona el sistema del método 1 NEC en ambas direcciones o deja ambas sin ajuste.');
  if(!s.structure||!['general','storage'].includes(s.analysis?.occupancy)||!Number.isInteger(s.analysis.modes)||s.analysis.modes<1||s.analysis.modes>200)
   throw Error('Indica sistema, uso para masa y entre 1 y 200 modos.');
  if(site.soilProfile==='F')throw Error('El suelo F requiere estudio de sitio sin generación automática.');
 }
 const profile=site.soilProfile;
 if(typeof profile!=='string'||!['A','B','C','D','E','F'].includes(profile))throw Error('Selecciona el perfil de suelo del estudio.');
 const a=s.analysis;
 for(const x of [s.manualImportance,a?.timeX,a?.timeY,a?.driftPct])
  if(x!==undefined&&(!Number.isFinite(x)||x<=0))throw Error('El parámetro manual debe ser positivo.');
 if((a?.timeX!==undefined||a?.timeY!==undefined)&&!a.periodSystems)throw Error('Indica ambos sistemas para ensayar períodos.');
 if(a?.driftPct!==undefined&&(!a.driftMaterial||a.driftPct>100))throw Error('Activa la revisión por piso y revisa la deriva manual.');
 if(a?.livePercent!==undefined&&(!Number.isFinite(a.livePercent)||a.livePercent<0||a.livePercent>100))throw Error('Porcentaje de carga viva inválido.');
 const params={province:name,region,zone:s.zone,z,profile,importance:s.manualImportance??importance[s.category],eta:etaByRegion[region]};
 if(profile==='F')return {...params,requiresStudy:true};
 const spectrum={family:'NEC',region,zone:s.zone,z,profile};
 const {fa,fd,fs,t0,tc,r}=prepareSpectrum(spectrum);
 const tl=Math.min(2.4*fd,['D','E'].includes(profile)?4:Infinity);
 return {...params,fa,fd,fs,t0,tc,tl,r,spectrum,requiresStudy:false};
}
function checkSite(project,curve=project.dynamicSetup?.spectrum,design=project.dynamicSetup?.necDesign){
 const site=project.site;
 if(!site?.seismic)return;
 const p=siteParameters(site);
 if(project.country!=='EC'||project.code?.family!=='NEC')throw Error('La configuración sísmica requiere Ecuador y NEC.');
 if(curve?.family==='NEC'){
  if(!p.spectrum)throw Error('El suelo F requiere un estudio de sitio. No se admite una curva NEC tabulada.');
  if(curve.region!==p.region||curve.zone!==p.zone||curve.profile!==p.profile||curve.zone===6&&curve.z!==p.z)
   throw Error('El espectro difiere de Parámetros sísmicos del proyecto.');
  const st=site.seismic.structure;
  if(st&&design&&['r','phiP','phiE','regularity'].some(k=>st[k]!==design[k]))throw Error('El diseño dinámico difiere del sistema sísmico del proyecto.');
 }
 return p;
}
function assignSite(project,site){
 const p=siteParameters(site),setup=project.dynamicSetup;
 if(setup?.spectrum.family==='NEC'&&!p.spectrum)throw Error('Sustituye el espectro NEC guardado por una curva de sitio antes de asignar suelo F.');
 project.site=site;
 if(setup?.spectrum.family==='NEC'){
  setup.spectrum=p.spectrum;
  if(setup.necDesign&&site.seismic.structure){
   const {r,phiP,phiE,regularity}=site.seismic.structure;
   Object.assign(setup.necDesign,{r,phiP,phiE,regularity});
  }
 }
 return p;
}
const api={prepareSpectrum,siteParameters,checkSite,assignSite,locations,zoneValues:[...zByZone,.5]};
if(typeof module!=='undefined')module.exports=api;else root.NexoSpectrum=api;
})(typeof window!=='undefined'?window:globalThis);
