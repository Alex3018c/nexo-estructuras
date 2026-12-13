'use strict';
// Revisión de resultados guardados: no inicia ETABS ni escribe en el modelo.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),C=require('../beam-curvature'),V=require('../viewer-results');
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function verify(model,plan,report,artifact){
 const sourceHash=hash(JSON.stringify(model));
 if(report.status!=='passed'||report.serviceValidation?.status!=='passed'||plan.sourceHash!==sourceHash||report.sourceHash!==sourceHash||!report.modelArtifact||hash(artifact)!==report.modelArtifact.sha256||artifact.length!==report.modelArtifact.size)throw Error('Entradas, aprobación o archivo nativo no coinciden.');
 const outputs=V.outputs({status:report.status,sourceHash,analysis:report.staticResults},sourceHash),mechanics={version:'0.1',units:plan.units,materials:plan.materials,sections:report.sectionProperties,elements:plan.elements,modifiers:report.stiffnessModifiers.elements,configuration:report.frameConfiguration};
 const perOutput=[],maxResidual={rotationRad:0,axialM:0};let responses=0,selected;
 for(const out of outputs){let max=0,maxRelative=0,maxFrame=null;const nodalMax=Math.max(...[...V.displacements(model,out).values()].map(n=>Math.hypot(...n.u)));
  for(const e of model.elements){const curve=C.build(model,out,e.id,mechanics);responses++;
   for(const check of curve.checks){const key=check.name==='extensión axial'?'axialM':'rotationRad';maxResidual[key]=Math.max(maxResidual[key],check.error);}
   if(curve.maxSampledDisplacement>max){max=curve.maxSampledDisplacement;maxFrame=e.id;}maxRelative=Math.max(maxRelative,curve.maxSampledRelativeToChord);
   if(out.case==='GRAV'&&e.id==='BX_1_0_0')selected={frame:e.id,case:out.case,unit:'m',samples:curve.points.length,midpoint:curve.points[32],maxSampledDisplacement:curve.maxSampledDisplacement,maxSampledRelativeToChord:curve.maxSampledRelativeToChord,checks:curve.checks};
  }
  perOutput.push({case:out.case,kind:out.kind,bars:model.elements.length,nodalMaxM:nodalMax,maxSampledDisplacementM:max,maxSampledRelativeToChordM:maxRelative,maxFrame});
 }
 return {status:'passed',sourceHash,producerApplication:report.serviceValidation.applicationVersion,engine:report.etabsFileVersion,modelArtifact:report.modelArtifact,modelArtifactUnchanged:true,newAnalysisRun:false,bars:model.elements.length,outputs:outputs.length,responses,failedResponses:0,maxResidual,perOutput,selected,scope:'Consistencia de la reconstrucción lineal con giros y extensión axial de resultados guardados. La curva interior no es una extracción directa de ETABS; las referencias independientes de flecha están en las pruebas de solución cerrada.'};
}
if(require.main===module){const [modelPath,planPath,reportPath,outPath]=process.argv.slice(2);if(!outPath)throw Error('Indica proyecto, plan, informe y archivo de evidencia nuevo.');const read=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'')),report=read(reportPath),name=report.modelArtifact?.file;if(!name||path.basename(name)!==name)throw Error('Nombre de artefacto no válido.');const result=verify(read(modelPath),read(planPath),report,fs.readFileSync(path.join(path.dirname(reportPath),name)));fs.writeFileSync(outPath,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({...result,selected:undefined,perOutput:undefined}));}
module.exports={verify};
