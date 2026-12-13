'use strict';
// Paneles de trabajo; no cambia entradas ni resultados de ingeniería.
function setWorkspacePanel(panel,open){
 const body=document.body,flag=panel==='project'?'sidebar-open':'inspector-open';
 if(open){body.classList.remove(panel==='project'?'inspector-open':'sidebar-open')}
 body.classList.toggle(flag,open);$('#toggleProject').setAttribute('aria-expanded',String(body.classList.contains('sidebar-open')));$('#toggleInspector').setAttribute('aria-expanded',String(body.classList.contains('inspector-open')));$('#workspaceScrim').hidden=!(body.classList.contains('sidebar-open')||body.classList.contains('inspector-open'));
}
function closeWorkspacePanels(){setWorkspacePanel('project',false);setWorkspacePanel('inspector',false)}
$('#toggleProject').onclick=()=>setWorkspacePanel('project',!document.body.classList.contains('sidebar-open'));$('#closeProject').onclick=()=>setWorkspacePanel('project',false);
$('#toggleInspector').onclick=()=>setWorkspacePanel('inspector',!document.body.classList.contains('inspector-open'));$('#closeInspector').onclick=()=>setWorkspacePanel('inspector',false);$('#workspaceScrim').onclick=closeWorkspacePanels;
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeWorkspacePanels()});
const stageNav=$('#workspaceStages');
function setWorkspaceStage(stage){
 const panel=document.querySelector(`[data-stage-panel="${stage}"]`);
 if(!panel)return;
 if(stage!=='analysis'&&typeof windPick!=='undefined'&&windPick)cancelWindPicking({redraw:false});
 document.body.dataset.workspaceStage=stage;
 for(const button of stageNav.querySelectorAll('[data-stage]')){
  button.setAttribute('aria-pressed',String(button.dataset.stage===stage));
 }
 for(const item of document.querySelectorAll('[data-stage-panel]'))item.hidden=item!==panel;
 if(typeof updateSteelReview==='function')updateSteelReview();
 draw();
}
stageNav.onclick=event=>{
 const button=event.target.closest('[data-stage]');
 if(button)setWorkspaceStage(button.dataset.stage);
};
setWorkspaceStage('project');
$('#openSelectedReview').onclick=()=>openElementDetails('results');
for(const id of ['import','openSlabs','openNewNode','openNewBar','openNodeConnections','openSectionLibrary','openLoading','openEtabs','openEtabsImport','openDynamic','openStrengthReview','openServiceReview','openSelectedReview','toggleSteelReview','ideaBaseAssignments','ideaBaseReview','houseDemo','solidHouseDemo','mixedHouseDemo','placementDemo','demo','galponDemo','galponNecWindDemo','galponFullWindDemo'])$('#'+id).addEventListener('click',closeWorkspacePanels);
