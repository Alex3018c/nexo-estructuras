# Historial de cambios

## 0.27.0 — 2026-12-16

- Nuevos espacios de IDEA y SAFE, navegación por tareas y visor de cimentaciones, placas y armaduras.
- Transferencia y contraste de reacciones de ETABS con SAFE. Predimensionamiento de zapatas, pedestales, armado y revisión de sensibilidad entre mallas.
- Comparación de placas BP4R y BP8R con rigidizadores, pernos e interferencias. La entrega de estas familias es JSON para modelado manual.
- Las propuestas son preliminares. Requieren revisión profesional y datos de suelo y anclajes de cada proyecto.

## 0.26.1 — 2026-12-13

- **Modelo** permite asignar placas BP1 por columna y editar el pedestal disponible con una recomendación visible. El panel enlaza al análisis estático de ETABS con el modo preseleccionado.
- **Revisión** reúne la exportación a IDEA, el resumen por columna y los controles por combinación. Muestra el efecto palanca, el estado del anclaje al hormigón, el pedestal recomendado y las descargas disponibles.
- **Proyecto** reúne los ejemplos. **Cálculo** y **Revisión** agrupan las acciones por función.

## Primera publicación abierta

- Nexo exporta la placa base BP1 y U1 de la columna seleccionada mediante las bibliotecas locales de IDEA StatiCa 26.1. Usa los resultados estáticos verificados de la revisión actual, reconstruye el perfil I con sus dimensiones y registra el cotejo de cada archivo.

- La exportación BP1/U1 exige un cálculo estático con sello del informe, el plan y las entradas. Los informes antiguos que solo acreditan la huella del EDB siguen disponibles para consulta y requieren recalcular para exportar a IDEA.

- La exportación BP1/U1 reconstruye el perfil I con la sección armada de acero de la plantilla de IDEA. La relectura comprueba el tipo de sección, el material, las dimensiones y los espesores.

- Si IDEA no confirma una plaza para BP1/U1, Nexo descarga los datos verificados de la columna en JSON para continuar en Connection. Incluye geometría, esfuerzos de U1 en kN y kN·m y las huellas de las entradas y del informe de ETABS.

- Los archivos `.estruct` pueden guardar asignaciones BP1 y las dimensiones disponibles de cada pedestal. Nexo exporta el lote local en una sola reserva de IDEA y genera un archivo por columna. Predimensiona placa y filete con el vector U1 de cada extremo I, comprueba un modelo preliminar de contacto y acero de anclajes y deja registradas las verificaciones pendientes.

- BP1 revisa la misma placa con U1 y las demás combinaciones marcadas de resistencia. Estima la palanca por anclaje con una franja T-stub, comprueba tracción y cortante combinados contra las resistencias de diseño documentadas del anclaje al hormigón y registra el control gobernante. El informe distingue los casos que requieren ajuste de los que carecen de resistencias declaradas.

- BP1 precarga las dimensiones sugeridas de pedestal según el perfil y refina la recomendación con la placa y la compresión de las combinaciones revisadas. Las dimensiones disponibles del proyecto se conservan hasta aplicar la sugerencia y guardar la asignación.

- El envío local a Connection admite una plantilla opcional `.contemp` y verifica que la API confirme sus operaciones y conserve el efecto de carga solicitado antes de guardar el proyecto.

- `npm run idea:enviar` envía un IOM de una unión a Connection API v5 por `127.0.0.1`. Comprueba que el efecto indicado contiene esfuerzos y guarda la copia `.ideaCon`. El servicio requiere una sesión válida de IDEA StatiCa.

Esta publicación contiene el código actual de Nexo Estructuras 0.26.0, sus pruebas y modelos de demostración.
