# 3.3.4.3 · Losas nervadas y aligeradas

En Losas, elige un paño y el tipo nervado unidireccional o casetonado bidireccional. **Proponer geometría y armado** rellena una propuesta para ese paño. **Revisar medidas actuales** calcula con los datos escritos. Aplica los cambios y guarda el proyecto para conservar la sección y las cargas. Al reabrir, usa la revisión manual para regenerar el armado. La propuesta automática puede cambiar la geometría manual.

## Hipótesis y límites

La [NEC-SE-HM, apartado 7](https://www.cicp-ec.com/documentos/NEC_2015/NEC_SE_HM_Hormigon_Armado.pdf#page=80) remite al ACI para losas. Como referencia complementaria se usa [ACI 318S-14, apartados 8.8 y 9.8](https://civilshare.wordpress.com/wp-content/uploads/2016/07/aci_318s_14_en_espanol.pdf#page=161). Confirmar edición y requisitos aplicables al proyecto. Los filtros de búsqueda son decisiones de predimensionamiento.

- Paño rectangular aislado sobre vigas, simplemente apoyado, sin huecos. En dos sentidos se admite una relación de luces de hasta 2. Se emplean luces entre ejes. El paso de los nervios X se mide en Y y viceversa. Se requieren módulos completos.
- Nervio de al menos 100 mm, canto total hasta 3,5 veces el ancho, vacío libre hasta 750 mm y capa de al menos el mayor entre 50 mm y el vacío dividido por 12. Nexo exige además 65 mm de capa para la malla. Busca anchos de 140 a 240 mm, módulo de hasta 500 mm, capa inicial de 80 mm y canto desde L/16 en pasos de 10 mm. Busca la primera solución admisible.
- Hormigón normal de 21 a 55 MPa. El volumen bajo la capa descuenta los cruces una sola vez. El aligerante no aporta rigidez. Introducir su peso permanente como presión negativa en G y actualizarlo al cambiar de módulo. El ejemplo aligerado incluye 0,45 kN/m². Se evalúan las combinaciones de resistencia lineales gravitatorias declaradas. Los ejemplos incluyen 1,4G y 1,2G + 1,6L con L de 5 kN/m².
- Parrilla elástica de secciones T brutas, giros libres en flexión, torsión despreciable. Nexo condensa los giros y resuelve por modos seno. Cada nudo interior recibe q Δx Δy. La carga de borde va directamente al apoyo y se omite del ensayo. El desplazamiento elástico bajo carga mayorada no es una flecha de servicio.
- Para dimensionar cada eje se toma el mayor entre el máximo absoluto de la parrilla y la viga simple con toda la presión tributaria (q s L²/8 y q s L/2 con paso s). Se cubren ambos signos como hipótesis preliminar. El acero superior no proviene de momentos de continuidad calculados.
- Acero de 420 MPa, recubrimiento de nervios de 30 mm y separación horizontal libre mínima de 27 mm. Una capa por cara con 2 a 5 barras de 12 a 20 mm. Se escalonan los ejes en los cruces. Bloque rectangular de compresión con reducción de flexión 0,90 y deformación de tracción mínima 0,005. Ala positiva limitada al paso y L/4, con ancho mínimo del alma. Si el bloque rebasa el ala o la flexión es negativa se usa el alma. As mínimo de nervio igual a máx(0,25 √f'c, 1,4) bw d / fy. Se comprueba cortante con 0,75 × 0,17 √f'c bw d sin incremento por nervios.
- Malla centrada de Ø8 en ambas direcciones, cuantía mínima 0,0018, paso máximo entre los límites de 3 espesores y 300 mm. Se comprueba la flexión local por metro con la mayor luz libre.

El resultado permanece preliminar. Faltan continuidad, cargas concentradas, torsión real, flechas fisuradas y diferidas, diafragma, punzonamiento donde corresponda, exposición, desarrollo, empalmes y detallado constructivo. Para el edificio completo se emplea el recorrido específico descrito más adelante. El ensayo independiente no sustituye la losa por una maciza.

## Contraste nativo reproducible

En PowerShell 7, con las variables de entorno apuntando a los ejecutables y las aplicaciones cerradas, usa una carpeta nueva.

```powershell
$d = "results-local/nervios-$(Get-Date -Format yyyyMMdd-HHmmss)"
node scripts/compare-ribs.js $d
pwsh -File scripts/compare-ribs.ps1 -Engine ETABS -InputPath "$d/input.json" -Exe $env:NEXO_ETABS_PATH
pwsh -File scripts/compare-ribs.ps1 -Engine SAFE -InputPath "$d/input.json" -Exe $env:NEXO_SAFE_PATH
node scripts/compare-ribs.js $d
```

El patrón NX representa R2 sin duplicar peso propio. Se usan barras T con modificador de torsión 0,000001 y áreas de cortante multiplicadas por 10000 para aproximar Euler-Bernoulli. Se liberan los desplazamientos verticales interiores del nivel Base. Se comparan máximos absolutos M3 y V2 en kN·m y kN por eje, sin contrastar armados ni reacciones globales.

| Ensayo P1 | Eje | M3 Nexo | V2 Nexo | ETABS y SAFE 23.3.2, M3 / V2 |
|---|---|---:|---:|---:|
| Nervada 4 × 4 m automática | Y | 11,674880 | 10,701973 | 11,674880 / 10,701973 |
| Casetonada 4 × 4 m automática | X e Y | 7,715195 | 7,382978 | 7,715192 / 7,382978 |
| Aligerada 4 × 5 m manual | X | 15,133314 | 13,549900 | 15,133305 / 13,549896 |
| Aligerada 4 × 5 m manual | Y | 7,779089 | 6,893785 | 7,779093 / 6,893788 |

20 de 20 dentro de tolerancia absoluta 0,0001 en la unidad respectiva. SHA-256 de input.json `a842a401271e8a606576e2fe8427fa0fb7ee4a7d0023f23dd61577acde7db1a5`. El archivo incluye los hashes de los tres ejemplos con saltos LF. Los modelos y contraste.json quedan fuera de Git.

## Continuidad y transferencia del edificio

Abre uno de los tres ejemplos **Dos vanos**. En Losas aplica primero cualquier edición de geometría o cargas. Con las sesiones propias de ETABS y SAFE cerradas, pulsa **Contrastar edificio en ETABS y SAFE**. El servidor local crea una carpeta por ejecución en `results-local/rib-buildings`. La respuesta corresponde a la revisión aplicada. Cada fila presenta los resultados en orden ETABS / SAFE. Las áreas de acero ajustadas y las flechas quedan en el informe, sin modificar el proyecto.

Este recorrido específico de gravedad es independiente de la estática general de edificios con láminas. Transfiere el pórtico ortogonal de hormigón, sus columnas y vigas rectangulares en todos los niveles, apoyos fijos, diafragmas rígidos declarados y nervios T con nudos compartidos. Trabaja con un hormigón, paños rectangulares alineados y hasta 12 paños. Rechaza saltos de canto y nervios que no continúan en una interfaz. El peso de las barras considera sus secciones completas sin descontar intersecciones. La carga superficial se distribuye a los nudos e incluye medias áreas en bordes y cuartos en esquinas. Los patrones nativos tienen peso automático cero.

Se requieren G y L. En los ensayos se aplicaron 1,4 G, 1,2 G + 1,6 L, G + L y G, con L simultánea y por vano. Para más de dos paños, la carga simultánea y la individual no agotan las alternancias posibles. No se admite combinar este recorrido con viento, sismo o cargas puntuales. Verificar las hipótesis del proyecto antes de utilizar resultados.

### Rigidez y armado

Se usa la [NEC-SE-HM §7](https://www.cicp-ec.com/documentos/NEC_2015/NEC_SE_HM_Hormigon_Armado.pdf#page=80) como marco y ACI 318-19 como referencia complementaria para servicio y para los dos motores de diseño. Confirmar la edición contractual. La [documentación de CSI](https://web.wiki.csiamerica.com/wiki/spaces/safe/pages/1802798/Import%2BETABS%2Binto%2BSAFE%2BFAQ) describe la reducción interna de rigidez torsional de vigas en SAFE. Para cotejar con sección bruta se ensayó J × 1 en ETABS y J × 10 en SAFE, con clasificación de viga y eje centroidal explícitos. Es una compensación propia de este contraste y de las versiones 23.3.2. No aplicar el factor a otros modelos ni versiones. El intento previo con J × 0,1 en ETABS y vigas rectangulares clasificadas como columnas produjo diferencias y avisos de cortante y torsión. Se conservan los diagnósticos locales.

Se comparan M3, V2 y T de las combinaciones de resistencia por tramo. Tolerancia de cotejo absoluta 0,05 en kN o kN·m más 2 % de la magnitud mayor. Se exige equilibrio vertical de cada caso a 0,0001 kN y equilibrio de momento local a 0,0001 kN·m. El diseño de vigas de los dos motores suministra As longitudinal por cara. Los mínimos y algoritmos internos pueden diferir. Nexo conserva la demanda mayor por familia sin promediar, comprueba capacidad y espacio y solo añade barras del mismo diámetro cuando caben y se mantiene la deformación de tracción. En caso contrario marca revisión. Los avisos nativos impiden aceptar el cotejo. El diseño transversal, anclajes y despiece siguen requiriendo revisión.

### Servicio

Con los momentos elásticos de cada programa se calcula en Nexo la curvatura M/(Ec Ie) en ocho subintervalos por tramo y se integra respecto a la cuerda entre apoyos desplazados. Se determina el eje neutro fisurado transformando el acero a tracción con Es de 200 GPa y distinguiendo ala comprimida y traccionada. Según [ACI 318-19, tabla 24.2.3.5](https://www.ocf.berkeley.edu/~chiep/wp-content/uploads/2024/01/CE-123-ACI-318-19.pdf#page=459), se conserva Ig hasta 2 Mcr/3. Sobre ese umbral se usa Ie = Icr / [1 − (2 Mcr / (3 Ma))² (1 − Icr / Ig)]. No se redistribuyen globalmente los momentos por fisuración.

Se compara el incremento de flecha entre G y G + L con L/360 como filtro para estos pisos. El total estimado a largo plazo suma dos veces la flecha G a la inmediata, suponiendo cinco años o más, sin crédito por acero de compresión ni L sostenida. No equivale a la flecha posterior a instalar acabados. Revisar otras cargas sostenidas, secuencia y límites aplicables según los elementos no estructurales. Las flechas se calculan en Nexo y no proceden de un segundo análisis no lineal nativo.

### Evidencia reproducible

| Dos paños | Nervios | M+ / M− central (kN·m) | V / T (kN y kN·m) | As superior ETABS / SAFE (mm²) | Inmediata / largo plazo (mm) |
|---|---:|---:|---:|---:|---:|
| Nervada | 14 | 6,483 / −8,955 | 12,089 / 0,242 | 178,34 / 169,85 | 0,891 / 1,387 |
| Casetonada | 28 | 4,707 / −5,452 | 8,036 / 0,581 | 178,34 / 101,65 | 0,608 / 1,161 |
| Aligerada | 28 | 12,223 / −11,944 | 17,331 / 0,720 | 277,37 / 163,79 | 2,205 / 3,471 |

Cada columna contiene máximos independientes. Los 70 nervios quedaron dentro de tolerancia en esfuerzos. En la aligerada, los 14 nervios X pasan de 2Ø12 a 3Ø12 superiores (339,29 mm²) manteniendo la posición del centroide. No se afirma que los dos programas hayan seleccionado el mismo acero.

```powershell
$d = "results-local/continuas-$(Get-Date -Format yyyyMMdd-HHmmss)"
node scripts/compare-building.js $d
pwsh -File scripts/rib-building.ps1 -Engine ETABS -InputPath "$d/input.json" -Exe $env:NEXO_ETABS_PATH
pwsh -File scripts/rib-building.ps1 -Engine SAFE -InputPath "$d/input.json" -Exe $env:NEXO_SAFE_PATH
node scripts/compare-building.js $d
```

SHA-256 del lote de entrada `AE50A9027142391EFD2F7249F5AECFA266C4C9317CF553CE2EF8CE16A59E71C5`. El cotejo escribe hashes de archivos, versiones y resultados por nervio en contraste.json. Reutilizar el lote únicamente con los mismos modelos de entrada.
