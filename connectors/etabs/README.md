# Conector experimental ETABS — primera prueba

Importación inversa 0.14.0: **Importar desde ETABS** lee una sesión ocupada sin vaciarla. bridge.ps1 -Action Import carga import-read.ps1; la captura se convierte en import-model.js y permanece con cálculo/reenvío bloqueados. Servicio: POST /api/etabs/import y GET /api/etabs/imports/ID[/snapshot|/model], con credencial/origen local. Reserva de acceso, dos lecturas estables, unidades restauradas y huella persistida. Entrega y pendientes.

Actualización 0.13.0: vivienda de dos plantas con filled deck nativo y diafragmas; proyecto/plan 0.7. Solo lineal con losas. 147 pruebas, 126.463 controles y contraste de reparto con 23.034 componentes coincidentes. Sesión única automática y respaldo antes de reemplazar un modelo ocupado; no se abre otra instancia si ya existe una compatible. Las otras familias de losa son configurables y se bloquean antes de transferir. Entrega y límites. Las notas siguientes son históricas.

Actualización 0.12.0: el botón abre una instancia nueva de forma predeterminada. Si aparece License Message, espera a que el usuario lo cierre con X u OK; solo continúa con la ventana principal estable y API disponible. Comprueba identidad del proceso y modelo vacío. Si ETABS se cierra, falla sin seleccionar otra ventana. Installation consulta versión/huellas sin abrir ETABS; NEXO_ETABS_PATH configura la instalación desde el servidor. 132 pruebas aprobadas. El recorrido desde el botón ya se validó en ETABS real sin aviso: 381 controles y 116 comparaciones analíticas aprobados, con descargas cotejadas. Validación posterior. La ruta con aviso mantiene comprobación simulada; los intentos nativos fallidos se conservan. Ficha y límites. Las notas siguientes son históricas.

Versión actual 0.11.0: propiedades de sección leídas (A/As2/As3/J/I2/I3), giros en interfaz y ensayo real de respuesta torsional lineal de rectángulos macizos. Proyecto/plan 0.6 y loadSetup 0.2 sin cambios. Entrega, tolerancias e incidencias. No valida alabeo restringido, torsión de diseño o torsión global de edificios. Persisten errores intermitentes de NewBlank y se rechazan inversiones inesperadas de I/J.

Histórico 0.10.0: plan estático 0.6 con modificadores por barra y proyecto 0.6. Se fijan a uno los de sección, masa y peso; el servicio exige lecturas antes del cálculo y tras reabrir. Entrega y límites. No se prescriben factores NEC; torsión solo verificada por lectura en este ensayo.

Histórico 0.9.0: plan estático 0.5, P-Delta con fuerzas nodales, uniformes globales y peso propio explícito. Requiere casos completos desde cero, referencia lineal de iguales cargas, estados finales y control de rigidez del LOG. El control de momentos usa axiales medios por elemento real: es interno al motor. Referencia independiente y ensayo adverso documentados en la entrega. Geometría y análisis siguen como operaciones separadas. Las restricciones mencionadas en las notas históricas siguientes corresponden a esas versiones.

0.8.1: la aprobación del servicio requiere modelArtifact (SHA-256/tamaño del EDB), revisión y serviceValidation definitiva. Una modificación del archivo invalida su aprobación; se conserva el informe de diagnóstico. Informes anteriores sin sello quedan sin verificar. El flujo CLI del puente genera evidencia del motor; el HTML solo presenta aprobación definitiva con la validación del servicio. Entrega.

0.8.0: plan estático 0.4 con P-Delta elástico desde cero, fuerzas nodales y referencia lineal de iguales cargas. Rechaza peso propio/distribuidas en patrones usados por P-Delta. Exige estados terminados, salida final coherente y control del LOG sin autovalores negativos. Revisión de derivas con límites declarados, sin reglas NEC automáticas. Entrega.

Actualización 0.7.0: el modo estático admite continuidad/liberaciones booleanas M2/M3 y verifica sus resultados, con offsets y zona rígida cero y cinco estaciones como mínimo. Proyecto 0.4, plan estático 0.3. Cargas hacia abajo pueden leerse como dirección 10 positiva y se comparan tras normalizarlas a Z negativa. Ver entrega. Se mantiene el conector geométrico separado.

Probado el 19 de noviembre de 2026 con ETABS **23.3.2.4670**, biblioteca `ETABSv1.dll` .NET Standard 2.0, PowerShell del equipo y ejemplo ficticio de acero. No es un motor de análisis ni una integración ya accesible desde un botón del navegador.

## Archivos

- `plan.js`: valida el `.estruct`, migra si es necesario y construye un plan independiente. Solo admite `purpose: demonstration`, hasta 500 nodos y sin cargas ni combinaciones. No modifica la entrada y no sobrescribe planes existentes.
- `bridge.ps1`: consulta una instancia por PID o transfiere el plan. Comprueba códigos de retorno, compara datos leídos de ETABS, guarda `.edb` e informe JSON en una carpeta nueva.
- `../../tests/etabs-plan.test.js`: pruebas del plan sin necesidad de ETABS.

## Unidades y alcance

ETABS se configura en kN, m, °C. Se convierte E desde MPa multiplicando por 1000 para obtener kN/m². Se verifican coordenadas, restricciones, extremos y sección de barras, dimensiones de perfiles, material asignado, E y Poisson. Se usan perfiles I simétricos, tubos rectangulares y rectángulos macizos.

Supuestos exclusivos de la prueba: Poisson 0.30 para acero y 0.20 para hormigón; dilatación 0.000012/°C; peso y masa en cero. El formato fuente no define radios de tubos: se adopta explícitamente radio exterior 2t mediante `SetTube_1` y se verifica con `GetTube_1`. No representa una sección certificada de catálogo. El plan bloquea secciones en que ese radio no cabe.

**No usar el `.edb` de prueba para análisis o diseño.** No se transfieren fy, fu, fc, cargas, masas, combinaciones, parámetros NEC, diafragmas, liberaciones, modificadores, ejes locales, áreas, mallas ni armado. Las posibles propiedades de diseño por defecto que ETABS asigne no son datos verificados de Nexo.

La primera prueba real comprobó **192 valores**: todos coincidieron con el plan. La prueba de hormigón del plan es automática; no se declara verificada aún una transferencia real de hormigón a ETABS.

## Consulta sin modificar el modelo

Desde la raíz del proyecto, en PowerShell:

```powershell
Get-Process ETABS | Select-Object Id, Path
./connectors/etabs/bridge.ps1 -Action Probe -ProcessId <PID> -EtabsPath 'C:\Program Files\Computers and Structures\ETABS 23\ETABS.exe'
```

Sustituir `<PID>` por el identificador vigente; cambia cada vez que se abre ETABS. La consulta no cambia unidades ni inicializa el modelo.

## Transferencia de un ejemplo

```powershell
node connectors/etabs/plan.js examples/acero-piloto-0.2.estruct results-local/etabs/ejemplo.plan.json
./connectors/etabs/bridge.ps1 -Action Transfer -PlanPath results-local/etabs/ejemplo.plan.json -OutputDirectory results-local/etabs/nueva-prueba -EtabsPath 'C:\Program Files\Computers and Structures\ETABS 23\ETABS.exe'
```

Crear primero `results-local/etabs` si no existe. El modo predeterminado intenta abrir otra instancia. En este equipo, esa apertura falló y la apertura normal de una segunda instancia también terminó; no se presume la causa ni se cambia la configuración de licencias.

La alternativa requiere que el usuario guarde su trabajo, deje un modelo vacío y autorice usar esa ventana:

```powershell
./connectors/etabs/bridge.ps1 -Action Transfer -UseEmptyInstance -ProcessId <PID> -PlanPath results-local/etabs/ejemplo.plan.json -OutputDirectory results-local/etabs/otra-prueba -EtabsPath 'C:\Program Files\Computers and Structures\ETABS 23\ETABS.exe'
```

Antes de inicializar, la alternativa exige modelo sin nombre y sin puntos, barras, áreas ni vínculos. Rechaza archivos guardados y modelos con objetos. No cierra la ventana del usuario. Un fallo posterior puede dejar propiedades u objetos parciales en el modelo de prueba: consultar el informe y crear un modelo vacío antes de repetir. No se promete reversión transaccional de ETABS.

## Evidencia y siguientes pasos

El informe registra versión, hash de entrada, revisión, correspondencias entre IDs, valores esperados/obtenidos y tolerancias. Los resultados permanecen en `results-local`, excluido de Git. Evidencia resumida: `docs/etabs-23.3.2-evidencia.json`.

Pendiente: repetir en otras versiones/licencias, verificar historias y propiedades no incluidas, probar hormigón realmente, estudiar el inicio de instancia, añadir servicio local autenticado con operaciones limitadas y conectar el botón de Nexo. Ningún endpoint HTTP para controlar ETABS se ha abierto en esta entrega.
