# Estado técnico en v0.29.0

## Mapa de trabajo

| Objetivo | Entrada y módulos |
|---|---|
| Arranque y navegación | Abrir-Nexo.cmd, scripts/launch-nexo.js, server.js, index.html, app.js, workspace-ui.js |
| Modelo y recuperación | model.js, contract.js, schema.json, session.js. Regenerar schema-data.js con node scripts/build-schema.js |
| Análisis y trazabilidad | connectors/etabs/service.js, plan.js, static-plan.js, bridge.ps1, result-validation.js, job-storage.js |
| Sismo, acero y hormigón | connectors/etabs/building-*, steel-*, rc-*. Revisar hipótesis de proyecto y combinaciones |
| Placas y cimentaciones | connectors/idea, connectors/safe, support-review-ui.js. IDEA puede leer archivos calculados y guardados localmente |
| Losas | slabs-ui.js, slabs.js, connectors/etabs/solid-slabs.ps1, floor-review.js, slab-strips.js, rc-slabs.js y connectors/safe/slabs.js y slabs.ps1 |

Lee [arquitectura](../docs/arquitectura.md), [formato](../docs/formato.md) y [prioridades](../docs/hoja-de-ruta.md). La documentación de entregas anteriores es histórica. Contrasta cualquier discrepancia con el código y las pruebas.

## IDEA Connection

La [plantilla Nexo BP1](../docs/plantilla-idea.md) está incluida en connectors/idea. Prueba con `node --test tests/idea-template.test.js tests/idea-base-export.test.js`. La relectura local se verificó con seis entradas R4 y Connection 26.1.0.5973. Quedan pendientes la apertura gráfica y el cálculo de esas nuevas copias.

## Punto de reanudación

La versión 0.29.0 añade búsqueda con Ctrl+K y diseño por paño. Consulta [losas nervadas](../docs/losas-nervadas.md) y [steel deck](../docs/steel-deck.md). En el ejemplo mixto abre Revisión y diseño, elige losas y selecciona DECK_E para comparar el catálogo. La plantilla BP1 de 0.28.1 se conserva.

## Referencias de macizas

La fase 3.3.4.2 integra momentos por franjas en macizas rectangulares. La referencia anterior al empaquetado fue de 536 pruebas automatizadas. Para aislar el módulo ejecuta `node --test tests/rc-slabs.test.js tests/slab-strips.test.js`. Para otros flujos están los ejemplos galpon-placas-base.estruct y acero-cuatro-plantas.estruct.

1. Repetir desde el navegador el flujo completo con una copia de examples/losas-mixtas-0.20.estruct. En el ensayo se usaron P1 de 140 mm y P2 de 200 mm, con U junto con L en S y R2. Revisar explícitamente la cobertura de U en la copia. Estos supuestos son exclusivos del piloto.
2. Ejecutar estáticas verificadas de ETABS con pasos 0,50, 0,25, 0,125 y 0,1053 m, cambiando solo malla y metadatos. Los trabajos antiguos sin valores por vértice requieren repetición. En Macizas elegir **Contrastar franjas en SAFE**. Comprobar que los resultados se invaliden al editar entradas.
3. Referencia nativa de ETABS 23.3.2.4670 en P1. Las dos últimas mallas pasaron 24 comparaciones de franjas. El pico M22 de esquina pasó de −20,46 a −22,95 kN·m/m y requiere revisión local. En P2 se contrastó el reparto de membrana. SAFE 23.3.2 usó submodelos con vigas y columnas y extremos idealizados, mallas de 0,50 y 0,25 m, reacciones R2 de 339,264 y 282,368 kN y acero máximo requerido de 252 y 360 mm²/m respectivamente. El centro de la franja SB2 en P1 dio 6,207 en ETABS y 5,377 kN·m/m en SAFE. Registrar diferencias y separar flexión y torsión. La interfaz se probó por reproducción de resultados. Falta el recorrido nativo completo desde el botón.
4. Registrar revisión, hash de entrada, versiones, mallas, unidades, condiciones de apoyo, tolerancias y diferencias en results-local/. Los umbrales numéricos de comparación de franjas son el mayor entre 5 % y 0,25 kN·m/m para momentos o 5 mm²/m para acero. No constituyen aceptación normativa.

Revisar continuidad entre paños y concentraciones locales antes de ampliar el alcance. Las verificaciones de software no habilitan el uso de un detalle en obra.
