/** Ejecutar al cambiar schema.json. Permite abrir el contrato sin fetch ni servidor. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),root=path.join(__dirname,'..');
const schema=JSON.parse(fs.readFileSync(path.join(root,'schema.json'),'utf8'));
fs.writeFileSync(path.join(root,'schema-data.js'),'// Generado por scripts/build-schema.js. Editar schema.json.\nwindow.NexoSchema = '+JSON.stringify(schema,null,2)+';\n');
