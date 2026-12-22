# 2.3 · Validación integral con SAFE

17 de diciembre de 2026 · Ensayos ficticios de dos columnas y galpón. Los parámetros del piloto requieren revisión específica para otro proyecto.

## Procedimiento

Se verificaron los sellos de los informes estáticos existentes de ETABS 23.3.2.4670. SAFE 23.3.2.3821 guardó y reabrió FDB nuevos. Se compararon las seis componentes por apoyo y combinación al plano de contacto con tolerancia absoluta de 0,000001 kN o kN·m. En el modelo B la zapata tiene balasto y recibe acciones en el centro. El pedestal y la placa aparecen como contornos de referencia sin rigidez añadida. Nexo coteja centros, vértices, dimensiones y sección reabierta. La altura del pedestal y el espesor de placa están en etiquetas. La familia procede de la asignación en Nexo. Jaula, estribos, pernos y tolerancias se revisan localmente.

Suelo ficticio sin estudio geotécnico. Presión admisible de 150 kPa, balasto de 20 000 kN/m³, asiento inmediato límite de 1,4 mm y diferencial L/1000. Peso del hormigón de 24 kN/m³. Factor unitario de peso para las dos columnas y factor del caso D para el galpón. Mismos apoyos y estados en cada pareja de mallas. El umbral numérico del 5 % corresponde al piloto. No equivale a una exigencia normativa.

En Nexo, abrir SAFE, configurar suelo y armado, calcular la propuesta y ejecutar el análisis. En Presiones y asientos, descargar la validación JSON con huellas de modelo, informe, FDB y tablas, parámetros, residuos globales, vectores y resultados por combinación. La ficha de cada apoyo compara el acero de ambas caras. Para estos ensayos se recalculó el informe con las tablas nativas archivadas, verificando huellas y vectores contra las corridas originales. Los FDB y las tablas se conservan fuera de Git. Las dos columnas tienen dos combinaciones de servicio y dos de resistencia. El galpón tiene cinco de servicio y quince de resistencia.

## Dos columnas

48 componentes por malla. Pasos máximos de 148 y 102 mm. Residuos absolutos máximos de ambas mallas en FZ, MX y MY de 0,000000 kN, 0,000000 y 0,000000 kN·m, respectivamente. Límite de 0,002 por componente. Mayor utilización diferencial en S1 entre BASE y BASE2, con 0,217 mm de 5,000 mm.

| Apoyo | Placa | Pedestal X/Y/H (m) | Lado × canto (m) | Estado de q máx. | q rígida / SAFE (kPa) | Asiento rígido / SAFE (mm) | Δ máx. q / asiento (%) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| BASE · COL | BP8R | 1,65 / 1,65 / 1,25 | 4,65 × 0,70 | S2 | 27,731 / 27,132 | 1,387 / 1,357 | 0,02 / 0,07 |
| BASE2 · CONTROL | BP1 | 0,65 / 0,65 / 0,60 | 2,65 × 0,70 | S2 | 27,481 / 27,407 | 1,374 / 1,370 | 0,09 / 0,08 |

Variación máxima de los picos de servicio por apoyo y combinación respecto de la malla inicial. Presiones mínimas en la malla final de 11,961 kPa en servicio y 6,539 kPa en resistencia.

| Apoyo | SAFE automático · combinación | D/C inicial → final | Δ (%) | Mayor D/C SAFE entre variantes | D/C Nexo interior / borde / esquina | Holgura mínima tras reservas (mm) |
| --- | --- | --- | --- | --- | --- | --- |
| BASE | Interior · U2 | 0,039518 → 0,038751 | 1,94 | 0,038751 (9/9) | 0,0985 / 0,0849 / 0,1210 | 27,00 |
| BASE2 | Interior · U1 | 0,009430 → 0,009887 | 4,85 | 0,009887 (9/9) | 0,0295 / 0,0244 / 0,0329 | 27,00 |

| Apoyo y eje | V pendiente / integral (kN) | M franja / integral (kN·m) | Δ V / V2 / M (%) | D/C V SAFE / Nexo | D/C M Nexo | Acero SAFE inf. / sup. (mm²/m) | Nexo por cara (mm²/m) | Barras por cara |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| BASE X | 74,85 / 74,82 | 93,72 / 93,39 | 0,05 / 2,62 / 0,12 | 0,165 / 0,139 | 0,093 | 1260,0 / 132,0 | 1297,2 | 30 Ø16 |
| BASE Y | 54,13 / 54,11 | 67,05 / 66,82 | 0,06 / 2,81 / 0,13 | 0,130 / 0,150 | 0,101 | 1260,0 / 85,2 | 1297,2 | 30 Ø16 |
| BASE2 X | 8,38 / 8,36 | 10,08 / 10,01 | 0,19 / 5,34 / 0,16 | 0,005 / 0,030 | 0,019 | 1260,0 / 1260,0 | 1365,7 | 18 Ø16 |
| BASE2 Y | 7,43 / 7,42 | 8,70 / 8,64 | 0,18 / 5,01 / 0,16 | 0,006 / 0,032 | 0,020 | 1260,0 / 14,3 | 1365,7 | 18 Ø16 |

- **BASE** · Dentro de los controles del ensayo.
- **BASE2** · Dentro de los controles del ensayo.

## Galpón · referencia previa al refinamiento

480 componentes por malla. Pasos máximos de 145 y 75 mm. Residuos absolutos máximos de ambas mallas en FZ, MX y MY de 0,000041 kN, 0,000049 y 0,000044 kN·m, respectivamente. Límite de 0,002 por componente. Mayor utilización diferencial en V_S_YP entre P0BL y P1BL, con 0,146 mm de 6,000 mm.

| Apoyo | Placa | Pedestal X/Y/H (m) | Lado × canto (m) | Estado de q máx. | q rígida / SAFE (kPa) | Asiento rígido / SAFE (mm) | Δ máx. q / asiento (%) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P0BL · P0BLML | BP4R | 0,95 / 0,95 / 0,95 | 2,80 × 0,60 | V_S_YM | 27,632 / 27,465 | 1,382 / 1,373 | 0,12 / 0,15 |
| P0BR · P0BRMR | BP8R | 1,00 / 1,00 / 1,00 | 2,85 × 0,60 | V_S_YM | 27,651 / 27,469 | 1,383 / 1,373 | 0,11 / 0,09 |
| P1BL · P1BLML | BP4R | 0,95 / 0,95 / 0,95 | 2,55 × 0,60 | V_S_XM | 27,653 / 27,528 | 1,383 / 1,376 | 0,12 / 0,08 |
| P1BR · P1BRMR | BP8R | 1,00 / 1,00 / 1,00 | 2,80 × 0,60 | V_S_XP | 25,372 / 25,223 | 1,269 / 1,261 | 0,08 / 0,09 |

Variación máxima de los picos de servicio por apoyo y combinación respecto de la malla inicial. Presiones mínimas en la malla final de 9,722 kPa en servicio y 7,972 kPa en resistencia.

| Apoyo | SAFE automático · combinación | D/C inicial → final | Δ (%) | Mayor D/C SAFE entre variantes | D/C Nexo interior / borde / esquina | Holgura mínima tras reservas (mm) |
| --- | --- | --- | --- | --- | --- | --- |
| P0BL | Interior · V_U3_YM | 0,015682 → 0,017764 | 13,28 | 0,017764 (9/9) | 0,0343 / 0,0332 / 0,0479 | 50,00 |
| P0BR | Interior · V_U3_YM | 0,015765 → 0,016551 | 4,99 | 0,016551 (9/9) | 0,0335 / 0,0328 / 0,0474 | 26,00 |
| P1BL | Borde · V_U3_XM | 0,013696 → 0,015952 | 16,47 | 0,015952 (9/9) | 0,0292 / 0,0298 / 0,0424 | 57,87 |
| P1BR | Borde · V_U3_XP | 0,015181 → 0,015934 | 4,96 | 0,015934 (9/9) | 0,0300 / 0,0309 / 0,0447 | 26,00 |

| Apoyo y eje | V pendiente / integral (kN) | M franja / integral (kN·m) | Δ V / V2 / M (%) | D/C V SAFE / Nexo | D/C M Nexo | Acero SAFE inf. / sup. (mm²/m) | Nexo por cara (mm²/m) | Barras por cara |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P0BL X | 15,99 / 15,97 | 16,15 / 16,05 | 0,33 / 6,02 / 0,34 | 0,046 / 0,046 | 0,031 | 1080,0 / 20,7 | 1148,9 | 16 Ø16 |
| P0BL Y | 14,99 / 14,97 | 14,56 / 14,47 | 0,33 / 5,71 / 0,34 | 0,067 / 0,048 | 0,032 | 1080,0 / 35,4 | 1148,9 | 16 Ø16 |
| P0BR X | 16,30 / 16,27 | 16,48 / 16,39 | 0,38 / 6,04 / 0,39 | 0,048 / 0,046 | 0,031 | 1080,0 / 20,0 | 1128,8 | 16 Ø16 |
| P0BR Y | 15,42 / 15,40 | 15,00 / 14,91 | 0,38 / 5,72 / 0,39 | 0,070 / 0,049 | 0,032 | 1080,0 / 34,4 | 1128,8 | 16 Ø16 |
| P1BL X | 12,90 / 12,86 | 13,79 / 13,69 | 0,60 / 9,99 / 0,47 | 0,035 / 0,037 | 0,027 | 1080,0 / 23,5 | 1103,9 | 14 Ø16 |
| P1BL Y | 9,51 / 9,49 | 9,96 / 9,89 | 0,73 / 9,27 / 0,50 | 0,045 / 0,041 | 0,030 | 1080,0 / 12,9 | 1103,9 | 14 Ø16 |
| P1BR X | 15,70 / 15,68 | 15,97 / 15,88 | 0,45 / 17,46 / 0,42 | 0,035 / 0,043 | 0,027 | 1080,0 / 20,7 | 1148,9 | 16 Ø16 |
| P1BR Y | 11,95 / 11,93 | 11,96 / 11,89 | 0,57 / 17,05 / 0,46 | 0,044 / 0,045 | 0,030 | 1080,0 / 11,4 | 1148,9 | 16 Ø16 |

- **P0BL** · Punzonamiento sensible a la malla.
- **P0BR** · Dentro de los controles del ensayo.
- **P1BL** · Punzonamiento sensible a la malla.
- **P1BR** · Dentro de los controles del ensayo.

## Cierre del galpón con refinamiento local

Se reanalizó el modelo B completo con las cuatro zapatas, los 20 estados y las dimensiones de la fase 2.2. Se verificaron el sello estático de ETABS y las huellas de los FDB y tablas de las mallas anteriores. SAFE 23.3.2.3821 guardó y reabrió un nuevo FDB con los mismos 480 componentes. Se contrastó la secuencia automática del conector con las entradas y tablas archivadas de las tres corridas.

Cuando solo falla la estabilidad del punzonamiento y no hay paso común admisible, Nexo aplica una vez la opción de área Mesh N1 x N2 a las zapatas sensibles. El objetivo del ensayo es el 82 % del paso nominal anterior, truncado a milímetros. Se redondean las divisiones al par superior para conservar el centro. Se exige al menos 15 % de reducción efectiva y un paso mínimo de 50 mm. Se contrastan las asignaciones releídas sin restricciones añadidas, los nudos y las celdas. El programa no selecciona apoyos por nombre.

| Base | Divisiones por lado de referencia → finales | Paso final (mm) | Nudos | D/C automático anterior → final | Variación | q máx. (kPa) | Asiento (mm) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P0BL | 38 → 46 | 60,87 | 2209 | 0,017764 → 0,017917 | 0,86 % | 27,469 | 1,373 |
| P0BR | 20 → 38 | 75,00 | 1521 | 0,015765 → 0,016551 | 4,99 % | 27,469 | 1,373 |
| P1BL | 34 → 42 | 60,71 | 1849 | 0,015952 → 0,016403 | 2,83 % | 27,533 | 1,377 |
| P1BR | 20 → 38 | 73,68 | 1521 | 0,015181 → 0,015934 | 4,96 % | 25,223 | 1,261 |

P0BR y P1BR conservan la malla de 75 mm nominales. Su referencia de convergencia sigue siendo la de 145 mm. Las dos zapatas izquierdas se comparan contra la de 75 mm. La tabla siguiente compara cada perímetro forzado antes y después de la intervención local. En los apoyos derechos esta segunda comparación mide repetibilidad.

| Hipótesis | P0BL Δ % | P0BR Δ % | P1BL Δ % | P1BR Δ % |
| --- | --- | --- | --- | --- |
| Interior | 0,86 | 0,00 | 2,87 | 0,00 |
| Borde 1 | 0,92 | 0,00 | 3,01 | 0,00 |
| Borde 2 | 0,89 | 0,00 | 2,83 | 0,00 |
| Borde 3 | 0,90 | 0,00 | 2,99 | 0,00 |
| Borde 4 | 1,28 | 0,00 | 4,67 | 0,00 |
| Esquina 1 | 1,31 | 0,00 | 4,44 | 0,00 |
| Esquina 2 | 0,95 | 0,00 | 3,00 | 0,00 |
| Esquina 3 | 0,92 | 0,00 | 2,94 | 0,00 |
| Esquina 4 | 1,29 | 0,00 | 4,34 | 0,00 |

Las nueve hipótesis conservaron las asignaciones y los 20 patrones. Se contrastaron los 36 resultados de punzonamiento, las combinaciones, el equilibrio, las superficies y el armado. Los informes de las variantes contienen solo mensajes informativos. SAFE escribió avisos de apertura de auxiliares .Y_ por consola. Los nueve registros de análisis terminaron con ANALYSIS COMPLETE. Se cotejaron las tablas individuales con el archivo consolidado. El primer intento rechazado por falta del campo de restricciones quedó excluido.

El galpón satisface el umbral de variación del 5 % del piloto. La conclusión se limita a esta discretización y estos datos ficticios. Los resultados siguientes documentan el diagnóstico que originó el refinamiento.

## Diagnóstico previo de sensibilidad

El conjunto quedó inicialmente en revisión por P0BL y P1BL. Ningún paso entero de 50 a 63 mm cumplió el criterio de centrado de las cuatro zapatas con una reducción mínima del 15 % respecto a 75 mm. Se conservaron dimensiones, suelo y acciones. Se ensayaron dos FDB adicionales con punzonamiento automático, sin repetir las nueve hipótesis forzadas.

| Apoyo | D/C a 145 mm | D/C a 119 mm | D/C a 75 mm | Cambio 119 → 75 | D/C a 61 mm en submodelo | Cambio 75 → 61 |
| --- | --- | --- | --- | --- | --- | --- |
| P0BL | 0,015682 | 0,016200 | 0,017764 | 9,65 % | 0,017917 | 0,86 % |
| P0BR | 0,015765 | 0,016287 | 0,016551 | 1,62 % | — | — |
| P1BL | 0,013696 | 0,014598 | 0,015952 | 9,28 % | 0,016403 | 2,83 % |
| P1BR | 0,015181 | 0,015679 | 0,015934 | 1,63 % | — | — |

A 119 mm se analizaron los cuatro apoyos. A 61 mm se incluyeron solo P0BL y P1BL y se cotejaron los 240 componentes de sus 40 vectores con los del conjunto. Se mantienen el tipo de perímetro y la combinación gobernante. La variación disminuye, pero el cambio de inventario impide declarar convergencia del modelo completo. El ensayo de cierre conserva las cuatro zapatas y resuelve este pendiente.

## Alcance del contraste

Las mayores diferencias entre pendiente e integral de cortante fueron 0,49 % en dos columnas y 1,07 % en el galpón. En momento de franja frente a la integral fueron 0,65 % y 0,71 %. El V2 directo varió hasta 17,46 % en P1BR X y permaneció dentro del margen de una hilera. Se verificaron 24 áreas de acero. P0BR y P1BR tienen 26,00 mm libres tras reservas, apenas 0,67 mm sobre el mínimo del ensayo.

En Chrome se cargaron los dos modelos, se ejecutó la vista previa y se reprodujeron las respuestas nativas archivadas en la ruta de análisis. Se cotejaron ambos JSON descargados y el estado de las seis fichas. El análisis nativo se ejecutó desde el conector de Nexo por separado.

## Interpretación

Las franjas abarcan todo el ancho. El cortante se contrasta mediante pendiente de M3 y equilibrio de presión neta por vuelo y combinación. El V2 directo se conserva en la envolvente y se controla además con el salto admisible de una hilera. En flexión se coteja el momento de franja con la integral de presiones. Las columnas de variación miden el cambio entre mallas. El armado de SAFE es el mayor de ambas mallas por cara y dirección. La holgura mínima del ensayo es 25,33 mm.

Las nueve variantes de SAFE son una interior, cuatro de borde y cuatro de esquina. Las hipótesis forzadas exploran sensibilidad. Nexo comprueba independientemente perímetros abiertos y transferencia del momento completo. Los cocientes de ambos procedimientos no tienen por qué coincidir. Véanse los [criterios del piloto](zapatas-safe.md).

La comprobación cubre el ensayo numérico, sin acreditar capacidad geotécnica real, montaje, detalle definitivo ni cumplimiento normativo de obra.
