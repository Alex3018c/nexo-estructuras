# Nexo Estructuras 0.28.0 · Empieza aquí

Este directorio sirve para retomar el proyecto con cualquier editor o asistente. La raíz del código contiene package.json y AGENTS.md. El ZIP de desarrollo incluye además Nexo.bundle con el historial público y el identificador de la revisión en REVISION.txt.

## Preparar otra computadora

1. Extrae el ZIP completo en una carpeta de usuario con permisos de escritura. Si solo quieres ejecutar Nexo en Windows x64, usa la descarga portable y abre Abrir-Nexo.cmd.
2. Para desarrollar instala Git y Node.js 24. No hay dependencias npm que instalar. En el ZIP de desarrollo puedes leer y probar directamente el código extraído. Para trabajar con historial, abre una terminal en la carpeta que contiene Nexo.bundle y ejecuta lo siguiente en un destino nuevo.

```sh
git clone -b main Nexo.bundle Nexo-trabajo
cd Nexo-trabajo
git rev-parse HEAD
git status --short --branch
git switch -c codex/continuacion
node --version
node --test tests/*.test.js
node scripts/launch-nexo.js --sin-navegador
```

Comprueba que HEAD coincida con REVISION.txt. Abre http://127.0.0.1:4173 y detén el servidor con Ctrl+C. Si prefieres obtener el código en línea, usa `git clone https://github.com/Alex3018c/nexo-estructuras.git` y crea una rama desde v0.28.0. Al clonar el bundle, origin apunta al archivo local. Para contrastar con GitHub añade `git remote add github https://github.com/Alex3018c/nexo-estructuras.git` y ejecuta `git fetch github`. Comprueba los cambios de main antes de integrar.

## Entregar el contexto

Abre la raíz del proyecto como espacio de trabajo y pega [el mensaje de inicio](INICIO-IA.md). Si el asistente solo acepta adjuntos, comparte los Markdown de esta carpeta, la hoja de ruta y los archivos del módulo con sus pruebas. Para el próximo relevo registra objetivo, revisión, cambios, comandos, versiones, resultados, límites y siguiente ensayo. Guarda el trabajo en una rama y genera un nuevo bundle con `git bundle create retorno.bundle HEAD` después de revisar y confirmar los cambios. Comprueba el archivo con `git bundle verify retorno.bundle`.

## Integraciones opcionales

Usa Windows con PowerShell 7 y licencias independientes. Configura la ruta de ETABS en ETABS-local.txt o NEXO_ETABS_PATH. Ejecuta Diagnosticar-ETABS.cmd y verifica la versión antes de analizar. Para SAFE cierra previamente los modelos guardados. Para IDEA configura installation y template en results-local/idea-local.json según [el catálogo](../docs/catalogo-conexiones.md). Se necesita una plantilla compatible con la huella verificada. Los programas, licencias, plantillas propietarias, proyectos privados y cálculos locales quedan fuera de la entrega. Si faltan, continúa con pruebas simuladas y registra qué falta validar.
