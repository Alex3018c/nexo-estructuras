# Historial de cambios

El historial describe comportamiento, compatibilidad, validación y límites. La versión de la aplicación está en `package.json`; la versión del formato `.estruct` es independiente.

## Pendiente de publicar

## 0.29.0 — 2026-12-23

- Interfaz. Ctrl+K busca herramientas y ejemplos por etapa. Estado del proyecto enlaza los sistemas de losa y la configuración de hormigón. Sismo y hormigón incorporan navegación por secciones.
- Losas. Modelo abre la edición y Revisión abre el diseño del paño activo. Las pestañas conservan los campos del formulario. El catálogo de deck compara las alternativas en tabla y distingue aplicar la selección de aplicar los datos manuales.

- Catálogo de Ecuador para steel deck. Se evalúan 28 alternativas de Novalosa 55 y 76 según la ficha del fabricante, con prioridades de apuntalamiento o peso, selección por paño y verificación de esfuerzos y flechas en el piloto mixto.

- [Steel deck · 3.3.4.4](docs/steel-deck.md). Revisión de chapa durante el vertido, apuntalamiento, acción compuesta condicionada a ensayos y propuesta de armado independiente. Ficha opcional por paño y cotejo de franjas en ETABS y SAFE. Se conserva el ejemplo original.

- Losas nervadas y casetonadas (3.3.4.3). Se propone o revisa geometría, canto, acero de nervios y malla por paño rectangular aislado. Tres modelos de ensayo y cotejo de esfuerzos de parrilla en ETABS y SAFE. Se conserva el formato .estruct. Se añade el contraste de tres edificios de dos vanos con continuidad, alternancia de carga, flechas fisuradas y ajuste de armado longitudinal según ETABS y SAFE 23.3.2. Ver [alcance y reproducción](docs/losas-nervadas.md).

## 0.28.1 — 2026-12-23

- La plantilla [Nexo BP1](docs/plantilla-idea.md) se incluye en el código, el portable y el paquete de desarrollo. Con IDEA Connection 26.1.0.5973 se pueden generar archivos .ideaCon sin REST ni proyecto externo. Omite template en la configuración local. Se conserva la opción heredada verificada.
- Pruebas de integridad de la plantilla, U1 sin cargas iniciales y selección de plantilla integrada o externa.

## 0.28.0 — 2026-12-22

- Carpeta de continuidad para equipos y asistentes nuevos, con restauración del historial público y protocolo de verificación.

- 3.3.4.2. Integración por franjas de momentos locales de ETABS y comparación de mallas. Transferencia de macizas aisladas con vigas, columnas y cargas tributarias a SAFE. Lectura de momentos, acero por cara y estado de diseño con dos mallas. Repetir la estática anterior para obtener campos por elemento.

- 3.3.4.2. Predimensión y armado preliminar de losas macizas por metro, eje y cara. Requiere una estática verificada para el armado. Se advierten patrones de carga omitidos y extremos en esquina. El espesor nuevo exige recalcular.

- 3.3.4.1. El editor de losas muestra el diagnóstico por paño, las luces libres, los materiales, las vigas compartidas y las diferencias con la dirección asignada. Se transfiere f′c de losas y se comprueba antes y después de reabrir el EDB. Repetir análisis anteriores si falta esa lectura.

- Hormigón sísmico. Revisión por plano oblicuo, contribución condicional del deck en momento–curvatura y comprobación de rótulas desplazadas por extremo. Revisar de nuevo los resultados anteriores. Se conserva el formato .estruct.

- 3.3.3.7. La sobrerresistencia por nudo se calcula con los momentos del caso lateral elástico por sentido. Se elimina la división por el momento combinado cercano a cero y se verifica la capacidad correspondiente a cada cara. Se conservan las combinaciones completas en la interacción axial y biaxial. Los nudos que exceden cortante o jerarquía activan el siguiente tamaño de columna. Repetir la revisión de resultados anteriores.

- 3.3.3.7. Curvas nominales y probables en ambas direcciones de flexión con barras laterales y franjas de losa maciza confirmadas. La resistencia alimenta el análisis de nudos, el cortante y el armado transversal. El redimensionamiento propone el siguiente tamaño por familia, con paso y límite configurables, y retira los resultados al aplicarlo. Se advierte la sensibilidad de la sobrerresistencia a momentos pequeños.

- 3.3.3.7. Revisión preliminar de pórticos de hormigón con sobrerresistencia por nudo, amplificación por altura, cortante por capacidad, P–Δ por planta y contraste por columna con armados distintos. Se conservan R o μ manuales en las entradas de revisión y se identifican sentidos y vigas sin mecanismo verificable.
- ETABS. La relectura de cargas nodales usa variables independientes de los escalares de armadura del hormigón para evitar el conflicto de tipos al consultar materiales.

- 3.3.3.6 · Revisión de columnas rectangulares con flexocompresión biaxial y selección de armadura, confinamiento integral, gráfico de interacción y vista giratoria. Revisión de jerarquía y cortante de nudos ortogonales con ajuste del armado. Parámetros manuales por proyecto y contraste opcional de columnas de ETABS.

- 3.3.3.5 · Despiece preliminar de vigas por vano, anclajes y traslapes alternados con exclusión de rótulas declaradas. Jaula giratoria, sección y alzado, barras laterales de torsión, cierres alternados, longitud comercial y rótulas guardadas por proyecto.

- 3.3.3.4 · Torsión y cortante simultáneos en vigas rectangulares, interacción de sección, estribos cerrados, áreas longitudinales por cara y ensayo manual Vu–Tu. El contraste distingue lados de estaciones repetidas y separa Av/s, total, At/s y Al. Se resolvieron las diez diferencias del modelo de losas mixtas.

- 3.3.3.3 · Predimensionamiento a cortante V2 y propuesta de estribos con pasos en extremos y zona central. Estimación acotada de corte por capacidad, ajustes manuales por proyecto y contraste por estación con áreas de ETABS. Pendiente interacción con torsión.

- Ingreso manual y recuperación por proyecto. El archivo .estruct conserva ensayos de flexión, opciones de acero, SAFE, soldadura, límites de servicio y visor. Se admiten hipótesis sísmicas propias, multiplicador de peso propio, dimensiones de placa, filete y restricciones geométricas de zapatas. Los datos de revisión se separan de las entradas que invalidan ETABS. El servidor local vuelve a entregar el panel de vigas.

- Vigas de hormigón · 3.3.3.2. Predimensionamiento por flexión positiva y negativa, cuantías y selección de una capa por cara. Exposición con mínimo manual, ensayos de momentos y armado por viga, contraste opcional con áreas externas de ETABS e informe JSON.

- 3.3.3.1 · Vigas de hormigón. Configuración opcional del refuerzo, recubrimiento libre y diámetros, relectura de f′c, Es, fy, fu y centros de capas en ETABS, extracción de vectores simultáneos por estación y extremos separados para servicio y resistencia.

- Cierre acotado de 3.3.1 · Alternancia de carga viva en vigas, trazabilidad de M3 de análisis y diseño, torsión H3 en RHS y CHS, comprobación elástica de perfiles I con par constante y confirmación del alabeo para ensayar alternativas.

- 3.3.1 · Estabilidad de barras en Revisión y diseño. K y longitudes por eje, pandeo torsional y lateral de I simétricas, esbeltez local, RHS y CHS, y esfuerzos simultáneos por comprobación. El modo LRFD parcial separa las familias pendientes y las demandas de torsión. Se añade un edificio metálico de cuatro niveles con cargas ficticias de gravedad. Las longitudes se guardan en la comparación, sin cambios del contrato .estruct.

- Cierre 3.2.5. Ensayo opcional de piso débil con ocho barras por columna y axiales de ETABS. Rigidez por franjas en X/Y con contraste de probetas de membrana en la misma instancia. La discontinuidad en el plano interviene en P3 y la resistencia se informa por separado. Se conservan el modo manual y los proyectos sin datos de armado.

- Fase 3.2.5. Clasificación opcional de irregularidades de pórticos por nivel. Actualiza ΦP y ΦE, distribución lateral, cortante y escalas en la misma instancia de ETABS. Comprueba convergencia y relectura de derivas extremas. Conserva el historial y distingue datos de rigidez en el plano y resistencia lateral pendientes. Las entradas anteriores conservan el modo manual.

- Fase 3.2.4. Revisión opcional por piso para edificios con base fija y diafragma rígido único en cada nivel. Añade excentricidades ±5 %, amplificación Ax cuando es reproducible, envolvente de derivas con SRSS, rigidez P-Δ directa con D + L, diagnóstico Qi y período de Rayleigh. Contrasta centros de masa, reacciones, participación y respuesta por piso al reabrir el EDB. Los modelos anteriores mantienen su configuración.

- Fase 3.2.3. La transferencia espectral con losas presenta períodos, masas efectivas por modo y acumuladas horizontales. La selección explícita del sistema por eje activa el método 1 y el ajuste automático de cortante al mínimo NEC de 80 % o 85 %, sin reducir respuestas mayores. Se recalcula y contrasta el EDB al reabrir. Las entradas antiguas conservan su escala inicial.

- Fase 3.2.2. El proyecto puede activar fuente de masa por patrones, análisis modal y casos espectrales centrados X/Y durante la transferencia de edificios con losas. El EDB se reabre y recalcula. Los resultados espectrales quedan separados de las reacciones estáticas y carecen de ajuste de cortante basal y excentricidad accidental.

- Fase 3.2.1. Parámetros sísmicos por proyecto en Cálculo. Selección de provincia, población de referencia o zona manual, suelo, importancia y sistema declarado. Se sincronizan los espectros NEC guardados y se conserva el ingreso manual. Las curvas tabuladas excluyen el suelo F. El archivo conserva su versión y el diseño dinámico configurable incorpora I una vez.

- Fase 3.1 completada para transferencia lineal. SAFE admite edificios con losas si tienen combinaciones de servicio y resistencia, resultados sellados y reacciones unívocas contrastadas al reabrir el EDB. Se reconstruyen las seis componentes por combinación y apoyo antes de exportar. El ejemplo de losas mixtas incorpora R1 y R2 gravitatorias. Los informes anteriores siguen disponibles para consulta y requieren recálculo para esta transferencia.

- Fase 3.1. La nueva estática con losas lee reacciones por apoyo en casos y combinaciones lineales y repite el análisis al reabrir el EDB. Rechaza resultados ambiguos o distintos. Los informes históricos conservan su alcance y SAFE sigue bloqueado para losas.

- Revisión incorpora el dimensionamiento preliminar de barras de acero desde la estática vigente de ETABS. Compara el catálogo y las secciones del proyecto, exporta el cotejo y admite fichas LRFD y resistencia directa para C/Z sin perforaciones. La propuesta requiere recálculo y verificación independiente del alcance NEC. Véase [el procedimiento](README.md#dimensionamiento-de-barras).

- Catálogo de secciones · redondo macizo, tubo circular, canal U, canal C con labios, ángulo L, Z y perfil I armado de tres placas. Once referencias dimensionales ecuatorianas con enlace de origen. El puente coteja dimensiones y áreas tras reabrir el EDB y conserva Fy y Fu cuando se declara el par. La lectura de ETABS 23.3.2 admite la firma alternativa de perfiles ante el código -99 y mantiene bloqueadas las orientaciones sin identificar.

- Materiales y perfiles por proyecto · fichas JSON reutilizables con unidades, fuente y vista previa. Fu, Poisson y dilatación son opcionales. El plan elástico de ETABS conserva ν y α. El piloto de acero usa el Fu declarado cuando existe. Se muestra el área, el peso lineal y avisos de alcance NEC e IDEA.

- SAFE · Familias del proyecto activo en la vista previa y el análisis. Comparación opcional de BP4R y BP8R por columna, descarte de resistencias ajenas al patrón y búsqueda mixta acotada en lotes grandes. El predimensionamiento local reconoce combinaciones por su finalidad aunque no exista U1. La exportación de IDEA conserva su contrato.

- 2.7 · Variante Familias en Revisión por apoyo. Agrupa geometrías y armados equivalentes, ensaya jaulas comunes con comprobaciones por apoyo y consolida cortes. Mantiene R4 y las demandas nativas independientes. La memoria, las fichas y los planos de la variante se identifican por separado.

- 2.6 · En Revisión por apoyo, Planos A3 genera láminas vectoriales imprimibles del proyecto y DXF exporta sus vistas en milímetros. Se requiere el lote R4 verificado, con planta de cimentación, placas, anclajes, pedestales, parrillas, alzados y replanteo de armaduras. Emisión preliminar para revisión.

- 2.5.3 · Memoria integral HTML imprimible con índice de apoyos, referencias NEC, combinaciones, cobertura por motor, asiento diferencial, cantidades y anexos. El servidor comprueba las evidencias R4 antes de emitir. Sin lote archivado se identifica el alcance parcial y no se atribuyen resultados de la pestaña a la propuesta.

- 2.5.2 · Memoria HTML imprimible por apoyo desde Revisión. Vuelve a comprobar las evidencias antes de descargar. Separa la propuesta R4 de la placa actual, los vectores del extremo I de la reacción de nudo y el suelo archivado de los parámetros de la pestaña. Indica resultados ausentes y controles omitidos.

- 2.5.1 · La revisión por apoyo y su descarga incorporan una propuesta R4 separada. Se releen los .ideaCon calculados localmente, se contrasta el plan mecánico de ETABS y se compara SAFE con la cimentación de referencia. Cambiar la evidencia invalida la propuesta al actualizar la ficha. El ensayo conserva su propio suelo y las asignaciones originales del proyecto.

- [Ensayo de optimización R4](docs/catalogo-conexiones.md) · Alternativas de placa, cartelas, filetes, grupo de pernos y pedestal a partir de referencias calculadas de Connection. Revisión local de armado y exportación independiente sin REST. No modifica las asignaciones del proyecto.

- Ensayo BP8R · El editor de anclajes de Connection recibe ocho posiciones individuales en vez de un reparto polar. La relectura coteja cada centro con el catálogo y rechaza omisiones, duplicados y desplazamientos.

- Ensayo BP4R · Los cuatro anclajes se sitúan en las esquinas con coordenadas cartesianas respecto de los ejes. Se rechaza una relectura polar o con distancias distintas del catálogo.

- BP1 asignada · El generador local transfiere el paso respecto de los ejes, el agujero, el empotramiento y el pedestal del catálogo. Si se ha definido una cabeza circular, configura el anclaje preinstalado. Se rechazan diferencias al releer el archivo.

- Ensayo local de BP4R y BP8R en Connection 26.1 · Se conserva el modo de origen de BP1, se aplica el filete del catálogo y se asignan identificadores propios a cartelas y soldaduras. La relectura comprueba los vínculos con placa y alas. El cálculo de la conexión sigue pendiente en IDEA.

- [Connection local](docs/catalogo-conexiones.md) · Lectura automática de resúmenes .ideaCon sin REST en el catálogo. Comparación de BP1 y sus soldaduras, control general de filetes por demanda y fluencia. Ensayo nativo de CONTROL y detección de cinco inicios sin placa.

- [CalculationBulkTool](docs/catalogo-conexiones.md) · Preparación de copias aisladas y recuperación de CSV y errores desde Nexo. La carga y el lanzamiento del análisis se realizan en la herramienta oficial. Pendiente el cotejo con una ejecución nativa.

- [Fase 2.4](docs/catalogo-conexiones.md) · Catálogo por columna, revisión local sin interfaz, contornos DXF, cargas tabuladas y lote editable por revisión. Proyectos iniciales sin placa para BP4R y BP8R con los efectos de columna. Lectura de CSV y retorno manual vinculado al archivo guardado. Pendiente el cálculo nativo de los detalles reforzados.

- [Cierre de 2.3](docs/validacion-integral-safe.md) · Refinamiento localizado automático de SAFE cuando se agota el paso común y solo queda sensibilidad de punzonamiento. Verificación de divisiones, restricciones, nudos y variación por perímetro. La ficha conserva la última referencia distinta de cada zapata.

- [2.3 · Validación integral con SAFE](docs/validacion-integral-safe.md). Registro del equilibrio por combinación y de los contornos reabiertos por malla. La ficha por apoyo contrasta el armado por dirección y cara con ambas mallas. En Presiones y asientos se comparan máximos de servicio y se descarga el informe JSON. El piloto marca para revisión variaciones de servicio superiores al 5 %.

- [Fase 2.2](docs/cierre-fase-2.2.md) · Selección de filetes dobles, revisión de pernos roscados y estados de resistencia adicionales. BP8R E, reservas radiales por columna, ajuste de la parrilla y ampliación local de la zapata cuando hay interferencias. La ficha de apoyo coteja los esfuerzos trasladados al contacto y el peso del pedestal al releer SAFE.

- Fase 2.1 · Revisión integral por apoyo en Revisión. La ficha usa la estática sellada y distingue el extremo I, los ejes de IDEA, la reacción del nudo y la acción para SAFE por combinación. Las lecturas de SAFE y el armado se vinculan al informe, las entradas y la pestaña. Descarga individual en JSON con procedencia y unidades.

- Anclajes preinstalados por columna. Datos opcionales de cabeza y montaje en .estruct, revisión estática de bordes, grupos e interacción según NEC-SE-AC y ACI 318M-11 D. Se mantienen los límites documentados y la revisión pendiente de los datos reales.
- La serie BP8R D ofrece mayor separación entre pernos. La búsqueda de armado considera las cabezas, sin cambiar las asignaciones existentes. El informe de BP1 conserva los datos anidados y los acentos en la transferencia de PowerShell.
- Ensayos ficticios con dos columnas y cuatro bases del galpón. Se contrastaron las reacciones actuales de ETABS y el armado con resultados anteriores de SAFE. Las holguras de P0BR y P1BR requieren revisión de tolerancias.

## 0.27.0 — 2026-12-16

- Nuevos espacios de IDEA y SAFE, navegación por tareas y visor de cimentaciones, placas y armaduras.
- Transferencia y contraste de reacciones de ETABS con SAFE. Predimensionamiento de zapatas, pedestales, armado y revisión de sensibilidad entre mallas.
- Comparación de placas BP4R y BP8R con rigidizadores, pernos e interferencias. La entrega de estas familias es JSON para modelado manual.
- Las propuestas son preliminares. Requieren revisión profesional y datos de suelo y anclajes de cada proyecto.

## 0.26.1 — 2026-12-13

- **Modelo** permite asignar placas BP1 por columna y editar el pedestal disponible con una recomendación visible. El panel enlaza al análisis estático de ETABS con el modo preseleccionado.
- **Revisión** reúne la exportación a IDEA, el resumen por columna y los controles por combinación. Muestra el efecto palanca, el estado del anclaje al hormigón, el pedestal recomendado y las descargas disponibles.
- **Proyecto** reúne los ejemplos. **Cálculo** y **Revisión** agrupan las acciones por función.

## Primera publicación abierta

- Nexo exporta la placa base BP1 y U1 de la columna seleccionada mediante las bibliotecas locales de IDEA StatiCa 26.1. Usa los resultados estáticos verificados de la revisión actual, reconstruye el perfil I con sus dimensiones y registra el cotejo de cada archivo.

- La exportación BP1/U1 exige un cálculo estático con sello del informe, el plan y las entradas. Los informes antiguos que solo acreditan la huella del EDB siguen disponibles para consulta y requieren recalcular para exportar a IDEA.

- La exportación BP1/U1 reconstruye el perfil I con la sección armada de acero de la plantilla de IDEA. La relectura comprueba el tipo de sección, el material, las dimensiones y los espesores.

- Si IDEA no confirma una plaza para BP1/U1, Nexo descarga los datos verificados de la columna en JSON para continuar en Connection. Incluye geometría, esfuerzos de U1 en kN y kN·m y las huellas de las entradas y del informe de ETABS.

- Los archivos `.estruct` pueden guardar asignaciones BP1 y las dimensiones disponibles de cada pedestal. Nexo exporta el lote local en una sola reserva de IDEA y genera un archivo por columna. Predimensiona placa y filete con el vector U1 de cada extremo I, comprueba un modelo preliminar de contacto y acero de anclajes y deja registradas las verificaciones pendientes.

- BP1 revisa la misma placa con U1 y las demás combinaciones marcadas de resistencia. Estima la palanca por anclaje con una franja T-stub, comprueba tracción y cortante combinados contra las resistencias de diseño documentadas del anclaje al hormigón y registra el control gobernante. El informe distingue los casos que requieren ajuste de los que carecen de resistencias declaradas.

- BP1 precarga las dimensiones sugeridas de pedestal según el perfil y refina la recomendación con la placa y la compresión de las combinaciones revisadas. Las dimensiones disponibles del proyecto se conservan hasta aplicar la sugerencia y guardar la asignación.

- El envío local a Connection admite una plantilla opcional `.contemp` y verifica que la API confirme sus operaciones y conserve el efecto de carga solicitado antes de guardar el proyecto.

- `npm run idea:enviar` envía un IOM de una unión a Connection API v5 por `127.0.0.1`. Comprueba que el efecto indicado contiene esfuerzos y guarda la copia `.ideaCon`. El servicio requiere una sesión válida de IDEA StatiCa.

Esta publicación contiene el código actual de Nexo Estructuras 0.26.0, sus pruebas y modelos de demostración.
