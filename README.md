# Nexo Estructuras

Aplicación local de código abierto para preparar modelos estructurales de acero y hormigón, visualizar geometría y revisar resultados de análisis. Incluye modelos de demostración editables en formato `.estruct`.

## Empezar

**Windows x64** · Descarga el [ZIP portable de la versión 0.27.0](https://github.com/Alex3018c/nexo-estructuras/releases/download/v0.27.0/Nexo-0.27.0-Portable-Windows-x64.zip), extrae todos los archivos y abre **Abrir-Nexo.cmd**. Incluye Node.js. Cierra la ventana del servidor para salir.

Para ejecutar desde el código fuente necesitas Node.js 24 o posterior. Ejecuta `npm start` o `node server.js` y abre [Nexo en tu equipo](http://127.0.0.1:4173). La aplicación escucha en la interfaz local y no utiliza dependencias npm.

- Abre un ejemplo desde **Proyecto** o importa un archivo `.estruct`.
- Usa **Modelo** para editar nodos, barras, apoyos, secciones y losas.
- Usa **Cálculo** para definir cargas, casos y combinaciones.
- Guarda una copia editable del proyecto o exporta sus ejes en DXF.

## Conectores

- **ETABS.** Requiere Windows, PowerShell 7 y una instalación con licencia de ETABS. La compilación de referencia es 23.3.2.4670. Usa `node scripts/launch-nexo.js` o **Abrir-Nexo.cmd**. Si la detección automática no encuentra el ejecutable, configura la ruta de tu instalación en `ETABS-local.txt` o mediante `NEXO_ETABS_PATH`. [Guía del conector](connectors/etabs/README.md)
- **IDEA StatiCa Connection.** La exportación BP1 usa las bibliotecas locales de IDEA 26.1.0.5973 y una plantilla compatible. Crea `results-local/idea-local.json` con las rutas absolutas `installation` y `template` de tu propia instalación y plantilla cotejada. Nexo comprueba la huella de la plantilla. ETABS, IDEA y sus plantillas propietarias se obtienen por separado.

- **SAFE.** El análisis nativo requiere SAFE 23 con licencia y PowerShell 7. Cierra SAFE antes de transferir. Conserva una copia de tus archivos y ensaya primero con modelos ficticios.

En **Modelo → Asignar placas base**, asigna BP1 a las columnas y completa la geometría disponible y las resistencias de diseño documentadas. Tras calcular el proyecto actual, abre **Revisión → Placas base y exportación a IDEA**. El lote prepara los datos de cada extremo I, revisa U1 y las combinaciones de resistencia declaradas y genera un `.ideaCon` por columna BP1 cuando la plantilla está disponible. Si la reserva falla, Nexo ofrece los datos y las comprobaciones en JSON. Las propuestas de placa y pedestal son preliminares y requieren revisión para el proyecto donde se utilicen.

## Desarrollo

Ejecuta `npm test` o `node --test tests/*.test.js`. Las pruebas con ETABS simulado usan el mismo puerto de coordinación que el conector nativo. Espera a que termine un cálculo local antes de ejecutarlas.

- [Arquitectura](docs/arquitectura.md)
- [Formato del modelo](docs/formato.md)
- [Historial de cambios](CHANGELOG.md)

Guarda los modelos de trabajo y resultados locales fuera de Git, en `projects-local/` y `results-local/`.

## Licencia

[MIT](LICENSE).

### Placas reforzadas de ensayo

En IDEA → Asignación, elige la columna y la familia. Usa la sugerencia de pedestal, documenta las resistencias individuales y del grupo para esa geometría, guarda y recalcula en ETABS. La asignación anterior sin familia conserva BP1. En lotes mixtos solo BP1 tiene plantilla local de Connection. BP4R y BP8R entregan JSON con la sección, huellas, vector de U1, combinaciones, comprobaciones y geometría para modelado manual.

| Familia | Placa cuadrada | Pernos | Rigidizadores rectangulares | Pedestal geométrico mínimo |
| --- | --- | --- | --- | --- |
| BP4R | 900 mm | 4 | 4 de 400 × 16 mm (altura × espesor) | 1,65 × 1,65 × 0,60 m |
| BP8R | 1550 mm | 8 | 8 de 750 × 16 mm | 2,30 × 2,30 × 0,60 m |

El origen está en el centro de la placa, X en el canto del perfil y Y en el ancho. En anchors_mm y stiffeners_mm el índice relaciona cada perno con su rigidizador. El archivo separa las fuerzas locales de IDEA en N y N·m de la reacción equivalente en la cara inferior de la placa en kN y kN·m. En nudos compartidos se considera únicamente el extremo I de la columna.

Hipótesis de predimensionamiento: placa y rigidizadores de Fy 345 MPa, doble filete de 12 mm con Fu 490 MPa, hormigón de 27,58 MPa y barras de 1¼″-7 UNC con empotramiento supuesto de 300 mm, agujero de 38 mm y Fu de cálculo redondeado hacia abajo a 861 MPa a partir del mínimo de 125 ksi de [ASTM F1554 Gr.105](https://www.portlandbolt.com/technical/specifications/astm-f1554/). El modelo usa contacto elástico unilateral, palanca por franja, reparto elástico en soldaduras y cartelas en ménsula. El espesor se busca entre 25 y 100 mm para flexión y palanca. El pedestal reserva 1,5 veces el empotramiento al borde y dos veces en altura. Es una reserva geométrica.

El estado sigue incompleto aun con D/C menor que uno. Verificar la ficha y el detalle real de anclaje, arrancamiento y rotura de hormigón, acciones sísmicas y NEC aplicable, flexibilidad, pandeo, transferencia local al ala, filetes oblicuos, acceso de soldadura y montaje. No trasladar capacidades ficticias a obra. El dimensionamiento del armado y el análisis de cimentación son comprobaciones independientes.

### Comparación conjunta de placas, anclajes y cimentación

En **SAFE → Suelo y criterios**, activa predimensionamiento y armado, introduce las propiedades del suelo y usa **Optimizar placas y pedestales**. Se necesita una estática verificada de la revisión actual. La comparación usa las reacciones originales, sin editar las barras, ni regenerar automáticamente el modelo de ETABS. Al aplicar la propuesta se actualiza la revisión y se eliminan las resistencias declaradas de las geometrías sustituidas. Recalcula en ETABS y vuelve a comprobar la ficha antes de usar los resultados. En **IDEA → Asignación** puedes consultar o elegir la serie.

| Familia y serie | Lado de placa (mm) | Coordenadas absolutas de pernos (mm) | Altura de cartelas (mm) | Lado y altura de pedestal (m) |
| --- | ---: | --- | ---: | --- |
| BP4R C | 760 | 305, 305 | 350 | 0,95 × 0,95 |
| BP8R C | 850 | 345, 270 | 320 | 0,95 × 0,95 |
| BP8R M | 1450 | 635, 490 | 685 | 1,65 × 1,25 |
| BP8R L | 1490 | 650, 510 | 710 | 1,70 × 1,25 |

En las series de ocho se permutan ambos ejes en cada cuadrante. Se conservan la cantidad y el grado de los anclajes de la familia elegida. El catálogo modifica la separación, el vuelo, el espesor, las cartelas y el pedestal. La reserva geométrica de 1,5 veces el empotramiento de las series originales puede quedar recortada. Se informa el área de unión de los cuadrados de influencia de los pernos en tracción, limitada por las caras reales y sin contar solapes dos veces. Es un indicador geométrico. No permite deducir una resistencia ni trasladar una ficha anterior.

La búsqueda descarta placas que exceden los límites preliminares y conjuntos que no admiten un espesor común y armado compatible. Hasta 12 cruces de series se evalúan todas las combinaciones restantes. Por encima de ese límite se comparan hasta tres conjuntos por niveles. Las opciones se ordenan por la suma de las cantidades de hormigón y acero divididas por sus respectivos mínimos admisibles en la muestra. Si la referencia es viable, no se acepta aumentar ninguno de los dos consumos globales. El acero incluye armaduras y las placas reforzadas, rigidizadores y tramos de barras embebidos y atravesando placa. Se excluyen BP1 invariables, roscas salientes, accesorios, soldadura y desperdicio. El criterio no calcula precios ni garantiza un óptimo global.

#### Alcance para Ecuador

- [NEC-SE-AC, bases de columnas](https://www.habitatyvivienda.gob.ec/wp-content/uploads/2023/03/9.-NEC-SE-AC-Estructuras-de-Acero.pdf#page=47). En series compactas con nudos compartidos se contrastan el extremo I y la reacción completa, por separado para cada combinación de resistencia. Se rechazan reacciones incompletas o ambiguas. El efecto de la columna sigue siendo el que se exporta. La resultante del análisis no acredita la resistencia requerida de las conexiones del sistema sismorresistente. Faltan la revisión completa de barras conforme a AISC 360-10 J3 y los mecanismos de hormigón del Apéndice D de ACI 318, con ficha, cabeza, bordes, fisuración y refuerzo reales.
- [NEC-SE-HM, tabla 13](https://www.habitatyvivienda.gob.ec/wp-content/uploads/2023/03/8.-NEC-SE-HM-Hormigon-Armado.pdf#page=41). Se conserva el filtro de materiales y diámetros y se comprueban desarrollo, dobleces, flexocompresión, estribos e interferencias de los fustes con el armado. La geometría de cabeza, tuercas, tolerancias y acceso de montaje requieren revisión específica. El cálculo de zapata utiliza el piloto ACI 318-19 de Nexo.
- [NEC-SE-GC, cimentaciones](https://www.habitatyvivienda.gob.ec/wp-content/uploads/2023/03/7.-NEC-SE-GC-Geotecnia-y-Cimentaciones.pdf#page=51). Se aplican los límites de servicio introducidos, el filtro de capacidad neta si hay datos y el contraste de asiento diferencial inmediato según la categoría elegida. SAFE modela la flexión vertical de la zapata. No verifica la conexión de acero, los anclajes ni el armado del pedestal. Quedan fuera la aprobación sísmica, el estudio geotécnico y la validación para construcción.
