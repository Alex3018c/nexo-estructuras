# Ensayo de inserción en ETABS

El 21 de noviembre de 2026, ETABS 23.3.2 build 4670 completó 108 comprobaciones de inserción, reacción y giro sin diferencias fuera de tolerancia. Se usó una sesión nueva visible y un archivo de ensayo independiente.

Se analizaron cuatro voladizos rectangulares de acero de 4 m, sección de 300 × 200 mm y módulo E de 200.000 MPa. Los apoyos en I y la libertad de J se asignaron de forma explícita en una planta a 3 m. Cada J recibió 10 kN en X global sobre la línea nominal de nodos. Se activó la transformación de rigidez debida a la inserción.

| Inserción | Centroide respecto al nodo en Z (mm) | Giro Y medido (mrad) | Reacción X (kN) |
| --- | ---: | ---: | ---: |
| Centroide | 0 | 0 | −10 |
| Superior centrado | −150 | +0,066667 | −10 |
| Inferior centrado | +150 | −0,066667 | −10 |
| Desplazamiento global igual en ambos extremos | +100 | −0,044444 | −10 |

La referencia usa el momento de flexión `−F·z` respecto al centroide y el giro `−F·z·L/(EI)`. Tolerancias absolutas de 1e−8 rad para giros y 1e−6 kN o kN·m para reacciones. Antes de analizar y después de reabrir se leyeron los puntos cardinales, desplazamientos I/J, indicador de transformación y simetría. Los dos intentos preliminares quedaron descartados: ubicaron los nodos en la base y registraron reacciones nulas. La repetición elevó el nivel de trabajo y comprobó la libertad de J.

El ensayo nativo cubrió barras horizontales rectangulares con inserción central, superior o inferior y un desplazamiento transversal idéntico en ambos extremos.

Ensayo reproducible con `scripts/verify-etabs-placement.ps1` y un directorio de salida nuevo. Se guardaron el EDB y el informe en `results-local/placement-native-20261121-123016/`. SHA-256 del EDB: `37603e4a91388c20574fa31b28067d510104c5382232e5d0d2291047f15db5e8`.

La semántica de los puntos cardinales y la transformación se contrastó con la documentación de CSI y las firmas de la API instalada. [CSI SetInsertionPoint](https://docs.csiamerica.com/help-files/etabs-api-2016/html/142cd2bf-6eac-ff8c-f3f4-c5e4a4e1229b.htm).

## Transferencia e importación con Nexo 0.18.0

Se compiló [el ejemplo `.estruct`](../examples/enrase-estatico-0.8.estruct) con `createStaticPlan` y se ejecutó `bridge.ps1 -Action Transfer` sobre una sesión nueva de ETABS 23.3.2.4670. El puente guardó y reabrió el EDB. Pasaron los 497 controles, incluida la lectura de las cuatro asignaciones antes de resolver y tras reabrir. La reacción X total fue −40 kN. El momento de reacción respecto al origen fue [0, −120, +120] kN·m, con residuos numéricos despreciables.

| Enrase | Ux (mm) | Uz (mm) | Ry (mrad) | M3 inicial (kN·m) |
| --- | ---: | ---: | ---: | ---: |
| Centro | 0,003333 | 0 | 0 | 0 |
| Superior | 0,013333 | −0,133333 | +0,066667 | −1,5 |
| Inferior | 0,013333 | +0,133333 | −0,066667 | +1,5 |
| Desplazado 100 mm | 0,007778 | +0,088889 | −0,044444 | +1,0 |

Los 20 contrastes independientes incluyen `Ux = FL/(EA) + Fz²L/(EI)`, `Uz = FzL²/(2EI)`, `Ry = −FzL/(EI)`, axial `F` y momento local `M3 = Fz` en la primera estación de cada barra. Tolerancia absoluta de 1e−8 en m, rad, kN o kN·m según la magnitud. El importador leyó la copia de trabajo y recuperó tres asignaciones editables. Sus centroides quedaron a 2,85, 3,15 y 3,10 m sobre el origen. Evidencia numérica y huella del EDB.

En 0.18.0 el envío se verificó con vigas rectangulares de acero horizontales en sentido I→J hacia +X, con enrase centrado, superior o inferior y el mismo desplazamiento vertical en I y J. Nexo 0.20.0 repitió la validación con perfiles I simétricos y tubos rectangulares. El alcance requiere análisis lineal, cargas nodales y peso propio desactivado. [Ampliación 0.20.0](validacion-estatica-0.20.md).

Los dos intentos de reutilizar una sesión ocupada guardaron el respaldo y fallaron en `NewBlank`. Intentar reabrir el respaldo en la misma sesión produjo el aviso `Error in performing miOpen`. En una sesión nueva, la copia del respaldo abrió con 10 nodos y 5 barras. Nexo ahora guarda y sella el respaldo, cierra la sesión ocupada y espera a que termine antes de arrancar ETABS. Los EDB, informes y captura se conservaron en `results-local/enrase-puente-20261121/`.

La prueba por el servicio HTTP de Nexo cerró la sesión del ensayo, abrió una sola ventana nueva, transfirió y calculó el enrase, y aprobó los 497 controles. La descarga del respaldo desde el servicio coincidió con su SHA-256. La prueba cubrió el arranque sin aviso de licencia. Evidencia del reinicio y del respaldo.
