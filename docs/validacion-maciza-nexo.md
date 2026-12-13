# Losa maciza bidireccional en el flujo estático de Nexo

Nexo 0.19.0 envía placas macizas rectangulares como ShellThin a ETABS 23.3.2 build 4670. El piloto es un pórtico simétrico de hormigón de dos pisos, con 12 nodos estructurales, 16 barras, paños cuadrados de 4 m, espesor de 120 mm y diafragmas rígidos. El local 1 del entrepiso sigue X y el de cubierta sigue Y. [Proyecto de ensayo](../examples/portico-maciza-0.19.estruct).

## Cargas y resultados

Se declaró un peso específico de 24 kN/m³ y una sobrecarga uniforme de 5 kN/m² en ambos pisos. La suma independiente del peso propio da 92,16 kN en columnas, 103,68 kN en vigas y 92,16 kN en losas. Ambas presiones suman 160 kN. La reacción vertical de ETABS coincidió con 288 kN para G, 160 kN para L y 448 kN para G + L.

| Paño, G + L | M11 máximo (kN·m/m) | M22 máximo (kN·m/m) | UZ mínimo (mm) |
| --- | ---: | ---: | ---: |
| Entrepiso | 4,038 | 4,038 | −1,448 |
| Cubierta | 4,239 | 4,239 | −1,672 |

Los momentos conservan la convención local de ETABS y se leen en vértices de elemento sin promediar. UZ es el desplazamiento vertical global, incluida la deformación del pórtico. Los máximos M11 y M22 coincidieron por simetría de la geometría y de la carga. El mínimo UZ de cada paño se ubicó en el centro. Salida numérica y huella del EDB.

## Mallado y reapertura

El motor generó 16 elementos de 1 × 1 m y 25 nodos de análisis por paño. Las tablas nativas de objetos y elementos permitieron comprobar la cobertura del paño y los nodos compartidos con sus cuatro vigas. La API de ETABS conserva las asignaciones al abrir el EDB, pero en este ensayo la malla de análisis volvió a estar disponible después de recalcular. Nexo repitió el análisis y contrastó la conectividad, los ejes, las reacciones y los extremos de momentos y UZ. En total pasaron 18.024 controles, 93 de ellos directamente identificados con la reapertura, además de las lecturas y superposiciones repetidas. [Configuración de malla nativa de CSI](https://docs.csiamerica.com/help-files/etabs/Menus/Analyze/Automatic_Mesh_Settings_for_Floors.htm).

La comparación previa con Navier corresponde a placas simplemente apoyadas y mallas 8 × 8 y 16 × 16. Sirve de referencia del comportamiento del ShellThin. El pórtico de este piloto tiene condiciones de borde distintas y conserva la malla automática de ETABS. Ensayo independiente de placa.

El modo admite modelos de maciza bidireccional con vigas continuas en el perímetro de cada paño, malla rectangular conforme de hasta 1.500 elementos, diafragmas rígidos, casos lineales y peso propio explícito. La fisuración, el armado, el punzonamiento, las familias adicionales, la mezcla de maciza y deck y el refinamiento de malla desde Nexo quedan fuera de este ensayo.
