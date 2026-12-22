# Continuidad de Nexo Estructuras

Empieza por [la guía vigente](continuidad/README.md) y [el estado técnico](continuidad/ESTADO.md). Lee CHANGELOG.md, package.json y las pruebas del área antes de editar. El idioma del producto y de su documentación es español.

- La aplicación usa Node.js, HTTP local, JavaScript sin dependencias npm y PowerShell 7 para la API de ETABS. Mantén el servidor en 127.0.0.1 y una sola instancia de ETABS por ensayo.
- Los formatos, las unidades y la versión de aplicación evolucionan por separado. Mantén la compatibilidad de archivos .estruct y registra cambios de comportamiento en CHANGELOG.md.
- Usa únicamente copias ficticias en las pruebas de integración. Conserva hashes, versión de ETABS, parámetros, tolerancias y resultado de cada cotejo. Distingue pruebas simuladas, pruebas nativas y verificación manual del flujo por navegador.
- No extrapoles a otros proyectos los parámetros NEC del piloto. Identifica qué supuestos activan las combinaciones y qué comprobaciones siguen pendientes.
- No incluyas archivos de terceros, credenciales, rutas de configuración particulares ni resultados locales en commits de retorno. Recoge el resumen y el bundle según continuidad/README.md.
