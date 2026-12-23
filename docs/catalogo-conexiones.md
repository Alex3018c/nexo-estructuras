# 2.4 · Catálogo de conexiones y retorno desde IDEA

## Recorrido en Nexo

En Revisión → IDEA → Catálogo de conexiones se recupera una estática aprobada de las entradas actuales. La vista distingue el vector simultáneo del extremo I, la resultante de un nudo compartido y las acciones requeridas. Solo los efectos de columna se preparan para la columna aislada.

1. Revisar el croquis XY, el perfil, el acero, la placa, la cabeza, los pernos, la soldadura y los rigidizadores. Consultar las comprobaciones por estado. El JSON conserva la geometría, cargas, resultados preliminares y sus huellas.
2. Pulsar **Preparar lote editable** y **Abrir carpeta del lote**. Se crea una subcarpeta por columna. El botón de cada columna abre su propia carpeta. La carpeta se reutiliza para el mismo catálogo. Volver a preparar no sustituye el trabajo guardado. Las exportaciones originales verificadas permanecen separadas.
3. Abrir la copia en Connection. Consulta la [configuración de Nexo BP1](plantilla-idea.md). CONTROL usa BP1 con U1. En BP4R y BP8R distingue el proyecto reforzado del archivo de inicio SIN-PLACA, que solo lleva perfil, posición y efectos. Antes de calcular verifica placa, materiales, bloque, pernos, cabezas, rigidizadores, soldaduras, ejes, transmisión del nudo, holguras y estados gobernantes.
4. Calcular en Connection y guardar sobre la copia editable con el mismo nombre. Una modificación del archivo no acredita que se haya calculado. Si hay un CSV externo, colocarlo junto al archivo o en la raíz del lote y pulsar **Leer CSV y tabla manual**. La vista presenta las primeras 200 filas por CSV (hasta ocho por carpeta, 2 MiB por archivo), sin atribuir automáticamente sus valores a una combinación o versión. Verificar encabezados, unidades y origen. El programa admite coma, tabulador o punto y coma como separador.
5. Como alternativa manual, usar **Preparar retorno manual** tras guardar la copia modificada. Completar la tabla TSV de la columna por efecto, conservando los identificadores y la huella del archivo. Escribir 85 para 85 % y dejar vacías las comprobaciones desconocidas. Guardar como texto tabulado UTF-8 y pulsar **Leer CSV y tabla manual**. Nexo separa los datos transcritos del cálculo propio. Cambiar el archivo desactiva la tabla anterior.

La generación opcional de proyectos usa las bibliotecas locales de IDEA 26.1.0.5973, una plantilla de huella conocida y una plaza válida. La aplicación no ejecuta la API REST de IDEA para este flujo. La lectura y escritura del proyecto no ejecutan el solver.

## Lectura automática local

La ficha visible del catálogo revisa las copias cada diez segundos tras finalizar cada consulta. Para importar un cálculo hecho en una copia aparte, colocar `calculado.ideaCon` en la carpeta de la columna mientras el archivo editable siga idéntico al original. Una edición del archivo principal tiene prioridad. Conservar el original sellado. Solo usar archivos de confianza. Es posible descargar las lecturas del lote en JSON.

Se usa la biblioteca de archivos de IDEA 26.1.0.5973 instalada localmente y PowerShell 7. Se extrae una copia temporal, sin abrir Connection ni llamar a su servicio REST. El resumen XML del propio proyecto basta, sin el archivo auxiliar Archiv. Se comprueban identidad, sección, columna, efectos y sus seis componentes (0,005 N o N·m), revisión y huellas. Una fila global conserva su alcance. Una comprobación omitida queda fuera de los estados satisfactorios. El resumen guardado puede no describir ediciones posteriores al cálculo. Recalcular y guardar tras cada cambio. La lectura no aprueba la unión ni modifica su diseño.

**Cotejo del 18 de diciembre de 2026.** Se releyeron 63 efectos de las seis copias. Solo CONTROL tenía resumen nativo. El usuario ejecutó el dimensionamiento de soldaduras en Connection. En BASE2 se registró WeldFullStrength. Los parámetros 25, 105, 32 y 33 de BP1 cambiaron de 6/6/6/6 a 9/6/0/0 mm. El campo 103 permaneció en 6 mm. No inferir la distribución física de los filetes solo por sus identificadores. El 34,9 % corresponde al detalle guardado. Los anclajes dieron 42,0 %, el bloque 3,2 % y las placas 0,0 < 5,0 %. Pandeo omitido. BP1 incluye solo U1. Para COL y los cuatro apoyos del galpón se verificó la detección de proyectos sin placa. BP4R y BP8R siguen sin equivalencia completa acreditada en IDEA.

## Control general de filetes

El cálculo independiente admite una o dos caras, espesor de pieza, cateto, Fy, FEXX y demanda lineal en N/mm. Para filetes iguales a 90° con carga uniforme se compara la fluencia bruta por mm (0,90 Fy t) con la resistencia lineal del metal de aporte (caras × 0,707 × cateto × 0,75 × 0,60 FEXX). El cateto teórico se redondea al milímetro superior. Es un filtro LRFD sin incremento direccional basado en [AISC 360, D2 y J2](https://www.aisc.org/globalassets/aisc/publications/standards/a360-16-spec-and-commentary_june-2018.pdf). El aviso de borde t − 2 mm es orientativo. No cubre mínimos y máximos normativos completos, excentricidades, longitud efectiva, metal base, fatiga ni diseño sísmico NEC.

El catálogo aplica el filtro a los espesores disponibles del piloto para dos caras, Fy 345 MPa y FEXX 490 MPa. En las reforzadas el cateto de proyecto corresponde al rigidizador. La referencia de fluencia es independiente del cálculo por demanda. No se impone al exportador ni reproduce el algoritmo de [dimensionamiento de IDEA](https://www.ideastatica.com/support-center/support-center-knowledge-base/weld-sizing). La lectura de archivos está limitada a proyectos individuales derivados de las exportaciones de placa base de Nexo.

## Sin interfaz ni instalación de IDEA

Ejecutar desde la raíz con un modelo asignado y estática sellada disponible en Nexo.

```powershell
node scripts/catalogo-idea.js "ruta/al/proyecto.estruct"
```

Se admiten varios modelos. Cada ejecución crea su salida en `results-local/idea-catalog/`. Incluye catálogo JSON, controles de Nexo en TSV, contornos DXF y una tabla numérica por columna sin encabezado en orden N, Vy, Vz, Mx, My, Mz, en kN y kN·m. Revisar el orden y unidades del proyecto destino antes de usar [XLS Import](https://www.ideastatica.com/support-center/how-to-import-load-effects-from-excel-sheet). Los DXF de cuatro líneas son contornos rectangulares en milímetros para [placas poligonales](https://www.ideastatica.com/support-center/support-center-knowledge-base/how-to-import-a-plate-from-dxf). No incluyen taladros ni crean por sí solos anclajes, uniones o soldaduras. Las coordenadas y espesores están en el catálogo. Evitar duplicar cargas ya presentes en los proyectos de inicio.

La [herramienta por lotes de IDEA](https://www.ideastatica.com/support-center/support-center-knowledge-base/bulk-calculation-tool) documenta una operación interactiva de carga y cálculo con salida CSV. No se ha verificado una ejecución desatendida del motor de Connection sin API.

## Alternativa por lotes con dependencia de la API REST de IDEA

En **Revisión → IDEA → Catálogo de conexiones**, preparar primero el lote editable. Completar la conexión en la copia de trabajo antes de enviarla. Los proyectos de inicio BP4R y BP8R sin modificar se excluyen. Un archivo modificado sigue requiriendo revisión de geometría y cargas.

1. **Iniciar cálculo por lotes** prepara una carpeta aislada bajo `results-local/idea-runs/` y solicita abrir CalculationBulkTool. La carpeta de entrada aparece en Nexo. Las copias editables y exportaciones originales permanecen separadas.
2. Seleccionar en la herramienta la instalación local de IDEA y la carpeta indicada por Nexo. Usar **Load Projects Item** y después **Calculate and Export**. Se requiere una licencia operativa de Connection.
3. Nexo consulta la salida cada diez segundos mientras se mantenga abierta la ficha. **Recuperar último lote** permite retomar la lectura. Se muestran los CSV y los avisos de FailedProjects. Se conservan las unidades y los encabezados externos. Solo se vinculan columnas cuando el identificador de proyecto coincide inequívocamente con el nombre de archivo preparado. Los resultados no asociados necesitan cotejo manual. La descarga JSON incluye todas las filas.
4. La vinculación exige la misma entrada de Nexo y las mismas huellas de las copias editables y de cálculo. Si cambian los archivos, revisar los resultados originales en su carpeta antes de iniciar un lote nuevo. No interpretar la aparición de un CSV como conformidad estructural.

La ruta local se configura en `results-local/idea-bulk.json` mediante el campo `executable`, relativo a la raíz o absoluto. No se incluye el programa de terceros en la distribución. El conector comprueba la huella SHA-256 de CalculationBulkTool.exe 1.0.0.0, B617D2AA3E46A330FDCD7C8DC00DCF8399877AA7B220C3609C4EEB0DE5A21545. La huella identifica la descarga y no sustituye una firma digital.

Prueba local con las dos columnas y el galpón del 17 de diciembre de 2026. Se verificaron las seis copias y la exclusión de los cinco inicios sin placa. La lectura de CSV, errores y archivos alterados se ensayó con datos simulados. Falta verificar la ejecución nativa y su formato de salida.

## Evidencia de los ensayos ficticios

| Columnas | Familia | Efectos releídos por columna | Control local de Nexo |
| --- | --- | ---: | --- |
| CONTROL | BP1 | 1 | U1 · anclaje al hormigón · 0,831 |
| COL | BP8R M | 2 | U2 · soldadura · 0,851 |
| P0BLML y P1BLML | BP4R C | 15 | V_U1 · geometría · 0,640 |
| P0BRMR y P1BRMR | BP8R E | 15 | V_U1 · geometría · 0,926 |

Se reutilizaron las revisiones 7 y 5 verificadas de ETABS 23.3.2.4670. Las bibliotecas de Connection escribieron y releyeron los seis proyectos. Se cotejaron los perfiles I, las coordenadas y los seis esfuerzos de cada efecto, con tolerancias de 10⁻⁸ m y 0,005 N o N·m. V_U1 se identifica como U1 y conserva la referencia original. DXFLib de IDEA releyó los 38 contornos y se verificaron cierre y longitudes. Chrome comprobó el catálogo y la preparación de ambos lotes. La transcripción manual se probó con datos simulados.

**Ensayo reforzado R2 (18 de diciembre de 2026).** Con `node scripts/ensayo-conexiones.js dos.estruct galpon.estruct` y las bibliotecas locales de Connection 26.1 se generaron y releyeron seis proyectos con 63 efectos sin REST. En COL, la primera apertura falló en BP1 y las 16 soldaduras. La variante E recuperó la placa y las soldaduras de pie. R2 conserva el modo OpenModel de BP1, asigna identificadores propios a las operaciones y usa las referencias nativas de las alas. La captura de COL R2 muestra BP1, anclajes, SP1–SP8, cordones de pie y verticales, U1 y U2 sin los avisos iniciales.

**CONTROL R3.** En la placa BP1 asignada se sustituye la malla relativa al perfil por una cuadrícula simétrica respecto de los ejes. Para BASE2 se releyeron los semipasos de 150 mm, barras de 19,05 mm, agujeros de 22 mm, empotramiento de 190,5 mm, anclaje preinstalado con arandela circular de 32 mm y altura de cabeza de 12 mm en el conjunto. Se parametrizaron márgenes de 125 y 75 mm para un pedestal de 650 × 650 × 600 mm. La captura de BP1 en Connection confirma márgenes de 125 y 75 mm, bloque de 650 × 650 × 600 mm, placa de 28 mm, arandela circular de 32 mm, cotas de 150 mm, empotramiento mostrado como 191 mm y filetes E70xx de 6 mm en alas y alma. El agujero y la altura de cabeza solo se cotejaron en los datos del archivo. Falta comprobar la equivalencia mecánica de la cabeza.

**BP4R R3.** En P0BLML R2, Connection dibujó pernos fuera de la placa aunque la suma de los ángulos polares guardados reproducía las coordenadas previstas. No usar los BP4R R2 para cálculo. P0BLML y P1BLML R3 se generaron con cuadrícula cartesiana simétrica respecto de los ejes. Se releyeron cuatro distancias de 305 mm, una placa de 760 × 760 × 25 mm, cuatro cartelas, ocho soldaduras de cartela y 15 efectos por columna. El catálogo sitúa cada centro a 75 mm de los dos bordes próximos. Las capturas de P0BLML y P1BLML R3 muestran los cuatro pernos sobre la placa y las cuatro entradas de 305 mm. En P1BLML se confirmó el archivo por SHA-256 y se releyó la cuadrícula cartesiana simétrica respecto de ambos ejes. Las posiciones estimadas en planta usando el contorno de 760 mm difieren menos de 3 mm por coordenada de (±305, ±305) mm. Es una estimación gráfica, sin valor de tolerancia constructiva. Las cotas auxiliares 910 y 860 mm suman al paso previsto de 610 mm el canto y el ancho del perfil. Confirmar el paso entre centros con la herramienta de medida de Connection antes de usar el detalle.

**BP8R R3.** La planta de P0BRMR R2 mostró un octógono regular de radio aproximado 465 mm en una placa de 900 mm de lado. La verificación anterior reconstruía los ángulos de entrada y no detectaba el reparto efectivo de Connection. No utilizar las BP8R R2 para cálculo, incluida COL. El ensayo local R3 usa ocho puntos del editor de anclajes. En P0BRMR y P1BRMR son (±375, ±275) y (±275, ±375) mm, con signos independientes. En COL son (±635, ±490) y (±490, ±635) mm. Se cotejaron los ocho puntos de cada archivo y los seis esfuerzos de cada uno de los 32 efectos de estas tres columnas.

**Revisión gráfica de BP8R.** La planta de P0BRMR R3 confirma dos anclajes por esquina dentro de la placa, sin avisos visibles. Al referir los centros de la captura a los lados de 900 mm, las coordenadas estimadas difieren en unos 4 mm o menos por componente respecto del catálogo. Es una comprobación gráfica aproximada. En P1BRMR R3 se confirmó la huella SHA-256 del archivo 06 y se releyeron los ocho centros del editor de BP1 sin REST. Cada punto coincide exactamente con el catálogo. La vista superior muestra dos pernos por esquina y difiere menos de 3 mm por coordenada al tomar como referencia la placa de 900 mm. Esa diferencia es una estimación gráfica, no una tolerancia de montaje. En COL R3 se comprobó la huella SHA-256 del archivo 01 y se releyeron localmente las ocho coordenadas individuales de BP1 y los seis esfuerzos de cada efecto U1 y U2. Coinciden con el catálogo. En la vista superior hay dos pernos por esquina. La diferencia gráfica máxima estimada es de 5,2 mm por componente al usar como referencia la placa de 1450 mm. El centro de cada perno queda a 90 mm del borde más cercano según las coordenadas guardadas.

**Cierre gráfico R3.** Se revisaron las capturas de los seis proyectos. Quedan pendientes el cotejo dimensional directo en Connection, el análisis de las uniones y el contraste de un retorno real de las reforzadas. Las relaciones demanda/capacidad de esta tabla son preliminares de Nexo. Ningún valor procede de un análisis de Connection.

## Predimensionamiento R4 con referencias calculadas

Se recuperaron los seis resúmenes de R3 y sus 63 efectos. No hubo fallos en las comprobaciones ejecutadas. El pandeo quedó omitido. Los máximos de anclajes y soldaduras fueron respectivamente 70,67 % y 51,73 % para COL y 53,95 % y 54,07 % para CONTROL. Los del galpón no superaron 19,34 % y 8,68 %. Son datos de R3 exclusivamente.

Ejecutar desde la raíz para evaluar una copia ficticia. Añadir el argumento `--generar` antes de la carpeta para escribir proyectos nuevos con la biblioteca local y la licencia de Connection. Puede repetirse la pareja de modelo e informe de cimentación.

```text
node scripts/optimizar-conexiones.js carpeta-r3 modelo.estruct informe-cimentacion.json
```

La carpeta debe contener los archivos numerados calculados y sus originales .ideaCon.backup identificables en las exportaciones locales. Se comprueban las huellas de la estática y la identidad del detalle, la sección, los esfuerzos y los parámetros originales. Se usan los parámetros de suelo del informe del mismo modelo. El ensayo guarda el plan y optimizacion.json en una carpeta nueva. Con generación añade proyectos y relectura.json. No se cambia el modelo ni se transfieren resultados calculados a otra variante.

- Se habilita la búsqueda compacta si anclaje, bloque y soldadura de la referencia están por debajo del 50 %. Las variantes buscan un índice local máximo de 0,90. Estos umbrales y los límites geométricos de las cartelas son decisiones de ensayo. No sustituyen la revisión de estabilidad ni constituyen mínimos normativos.
- La selección prioriza masa estimada de placas, cartelas y vástagos, con control de hormigón y acero conjuntos. Se ensayan opciones discretas y se conserva la más ligera por patrón antes del cotejo de cimentación. No se garantiza el óptimo global.
- En COL se proponen 55 mm de placa en lugar de 60. CONTROL conserva BP1. En el galpón se propone BP4R C de 760 × 760 × 19 mm con cuatro cartelas de 275 × 12 mm (altura y espesor), filetes de 8 mm, cuatro barras de 31,75 mm embebidas 300 mm y pedestal cúbico de 950 mm. P0BRMR y P1BRMR cambian de familia.
- Los 63 vectores exportados coinciden con R3 a 0,005 N o N·m. CONTROL conserva solo U1 porque U2 es nulo. Las 15 resultantes de nudo por apoyo del galpón se evaluaron por separado. En P0BL y P0BR gobiernan esas resultantes. Los archivos representan los efectos de columna.
- La relectura es de entradas. Repetir cálculo y pandeo en Connection y análisis de cimentación en SAFE. Faltan demandas de capacidad del sistema sismorresistente y conexiones concurrentes, certificación de anclajes, acceso y soldadura oblicua. Ver [NEC-SE-AC](https://www.habitatyvivienda.gob.ec/wp-content/uploads/2023/03/9.-NEC-SE-AC-Estructuras-de-Acero.pdf#page=47), [NEC-SE-HM](https://www.habitatyvivienda.gob.ec/wp-content/uploads/2023/03/8.-NEC-SE-HM-Hormigon-Armado.pdf) y [criterios de la fase 2.2](cierre-fase-2.2.md).
