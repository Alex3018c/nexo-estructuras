# 3.3.4.4 · Losas con steel deck

Abre el ejemplo de losas mixtas, elige **Losas → DECK_E** y pulsa **Revisar ambas etapas**. Para estudiar una alternativa pulsa **Proponer capa y armado independiente**. La vista previa modifica el formulario. Aplica los cambios al paño, guarda y repite el análisis del edificio. El botón **Contrastar franjas en ETABS y SAFE** usa la revisión aplicada. Requiere ambos programas instalados y cerrados. Las capacidades declaradas se introducen por metro de ancho y deben corresponder a la configuración y a la luz evaluadas.

## Catálogo comercial de Ecuador

En **Losas → DECK_E → Comparar catálogo**, Nexo compara los productos para el hormigón aplicado, el sentido, las presiones y las cargas de obra del formulario. Se puede fijar perfil, espesor de chapa, capa de hormigón o número de líneas de apuntalamiento. Dejar el número de líneas vacío activa la búsqueda. Cero exige resolver sin puntales. **Aplicar selección al paño** crea la sección y el acero necesarios, conserva las demás losas e incorpora el cambio al historial. Guardar y recalcular la estática antes de usar resultados previos. Usar **Contrastar franjas en ETABS y SAFE** después de aplicar.

La oferta verificada incluye [Novalosa 55](https://www.novacero.com/novalosa-55/) y [Novalosa 76](https://www.novacero.com/novalosa-76/). No constituye un inventario de todas las marcas ni una garantía de existencias. Los datos proceden del [catálogo Novacero, edición 3, páginas 9 a 16](https://www.novacero.com/wp-content/uploads/2026/03/novalosa-catalogo-digital-2026_06marz.pdf#page=9), también disponible en la [publicación anterior](https://www.novacero.com/wp-content/uploads/2021/12/Novalosa-Catalogo-Digital.pdf#page=9). Las páginas técnicas mantienen la fecha de febrero de 2019. El calibre se especifica mediante el espesor nominal en mm, sin convertir a una escala comercial ambigua.

| Perfil | Chapa (mm) | Fy de la tabla (MPa) | Masa (kg/m²) |
|---|---:|---:|---:|
| Novalosa 55 | 0,76 | 255 | 7,47 |
| Novalosa 55 | 1,00 | 255 | 9,82 |
| Novalosa 76 | 0,76 | 340 | 8,13 |
| Novalosa 76 | 1,00 | 255 | 10,70 |

### Selección y límites

- Se evalúan 28 combinaciones de chapa y capas de 50, 60, 80, 100, 120, 140 o 160 mm. Se descartan las que exceden la sobrecarga, el momento positivo de ficha, el filtro de flecha de uso, el espacio de malla o los límites de obra. Por defecto se priorizan menos líneas de apuntalamiento, luego menor peso propio y después menor utilización. La prioridad por peso intercambia los dos primeros criterios. No se calcula un precio.
- Para cargas uniformes y apoyo simple se toma la columna de luz inmediatamente superior en pasos de 0,20 m entre 1,60 y 4,00 m. Para luces menores se conserva 1,60 m. No se extrapola por encima de 4 m. Se convierten las cargas de kgf/m² con 0,00980665 y los momentos de tf·m con 9,80665. Se limita la sobrecarga a 2000 kgf/m². La tabla ya descuenta el peso propio. Se coteja la carga sobreimpuesta de servicio con un recargo por peso específico superior al de 2400 kg/m³. El momento último sí incluye todo el peso. Se requiere hormigón de al menos 21 MPa y se conserva la resistencia tabulada sin aumentarla para el hormigón de 28 MPa del piloto.
- Se utiliza el límite de un vano de la ficha para cada tramo de construcción. Las líneas intermedias se distribuyen a distancias iguales. Deben confirmarse contacto efectivo de 50 mm extremos y 100 mm interiores, fijaciones, capacidad y arriostramiento de puntales, continuidad de la chapa, relleno y secuencia de retiro. Se bloquea la selección con cargas especiales de obra superiores a los supuestos del piloto.
- Para ETABS se modelan tres ondas por ancho útil y un trapecio de área equivalente al volumen tabulado. Se usa 62° como hipótesis geométrica para ambos perfiles. Los anchos derivados no son dimensiones para fabricar. La franja de Nexo incorpora área, inercia efectiva y módulo resistente positivo de la chapa de catálogo. La flecha compuesta usa la sección fisurada transformada del modelo. Los conectores heredados del ejemplo son ilustrativos. Verificar las fijaciones reales al pórtico de hormigón, la aplicabilidad de las tablas de adherencia y cortante y el refuerzo negativo antes de adoptar el detalle.

### Ensayo de losas mixtas

Se conservaron P1, P2 y el archivo original. Pasaron 12 de las 28 opciones para DECK_E. La selección por apuntalamiento fue Novalosa 76 de 1 mm con 100 mm sobre cresta, una línea al centro y 176 mm de canto total. La alternativa de menor peso fue la misma familia de 0,76 mm con dos líneas y 3,279 kN/m². No se encontró solución sin apuntalamiento para 4 m.

| Revisión de la opción predeterminada | Demanda | Referencia |
|---|---:|---:|
| Sobrecarga ajustada | 5,062 kPa | 5,609 kPa |
| Momento R2 por metro | 23,924 kN·m | 25,713 kN·m |
| Tramo durante vertido | 2 m | 2,237 m |
| Flecha durante vertido | 3,00 mm | 11,11 mm |
| Flecha incremental de uso | 5,42 mm | 11,11 mm |

ETABS 23.3.2.4670 reabrió el edificio, con 49 711 comprobaciones del puente. La reacción vertical G pasó de 384,160 a 402,748 kN, mientras L mantuvo 160 kN. El incremento coincide con 16 m² por la diferencia de pesos propios. Hash del plan del edificio `d6885fc067293f59db7392ba472e0227e6879a77b2d135589047f332f8eff4cb`. ETABS y SAFE 23.3.2 cotejaron M, V y desplazamiento en 12 franjas equivalentes cada uno. Pasaron las 72 comparaciones con tolerancia absoluta de 0,0001 en kN·m, kN o mm. Hash del lote `945aa61ad9cbe6b0f6a1fd2ee1885d272eb036a41eb902a5b1478403c6d83941`. SAFE no analizó el edificio completo. Los ensayos verifican las acciones y la respuesta elástica bajo las rigideces suministradas. El informe permanece preliminar.

Para repetir el cotejo por consola con un archivo guardado, añadir la ruta del proyecto y el identificador del paño a ambas llamadas Node del procedimiento de franjas. Por ejemplo, `node scripts/compare-deck.js "$d" "mixtas-novalosa.estruct" DECK_E`. El ejemplo original sigue disponible como comparación de chapa ficticia.

## Datos y trazabilidad

El campo opcional `floorSystem.panels[].deckDesign` conserva carga uniforme durante el vertido, carga sobre chapa desnuda, carga puntual, líneas de puntales, recubrimiento, espesor base de chapa, inercia efectiva, resistencias de diseño y referencia del ensayo o ficha. Un campo vacío usa el supuesto indicado o deja la comprobación pendiente. Cero líneas significa sin puntales. El editor descarta capacidades compuestas al cambiar el espesor de hormigón y datos de la chapa al modificar su perfil o dirección. Revisar siempre la aplicabilidad de la ficha al cambiar de producto, luz, material, fijación, apoyos o secuencia. La referencia es una declaración del usuario, sin comprobación automática de autenticidad.

## Criterios de cálculo

- [NEC-SE-HM §7](https://www.cicp-ec.com/documentos/NEC_2015/NEC_SE_HM_Hormigon_Armado.pdf#page=80) y [guía ecuatoriana de combinaciones NEC-SE-CG](https://www.habitatyvivienda.gob.ec/wp-content/uploads/2023/03/GUIA-2-HORMIGON-ARMADO-.pdf#page=19). Nexo consume las combinaciones gravitatorias lineales del proyecto. El ejemplo usa S = G + L, R1 = 1,4G y R2 = 1,2G + 1,6L. No se generan otras acciones ni se presupone que estas tres combinaciones cubran otro proyecto.
- Para encofrado se adoptan como referencia complementaria [ANSI/SDI C-2017 §2.4](https://avadocuments2026.com/preview/sdi-c-2017.pdf#page=8), ecuaciones 2.4.4 a 2.4.6. Sobre una franja de 1 m, C1 combina 1,6 veces el peso del hormigón fresco, 1,2 veces el peso de chapa y 1,4 veces la carga de obra (mínimo 0,96 kPa). C2 reemplaza la carga uniforme de obra por una puntual mayorada con 1,4 (mínimo nominal 2,19 kN/m de ancho). C3 combina 1,2 veces la chapa y 1,4 veces la carga sobre chapa desnuda (mínimo 2,4 kPa). Incrementar para equipos o métodos más exigentes.
- Vano simple entre ejes. C2 usa la carga al centro para flexión y el límite junto al apoyo para cortante. La flecha C0 bajo chapa y hormigón fresco se compara con el menor entre luz libre/180 y 19 mm. La búsqueda prueba de cero a ocho líneas de apoyo equidistantes con vanos simples. La reacción provisional de un puntal interior se estima sumando dos máximos. No dimensiona puntales ni verifica continuidad de chapa, secuencia parcial de vertido, empozamiento o resistencia del piso inferior.
- Chapa abierta trapezoidal sin radios, solapes ni resaltes. Sin datos de fabricante se aproxima el espesor por el de cortante y se usa la inercia bruta. El filtro 0,9 Fy S no verifica la sección efectiva AISI, abolladura, fijación ni aplastamiento local. Se requieren las capacidades documentadas de flexión, cortante y apoyo y la inercia efectiva.
- Acción compuesta ideal en flexión positiva con bloque rectangular de 0,85 f'c dentro de la capa, tracción de la chapa desarrollada y compatibilidad de deformación en la cresta. Se limita a 0,9 T (d − a/2). El control final usa el menor entre esa estimación, la flexión declarada y el límite por adherencia ensayado, más la comprobación del cortante vertical declarado. La geometría de los pernos de viga no demuestra adherencia chapa-hormigón. Faltando evidencia, la resistencia compuesta queda pendiente.
- Flecha elástica por integración de la viga simple con inercia fisurada transformada, sin hormigón traccionado y sin deslizamiento. Se filtra la flecha incremental de uso con L/360. La estimación acumulada suma la flecha de vertido y la de cargas posteriores. Si hay puntales se considera que tras su retiro se transfiere toda la carga a la losa. Esta suma es una estimación, sin análisis evolutivo de fluencia, retracción ni eliminación de puntales.
- La propuesta independiente aumenta la capa en pasos de 10 mm hasta 200 mm y busca una barra inferior de 10 a 25 mm por greca, con acero de 420 MPa. Revisa área mínima, espacio, flexión positiva, cortante simplificado por ancho inferior de nervios y flecha de uso sin crédito de chapa. Malla de referencia Ø8 en ambos sentidos con cuantía 0,0018 sobre capa. Cada solución permanece preliminar. Faltan continuidad negativa, anclajes, durabilidad, fuego, diafragma, cortante según edición contractual, cargas concentradas de uso y detallado definitivo.

## Validación inicial sin catálogo con el ejemplo ficticio

| Magnitud por franja | Original | Alternativa |
|---|---:|---:|
| Capa / canto total, mm | 60 / 110 | 90 / 140 |
| Peso propio, kPa | 2,14 | 2,86 |
| Flecha de vertido con una línea, mm | 4,55 | 6,08 |
| Momento último R2, kN·m | 21,136 | 22,864 |
| Flexión ideal, kN·m | 19,12 | 26,35 |
| Flecha de uso ideal, mm | 17,17 | 9,14 |
| Reacción vertical global G, kN | 384,16 | 395,68 |

En el original, sin puntales, la flecha de vertido estimada es 72,83 mm. La alternativa independiente arroja 1Ø18 por greca, malla Ø8 cada 270 mm y flecha de uso de 10,20 mm frente a 11,11 mm. Su estimación acumulada de 22,12 mm requiere revisar el servicio total y la secuencia de ejecución. Ambos casos carecen de ficha de producto.

ETABS 23.3.2.4670 reabrió los dos edificios con 49 707 comprobaciones del puente en cada uno. El aumento en G de 11,52 kN corresponde a 16 m² × 0,03 m × 24 kN/m³. La reacción L quedó en 160 kN. Hash de entrada del edificio original `bc0176aac106e0701401c580b7a2c694913560a23706bcbf834eabc4d73a219e` y de la alternativa `3d8c2720ca069a89b623eacfc828cbe104430e8e672f6d315c83cca4d5575f37`.

Para reproducir las franjas con PowerShell 7 y rutas configuradas en el entorno, usa una carpeta nueva.

```powershell
$d = "results-local/deck-$(Get-Date -Format yyyyMMdd-HHmmss)"
node scripts/compare-deck.js $d
pwsh -File scripts/deck-strips.ps1 -InputPath "$d/input.json" -Engine ETABS -Exe $env:NEXO_ETABS_PATH
pwsh -File scripts/deck-strips.ps1 -InputPath "$d/input.json" -Engine SAFE -Exe $env:NEXO_SAFE_PATH
node scripts/compare-deck.js $d
```

ETABS y SAFE 23.3.2 resolvieron 23 franjas cada uno con dos barras por franja, inercia equivalente suministrada por Nexo y área de cortante amplificada para aproximar Euler-Bernoulli. Los dos programas se contrastan con la solución analítica de la carga distribuida y la puntual centrada. Las 138 comparaciones de momento, cortante y desplazamiento quedaron dentro de 0,0001 kN·m, kN o mm. Hash del lote `b9a452bd6a5708f084bbca776afa27b453a67382da367bee02aacdcaef27937b`. El informe conserva los hashes de los modelos nativos. Este ensayo no valida la inercia asumida, la adherencia, el armado ni el edificio completo en SAFE.
