# Arquitectura y documentación del código

0.17.0: bar-properties.js prepara cambios de grupo sobre copia y conserva las definiciones compartidas; bar-edit-ui.js gestiona selección, biblioteca, croquis y revisión de alcance. geometry-tools.js separa creación y apoyo/liberación de la interfaz y resuelve la captura sobre un plano declarado; geometry-ui.js conecta formularios y selección de nodos del visor. slabs.edit prepara cambios aislados o explícitamente compartidos; el tipo determina una/dos direcciones. placement.js valida formato 0.1 y transforma puntos de enrase/giro/desplazamientos al eje dispuesto; el modelo requiere versión 0.8 y los dos compiladores ETABS lo rechazan antes de transferir. app.js distingue trazos lógicos/dispuestos y dibuja flechas de losa. Session.generation permite reconocer reemplazo de proyecto sin confundirlo con deshacer. Las mutaciones mantienen Session.change y la invalidación por revisión/hash. Entrega.

0.16.0: workspace-ui.js organiza paneles adaptables; styles.css redefine navegación, lienzo e inspector. viewer-results.js genera comparaciones verticales/horizontales, perfiles mm/mrad y mapas escalares sin alterar resultados. beam-curvature.js integra campos locales M/EI y V/GAs con rigideces verificadas, comprueba equilibrio por intervalo, giros continuos y extensión axial; rechaza P-Delta, offsets y datos incompatibles. element-ui.js conserva los controles de correspondencia, almacena curvas por caso y usa sus muestras tanto en el detalle como en el mapa, escala y encuadre globales. app.js registra también los segmentos curvos para selección. La API agrega mechanics 0.1 del mismo trabajo aprobado (propiedades nativas, materiales del plan, modificadores y configuración); los informes heredados sin propiedades conservan representación nodal. Sin cambio de archivos de proyecto ni del motor nativo. Fórmulas, tolerancias y límites.

0.15.0: viewer-results.js contiene selección en CSS px y lectura de vectores/estaciones, formato y SVG sin motor de cálculo. element-ui.js conserva instantánea/hash y descarta respuestas tardías, gestiona detalle/casos/menú y superposición nodal. app.js registra barras y polígonos visibles y conserva el DOM de la lista en el primer clic. GET /api/etabs/results selecciona trabajo por hash exacto y comprueba integridad del EDB. Sin cambios de formato ni aprobación de resultados externos. Entrega.

0.14.0: import-read.ps1 lee una sesión exacta y restaura presentación en finally, sin guardar/desbloquear/analizar. service.js reserva acceso, repite lectura y exige equivalencia profunda de capturas, fija huella y comprueba descargas/recuperación. import-model.js convierte únicamente entradas representables a borrador con procedencia y pendientes; ambos planes rechazan analysis.etabsImport. etabs-import-ui.js separa captura, vista previa e incorporación transaccional deshacible; un cambio posterior de Nexo invalida la sustitución preparada. Entrega.

0.13.0: slabs.js separa catálogo, validación de datos y compilación del tipo filled_deck. floorSystem solo se admite desde proyecto 0.7; static-plan agrega presión/peso y momentos de paños sin duplicar barras. floors.ps1 usa SetDeck_1/GetDeck_1, lee materiales, parámetros, ejes, diafragmas, cargas y modificadores antes y tras reabrir. floor-points.ps1 y floor-review.js admiten únicamente centros de diafragma comprobados. service.js prepara/revalida una sesión única y exige respaldo si la revisión lo requiere; preserva respaldo.json ante interrupciones. slabs-ui.js y el visor presentan la biblioteca y los paños. La referencia tributaria es de asignación, con el mismo solver; no se usa en producción. Entrega.

0.12.0: service.js prepara destino nuevo sin consultar ventanas y comprueba identidad SHA-256 de ejecutable/biblioteca. bridge.ps1 lanza un proceso exacto; startup.ps1 espera su ventana principal estable y la API, sin actuar sobre avisos. progress.json expone starting_etabs/waiting_notice/preparing_model/transferring; un aviso no equivale a un cálculo terminado. etabs-ui conserva el modelo y destino revisados y bloquea controles durante la operación. No hay fallback automático a ventanas anteriores. Validación y límites.

0.11.0: static-run.ps1 conserva sectionProperties con seis propiedades positivas/finitas de GetSectProps; report.js distingue J torsional del polar y muestra sus unidades. etabs-ui.js resume giros y conserva ausencia de datos. tests/reference/torsion.js implementa la serie rectangular de Saint-Venant; scripts/verify-torsion.js separa comparaciones analíticas y de consistencia. Los informes antiguos sin sectionProperties no se completan retroactivamente. bridge.ps1 separa nexo-trabajo.edb del artefacto comprobado; valida nombre sin ruta y carpeta porque la ruta completa puede apuntar al auxiliar .$et. No cambia el contrato 0.6 ni la aprobación definitiva del servicio.

0.10.0: modelo/esquema 0.6 añade modifiers por elemento; editor-ui y loading-ui conservan versiones al aplicar cambios. frame-modifiers.ps1 asigna sección unitaria y factores de objeto con masa/peso uno; bridge.ps1 repite lectura tras reabrir. modifier-review.js contrasta ambas lecturas con el plan 0.6 desde static-review.js, también al recuperar informes. verify-stiffness-modifiers.js calcula referencias de ensayo y no forma parte del motor de producción. etabs-ui.js distingue derivas sin evaluar. Ver entrega-0.10.0.md y sus límites.

0.9.0: static-geometric-equilibrium.ps1 lee elementos reales y suma su momento geométrico usando axiales del motor; sustituye el margen nodal anterior. static-plan.js emite plan 0.5 y permite distribuidas/peso propio en P-Delta, con comprobación de desbordamiento al agrupar. tests/reference/frame2d-second-order.js itera rigidez geométrica independiente; portal-input.js construye únicamente los pórticos RECT del ensayo y no se usa en producción. Los scripts verify-distributed-p-delta distinguen comparación de informes y transferencia real. Se conserva toda la validación definitiva de 0.8.1. Las notas siguientes describen versiones anteriores.

0.8.1: model-artifact.ps1 sella el EDB guardado/reabierto. service.js separa cálculo, revisión y estado definitivo; conserva bridge-report.json, reemplaza report.json atómicamente y comprueba modelArtifact en consultas/descargas. El buffer descargado es el verificado. Las solicitudes solapadas reservan el bloqueo sin espera intermedia. Informes anteriores sin serviceValidation se presentan sin verificar, sin modificar sus originales.

0.8.0: static-cases.ps1 define/lee casos lineales y P-Delta completos desde cero. static-state.ps1 valida estados finales y extrae el control básico de rigidez del LOG. static-results.ps1 conserva estado y margen geométrico de equilibrio. static-review.js deriva revisiones y comparaciones desde resultados/plan; service.js las guarda en JSON y las reconstruye al recuperar trabajos. El HTML distingue envolventes lineales de casos P-Delta. Los programas en tests/reference son referencias independientes y no forman el motor de la aplicación.

Actualización 0.7.0: frame-config.ps1 fija/lee liberaciones M2/M3, offsets y zona rígida cero, y cinco estaciones. static-results.ps1 comprueba momentos nulos liberados. load-readback.ps1 normaliza la gravedad devuelta por la API. Proyecto 0.4 y plan estático 0.3 protegen el nuevo significado. tests/reference/frame2d.js es una referencia plana de ensayo y no participa en el cálculo de producción.

## Actualización 0.6.0 — resultados estáticos completos del alcance

`section-area.js` calcula áreas geométricas. El plan estático 0.2 añade pesos específicos, cantidades de peso propio y solicitudes explícitas de casos/combinaciones. `static-run.ps1` contrasta propiedades y áreas; usa áreas efectivas del modelo para la referencia de peso, registra diferencias y prepara los casos. `static-results.ps1` extrae resultados globales, nodales y por estación y comprueba equilibrio y superposición. Sus variables tienen prefijos propios para evitar colisiones de tipos en PowerShell.

`report.js` genera un documento HTML autónomo y envolventes firmadas a partir del informe, con contenido escapado y unidades. El servicio solo sirve ese informe mediante un trabajo conocido y credencial de sesión. El cliente compara el hash de las entradas actuales con el del resultado antes de presentarlo como correspondiente al proyecto; no altera la revisión para simular una aprobación de ingeniería.

## Actualización 0.5.0 — estática experimental

`connectors/etabs/static-plan.js` genera un plan estático diferenciado, limita el alcance, agrupa asignaciones y calcula fuerzas/momentos de referencia desde las entradas. El servicio solo lo prepara si el usuario selecciona el modo estático; conserva la operación dentro de la revisión de un solo uso. `static-run.ps1` se carga desde el puente después de crear y comprobar la geometría: escribe/lee asignaciones y casos, guarda el modelo, ejecuta los casos seleccionados y contrasta reacciones.

Resultados por caso y nodo se guardan en `report.staticResults`, con revisión/hash de origen. El panel muestra un resumen y permite descargar el informe. Los resultados no se marcan como aprobación de diseño ni como resultados vigentes de un modelo editado después. El indicador general `analysisEnabled:false` del preparador sigue impidiendo considerar la configuración como análisis normativo habilitado; el modo experimental es una operación aparte limitada a ejemplos.

## Actualización 0.4.0 — preparación de acciones

`loading.js` implementa un contrato opcional versionado `loadSetup`, validación semántica y revisión de integridad. No depende del visor ni del motor ETABS. `model.assertModel` lo llama si hay configuración y rechaza mezclar cargas heredadas de formato no interpretado. `loading-ui.js` administra formularios separados; aplica cada operación mediante el mismo historial transaccional. El esquema base incorpora la forma general; las reglas entre referencias viven en el módulo.

El conector geométrico rechaza esta extensión para no omitir cargas silenciosamente. Los totales de fuerzas explícitas son aritmética de revisión y nunca se almacenan como resultados del análisis. Los indicadores de preparación no habilitan ejecución. La transferencia de acciones y parámetros es trabajo posterior.

## Actualización 0.3.1 — servicio local

`server.js` exporta `createServer` y conecta `connectors/etabs/service.js` con `etabs-ui.js`. El servicio solo escucha en loopback; comprueba origen/Host y credencial aleatoria de sesión. Detecta instancias sin aceptar rutas de ejecutable del cliente. Preparar valida el ejemplo y consulta ETABS sin modificar; transferir consume una revisión temporal y vuelve a comprobar identidad de proceso y ventana vacía. Un bloqueo impide escritores simultáneos. Las rutas de planes/resultados se generan internamente con UUID.

Los trabajos quedan en memoria mientras vive el servidor y sus archivos permanecen en `results-local`. El panel consulta estados y permite descargar solo los archivos asociados al trabajo registrado. La ejecución del proceso es inyectable para pruebas HTTP con simulación explícita de ETABS. No se incluyen comandos arbitrarios, rutas de salida del cliente ni control general de programas. Esta actualización sustituye la ausencia de integración HTTP descrita para 0.3.0.

## Actualización 0.3.0 — conector experimental

`connectors/etabs/plan.js` valida ejemplos Nexo y produce un plan geométrico separado con hash de origen y conversiones de unidades. `bridge.ps1` consulta una instancia de ETABS por PID, o transfiere el plan y verifica su lectura mediante ETABSv1.dll. La alternativa de instancia vacía requiere autorización explícita fuera del conector y pasa comprobaciones de archivo/objetos antes de inicializar; no debe invocarse automáticamente desde un flujo general.

Los planes son exclusivamente ilustrativos y no admiten cargas ni combinaciones. Los errores de la API detienen la prueba y se registran con los valores ya comparados. La escritura externa no es transaccional: un fallo puede dejar el modelo de prueba parcialmente creado. Las carpetas de salida deben ser nuevas.

No hay servidor de control ETABS ni conexión automática del navegador a COM. Solo se ha probado el caso de acero descrito en la ficha 0.3.0. La arquitectura futura debe separar operaciones de lectura/exportación y exigir capacidades, validación y permisos locales antes de permitir escritura desde una interfaz.

## Actualización 0.2.0

`session.js` separa historial, revisión y recuperación del visor; `editor-ui.js` concentra los formularios de edición; `editor.css` define su presentación. `schema.json` es el contrato formal, `scripts/build-schema.js` genera `schema-data.js` para abrir archivos locales y `contract.js` valida el subconjunto del esquema utilizado. La lectura valida y migra antes de reemplazar el proyecto.

`Session.change(label, fn)` trabaja sobre una copia y valida antes de confirmar. Un error conserva modelo, revisión e historial. Deshacer/rehacer restauran entradas y generan una nueva revisión con `resultsValid:false`. Hay hasta 60 pasos en memoria. No se serializa el historial ni el estado visual.

`upsert` sustituye registros completos con IDs estables y propaga movimientos de guías a nodos asociados; los formularios preservan los campos no editados. `remove` rechaza referencias conocidas. Si existen cargas de contrato aún desconocido, se bloquean borrados geométricos y de propiedades para evitar referencias colgantes.

`persist/recover` usan almacenamiento inyectable. El navegador emplea `localStorage` con clave `nexo.recovery.v1`. La recuperación necesita una elección antes de editar; los fallos se muestran y no bloquean la descarga manual. El estado de recuperación no demuestra que un archivo se haya guardado físicamente.

Las descripciones siguientes conservan el mapa de la versión inicial. Las menciones de edición limitada a secciones, falta de esquema y ausencia de revisión de proyecto quedan sustituidas por esta actualización.

## Estado implementado

Aplicación de HTML, CSS y JavaScript sin dependencias de ejecución del proyecto. Puede abrirse como archivo local; Node solo es necesario para el servidor opcional y las pruebas automáticas. La tipografía externa es opcional y tiene alternativa del sistema.

```text
Entrada .estruct / .json
         ↓ JSON.parse + assertModel
Modelo en memoria ← asignación de sección
         ├── review → alertas preliminares
         ├── interfaz → lista / propiedades / lienzo
         ├── serialización JSON → descarga .estruct
         └── dxf → descarga de ejes
```

| Archivo | Responsabilidad | Contrato o límite |
| --- | --- | --- |
| `index.html` | Estructura y controles de la interfaz | Carga `model.js` antes de `app.js` |
| `styles.css` | Presentación adaptable | No contiene reglas de ingeniería |
| `model.js` | Ejemplo, validación, revisión, longitud y DXF | Se expone como `NexoModel` en navegador y como módulo en Node |
| `app.js` | Estado, eventos, selección, dibujo e importación/descarga | Modifica el modelo en memoria; aún concentra demasiadas responsabilidades |
| `server.js` | Servidor local opcional | Solo sirve archivos permitidos; escucha en la interfaz local |
| `tests/model.test.js` | Casos automáticos de contratos y exportación | No valida cálculos estructurales |
| `examples/acero-piloto.estruct` | Ejemplo portable | Propiedades ilustrativas, sin dimensionamiento |

## Funciones públicas de model.js

| Función | Entradas y salida | Fallos y condiciones |
| --- | --- | --- |
| `demo()` | Devuelve un objeto nuevo con el ejemplo | Sus propiedades no son un diseño aprobado |
| `assertModel(model)` | Devuelve el mismo objeto válido; no lo convierte ni copia | Lanza `Error` ante incompatibilidad; no valida cargas ni toda la normativa |
| `length(element, nodesMap)` | Distancia euclídea entre nodos, en m | Requiere referencias existentes |
| `review(model)` | Lista de alertas `{severity,title,message,element?}` | Requiere modelo validado; no demuestra estabilidad |
| `dxf(model, view, level)` | Texto DXF con unidades en m | Vistas usadas por la interfaz: `3d`, `plan`, `front`; cota nula = todas |

Ver `formato.md` para los campos y unidades. El validador actual es código; todavía no hay un archivo JSON Schema publicado.

## Estado de la interfaz

`model` contiene entradas del proyecto. `selected`, `view`, `level`, `yaw`, `tilt` y `zoom` controlan la visualización. `segments` conserva las líneas proyectadas para selección por proximidad; `dirty` indica ediciones sin descargar. La cámara usa proyección ortográfica; el grosor dibujado no representa el tamaño físico del perfil.

`render()` actualiza paneles y visor; `draw()` proyecta nodos y ejes al lienzo; la revisión se regenera a partir del modelo. El filtro de búsqueda/tipo limita la lista, mientras el filtro de cota limita geometría y exportación. Esta diferencia debe conservarse documentada o cambiarse explícitamente en futuras versiones.

## Separación prevista

Extraer módulos de: esquema/validación, edición e historial, persistencia, visor, cargas/análisis, exportadores y conectores. El código de comprobaciones normativas será independiente de los controles visuales.

El conector a ETABS se ejecutaría como proceso local con un contrato explícito de operaciones. Aún no existe. El navegador no se conecta directamente al motor actualmente. La comunicación, autenticación local, permisos, errores y capacidades se diseñarán al probar el conector.

Cada ejecución futura deberá identificar: revisión y huella de entradas, versión de Nexo, versión del formato, versión del conector/motor, unidades, casos solicitados y referencias normativas. Una edición de entradas invalidará resultados; mover la cámara no lo hará.

## Convención para documentar código nuevo

- Describir propósito, entradas, salida, unidades, fallos y efectos secundarios en funciones públicas o no evidentes.
- Explicar el porqué de tolerancias y decisiones; evitar comentarios que solo repitan instrucciones.
- En comprobaciones de ingeniería, incluir norma/edición, referencia precisa, hipótesis, límites y caso de prueba antes de declarar la regla validada.
- Documentar compatibilidad y migración cuando cambie el archivo.
- Una función modificada debe mantener su contrato y documentación actualizados en el mismo cambio.

## Decisiones iniciales

| ID | Decisión | Motivo | Estado |
| --- | --- | --- | --- |
| ADR-001 | Modelo propio portable en JSON | Separar entradas de un motor específico y facilitar revisión | Implementado parcialmente; falta esquema formal |
| ADR-002 | Motor de cálculo externo | Concentrar Nexo en preparación, revisión y resultados | Propuesto; sin conector |
| ADR-003 | Acero primero, datos de hormigón desde el inicio | Avanzar con un alcance comprobable sin cerrar la ampliación | Datos básicos implementados; diseño pendiente |
| ADR-004 | DXF de ejes antes de planos constructivos | Validar geometría y unidades antes de desarrollar detallado | Implementado; comprobación CAD externa pendiente |

Para una decisión nueva registrar fecha, problema, opciones, elección, consecuencias y estado; no borrar decisiones anteriores al sustituirlas.
