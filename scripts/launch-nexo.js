'use strict';

const fs=require('node:fs'),path=require('node:path'),{execFile,execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
function setting(name){
 const file=path.join(root,name);
 return fs.existsSync(file)?fs.readFileSync(file,'utf8').split(/\r?\n/)
  .map(line=>line.trim()).find(line=>line&&!line.startsWith('#'))?.replace(/^"(.*)"$/,'$1'):null;
}
const localFile=path.join(root,'ETABS-local.txt');
const local=fs.existsSync(localFile)?fs.readFileSync(localFile,'utf8').split(/\r?\n/).map(line=>line.trim()):[];
const localValue=key=>local.find(line=>line.startsWith(key+'='))?.slice(key.length+1).trim();
const custom=localValue('ruta')||setting('ETABS-ruta.txt');
const folders=[process.env.ProgramW6432,process.env.ProgramFiles].filter(Boolean);
if(!process.env.NEXO_POWERSHELL){
 const executable=folders.map(folder=>path.join(folder,'PowerShell','7','pwsh.exe')).find(file=>fs.existsSync(file));
 if(executable)process.env.NEXO_POWERSHELL=executable;
}
// Consulta solo instalaciones de equipo. No se ejecutan comandos del registro.
function registeredEtabs(){
 if(process.platform!=='win32')return;
 const query=String.raw`Get-ItemProperty 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue | Where-Object DisplayName -eq 'ETABS 23' | Select-Object -ExpandProperty InstallLocation -ErrorAction SilentlyContinue`;
 try{
  const output=execFileSync(process.env.NEXO_POWERSHELL||'pwsh.exe',['-NoProfile','-NonInteractive','-Command',query],
   {encoding:'utf8',windowsHide:true,timeout:5000});
  for(const dir of output.split(/\r?\n/).map(v=>v.trim())){
   if(!/^[a-z]:[\\/]/i.test(dir))continue;
   const file=path.join(dir,'ETABS.exe');
   if(fs.existsSync(file)&&fs.existsSync(path.join(dir,'ETABSv1.dll')))return file;
  }
 }catch{ /* El visor y la edición funcionan aunque no haya PowerShell. */ }
}
const etabs=process.env.NEXO_ETABS_PATH||custom||[
 ...folders.map(folder=>path.join(folder,'Computers and Structures','ETABS 23','ETABS.exe')),
].find(file=>fs.existsSync(file))||registeredEtabs();
if(etabs)process.env.NEXO_ETABS_PATH=etabs;
const compatibility=localValue('version')||setting('ETABS-compatibilidad.txt');
if(compatibility){
 if(!/^\d+\.\d+\.\d+\.\d+$/.test(compatibility))throw Error('Escribe la versión de archivo completa en ETABS-compatibilidad.txt.');
 process.env.NEXO_ETABS_COMPATIBILITY=compatibility;
}
if(process.argv.includes('--diagnostico-etabs')){
 if(!etabs||!fs.existsSync(etabs)){console.error('No se encontró ETABS. Completa ETABS-ruta.txt.');process.exitCode=1;return;}
 execFile(process.env.NEXO_POWERSHELL||'pwsh.exe',[
  '-NoProfile','-NonInteractive','-File',path.join(root,'connectors','etabs','bridge.ps1'),'-Action','Installation','-EtabsPath',etabs
 ],(error,stdout,stderr)=>{
  if(error){console.error(stderr||error.message);process.exitCode=1;return;}
  const info=JSON.parse(stdout.replace(/^\uFEFF/,''));
  console.log('Ruta: '+etabs+'\nVersión de archivo para Nexo: '+info.fileVersion);
 });
 return;
}
const {createServer}=require('../server');
const port=Number(process.env.PORT||4173);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('PORT debe ser un entero entre 1024 y 65535.');
const server=createServer({port});
server.on('error',error=>{
 console.error(error.code==='EADDRINUSE'
  ? 'El puerto ya está en uso. Abre la ventana anterior de Nexo o cierra el programa que lo ocupa.'
  : error.message);
 process.exitCode=1;
});
server.listen(port,'127.0.0.1',()=>{
 const url='http://127.0.0.1:'+port;
 console.log('Nexo disponible en '+url);
 console.log(etabs&&fs.existsSync(etabs)?'Ruta de ETABS: '+etabs:'Puedes revisar el piloto guardado. Para calcular, instala ETABS y, si hace falta, edita ETABS-ruta.txt.');
 console.log('Deja esta ventana abierta mientras uses Nexo.');
 if(process.platform==='win32'&&!process.argv.includes('--sin-navegador')){
  execFile('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true},error=>{
   if(error)console.log('Abre esta dirección en tu navegador: '+url);
  });
 }
});
