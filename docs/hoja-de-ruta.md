# Hoja de ruta de Nexo

**3.3.4.4 · [Steel deck](steel-deck.md)**. Cerrada para el piloto gravitatorio de losas mixtas con Novalosa 55 y 76. Selección de chapa, capa y puntales, edificio en ETABS y franjas en ETABS y SAFE. Verificar condiciones de suministro, anclaje y obra en cada proyecto.

**3.3.4.3 · [Nervadas y aligeradas](losas-nervadas.md)**. Cerrada para el piloto gravitatorio de dos vanos. Incluye continuidad por parrilla, flechas con inercia efectiva y cotejo de acero longitudinal en ETABS y SAFE. Pendientes el detallado transversal y el servicio con redistribución global por fisuración.

## Prioridades después de la fase 1 · 16 de diciembre de 2026

Esta sección ordena el trabajo a partir de 0.27.0 y los cambios locales de anclajes. Las secciones posteriores conservan la historia de versiones. Los hitos son propuestas, sin fechas ni números de versión comprometidos.

**Objetivo inmediato.** Poder seguir un apoyo desde las acciones de ETABS hasta su placa, anclajes, pedestal, zapata y armado, identificar el estado que gobierna y explicar qué impide adoptar el detalle. El primer caso completo será el galpón. El siguiente será un edificio con losas.

### Inventario de partida

| Área | Disponible | Límite que condiciona el siguiente paso |
| --- | --- | --- |
| Proyecto y visor | .estruct, historial, recuperación, geometría, cargas, losas, espacios IDEA y SAFE y visor 3D | Mostrar el alcance y la vigencia de cada comprobación hasta en las descargas |
| ETABS | Estática, importación como borrador, resultados, pilotos P-Delta, modal, espectral y acero | La equivalencia de los pilotos no cubre todos los EDB, sistemas y combinaciones |
| Placas y anclajes | BP1, BP4R, BP8R, revisión por combinación, nudo compartido en series compatibles, cálculo local de cabezas preinstaladas | Solo BP1 tiene plantilla nativa. La cabeza calculada no sustituye la de la plantilla. Faltan datos reales y validación independiente |
| SAFE | Reacciones por apoyo, parámetros de suelo, zapatas aisladas, mallas, armado y optimización conjunta | Con losas exige reacciones lineales verificadas al reabrir el EDB y combinaciones de ambos tipos. El piloto presupone apoyo centrado, suelo lineal y contacto completo |
| Entrega | Informes por operación, archivos nativos compatibles y DXF de ejes | Falta una memoria única por revisión y un detalle acotado verificable |

### Fase 2 · Cerrar el recorrido de acero a cimentación

#### 2.7 · Familias y optimización de fabricación

**Uso general desde SAFE.** Con una estática verificada y los parámetros propios del proyecto, activa el armado y calcula las zapatas. En la comparación de materiales abre «Familias del proyecto por apoyo». La tabla agrupa dimensiones, secciones, anclajes y armados según la alternativa actual. Las marcas se regeneran en cada consulta y pueden cambiar tras el análisis. No requieren un ensayo R4. Una geometría supuesta se identifica y no recibe marca de pedestal. Las comprobaciones siguen siendo individuales.

«Optimizar placas y pedestales» conserva por defecto la familia de cada placa reforzada. Activa «Comparar BP4R y BP8R por columna» para permitir el cambio entre cuatro y ocho pernos. BP1 permanece fija. Si cambian la serie, el patrón o el pedestal, la ficha de resistencia anterior se excluye antes de calcular. El catálogo sigue limitado a las geometrías disponibles para perfiles I compatibles. Hasta doce cruces se recorren todas las combinaciones. Por encima de ese número se comparan hasta doce conjuntos, incluyendo mezclas por demanda y consumo. No se garantiza un mínimo global. Se necesita recalcular después de aplicar cambios.

La revisión local respeta el propósito de cada combinación. Si faltan U1 y V_U1 utiliza como referencia la primera combinación de resistencia y revisa las demás con sus nombres originales. Esto no habilita su exportación automática como U1. Los datos de suelo, las acciones de resistencia requerida, el sistema sísmico y las especificaciones de anclajes deben verificarse para cada proyecto.

**Variante archivada R4.**

En Revisión por apoyo selecciona **Familias 2.7**. La memoria integral añade la asignación por apoyo, las cantidades y los patrones de corte. Los planos y fichas corresponden a la variante seleccionada. Para recuperar las vistas iniciales elige Proyecto y R4. Ninguna opción modifica el archivo de entrada.

Z agrupa zapatas, P pedestales, B placas y anclajes, M parrillas y J jaulas. El piloto mantiene las dimensiones de hormigón y placas de la solución R4 contrastada con SAFE e IDEA. Cambiar esas dimensiones requiere otra validación nativa. Para pedestales equivalentes prueba las jaulas dobladas del grupo y elige la de menor masa viable para todos, sin aumentar el acero por apoyo ni la variedad de armados. Las esperas rectas se conservan. Se permite mover ejes interiores de las parrillas superiores hasta 50 mm desde la distribución uniforme, manteniendo número, diámetro, recubrimientos y niveles.

Se revisan desarrollo, armado requerido por las dos mallas, holguras con pernos, estribos, cortante y flexocompresión biaxial por combinación. Se conserva el control de asiento diferencial. Las demandas provienen de los archivos nativos R4. La variante de armado es una propuesta comprobada localmente. Las referencias NEC del piloto no equivalen a una aprobación de diseño.

La compra estimada combina cortes de parrillas y esperas de igual diámetro y grado en barras supuestas de 12 m. Asigna primero los cortes largos al menor sobrante compatible y compara con el corte por separado. No garantiza el mínimo global ni incluye pérdidas de corte, cierres de estribos o empalmes. Verificar el suministro local.

#### 2.6 · Planos y detalles de cimentación

En **Revisión por apoyo**, usa **Planos A3** para descargar el HTML vectorial autónomo. Imprime en A3 horizontal a escala 100 %, sin margen ni encabezados. Comprueba la referencia de 50 mm. **DXF** genera un dibujo R12 por proyecto en espacio modelo, una unidad por milímetro. Importa en mm y usa zoom extensión. La planta conserva las coordenadas globales. Las vistas de detalle se desplazan horizontalmente y separan hormigón, anclajes, rigidizadores, esperas, estribos y parrillas por capas. Las cotas se dibujan con líneas y texto. Las tablas se consultan en A3.

- G · Implantación e índice. Ejes de apoyo y niveles del modelo.
- P · Placa local del perfil I, taladros, rigidizadores, jaula y trabas.
- Z · Parrillas inferior y superior, alzado proyectado y armado.
- D · Espera tipo, esquema de perno, coordenadas y niveles desde la junta. Para cada parrilla se indican distancias acumuladas al eje desde el borde negativo perpendicular a la barra.

El servicio exige la estática sellada y el lote R4 compatible de todos los apoyos. No sustituye evidencias faltantes por dimensiones de catálogo. El alcance comprobado corresponde a los ensayos ficticios de zapatas cuadradas centradas con pedestales y placas BP1, BP4R y BP8R. Revisar orientación, niveles, ganchos de cierre, replanteo, salientes y accesorios de los pernos, tolerancias y soldaduras. El dibujo es preliminar y no autoriza fabricar ni construir.

#### 2.5.3 · Memoria integral del proyecto

En **Revisión por apoyo → Memoria integral**, descarga el HTML de todos los apoyos independientemente del filtro. El índice enlaza a los anexos individuales. Para guardar el PDF imprime en A4 con escala predeterminada y sin encabezados del navegador.

La memoria recoge las combinaciones y fuentes del modelo, las referencias NEC del piloto, los controles realizados y las omisiones. La revisión global sigue pendiente aunque los controles ejecutados resulten favorables. Se verifican las huellas de ETABS y del lote R4. Un lote alterado o incompleto bloquea la emisión. Sin R4 la memoria es parcial y no agrega resultados efímeros de SAFE.

El metrado distingue perfiles por sección y longitud entre nudos, conexiones por geometría bruta, hormigón de zapatas y pedestales y acero por parrillas, esperas y estribos. Se usa una densidad de acero de 7 850 kg/m³ para la estimación, independiente del peso específico de análisis. No es una planilla de compra. Se coteja el armado con los datos archivados y se repite el control de asiento diferencial por pareja y caso de servicio.

#### 2.5.2 · Memoria de cálculo por apoyo

En Revisión por apoyo selecciona el nudo y pulsa **Memoria de cálculo**. Nexo actualiza las evidencias y descarga un HTML autónomo. Para obtener el PDF, imprime en A4 con la escala predeterminada y desactiva los encabezados del navegador.

Con R4 vigente se documentan la propuesta, su control crítico, resultados de Connection, cimentación y armado, vectores simultáneos de ETABS, transferencia a SAFE, sensibilidad, supuestos y huellas. Se conserva el suelo del ensayo. Las fórmulas del piloto explican el control crítico de los seis apoyos. Si falta R4 se identifica la memoria parcial del proyecto actual. Ante evidencia R4 alterada se bloquea la emisión. La ficha JSON continúa disponible para revisar el detalle numérico. Queda pendiente el resumen de proyecto.

#### 2.5.1 · Integración de R4 y contraste de cimentaciones

En Revisión por apoyo, la propuesta archivada aparece encima de los controles del proyecto y en la descarga individual. Editar el suelo de la pestaña no recalcula el ensayo. Para otra hipótesis genera una nueva referencia y repite la integración.

Desde la raíz, con SAFE cerrado, usa el modelo original y su informe de cimentación anterior. Los primeros argumentos son la carpeta de optimización con los originales y la carpeta de archivos calculados numerados con sufijo -R4.ideaCon.

```text
node scripts/integrar-r4.js <ensayo> <calculados> <modelo.estruct> <informe-anterior.json> --analizar
```

Para reproducir mallas existentes, sustituye `--analizar` por la ruta de la última `verificacion.json` de SAFE R4. Se coteja cada transferencia y se reprocesan las tablas y la relectura del FDB. Conserva las evidencias. La ficha se guarda en `results-local/revision-r4` y se consulta al abrir la revisión.

Las reacciones corresponden al modelo original sellado. Se admite el cambio de familia en la propuesta solo si el plan mecánico completo permanece idéntico al quitar la huella de entrada. Adoptar las nuevas asignaciones requiere renovar la estática. Los usos de IDEA conservan el efecto de cada pieza. La reacción de nudo y los esfuerzos de columna tienen distintos alcances. El pandeo omitido y los supuestos del piloto quedan pendientes.

#### 2.4 · Catálogo de conexiones y retorno desde IDEA

[Flujo local y pruebas](catalogo-conexiones.md). Implementadas la revisión en Nexo, las carpetas editables, la transferencia de efectos, los contornos y la lectura de tablas. **Pendiente de validación en Connection** la geometría reforzada y su cálculo. Los proyectos de inicio BP4R y BP8R no incluyen operaciones de placa.

#### 2.3 · Validación integral con SAFE

[Análisis de las dos columnas y el galpón](validacion-integral-safe.md). En SAFE → Presiones y asientos se descarga la evidencia de la comparación entre mallas. En Revisión por apoyo se consulta el armado de cada cara y dirección. Los resultados corresponden al modelo B y al suelo ficticio de ensayo. **Cerrada en los ensayos ficticios.** Se refinó P0BL y P1BL conservando las cuatro zapatas. Se cotejaron los nueve perímetros por apoyo dentro del umbral numérico del piloto.

**2.2 cerrada en desarrollo y ensayos ficticios.** [Resultados y límites del montaje](cierre-fase-2.2.md). La verificación de obra exige fichas del conjunto, acciones de proyecto y tolerancias confirmadas.

**2.1 implementada localmente.** En Revisión → Revisión por apoyo se busca el nudo o la columna, se cambia de combinación y se descarga la ficha en JSON. Para añadir la zapata, abrir SAFE y calcular la propuesta. Para cotejar acciones, crear y releer el FDB desde la misma pestaña. La vista previa se identifica por separado. El resultado del análisis se muestra cuando está disponible. La transformación a los ejes de IDEA no abre Connection.

En los dos ensayos ficticios se reutilizaron informes sellados de ETABS 23.3.2.4670 y se reabrieron FDB nuevos en SAFE 23.3.2.3821. Se cotejaron 8 vectores en dos columnas y 80 en cuatro bases del galpón, con seis componentes por vector y tolerancia absoluta de 1e-6 kN o kN·m. Se comprobó la invalidación al cambiar carga, cabeza de perno y suelo. En ese ensayo todavía se bloqueaban los modelos con losas. Véase 3.1.

| Orden | Trabajo propuesto | Evidencia para cerrar |
| --- | --- | --- |
| 2.1 · P0 | Unificar en el informe de cada apoyo la revisión, unidades, ejes, combinación de origen, extremo I, resultante de nudo y acción en SAFE. Separar cálculo ejecutado, comprobación pendiente, incumplimiento y resultado obsoleto. | En COL, CONTROL y cuatro bases del galpón, reconstruir los seis componentes de cada estado. Cambiar una carga, un perno y un parámetro de suelo por separado y comprobar que solo se reutilizan resultados compatibles. |
| 2.2 · P0 | Contrastar el cálculo de anclajes con ejemplos independientes y una ficha real. Definir recubrimiento, montaje y tolerancias por proyecto. Revisar acero, soldaduras, rigidizadores y acciones requeridas de la base. | Ensayar perno aislado, esquina, grupo excéntrico, torsión y fallo deliberado. Comparar demanda, resistencia y modo crítico. Conservar BP8R C como caso negativo. P0BR y P1BR requieren margen de montaje demostrado o cambio de detalle. |
| 2.3 · P0 | Repetir el análisis nativo del conjunto final con SAFE y verificar la equivalencia de la geometría usada por cada módulo. | Archivar entradas, versión, FDB reabierto, equilibrio, presión, asiento, cortante, punzonamiento por perímetro, flexión, mallas y holguras. Si solo cambia la jaula, documentar qué comprobaciones son locales y qué rigidez representa SAFE. |
| 2.4 · P1 | Preparar y validar una plantilla BP4R y después BP8R para el flujo local de Connection. Mantener la entrega manual identificada cuando falte plantilla, licencia o compatibilidad. | Reabrir cada archivo y cotejar perfil, posición, placa, pernos, cabeza, rigidizadores y seis esfuerzos. Distinguir el efecto U1 del estado crítico. Si gobierna U2, incluirlo en la revisión y marcar su ausencia en el archivo cuando corresponda. |
| 2.5 · P1 | Generar una memoria por apoyo y un resumen del proyecto con materiales, supuestos, procedencia, controles y pendientes. | Reproducir el control crítico desde el informe sin abrir los tres programas. Identificar claramente los datos de ensayo y las comprobaciones sin verificar. |

Los ensayos locales del 16 de diciembre cubrieron 124 estados de revisión, contando por separado columna y nudo. La holgura nominal de dos jaulas fue 25,59 mm ante un mínimo del ensayo de 25,33 mm. El cotejo reutilizó resultados anteriores de SAFE. Estos valores son referencias de regresión del ensayo y no se deben convertir en valores predeterminados de otros proyectos.

### Fase 3 · Extender el recorrido a edificios

**3.1 · Primer ensayo local.** En losas mixtas 0.20 se contrastaron seis apoyos en G, L, U, REF y S con ETABS 23.3.2.4670. Tras reabrir el EDB fue necesario volver a ejecutar el análisis para consultar JointReact. Los 30 vectores coincidieron dentro de 1e-6 kN y kN·m por componente. Peso propio de 384,16 kN y servicio de 544,16 kN. Se verificó el equilibrio trasladando los momentos a la referencia de ETABS. Una prueba simulada rechaza identificadores repetidos, redistribución compensada y momentos inconsistentes. El cierre siguiente amplía ese ensayo.

1. **3.1 · P1. Reacciones de modelos con losas.** Cerrada para transferencia estática lineal en el ensayo mixto. El ejemplo incluye S, R1 y R2. Se rechaza la ambigüedad de apoyos, una relectura incompatible y la redistribución que conserva el equilibrio pero contradice los casos.

   Se verificaron 42 vectores en ETABS 23.3.2.4670 con el peso propio, la superposición, la equivalencia U/REF, los cortes de columna y una reconstrucción por rigidez de Timoshenko a partir de desplazamientos del mismo análisis. El máximo error absoluto de esta reconstrucción frente a las 18 acciones de SAFE 23.3.2.3821 fue 1,26 × 10⁻⁷, inferior a 10⁻⁶ kN o kN·m. La relectura del FDB coincidió en las 108 componentes. La comprobación independiente de rigidez usa las dimensiones y apoyos de este ensayo y no sustituye resolver el edificio con otro motor. El FDB verifica transferencia, sin dimensionamiento geotécnico.
   **3.2.1 · Configuración sísmica implementada.** Las 120 poblaciones se probaron con suelos A–F en copias de losas mixtas. Se verificó la persistencia, la revisión del modelo, la selección regional y la necesidad de estudio especial. El contraste es de configuración. La configuración sigue disponible sin ejecutar ETABS.

   **3.2.2 · Ensayo espectral realizado.** En dos copias de losas mixtas, ETABS 23.3.2.4670 conservó D1 y D2 rígidos en 3 y 6 m. Quito, suelo D supuesto, I = 1, R = 5 ilustrativo, ΦP = ΦE = 1. Se pidieron 12 modos y el registro del solver indica seis utilizados. Las 254 ordenadas, la masa por cargas y los casos centrados X/Y se contrastaron tras reabrir. W fue 384,16 kN en uso general y 424,16 kN en almacenaje. Diferencia máxima entre componentes espectrales antes y después de reabrir menor de 5 × 10⁻¹¹ kN o kN·m. Se conservaron los 42 vectores estáticos de cada ensayo. No se ha validado la ductilidad del sistema ni la clasificación de regularidad.

   **3.2.3 · Análisis modal y escalamiento contrastados con ETABS 23.3.2.4670.** Dos copias ficticias del modelo de losas mixtas en uso general, con los supuestos de Quito anteriores y pórticos especiales de hormigón sin muros como hipótesis para ambos ejes. Altura 6 m, Ta aproximado 0,27587 s, seis modos obtenidos de doce solicitados, períodos de 0,17109 a 0,05631 s y masa acumulada horizontal del 100 % en X e Y. El modo 1 participa con 71,82 % en Y y el 2 con 85,45 % en X.

   - Regular, V estático 91,461 kN. De 71,717 y 62,077 kN a 73,169 kN en ambos ejes.
   - Irregular declarado únicamente para probar el umbral, ΦP = 0,9 y ΦE = 1. V estático 101,623 kN. De 79,686 y 68,975 kN a 86,380 kN en ambos ejes.
   - Tras reabrir y recalcular, diferencias máximas inferiores a 6 × 10⁻¹⁵ s y 4 × 10⁻¹¹ kN o kN·m. Tolerancia de respuestas de 10⁻⁵ sobre el mayor entre uno y el valor absoluto de referencia. Se cotejaron además 42 vectores estáticos por copia. La siguiente etapa extiende este ensayo al segundo orden.

   **3.2.4 · Revisión por piso contrastada en ETABS 23.3.2.4670.** Copia ficticia de losas mixtas con las hipótesis regulares anteriores, 0,5 Ig en vigas y 0,8 Ig en columnas, secciones rectangulares sin ancho colaborante. W = 384,16 kN y D + L = 544,16 kN. Se contrastaron diez casos espectrales y ocho combinaciones SRSS. El primer piso en Y necesitó Ax de 1,266 y 1,527, con centros desplazados +506,4 y −611,0 mm. Deriva inelástica máxima 0,3075 % en el segundo piso en Y. Qi máximo 0,003315. El método 2 dio 0,18799 s en X y 0,20228 s en Y, sin cambio del cortante de referencia. Los 42 vectores de apoyo estáticos se comprobaron con la referencia de columnas agrietadas. Deben justificarse la regularidad, los coeficientes de planta, las secciones efectivas y la convergencia antes de adoptar un diseño.

   **3.2.5 · Clasificación y convergencia con secciones fijas.** En la copia de losas mixtas, con último nivel declarado como cubierta liviana, ETABS 23.3.2.4670 devolvió una relación máxima de derivas de extremos de 1,4831 en Y del nivel 1 (P1). El ancho resistente en X pasó de 8 a 4 m (E3). La segunda iteración conservó los períodos 0,18799 y 0,20228 s. Con ΦP y ΦE de 0,90 y el mínimo del 85 %, V estático pasó de 91,461 a 112,915 kN y los diez casos espectrales alcanzaron 95,977 kN tras reabrir. Deriva inelástica máxima de 0,4035 %. Se cotejaron 42 vectores de apoyo de la estática. El ejemplo sin armado deja pendientes la rigidez en el plano y la capacidad lateral por piso. No acredita el diseño de secciones ni la aplicabilidad del R asumido.

   **Cierre 3.2.5 · Ensayo con armado declarado y membranas equivalentes.** Otra copia con ocho barras de 20 mm, estribos de 10 mm cada 100 mm, recubrimiento de 40 mm y fy de 420 MPa dio 706,26 y 450,85 kN de resistencia estimada por piso en cada eje. Sin indicación de piso débil. Se cotejaron los 20 axiales extremos con S en ETABS 23.3.2.4670 y los momentos mediante integración independiente. Las probetas dieron 1 250 000 kN/m para 120 mm y 625 000 kN/m para 60 mm. Nexo obtuvo +50 % en X y −66,67 % en Y respecto del piso superior. Se activó P3 en Y. P1 y P3 comparten penalización, por lo que se mantienen ΦP = ΦE = 0,90. Queda fuera de este ensayo la validación mediante pushover y el contraste de diafragmas completos semirrígidos.

2. **3.2 · P1. Acciones y dinámica por proyecto.** Documentar norma y edición aplicables, masas, diafragmas, parámetros del sitio, regularidad, participación, escalamiento, derivas, torsión y segundo orden. Contrastar un edificio regular y uno irregular. Impedir que una envolvente de máximos se interprete como un vector simultáneo.
3. **3.3 · P1. Diseño de la superestructura.** Generalizar las comprobaciones de acero y sus longitudes de estabilidad. Incorporar después vigas y columnas de hormigón y, por separado, losas. Cada cambio de sección debe producir una nueva revisión y repetir los cálculos afectados.
   **3.3.1 · Estabilidad por barra, contraste parcial.** Se incorporaron longitudes independientes, clasificación local y resistencias de I simétricas, RHS y CHS. Con ETABS 23.3.2.4670, AISC 360-10 LRFD, K = 1, longitudes entre nodos, Cb = 1 y Fu ficticio de 450 MPa se cotejaron 29 barras del galpón con viento y 32 del edificio de cuatro pisos solo a gravedad. Coinciden las 61 combinaciones gobernantes de interacción. Con tolerancia experimental absoluta de 0,01 en PMM coinciden 29/29 y 30/32. B401 y B421 dan 0,13144 frente a 0,14392 de ETABS pese a coincidir los 320 vectores de esfuerzos del edificio. Estas diferencias corresponden a la primera corrida.

   **Cierre 3.3.1.** El factor de alternancia de ETABS de 0,75 explica el incremento en el centro de B401 y B421. Con Cb = 1, el cotejo de H1 da 0,151747 frente a 0,143919, con la contribución axial conservada en Nexo. Las 61 barras quedan dentro de la tolerancia absoluta original de 0,01 y se cotejan 2.615 vectores completos. De las 27 barras con torsión, 11 son RHS y 16 son I con verificación elástica acotada. Dos probetas RHS adicionales dan 0,32753 y 0,71672 frente a 0,33434 y 0,72356 en ETABS. La verificación de alabeo de I usa una referencia numérica propia. Quedan fuera la estabilidad global, el diseño sísmico por capacidad y la validación nativa de CHS y perfiles conformados. Véase [el alcance](../README.md#dimensionamiento-de-barras).

   **3.3.3.1 · Vigas de hormigón armado.** Ensayos ficticios en ETABS 23.3.2.4670 de viga simple, continua sobre columnas, pórtico, edificio de cinco plantas y losas mixtas. Se compararon las seis componentes de 576 vectores de 36 vigas con la superposición de los casos lineales, tolerancia absoluta de 10⁻⁷ en kN y kN·m. La viga simple de 5 m dio 79,65 kN·m y 63,72 kN en U2. Relectura de distancias a centros de 60 y 58 mm para 40 mm libres, estribo de 10 mm, barras superiores de 20 e inferiores de 16.

   **3.3.3.2 · Flexión de vigas.** Predimensionamiento automático y manual por cara. Cinco ensayos ficticios en ETABS 23.3.2.4670 con ACI 318-14, 36 vigas y 192 estaciones. Tolerancias de 10⁻⁶ m y 0,1 mm². La viga simple coincide en 561,16 mm² para U2 a mitad de luz. Queda por explicar la diferencia de hasta 9,92 mm² en los dos cortes sobre mínimos discrepantes de la continua y separar los aportes adicionales en losas mixtas. Ocho áreas de losas mixtas superan la selección por M3. El contraste opcional cubre esas áreas al exigirlas explícitamente. Pendiente validación de detalle.

   **3.3.3.3 · Cortante y estribos.** ETABS 23.3.2.4670, diseño ACI 318-14 sobre cinco copias ficticias y 36 vigas. La referencia de cortante aislado coincide en 182 de 192 registros con tolerancias de 10⁻⁶ m y 0,1 mm²/m. Coinciden 5/5 en la simple, 15/15 en la continua, 5/5 en el pórtico, 100/100 en el edificio y 57/67 en losas mixtas. El armado propuesto cubre Av/s en los 192 registros. Se estimó capacidad en 22 vigas. Quedan tres barras con liberaciones y once con losas. Próximo trabajo propuesto, resolver la interacción cortante–torsión, la identificación de los cortes repetidos y el aporte de la losa antes del detalle definitivo.

   **3.3.3.4 · Torsión e interacción V2–T.** Contraste nativo ETABS 23.3.2.4670 ACI 318-14 en 36 vigas. Coinciden los cuatro campos de acero en 5/5, 15/15, 5/5, 100/100 y 67/67 registros respectivamente. Tolerancias de 10⁻⁶ m, 0,1 mm²/m y 0,1 mm². Las diez diferencias se explican por el mínimo conjunto y los lados de cortes compartidos. En losas mixtas se activa la torsión en cuatro vigas. Pendientes de detalle el armado perimetral, su desarrollo, la contribución de losa y la revisión por capacidad con el armado definitivo.

   **3.3.3.5 · Detallado por vano.** 36 jaulas en cinco modelos. Las áreas provistas cubren 192 registros del diseño nativo ETABS 23.3.2.4670, ACI 318-14. Despiece local y comprobaciones geométricas independientes. Queda coordinar las barras pasantes entre vanos, verificar el núcleo con la armadura real de columnas y resolver cruces en nudos antes de fabricar.

   **3.3.3.6 · Columnas y nudos.** Predimensionamiento rectangular por deformaciones compatibles, armadura perimetral, confinamiento integral y revisión de nudos ortogonales. Contraste ETABS 23.3.2.4670 ACI 318-14 en cinco modelos, 38 columnas y 190 registros gravitatorios. Diferencia máxima absoluta del índice P–M2–M3 de 0,01234. C110 y C120 del ensayo continuo pasaron de 8Ø16 a 12Ø16. En copias independientes se aplicó 1 kN lateral por nudo de cubierta en X e Y por separado, con el último estado gravitatorio de resistencia, pórtico especial y categoría D solo como ensayo. Con las áreas de acero de viga releídas, 64 comparaciones direccionales en 34 nudos. Diferencias máximas de 0,0171 en jerarquía y 0,00049 en la referencia de cortante CSI. Quedan fuera cuatro extremos liberados. Pendientes las demandas sísmicas reales, el diseño por capacidad, la estabilidad global y el detalle conjunto de anclajes y empalmes.

   <a id="porticos-nec"></a>

   **3.3.3.7 · Diseño sísmico de pórticos de hormigón.** Primera revisión y alcance. [NEC-SE-HM 4.3.2 y 5.2](https://www.cicp-ec.com/documentos/NEC_2015/NEC_SE_HM_Hormigon_Armado.pdf#page=57) y [NEC-SE-DS 6.3.8](https://www.cicp-ec.com/documentos/NEC_2015/NEC_SE_DS_Peligro_Sismico.pdf#page=76).

   - Hipótesis de entrada. Pórticos ortogonales, columnas ascendentes por nivel sin giros, apoyos sin traslación, casos lineales unitarios D y L disponibles y dos sismos nodales independientes. Usar las combinaciones de resistencia con signo en cada eje. No se infieren signos de envolventes espectrales. R del proyecto o manual determina μ = R/2 en DBF. En DBD se proporciona μ.
   - P–Δ global. P proviene del corte de las columnas por D+L, V de las fuerzas superiores y Δ de desplazamientos ponderados por la distribución lateral. Confirmar que el promedio representa al centro de masas. Para Qi = PΔ/(Vh) menor que 0,10 se conserva la acción. Hasta 0,30 inclusive se multiplica solo E por 1/(1−Qi). Por encima se bloquea la revisión sísmica. P–δ local se trata aparte.
   - Para dos capas, M° = 1,25 As fy (d−d′). La primera versión usaba momentos combinados. La revisión vigente se describe al final de esta sección. ωf parte de 1 y sigue la figura 8 hasta volver a 1 en cubierta. Se compara SCP con la demanda combinada para dimensionar. En columnas se verifica φ° VE + 0,1 μ VE,base limitado por la doble curvatura con 1,25 fy y axial concurrente. Para la opción de columna corta se exige el mecanismo completo. También gobierna el cortante de análisis si es mayor. Vc = 0 en los estribos.
   - Ensayos ficticios en ETABS 23.3.2.4670. Zona II, Sierra, suelo C, meseta, I = ΦP = ΦE = 1, R = 8, W = D distribuido en pisos de igual peso y exponente 1, exclusivamente para probar transferencia. Se agregaron 1,2D + L ± E y 0,9D ± E por eje. Se reconstruyeron 22 920 componentes de resistencia con error inferior a 10⁻⁶ en kN y kN·m. Comparación independiente de derivas lineales y rigidez tangente tras D+L con P–Δ. El incremento máximo fue 2,03 %. Ningún Qi superó 0,022. Los umbrales de amplificación y bloqueo se prueban con datos sintéticos.
   - Se cotejaron 190 estaciones de 38 columnas con la disposición ensayada, incluso candidatos descartados, ACI 318-14 en ETABS. Tolerancias de asociación de 10⁻⁶ m y 1 mm². Diferencia absoluta máxima de 0,039 en el índice seccional de la combinación informada por CSI. Este cotejo no reproduce SCP ni demuestra cumplimiento NEC. El ensayo de viga simple tiene liberaciones, la continua tiene extremos liberados y el pórtico plano carece de inversión completa. Quedaron cuatro columnas del edificio y seis de losas mixtas sin solución en el catálogo.
   - Pendientes para proyecto real. Confirmar masa, rigidez fisurada, acciones ortogonales y torsión accidental, demanda en caras de nudo, sentidos sin inversión, participación de losa y análisis momento–curvatura con acero lateral. Quedan fuera de la comprobación de doble rótula las vigas liberadas y las de losas mixtas. Conservar el carácter provisional del armado.

   **Ampliación de 3.3.3.7 · Curvatura y redimensionamiento.** Las cifras anteriores son la línea base. El motor actual usa las coordenadas de todas las barras de la viga rectangular y calcula flexión pura en ambos sentidos. Integra la compresión por franjas, sin resistencia a tracción del hormigón. La ley adoptada es parabólica hasta 0,002 y constante a 0,85 f′c hasta 0,003. El acero es elastoplástico con fy nominal o 1,25 fy probable. Son hipótesis de estimación, sin calibración de confinamiento ni rotura. Se equilibran 30 estados por curva con tolerancia axial 10⁻⁵ kN. Se usa el máximo muestreado para el mecanismo y el cortante, y la tracción de las barras para el nudo.

   Solo se incorpora una franja declarada por borde de panel macizo, de igual hormigón, monolítico y enrasado. Se descuenta el alma. La entrada es uniforme para ambas direcciones y requiere barras desarrolladas. En el ensayo se supusieron 300 mm por lado, 393 y 251 mm²/m y centros a 30 mm de las caras. No se atribuye resistencia compuesta al deck. Para Vug en losas se toma la envolvente de los cortes de peso muerto adyacentes a d/2. Verificar discontinuidades de carga y caras de apoyo.

   Si la búsqueda de jaulas falla o el índice de cortante o jerarquía de un nudo supera la unidad, el motor aumenta ambas dimensiones en uno o dos pasos por familia, conservando las proporciones de incremento en milímetros. La raíz cúbica del índice orienta el ensayo a cuantía constante. El límite predeterminado de 900 mm es un control de Nexo. No se introduce un tope de φ° para conseguir convergencia. Cada cambio requiere una nueva estática y revisión de cargas. En el piloto se actualizó E proporcionalmente al peso muerto y se mantuvo la distribución ficticia por altura. No trasladar esta regla a otros proyectos.

   **Contraste de la ampliación.** ETABS 23.3.2.4670, ACI 318-14. Se recuperaron 192 estaciones de vigas y 190 de columnas. Diferencia máxima del índice seccional 0,02168. El contraste reconoce la suma de áreas tabuladas a una décima por barra cuando coinciden diámetro y disposición. Al incorporar los mínimos de ETABS se cubrieron las áreas superior, inferior y transversal de las 36 vigas. El edificio pasó de 16 a 20 columnas con solución a 500 mm. Losas mixtas tuvo 2, 2, 8, 4, 6 y 6 columnas con solución entre 400 y 900 mm en incrementos de 100 mm. Esta serie histórica no convergió y motivó la revisión del denominador. Los tamaños son ensayos ficticios.

   **3.3.3.7 · Inversión de momentos.** La [NEC-SE-HM 4.3.2](https://www.cicp-ec.com/documentos/NEC_2015/NEC_SE_HM_Hormigon_Armado.pdf#page=57) establece el cociente de sumas de capacidades y el mínimo SCP. Para interpretar Mreq se sigue el [criterio de Paulay, p. 12](https://www.caee.ca/5CCEEpdf/1%20-%20A%20Seismic%20Design%20Strategy%20For%20Hybrid%20Structures...%20T.%20Paulay.pdf#page=12). Se usa el momento elástico por la acción lateral de diseño aislada en el eje del nudo. Esta elección de modelación se debe confirmar para el sistema de cada proyecto.

   - Cada patrón debe contener el sismo de diseño en su escala física. El caso unitario aplica una vez ese patrón. El signo del coeficiente de combinación selecciona el sentido. Su magnitud y P–Δ intervienen en las acciones de diseño, sin duplicarlas en φ°. Se retienen las fuerzas completas de cada combinación. Una inversión de G ± E no modifica la capacidad de la cara que corresponde a ±E.
   - Por sentido se suman las capacidades probables de las caras activas y se divide por la suma de las magnitudes de M3 lateral. Se conserva el cociente bruto. El mínimo operativo de 1 evita reducir la demanda elástica. Para SCP se interpola entre extremos del mismo sentido. En la base se adopta el nudo superior. Para cortante se toma el mayor de los extremos de ese sentido. La envolvente de ambos sentidos es informativa.
   - Se admiten pórticos ortogonales y oblicuos, una o dos vigas por plano, extremos centrados sin giro, columnas verticales y patrones lineales X e Y con ambos sentidos. Una articulación se excluye. Las demandas laterales de hasta 10⁻⁶ kN·m, las caras incompatibles, los cortes ambiguos y los mecanismos incompletos requieren revisión. No se interpreta el signo de resultados espectrales sin correlación. Se evalúan desplazamientos I/J, reserva en cara y transferencia de la franja de deck. Siguen pendientes la localización inelástica, el detalle reforzado en cara, el comportamiento cíclico y la validación por proyecto. Ver README.
   - Referencias de revisión. [NEC-SE-HM §§ 4.2, 4.3 y 5.2](https://www.cicp-ec.com/documentos/NEC_2015/NEC_SE_HM_Hormigon_Armado.pdf), [Paulay, proyección al eje](https://www.caee.ca/5CCEEpdf/1%20-%20A%20Seismic%20Design%20Strategy%20For%20Hybrid%20Structures...%20T.%20Paulay.pdf#page=12) y [ensayo de losa compuesta SDI](https://sdi.org/wp-content/uploads/2023/07/ANSI-SDI-T-CD-2022-Test-Standard-for-Composite-Steel-Deck-Slabs.pdf). Las aproximaciones de proyección y transferencia son hipótesis de Nexo y requieren justificación específica.

   **Cotejo tras la corrección.** Cinco modelos ficticios, 38 columnas con solución, 128 sentidos en nudos resistentes y 190 estaciones de columna en ETABS 23.3.2.4670. En losas mixtas, con las áreas de viga de ETABS, el índice de cortante de nudo pasó de 1,181 a 1,120 y 0,907 para lados de 400, 450 y 500 mm. Tras repetir el diseño con las jaulas finales no cambió su distribución. La diferencia seccional máxima de los cinco ensayos fue 0,06098 antes de SCP. En el edificio y en losas mixtas los índices de diseño alcanzan 0,9996 y 0,9997 respectivamente. No hay margen para extrapolar el ensayo.

   **3.3.4.1 · Geometría, materiales, apoyos y clasificación de losas.** [NEC-SE-HM §7](https://www.cicp-ec.com/documentos/NEC_2015/NEC_SE_HM_Hormigon_Armado.pdf#page=80) remite al ACI 318. El filtro de proporciones toma como referencia el [comentario R13.6.1.2](https://inspectapedia.com/structure/Building_code_requirements_for_structural_concrete-ACI.pdf#page=228). El editor distingue geometría y dirección asignada. En losas mixtas ETABS 23.3.2.4670 conserva P1 ShellThin, P2 membrana Y y DECK_E en X. Los tres paños miden 4 × 4 m y recuperan f′c de 28 MPa. Revisar la hipótesis unidireccional de P2 y la ficha de la chapa.

   **3.3.4.2 · Losas macizas.** Predimensión y flexión por metro en el editor. En el ejemplo original U queda fuera de resistencia y se bloquea P2. Para el ensayo se añadió U simultánea a L en servicio y resistencia, con espesores de 140 y 200 mm y mallas de 500 y 250 mm. ETABS 23.3.2 muestra sensibilidad de M22 en la esquina de P1. SAFE 23.3.2 estudia paños aislados con apoyos simples. Pendientes continuidad, cortante, deformaciones, anclajes y validación de las hipótesis. Los contrastes externos solo aumentan la demanda y se introducen manualmente.

   **Cierre numérico de 3.3.4.2.** P1, mallas de 64, 256, 1024 y 1444 elementos. Entre las dos últimas se cumplieron los 24 contrastes de franjas, aunque el pico M22 de esquina pasó de −20,46 a −22,95 kN·m/m. En P2 la membrana se contrastó por reparto de carga. En SAFE 23.3.2 con ACI 318-19 se recuperaron seis franjas por paño y malla. Las reacciones R2 fueron 339,264 y 282,368 kN. La comparación de flexión de centro de vano excluye torsión. La demanda de diseño de SAFE se lee por separado. Ver [criterio CSI de franjas](https://web.wiki.csiamerica.com/wiki/spaces/safe/pages/1802858/Design%2BFAQ) y [unidireccionalidad](https://web.wiki.csiamerica.com/wiki/spaces/safe/pages/1803017/One-way%2Bslabs).
   - Tolerancia de ensayo entre mallas por magnitud, el mayor de 5 % del resultado fino y 0,25 kN·m/m o 5 mm²/m según corresponda. Para equilibrio se exige diferencia menor que 0,01 kN. Son criterios de control numérico del proyecto. La convergencia de franjas no valida el pico ni la equivalencia de los modelos.

4. **3.4 · P2. Más cimentaciones.** Detectar primero excentricidad, pérdida de contacto, solapes y linderos. Desarrollar zapatas excéntricas, combinadas y vigas de enlace en ese orden, cada una con referencias independientes y contraste de malla. Evaluar losas de cimentación después.

### Fase 4 · Producción y distribución

- **4.1 · P2. Documentación gráfica.** Ampliar el DXF de ejes con plantas, cortes, cotas, marcas de pernos, despieces y cantidades. Verificar que memoria, visor y dibujo correspondan a la misma revisión.
- **4.2 · P2. Productividad.** Edición por lotes, filtros de incidencias, navegación desde cada alerta al elemento y comparación de alternativas con restricciones de fabricación. Medir tiempos en un edificio mayor antes de optimizar.
- **4.3 · Continua.** Antes de cada publicación, ejecutar pruebas automáticas, recorridos de navegador y ensayos nativos según los conectores afectados. Probar el portable en Windows limpio, recuperación después de cancelar, ausencia de licencia y conservación de sesiones abiertas. Excluir resultados locales y datos particulares del paquete.

### Reglas de avance

- P0 condiciona la confianza en el recorrido actual. P1 amplía su utilidad. P2 se inicia cuando las entradas y comprobaciones de las que depende son estables.
- El informe puede avanzar en paralelo a las plantillas. La transferencia de edificios puede ensayarse en paralelo al detalle de Connection una vez fijado el contrato de acciones de 2.1.
- Una prueba automática comprueba el comportamiento del programa. El cotejo nativo comprueba la transferencia y las magnitudes contrastadas. La adopción de un detalle requiere revisar sus hipótesis, normativa y documentación del proyecto.
- Mantener una matriz por ensayo con modelo ficticio, revisión, huellas, versiones, referencia, tolerancia, resultado y pendientes. Conservar los archivos nativos en el almacenamiento local del ensayo.

Referencias internas · [Cierre de fase 1](cierre-fase-1.md) · [Zapatas en SAFE](zapatas-safe.md) · [Dinámica](validacion-dinamica-nec.md) · [Alcance de anclajes](../README.md#anclajes-al-hormigón-por-columna)

## Fase 1.8 en 0.27.0 · Consolidación local

[Cierre técnico de fase 1](cierre-fase-1.md). Se resolvió la sensibilidad observada en el galpón y se incorporaron cuatro placas al ejemplo. Para el perfil R se necesita una familia de conexión diferente y datos de anclaje documentados. La alternativa de ensayo R950 no sustituye el detalle original.

[Pruebas integrales de dos columnas y galpón](entrega-0.27.0.md). Se cubren la conservación del proyecto, el estado de los resultados, los espacios de IDEA y SAFE y la representación 3D de cimentaciones. La publicación del portable y su prueba en una instalación limpia quedan pendientes.

## Antecedentes

La [lista de entregas pendientes de ETABS](pendientes-etabs.md) ordena el trabajo desde el arranque visible y la transferencia del enrase hasta el cierre estático, la importación inversa, la dinámica y el diseño.

## Incorporación 0.17.0: geometría y propiedades

Disponibles creación/captura de nodos y barras, apoyos predefinidos y liberaciones, edición múltiple de perfiles/materiales, biblioteca del proyecto y losas por paño con una/dos direcciones y sentido X/Y. Disposición y enrase se preparan en formato 0.8; su cálculo y transferencia se rechazan hasta validar el adaptador. Prioridades: revisión visual real del editor, validación nativa de inserción/excentricidad y ampliación contrastada de losas. No se añade solver bidireccional ni diseño de conexiones. [Alcance](entrega-0.17.0.md).

## Incorporación 0.16.0: espacio de trabajo y curvatura

Nueva interfaz, comparación cortante/momento vertical u horizontal, perfiles UX/UY/UZ y giros de extremos. Deformada global y mapas de desplazamiento con reconstrucción de curvatura interior de barras prismáticas lineales. Referencias cerradas independientes y consistencia de las 682 respuestas del piloto. Pendientes curva interior P-Delta, placas/losas, máximos continuos, resultados importados y comprobaciones normativas de servicio. [Alcance](entrega-0.16.0.md).

## Incorporación 0.15.0: consulta gráfica por elemento

Disponibles selección, doble clic, menú contextual y diagramas de barras con casos/combinaciones aprobados. Deformada de extremos nodales, con escala y límites visibles. Pendientes curvatura/flechas interiores, esfuerzos de placa, resultados importados y gráficos globales. [Alcance](entrega-0.15.0.md).

## Incorporación 0.14.0: lectura inversa

Disponible ETABS → Nexo como borrador con vista previa e historial. Piloto de vivienda leído con geometría, deck y entradas estáticas compatibles; sin equivalencia de cálculo. Siguiente trabajo de esta línea: representar las asignaciones pendientes, probar más familias y retirar el bloqueo únicamente cuando una comparación completa lo justifique. [Alcance](entrega-0.14.0.md).

Estado al 21 de noviembre de 2026, aplicación 0.17.1. Los números publicados identifican entregas reales. Las etapas pendientes se expresan por alcance.

## Trabajo conservado

| Bloque | Estado comprobado | Evidencia |
| --- | --- | --- |
| Modelo y persistencia | Contrato, edición, historial, archivo portátil y recuperación local | Entrega 0.2.0; revisión de navegador y reapertura en 0.9.0 |
| ETABS geométrico | Transferencia/lectura de nodos, barras y propiedades; guardado/reapertura | Entregas 0.3.x |
| Preparación de acciones | Configuración de patrones, cargas, casos y combinaciones con fuentes | Entrega 0.4.0; el modo de cálculo limita el alcance transferible |
| Estática lineal | Fuerzas nodales/uniformes, peso propio, resultados internos y combinaciones | Entregas 0.5.0 y 0.6.0 |
| Pórticos y continuidad | Acero/hormigón elástico y liberaciones M2/M3 | Entrega 0.7.0 |
| Segundo orden | P-Delta, derivas declaradas, peso propio/distribuidas, referencia independiente y rechazo adverso real | Entregas 0.8.0 y 0.9.0 |
| Rigideces declaradas | Seis factores por barra con fuente, peso inalterado y lectura persistida; ensayo de acero/hormigón en dos planos | Entrega 0.10.0; no prescribe factores NEC |
| Torsión lineal de barras | Rectángulos macizos, dos orientaciones/mallas, factores J e inversión/escala; referencia de Saint-Venant | Entrega 0.11.0; no cubre alabeo, diseño o torsión global de edificios |
| Integridad | Un escritor, estados definitivos coherentes y huella del EDB | Entrega 0.8.1, conservada en 0.9.0 |

## Piloto incorporado en 0.13.0

La vivienda ficticia de dos plantas ya incorpora pórticos 3D, vigas secundarias, 16 paños filled deck y diafragmas rígidos declarados. Se contrastó su reparto de gravedad con una referencia tributaria y se probaron sesión única/respaldo. Las etapas 1 y 2 se cubren para este alcance acotado; las restantes familias de losa aún no tienen cálculo adaptado. [Ficha y límites](entrega-0.13.0.md).

## Pendientes para cerrar el alcance estático

La estática general de edificios todavía no está cerrada. Los siguientes pasos deben tener entradas, hipótesis, referencias, tolerancias y evidencia propias:

1. **Ampliar el piloto y su validación:** el ejemplo 0.13.0 es un punto de partida; completar un edificio de acero representativo, sistema resistente, perfiles, apoyos y qué partes del hormigón se incluyen. Documentar límites de conectividad 3D y comportamiento fuera del plano. Los pórticos planos actuales son referencias parciales.
2. **Rigideces y servicio:** los factores declarados ya se transfieren y comprueban; falta fijar hipótesis de rigidez/fisuración, deformaciones y combinaciones con edición y capítulos NEC revisados. Implementar explícitamente los datos que hoy se rechazan; no convertir umbrales ficticios de ensayo en reglas normativas.
3. **Ampliar cargas de piso:** filled deck y diafragmas rígidos del piloto ya se transfieren; faltan otras losas, aberturas y mallado/semirrigidez contrastados. Validar conservación de cargas, apoyos, conectividad y resultados con referencias separadas.
4. **Aceptación y documentación:** ampliar la validación de arranque automático de 0.12.0 a la ruta con aviso (el recorrido sin aviso ya pasó desde el botón) e investigar la inicialización intermitente de ETABS y completar revisión visual del HTML/impresión, ejecutar el recorrido de transferencia desde botones sobre un ejemplo autorizado y revisar el piloto con criterios de ingeniería. Conservar archivos, versión del motor, hipótesis, entradas y resultados.

Cada bloque se cierra con pruebas y revisión. La convergencia o ausencia de autovalores negativos no certifica estabilidad global ni capacidad. Un resultado comprobado para un ejemplo tampoco valida otro proyecto.

## Etapas posteriores

| Etapa | Resultado esperado | Criterio de cierre |
| --- | --- | --- |
| Dinámica | Fuente de masas, modal y espectral según alcance normativo elegido | Masas, modos, participación, escalamiento y combinaciones con referencias verificadas |
| Diseño de acero | Comprobaciones y propuestas de secciones trazables | Referencia normativa, entradas y cálculo por comprobación; alternativas aceptadas se recalculan |
| Diseño de hormigón | Rigideces, resistencia y armado de elementos seleccionados | Casos específicos y transferencia de esfuerzos revisados; cimentaciones/superficies como alcances explícitos |
| CAD y memoria | Reportes, cuadros y DXF ampliado; evaluación de DWG | Dibujos vinculados a una revisión y comprobados en CAD; el DXF actual solo contiene ejes |
| Piloto y distribución | Instalación, recuperación, compatibilidad y manuales | Criterios publicados cumplidos y revisión estructural documentada |

Las conexiones, placas base, anclajes y elementos compuestos requieren alcances propios. Verificar una barra no comprueba sus uniones. Git local conserva versiones; una copia independiente añade protección frente a pérdida del disco.

La [entrega 0.13.0](entrega-0.13.0.md) reúne el estado técnico actual y conserva las evidencias anteriores. No hay coeficientes NEC validados ni una edición normativa seleccionada automáticamente.
