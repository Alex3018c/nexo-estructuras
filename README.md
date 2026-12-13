# Nexo Estructuras

Aplicación local de código abierto para preparar modelos estructurales de acero y hormigón, visualizar geometría y revisar resultados de análisis. Incluye modelos de demostración editables en formato `.estruct`.

## Empezar

Requiere Node.js 24 o posterior. Ejecuta `npm start` o `node server.js` y abre [Nexo en tu equipo](http://127.0.0.1:4173). La aplicación escucha en la interfaz local y no utiliza dependencias npm.

- Abre un ejemplo desde **Proyecto** o importa un archivo `.estruct`.
- Usa **Modelo** para editar nodos, barras, apoyos, secciones y losas.
- Usa **Cálculo** para definir cargas, casos y combinaciones.
- Guarda una copia editable del proyecto o exporta sus ejes en DXF.

## Conectores

- **ETABS.** Requiere Windows, PowerShell 7 y una instalación con licencia de ETABS. La compilación de referencia es 23.3.2.4670. Usa `node scripts/launch-nexo.js` o **Abrir-Nexo.cmd**. Si la detección automática no encuentra el ejecutable, configura la ruta de tu instalación en `ETABS-local.txt` o mediante `NEXO_ETABS_PATH`. [Guía del conector](connectors/etabs/README.md)
- **IDEA StatiCa Connection.** La exportación BP1 usa las bibliotecas locales de IDEA 26.1.0.5973 y una plantilla compatible. Crea `results-local/idea-local.json` con las rutas absolutas `installation` y `template` de tu propia instalación y plantilla cotejada. Nexo comprueba la huella de la plantilla. ETABS, IDEA y sus plantillas propietarias se obtienen por separado.

En **Modelo → Asignar placas base**, asigna BP1 a las columnas y completa la geometría disponible y las resistencias de diseño documentadas. Tras calcular el proyecto actual, abre **Revisión → Placas base y exportación a IDEA**. El lote prepara los datos de cada extremo I, revisa U1 y las combinaciones de resistencia declaradas y genera un `.ideaCon` por columna cuando IDEA concede plaza. Si la reserva falla, Nexo ofrece los datos y las comprobaciones en JSON. Las propuestas de placa y pedestal son preliminares y requieren revisión para el proyecto donde se utilicen.

## Desarrollo

Ejecuta `npm test` o `node --test tests/*.test.js`. Las pruebas con ETABS simulado usan el mismo puerto de coordinación que el conector nativo. Espera a que termine un cálculo local antes de ejecutarlas.

- [Arquitectura](docs/arquitectura.md)
- [Formato del modelo](docs/formato.md)
- [Historial de cambios](CHANGELOG.md)

Guarda los modelos de trabajo y resultados locales fuera de Git, en `projects-local/` y `results-local/`.

## Licencia

[MIT](LICENSE).
