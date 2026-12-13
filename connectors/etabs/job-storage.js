'use strict';

const fs=require('node:fs/promises'),path=require('node:path');
const {version}=require('../../package.json');
const legacyRoot=root=>path.join(root,'results-local','etabs');
const archiveRoot=root=>path.join(legacyRoot(root),'archives');
const jobRoot=root=>path.join(archiveRoot(root),version);

function compareVersions(a,b){
 const parts=b.split('.').map(Number);
 return a.split('.').map((part,i)=>Number(part)-parts[i]).find(Boolean)||0;
}

async function jobRoots(root){
 const archive=archiveRoot(root);
 const entries=await fs.readdir(archive,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e});
 const previous=entries.filter(e=>e.isDirectory()&&/^\d+\.\d+\.\d+$/.test(e.name)&&compareVersions(e.name,version)<0)
  .sort((a,b)=>compareVersions(b.name,a.name)).map(e=>path.join(archive,e.name));
 return [jobRoot(root),...previous,legacyRoot(root)];
}

module.exports={legacyRoot,jobRoot,jobRoots};
