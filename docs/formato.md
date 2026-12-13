# Contrato de entrada — nexo-structural 0.2–0.8 (lectura compatible con 0.1)

Extensión 0.8: `placement` opcional por barra con `{version:"0.1",point,angle,offsetI:[d2,d3],offsetJ:[d2,d3],source}`. Nueve puntos de enrase: top_left/top/top_right, left/center/right y bottom_left/bottom/bottom_right; angle en grados entre −360 y 360; offsets locales 2/3 finitos en m, magnitud máxima 10 m; fuente no vacía. El eje local 2 corresponde al peralte y el 3 al ancho, referidos a la línea I–J antes de desplazar los extremos. Se requiere loadSetup 0.2. Formatos anteriores rechazan el campo. El puente transfiere el subconjunto lineal de enrase vertical comprobado. Un dato fuera de ese alcance bloquea el envío. [Alcance ETABS](validacion-insercion-etabs.md). Centrar elimina la asignación, sin rebajar versión.

La cantidad de direcciones de una losa deriva de su tipo. `solid_two_way` y `waffle` se representan en X/Y. En la maciza bidireccional, `spanAxis` orienta los ejes locales de los resultados ShellThin. En el deck define el sentido de vano. La edición por paño duplica su sección solo si cambia la definición. [Validación de losas macizas](validacion-maciza-nexo.md).

Aplicación 0.14.0: las importaciones de ETABS son borradores 0.6/0.7 con project.purpose="imported_draft" y analysis.etabsImport:{version:"0.1",status:"review_required",snapshotHash,sourceFile,processId,originalSelfWeightMultipliers,issues}. Prefijos N/F/S/M/A/L/D/P/C/B conservan nombres por entidad sin colisiones. No se importan resultados; resultsValid=false. Se conservan pendientes y se bloquea transferencia/cálculo aunque cambie el propósito. El hash identifica la captura normalizada, no el archivo EDB. Conversión y límites.

Extensión 0.7: floorSystem:{version:"0.1",sections,panels,diaphragms,source}. Secciones:{id,name,type,material,deckMaterial cuando corresponda,parameters,source}. Parámetros propios de seis familias definidos en slabs.js; un tipo sin cálculo puede guardarse, pero no transferirse. Paños:{id,nodes:[SW,SE,NE,NW],section,spanAxis:X|Y,diaphragm,loads:[{pattern,value,source}],source}; rectángulos horizontales con cuatro vigas de borde, sin solapes. value es presión en Z global (kN/m²; negativa hacia abajo). Diafragmas:{id,z,rigid,source}. Se requiere loadSetup 0.2; el primer adaptador exige peso propio automático y casos lineales. El espesor topping del deck es hormigón sobre cresta y deckWeight es kN/m² de chapa. Contrato, hipótesis y límites.

Extensión 0.6 / loadSetup 0.2: elementos con modifiers opcional, objeto exacto {area,shear2,shear3,torsion,i2,i3,source}. Los seis factores son números finitos en (0,1], source es texto no vacío; no hay masa/peso modificables. Requiere proyecto 0.6; ausente equivale a factores uno. El editor eleva la versión al aplicarlos y no la rebaja al retirarlos. El plan estático de aplicación 0.10.0 es 0.6. Ver entrega-0.10.0.md.

Extensión 0.5 / loadSetup 0.2: caso p_delta_static con terms, referenceCase lineal de iguales cargas, source y solution:{maxSteps,maxIterations,tolerance}. driftChecks opcional: [{id,bottom,top,direction:X|Y,limit:número|null,source}]; nodos de misma vertical y altura positiva. No se superponen casos P-Delta. Proyectos 0.5/0.6 requieren configuración 0.2 y viceversa. Las liberaciones de 0.4 se conservan. La aplicación 0.9.0 amplió P-Delta a cargas uniformes globales y peso propio; ver entrega-0.9.0.md y el alcance histórico de entrega-0.8.0.md.

Extensión 0.4: conserva todos los campos 0.3 y exige loadSetup. Una barra puede incluir releases: {i:{m2:boolean,m3:boolean},j:{m2:boolean,m3:boolean}}. Ausente equivale a continuidad; true libera el momento local de ese extremo. No se admiten otras claves ni resortes. El archivo debe declarar 0.4 para evitar omisiones por lectores anteriores. No cambia dimensiones ni unidades.

## Actualización 0.4.0 de aplicación: proyectos con cargas en formato 0.3

Al aplicar la primera configuración de cargas, el proyecto pasa a formato **0.3** y requiere `loadSetup.version: "0.1"`. Las versiones anteriores de Nexo rechazan ese número de formato, evitando que ignoren las cargas y exporten solo geometría. Los proyectos geométricos sin configuración siguen en 0.2 y se siguen admitiendo archivos 0.1.

Contrato detallado de patrones, asignaciones, casos, combinaciones, espectros y masas en `entrega-0.4.0.md`. La extensión no se convierte silenciosamente a las listas heredadas de nivel raíz. Las restricciones semánticas se ejecutan en `loading.js`; el esquema formal declara sus campos principales.

## Ampliación 0.2

Contrato formal en `schema.json`. `contract.js` valida su estructura y `assertModel` añade referencias, IDs, geometría y coherencia. El validador implementa el subconjunto de JSON Schema que usa el contrato; no es un validador genérico de toda la especificación.

- `levels[]`: `id`, `name`, `z` en m; cotas únicas.
- `grids[]`: `id`, `name`, `axis` (`x`/`y`), `position` en m; posiciones únicas por dirección.
- `metadata`: `revision` entera no negativa, `createdAt`, `updatedAt` en ISO 8601 y `resultsValid`. Cada edición/deshacer/rehacer incrementa revisión e invalida resultados; la cámara no lo hace.
- `provenance` opcional en proyecto y registros: `author`, `reference`, `assumptions` (textos), `status` (`pending`, `provided`, `assumed`, `reviewed`). `reviewed` exige autor y es una declaración del usuario, no una aprobación automática de ingeniería.

La migración 0.1 → 0.2 infiere guías de coordenadas únicas, inicia revisión 0 y declara origen pendiente de revisar. Preserva campos desconocidos y cargas/combinaciones, sin interpretarlos. No modifica el original ni ofrece conversión inversa automática. Los formularios actuales permiten registrar procedencia y supuestos, reemplazando la ampliación futura mencionada en el contrato inicial.

## Contrato base heredado de 0.1

Los campos base siguientes permanecen; para archivos nuevos `version` vale `0.2` y se añaden los campos anteriores.

`.estruct` es JSON UTF-8, sin compresión. Es una extensión del proyecto, no un formato nativo de ETABS. La aplicación acepta también `.json`. No importará automáticamente planos PDF, DWG, IFC o archivos EDB; su interpretación requerirá un proceso previo.

## Campos principales

| Campo | Contenido |
| --- | --- |
| `format` / `version` | `nexo-structural` / `0.1` |
| `project` | Nombre, país, unidades, norma, ubicación y propósito |
| `materials[]` | `id`, `name`, `type` (`steel` o `concrete`), módulo `E`; resistencia `fy` o `fc`, en MPa |
| `sections[]` | `id`, `name`, `material` por ID, `shape` (`I`, `RHS`, `RECT`), `depth` y `width`, en metros |
| `nodes[]` | `id`, `x`, `y`, `z` en metros y `support` |
| `elements[]` | `id`, `type` (`column`, `beam`, `brace`), `start`, `end`, `section`, mediante IDs |
| `loadPatterns[]`, `loads[]`, `combinations[]` | Listas reservadas. No hay contrato ejecutable de cargas en esta versión; cualquier contenido importado se conserva sin verificar |
| `analysis` | `requested[]`, `massSource`, `diaphragms[]`, `designSystem`; definición preliminar, no ejecutable |
| `review` | Estado y pendientes declarados por el autor; las alertas de pantalla se regeneran independientemente |

Unidades admitidas: `{"length":"m","force":"kN","stress":"MPa"}`. No se convierten unidades automáticamente. Los valores nulos indican datos pendientes; las listas vacías indican que no se han definido asignaciones.

Sección `I`: requiere `webThickness` y `flangeThickness` positivos, con alma menor que el ancho y dos alas menores que el peralte. Sección `RHS`: requiere `thickness` positivo y menor que la mitad de cada dimensión. `RECT`: sección maciza rectangular. Estas comprobaciones son geométricas básicas; no comprueban esbeltez, fabricación ni capacidad.

Apoyos: `fixed` (idealización de empotramiento), `pinned` (articulación) o `free` (sin restricción). No se admiten aún restricciones por grado de libertad, resortes ni suelo. La aplicación los representa pero no los envía a un cálculo.

## Trazabilidad y seguridad de la interpretación

`project.purpose: "demonstration"` identifica el ejemplo. `materials[].source: "illustrative"` señala propiedades supuestas. Antes de usar proyectos reales se ampliará el contrato para registrar origen, documento, autor, estado de revisión y supuestos en cada dato relevante. Ninguna geometría importada implica que se hayan definido diafragmas, mallas, cargas, liberaciones, uniones o condiciones de diseño.

El importador rechaza IDs repetidos dentro de cada lista identificada, referencias inexistentes, coordenadas no finitas, longitudes nulas, materiales o dimensiones inválidos y unidades incompatibles. La revisión adicional advierte nodos coincidentes exactos, nodos aislados, elementos repetidos por sus extremos, grupos desconectados y grupos sin apoyo declarado. No detecta todas las intersecciones, solapes parciales ni proximidades; no prueba estabilidad cinemática.

## Normativa prevista

La familia normativa será NEC. La edición debe fijarse explícitamente por proyecto y contrastarse con los documentos aplicables antes de implementar reglas. Módulos previstos: cargas no sísmicas, sismo, acero, hormigón y geotecnia/cimentaciones. Las normas de referencia deben conservar su edición específica. Actualmente no se implementa ninguna comprobación normativa.
