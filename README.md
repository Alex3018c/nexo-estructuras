# Nexo Estructuras

Aplicación local de código abierto para preparar modelos estructurales de acero y hormigón, visualizar geometría y revisar resultados de análisis. Incluye modelos de demostración editables en formato `.estruct`.

## Desarrollo y continuidad 0.29.0

[Guía para otra PC y cualquier IA](continuidad/README.md) · [Descargar código e historial Git](https://github.com/Alex3018c/nexo-estructuras/releases/download/v0.29.0/Nexo-0.29.0-Desarrollo.zip) · [Estado técnico](continuidad/ESTADO.md) · [Hoja de ruta](docs/hoja-de-ruta.md)

Incluye revisión por apoyo, memorias y planos, análisis sísmico, diseño de acero y hormigón e integración de momentos por franjas. Para macizas compatibles repite la estática con dos mallas y usa **Contrastar franjas en SAFE**. Consulta [el catálogo de conexiones](docs/catalogo-conexiones.md) para BP1, BP4R y BP8R.

Usa **Ctrl+K** para buscar herramientas y ejemplos. En Revisión y diseño abre Losas para trabajar por paño.

[Steel deck](docs/steel-deck.md) · En el ejemplo de losas mixtas elige **Losas → DECK_E** para estudiar construcción, servicio y alternativas de armado. **Comparar catálogo** selecciona perfil Novalosa, chapa, capa superior y líneas de apuntalamiento.

[Losas nervadas y aligeradas](docs/losas-nervadas.md) · Propuesta por paño y contraste de edificios de dos vanos con ETABS y SAFE. En Losas usa **Contrastar edificio en ETABS y SAFE** para revisar esfuerzos, acero y flechas con fisuración.

## Empezar

**Windows x64** · Descarga el [ZIP portable de la versión 0.29.0](https://github.com/Alex3018c/nexo-estructuras/releases/download/v0.29.0/Nexo-0.29.0-Portable-Windows-x64.zip), extrae todos los archivos y abre **Abrir-Nexo.cmd**. Incluye Node.js. Cierra la ventana del servidor para salir.

Para ejecutar desde el código fuente necesitas Node.js 24 o posterior. Ejecuta `npm start` o `node server.js` y abre [Nexo en tu equipo](http://127.0.0.1:4173). La aplicación escucha en la interfaz local y no utiliza dependencias npm.

- Abre un ejemplo desde **Proyecto** o importa un archivo `.estruct`.
- Usa **Modelo** para editar nodos, barras, apoyos, secciones y losas.
- Usa **Cálculo** para definir cargas, casos y combinaciones.
- Guarda una copia editable del proyecto o exporta sus ejes en DXF.

## Conectores

- **ETABS.** Requiere Windows, PowerShell 7 y una instalación con licencia de ETABS. La compilación de referencia es 23.3.2.4670. Usa `node scripts/launch-nexo.js` o **Abrir-Nexo.cmd**. Si la detección automática no encuentra el ejecutable, configura la ruta de tu instalación en `ETABS-local.txt` o mediante `NEXO_ETABS_PATH`. [Guía del conector](connectors/etabs/README.md)
- **IDEA StatiCa Connection.** La [plantilla local Nexo BP1](docs/plantilla-idea.md) viene integrada. Configura `installation` en `results-local/idea-local.json` y omite `template` para generar .ideaCon sin REST con IDEA 26.1.0.5973 y licencia activa.

- **SAFE.** El análisis nativo requiere SAFE 23 con licencia y PowerShell 7. Cierra SAFE antes de transferir. Conserva una copia de tus archivos y ensaya primero con modelos ficticios.

En **Modelo → Asignar placas base**, asigna BP1 a las columnas y completa la geometría disponible y las resistencias de diseño documentadas. Tras calcular el proyecto actual, abre **Revisión → Placas base y exportación a IDEA**. El lote prepara los datos de cada extremo I, revisa U1 y las combinaciones de resistencia declaradas y genera un `.ideaCon` por columna BP1 cuando la plantilla está disponible. Si la reserva falla, Nexo ofrece los datos y las comprobaciones en JSON. Las propuestas de placa y pedestal son preliminares y requieren revisión para el proyecto donde se utilicen.

## Desarrollo

Ejecuta `npm test` o `node --test tests/*.test.js`. Las pruebas con ETABS simulado usan el mismo puerto de coordinación que el conector nativo. Espera a que termine un cálculo local antes de ejecutarlas.

- [Arquitectura](docs/arquitectura.md)
- [Formato del modelo](docs/formato.md)
- [Historial de cambios](CHANGELOG.md)

Guarda los modelos de trabajo y resultados locales fuera de Git, en `projects-local/` y `results-local/`.

## Licencia

[MIT](LICENSE).

