# Nexo 0.28.1 · Plantilla local para IDEA Connection

## Empezar

La plantilla y el exportador ya vienen en el portable, el código fuente y la entrega de desarrollo de v0.28.1. Extrae todo en una carpeta nueva. Conserva juntos Nexo-BP1.xml, export-base.js y export-base.ps1 dentro de connectors/idea. Para usar la plantilla incluida basta con configurar la instalación.

1. En Windows usa PowerShell 7 y una instalación licenciada de IDEA StatiCa Connection 26.1.0.5973. Guarda tu trabajo y deja disponible una plaza. La biblioteca local realiza la reserva normal.
2. En la raíz de Nexo crea results-local si no existe. Guarda allí idea-local.json en UTF-8 con la ruta absoluta a la carpeta que contiene IdeaRS.ConnectionLink.dll. Sustituye la ruta de ejemplo por la tuya.

```json
{
  "installation": "C:/Program Files/IDEA StatiCa/Statica 26.1"
}
```

3. Si ya configuraste una plantilla externa, guarda una copia de la configuración. Elimina la propiedad template para activar Nexo BP1. Si la conservas se exige la plantilla heredada verificada. No incluyas credenciales.
4. Reinicia Nexo. Usa un modelo ficticio, asigna la placa, verifica la estática de la revisión actual en ETABS y exporta desde IDEA en Nexo. Para BP4R y BP8R utiliza el flujo del catálogo reforzado. Comprueba que obtienes un archivo .ideaCon por columna. Una respuesta manual JSON indica que no se creó el proyecto nativo.
5. Abre el .ideaCon en Connection, revisa geometría y cargas, calcula y guarda para recuperar resultados. La exportación no ejecuta el cálculo. Con un proyecto anterior vuelve a generar las entradas desde Nexo.

## Contenido y alcance

Nexo-BP1.xml es un modelo de datos para el exportador. No lo abras como proyecto en Connection. Se preparó a partir de la estructura de datos de una BP1 de ensayo, conservando registros de materiales, perfil y operación compatibles. Usa BASE, COLUMNA y U1 con seis componentes nulas. Excluye historial, identificadores de cuenta, token de proyecto, miniaturas y resultados. El exportador verifica la huella del XML, sustituye los datos, crea un identificador nuevo y relee el archivo nativo. No requiere el proyecto anterior ni un servidor REST. El archivo generado es local y puede incluir metadatos de tu instalación.

Se probaron por relectura nativa CONTROL con BP1, COL con BP8R y cuatro columnas del galpón con BP4R mediante entradas R4. Se comprobó el vínculo de los esfuerzos y la geometría dentro de las tolerancias del exportador. Queda por verificar la presentación gráfica y el cálculo en Connection. La plantilla no certifica una conexión ni modifica la normativa del proyecto.
