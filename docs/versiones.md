# Versiones y entregas

0.17.1 corrige integridad de losas, conexiones y captura, y optimiza el filtro por cota y la edición de barras. 238 pruebas aprobadas. [Cambios](../CHANGELOG.md).

0.17.0 incorpora Geometría, creación de nodos/barras, apoyos y liberaciones por nodo, selección múltiple, biblioteca de perfiles y edición aislada de materiales/losas. Disposición preparatoria con formato 0.8; cálculo excéntrico y familias bidireccionales bloqueados. 236 pruebas, 89 JS y 15 PS; revisión visual final pendiente. Entrega.

0.16.0 reformula el espacio de trabajo y los diagramas, añade perfiles de desplazamiento, giros de extremos, deformada global y mapas. Reconstrucción elástica interior de barras prismáticas lineales con validación de giros/axial y referencias cerradas independientes. 201 pruebas; 682 respuestas guardadas comprobadas, sin nuevo análisis. Entrega.

0.15.0 incorpora interacción del visor y resultados por barra: selección, doble clic, menú contextual, diagramas y deformada nodal. 184 pruebas y revisión real en navegador interno con el cálculo de vivienda conservado. Sin cambios de formatos; sin curvatura interior ni resultados importados. Entrega.

0.14.0 incorpora importación inversa de una sesión abierta como borrador revisable, con vista previa, historial y captura verificable. Formatos 0.6/0.7 conservados; propósito imported_draft y analysis.etabsImport mantienen cálculo/reenvío bloqueados. 164 pruebas y 7.521 comparaciones de datos del piloto. Entrega y límites.

0.13.0 añade proyecto/plan 0.7 para floorSystem 0.1, conservando loadSetup 0.2 y los formatos anteriores. Vivienda 3D con filled deck, presiones, diafragmas y biblioteca de seis familias con capacidades explícitas. 147 pruebas aprobadas, 126.463 controles nativos y 23.034 comparaciones de reparto. Modo de una sola instancia con respaldo anterior verificable. Entrega y límites.

0.12.0 incorpora arranque automático de una instancia nueva, espera de aviso y alternativa manual. 132 pruebas aprobadas. El recorrido completo desde el botón obtuvo 381 controles y 116 comparaciones analíticas aprobados en ETABS real, sin aviso; la ruta con aviso mantiene validación simulada. Validación posterior. Proyecto/plan 0.6 y loadSetup 0.2 sin cambios. Ficha y límites.

0.11.0 añade evidencia de respuesta torsional, propiedades de sección en informes y giros máximos en la interfaz. Se mantienen proyecto/plan 0.6 y loadSetup 0.2; no hay migración nueva. Ficha y límites.

0.10.0 introduce proyecto 0.6 con modificadores de rigidez por barra y plan estático 0.6. loadSetup permanece en 0.2; proyecto 0.5 sigue admitido. No se rebajan versiones al editar cargas/liberaciones ni se añaden factores a archivos antiguos. Ficha, evidencia y límites.

0.9.0 amplía P-Delta a cargas uniformes/peso propio y valida pórticos contra referencia independiente y un caso adverso real. Proyecto 0.5 y loadSetup 0.2 se conservan; plan estático 0.5. 107 pruebas aprobadas y revisión de interfaz registrada. Ficha. Las notas siguientes conservan las entregas anteriores.

0.8.1 corrige integridad sin cambiar los formatos de entrada de 0.8.0. Los resultados nuevos incorporan modelArtifact y serviceValidation 0.1 con la aplicación productora; la validación definitiva gobierna su aprobación. Los informes antiguos sin validación se conservan como unverified, sin sellarlos retroactivamente. Ficha.

0.8.0 introduce proyecto 0.5, loadSetup 0.2 y plan estático 0.4 para casos P-Delta y derivas. Se conservan versiones anteriores y las ediciones no degradan 0.5. Registro local JD, etiqueta v0.8.0. Ficha y evidencia.

0.7.0 introduce proyecto 0.4 para liberaciones M2/M3 y plan estático 0.3. Leer y editar cargas conserva 0.4; los formatos anteriores se siguen admitiendo. Etiqueta local v0.7.0; ficha con evidencia y límites.

0.6.0 mantiene formato de proyecto 0.3 y amplía el plan estático a 0.2 para distinguir peso propio y resultados de combinaciones. El plan geométrico sigue separado. Versiones anteriores no deben interpretar un plan estático 0.2 como si fuera 0.1. El informe conserva revisión/hash y propiedades efectivas del modelo.

0.5.0 incorpora modo estático experimental. Los proyectos conservan formato 0.3, pero el plan de motor estático usa formato `nexo-etabs-static-plan` 0.1, distinto del plan geométrico: conectores anteriores lo rechazan. Se distingue prueba real del puente estático, simulación HTTP y comprobación visual pendiente.

0.4.0 añade preparación de cargas con loadSetup 0.1 y formato de proyecto 0.3; conserva lectura de geometría 0.1/0.2. No cambia ni migra automáticamente las listas de cargas heredadas. El exportador ETABS anterior sigue disponible solo para geometría sin la extensión de cargas.

0.3.1 incorpora la interfaz de transferencia y servicio local; el contrato de archivos continúa en 0.2. La evidencia distingue pruebas HTTP simuladas, consulta real sin escritura y la transferencia real previamente verificada en 0.3.0.

Estado al 19 de noviembre de 2026: aplicación 0.3.0 y contrato de datos 0.2. Se incorpora el conector geométrico experimental y evidencia de prueba con ETABS 23.3.2.4670; no cambian las unidades ni el formato Nexo. El historial local conserva las entregas mediante commits y etiquetas; no hay publicación remota. Los estados iniciales que siguen corresponden a entregas anteriores.

Estado de la entrega 0.2.0: aplicación `0.2.0`, formato nuevo `0.2` y lectura heredada `0.1`. Las revisiones de proyecto ya se registran en `metadata.revision`. No hay todavía motor ni versión normativa validada. La identidad local autorizada es JD. La primera instantánea del repositorio corresponde al trabajo disponible al cerrar esta etapa; no se reconstruye ni inventa una etiqueta histórica 0.1.0. Las referencias a ausencia de revisiones en el estado inicial siguiente quedan sustituidas por esta nota.

## Identificadores independientes

1. **Aplicación:** `package.json`, actualmente `0.17.1`; cambia con funciones y correcciones.
2. **Formato del modelo:** `version` en `.estruct`; modificadores requieren `0.6` y loadSetup `0.2`. P-Delta `0.5` y formatos anteriores siguen admitidos.
3. **Revisión de proyecto:** `metadata.revision`; una edición invalida la correspondencia con resultados anteriores.
4. **Motor y conector:** se registran versión de ETABS, plan estático `0.6`, huella de entradas, huella del EDB y validación definitiva del servicio.
5. **Normativa:** requiere edición/referencias por proyecto y reglas verificadas; no hay cumplimiento NEC automatizado en esta entrega.

Actualizar la interfaz no debe convertir silenciosamente archivos ni cambiar la norma de un proyecto existente.

## Numeración propuesta

`MAYOR.MENOR.CORRECCIÓN`: antes de 1.0, una función nueva aumenta la versión menor (`0.2.0`), una corrección compatible aumenta el último número (`0.1.1`). En el período 0.x cualquier cambio incompatible debe anunciarse explícitamente, con migración o rechazo claro. `1.0.0` se reserva para el alcance publicado y validado, sin implicar que todos los sistemas estructurales estén cubiertos.

Los cambios en elaboración van en **Pendiente de publicar** de `CHANGELOG.md`. No se cambia el número por cada archivo editado. Al cerrar una entrega se fija versión y fecha, se verifica la compatibilidad y se registra evidencia. No editar retrospectivamente una versión publicada; emitir otra.

## Control de código con Git

Usar un repositorio local para conservar diferencias, autores, fechas y recuperación de cambios. Una copia en otra ubicación añade respaldo; Git local por sí solo no protege frente a pérdida del disco. La creación de un repositorio remoto y su publicación son pasos separados, aún no realizados.

Flujo previsto: cambio acotado → documentación → pruebas pertinentes → revisión de diferencias → commit → etiqueta al publicar. Mensajes sugeridos: `docs: documentar formato`, `feat: editar apoyos`, `fix: conservar unidades en DXF`.

Antes del primer commit debe existir una identidad de autor configurada por el propietario. No inventar nombre ni correo. La inicialización de Git no significa que exista ya una versión congelada: comprobar `git log` y etiquetas para confirmarlo.

Excluir secretos, instalaciones, resultados y proyectos reales de clientes. `.gitignore` reserva `projects-local/` y `results-local/` para datos que no entran al código. Los ejemplos publicados deben ser ficticios o tener autorización para incluirse.

## Lista para cerrar una entrega

- Registrar problema resuelto, comportamiento final y límites.
- Actualizar documentación técnica y manual según el cambio.
- Ejecutar pruebas adecuadas y guardar comando, resultado y alcance en `validacion.md`.
- Actualizar `package.json`; actualizar formato y migración solo si cambió el contrato.
- Revisar que interfaz y documentación muestren versiones coherentes.
- Comprobar guardar/abrir, exportación y compatibilidad afectada.
- Crear commit y etiqueta `vX.Y.Z` con autor válido. Registrar el identificador de commit en la ficha de entrega.
- Preparar distribución identificada y respaldo; no añadir datos de clientes.

## Ficha de entrega

```text
Versión de aplicación:
Fecha:
Commit / etiqueta:
Formato admitido y migraciones:
Funciones incorporadas o corregidas:
Pruebas ejecutadas y evidencia:
Motores y versiones efectivamente probados:
Normativa y comprobaciones efectivamente cubiertas:
Límites y problemas conocidos:
Responsable de revisión:
```
