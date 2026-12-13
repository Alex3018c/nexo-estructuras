# Validación estática Nexo 0.20.0

Ensayos ejecutados desde el servicio de Nexo con ETABS 23.3.2 build 4670 y una única ventana. Cada corrida guardó un EDB con huella verificable. Evidencia numérica.

## Macizas y steel deck en el mismo modelo

El entrepiso del piloto tiene un paño macizo ShellThin y otro filled deck con una viga compartida. La cubierta usa una losa maciza unidireccional de 120 mm. Nexo la envía como SolidSlab de hormigón, con comportamiento de membrana y vano según local 1. El informe de flexión de losas se aplica al paño ShellThin. La unidireccional se verifica por su reparto a las vigas. [Modelo mixto](../examples/losas-mixtas-0.20.estruct) · [Propiedades de deck y Solid Slab en CSI](https://docs.csiamerica.com/help-files/etabs/Menus/Define/Section_Properties/Deck_Section/Deck_Property_Data_Form.htm).

Para el paño unidireccional de 4 × 4 m, una presión de 5 kN/m² produjo 80 kN de reacción vertical. La referencia aplicó 10 kN/m a cada una de las dos vigas de apoyo. Coincidieron los esfuerzos en 117 estaciones y los desplazamientos de todos los nodos. La mayor diferencia entre componentes de fuerza o momento fue 1,25 × 10⁻¹⁴ en unidades kN y kN·m. Pasaron 21.312 controles del puente, incluida la comprobación de la malla del paño ShellThin al recalcular después de reabrir. Se usaron diafragmas rígidos y malla nativa de ETABS.

## Enrase de perfiles I y tubulares

Se ensayaron vigas de acero horizontales en sentido I→J hacia +X, con sección I simétrica o tubo rectangular de espesor uniforme. Se compararon las cuatro variantes de inserción, centrada, superior, inferior y con desplazamiento vertical de 100 mm igual en ambos extremos. Los 1.328 controles del puente y los 40 contrastes de respuesta del voladizo coincidieron. Los contrastes usaron la expresión de flexión y axial de un voladizo con carga aplicada en la línea nominal de nodos. [Modelo de enrase](../examples/enrase-perfiles-0.20.estruct).

Para el I se calculó además I3 con la geometría de las placas. Para el RHS se usó el I3 devuelto por ETABS al contrastar la respuesta. El I3 de ETABS difirió un 0,202 % del cálculo geométrico con esquinas circulares ideales. El radio exterior de 2t sigue siendo una hipótesis del conector. El alcance de enrase mantiene casos lineales, cargas nodales, peso propio desactivado y ausencia de losas, giros y offsets I/J distintos.

## Recálculo de un EDB importado

Nexo guarda las entradas de cada nuevo análisis estático y sella el EDB comprobado y su copia de trabajo. En **Importar desde ETABS**, la opción **Recuperar entradas para recalcular** aparece si la huella del EDB guardado coincide y las entradas originales archivadas se pueden verificar contra su plan aprobado. Se carga ese proyecto editable. La captura de la sesión abierta continúa disponible como borrador, incluso si contiene cambios aún sin guardar.

La ida y vuelta del EDB mixto recuperó los tres tipos de losa. Volver a calcular las mismas entradas reprodujo las fuerzas dentro de 2,46 × 10⁻¹³ kN y los momentos de barras y reacciones dentro de 1,03 × 10⁻¹² kN·m. En otro ensayo, se cambió de 10 a 12 kN la carga del voladizo I con enrase superior y se volvió a calcular. El giro Y aumentó un 20 % y la reacción X conjunta pasó de −120 a −122 kN. Los EDB externos o modificados cuya equivalencia no está demostrada se incorporan como borradores. Requieren validación adicional antes de habilitar su reenvío para cálculo.

## Revalidación del archivo en 0.20.1

Nexo 0.17.1 volvió a revisar dos informes del piloto y guardó el error `Propiedad de losa no coincidente: MAC120`. Su validador de pisos solo conocía el deck relleno. El informe original del puente y las huellas de las entradas y los EDB coincidieron con la evidencia conservada.

El 24 de noviembre de 2026, `node scripts/revalidate-mixed-pilot.js` regeneró el plan con las entradas archivadas y verificó las lecturas del puente, los EDB, sus copias de trabajo y los respaldos. El piloto inicial `c04f747d-6cd3-4f79-b2e6-bf34847835ca` y su recálculo `2d578eac-6b6d-4725-9769-e4234be4932a` recuperaron la aprobación con 21.312 controles por informe. Esta fue una revalidación de evidencia existente.

Cada versión actual escribe en `results-local/etabs/archives/<versión>/`. Las versiones anteriores al cambio buscan trabajos directamente debajo de `results-local/etabs/`. Nexo da prioridad a la copia protegida, consulta las generaciones anteriores en solo lectura y conserva los identificadores y fechas de cálculo. Cada carpeta revalidada incluye `legacy-report.json` y `bridge-report.json` junto con el nuevo `report.json`.
