# Cierre de desarrollo de la fase 2.2 · 17 de diciembre de 2026

## Alcance y decisión

Se cierra la implementación y el ensayo de placas reforzadas con pernos preinstalados y tolerancias declaradas. La adopción del detalle para obra sigue pendiente de revisión profesional. Ambos modelos son ficticios.

| Apoyo | Placa | Filete (mm) | Zapata propuesta (m) | Reserva radial (mm) | Libre residual mínimo (mm) |
| --- | --- | ---: | --- | ---: | ---: |
| BASE · COL | BP8R M | 14 | 4,65 × 4,65 × 0,70 | 8 | 27 |
| BASE2 · CONTROL | BP1 | 6 | 2,65 × 2,65 × 0,70 | 3 | 27 |
| P0BL | BP4R C | 12 | 2,80 × 2,80 × 0,60 | 8 | 50 |
| P0BR | BP8R E | 12 | 2,85 × 2,85 × 0,60 | 8 | 26 |
| P1BL | BP4R C | 12 | 2,55 × 2,55 × 0,60 | 8 | 57,87 |
| P1BR | BP8R E | 12 | 2,80 × 2,80 × 0,60 | 8 | 26 |

- COL conserva el perfil R. En U2 gobierna la cartela 8 en la línea de placa. Para los catetos 12, 13 y 14 mm, las utilizaciones máximas del modelo elástico son 0,9793, 0,9103 y 0,8512. El objetivo interno de 0,90 sirve para seleccionar el filete. No es una exigencia de la NEC. Con 14 mm se obtienen 535,85 mm útiles y 3715,32 / 4365,02 N/mm. Confirmar en taller la geometría de las uniones oblicuas, la garganta efectiva, el procedimiento de soldadura, el metal base y el acceso.
- En los dos apoyos derechos se adoptó una placa de 900 mm y un pedestal de 1 m por lado y de altura. El ensayo admite 2 mm radiales para el perno y 6 mm para el armado. La separación entre ejes baja de 141,42 a 137,42 mm al acercar los pernos. El juego radial del agujero queda en 1,125 mm. La separación a la grapa gobernante es 275 − 212,5 − 44/2 − 13/2 = 34 mm. Tras restar 8 mm quedan 26 mm para un mínimo de 25,33 mm. Si las tolerancias de obra son mayores hay que repetir la selección.
- El cambio de la serie D a E y el replanteo con reserva incrementan el hormigón estimado del galpón de 20,64 a 21,90 m³. El ajuste de planta local evitó la alternativa de 70 cm uniformes y 27,74 m³. Se conservó D para proyectos anteriores. C y D de ocho pernos se ensayaron también como casos adversos.
- La [ficha pública de Portland Bolt](https://www.portlandbolt.com/technical/specifications/astm-f1554/) respalda el rango de diámetro y resistencia del acero F1554 Gr.105. El mínimo de 125 ksi equivale a 861,84 MPa y se usaron 861 MPa. No certifica las cabezas circulares ficticias de 52, 32 y 44 mm ni su unión al vástago. Faltan ficha y certificados del conjunto instalado.
- La [NEC-SE-AC, bases de columnas](https://www.habitatyvivienda.gob.ec/wp-content/uploads/2023/03/9.-NEC-SE-AC-Estructuras-de-Acero.pdf#page=47) requiere considerar las acciones de los elementos concurrentes. El motor distingue columna, resultante del nudo y estados adicionales declarados. Los ensayos no establecen la demanda definitiva del sistema sismorresistente. Véanse también los apartados J2 y J3 de [AISC 360-10](https://user.eng.umd.edu/~ccfu/ref/2010_Specification.pdf#page=167).

## Pruebas y trazabilidad

Se usó la estática sellada de ETABS 23.3.2.4670. En SAFE 23.3.2.3821 se cotejaron 24 vectores de servicio y 64 de resistencia, seis componentes por vector. Se contrastaron la transferencia básica, la transferencia con suelo desde el navegador y la relectura con las dimensiones y los factores de peso del predimensionamiento final. En esta última se omitió la ejecución del análisis de mallas. Se verificaron la reacción cambiada de signo, el brazo, el peso factorizado del pedestal y la asignación del peso de la zapata. Tolerancia absoluta de 10⁻⁶ kN o kN·m. Diferencia máxima de 2,85 × 10⁻¹⁴ en los cotejos, redondeada hacia arriba.

| Ensayo | SHA-256 de entradas | SHA-256 del FDB de transferencia final |
| --- | --- | --- |
| Dos columnas · revisión 7 | `367acad45e05bd376a4a463496205e939c06c83f2614f3ef051a03674278c210` | `146634edc198512ab583a01173ea4ba853847cebc02d13074c38845dde127c23` |
| Galpón · revisión 5 | `f0f6f424fe913ff82a342932d3d0bdbf08c1e749ea58e54c6bb946bac161f9f9` | `19d6d4d6f9daca2868b98af7ec7440b1099d6be53f447c002138fa0caf26c821` |

La reapertura fallida del primer FDB con suelo no se reprodujo al repetir la misma entrada de transferencia. Se conservaron los dos intentos. No se atribuye una causa ni se desactivaron verificaciones. Evidencias locales en `results-local/montaje-1797470223147/` y `results-local/cierre22-1797529735767/`, fuera de Git. Ejecutar `node --test tests/*.test.js` para la regresión sin licencias.

El cotejo de SAFE acredita la transferencia. El cálculo de las holguras pertenece a Nexo. La comprobación de mallas, presiones, asientos y resistencia del conjunto final queda en 2.3. Las familias reforzadas se entregan en JSON hasta validar las plantillas de Connection en 2.4.
