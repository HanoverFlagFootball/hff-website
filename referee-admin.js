(() => {
'use strict';
const {sb,$,esc,topics,topicsFor,rulesets,rpc,readAll,loadImages,upload,notice,clearMedia}=window.HFFRef, model=window.HFFRefAnalytics;
let generation=0,authorized=false,currentUserId=null,activeTab='refs',busy=false,referees=[],penalties=[],signals=[],questions=[],attempts=[],tasks=[],mastery=[],analyticsLoaded=false,page=0,onlyQuestion='',filtered=[],bankRule='nfl_flag';
let penaltyEdit=null,signalEdit=null,questionEdit=null;
const defaultOptions={action:['Blow whistle — stop play','Throw flag — play continues','No foul / play continues'],yards:['0 yards','5 yards','10 yards','15 yards','Half the distance'],spot:['Previous spot','Spot of foul','End of run','Succeeding spot','No enforcement'],down:['1st Down','2nd Down','3rd Down','4th Down','Change of Possession'],decision:['Proceed with enforcement','Confirm acceptance or declination','No option applicable']};
const name=(rows,id,key='id')=>rows.find(r=>r[key]===id);
const refName=id=>name(referees,id,'user_id')?.display_name||'Unknown referee';
const penName=id=>{const p=name(penalties,id);return p?p.name+(p.archived_at?' (deleted)':''):'Unknown penalty'};
const penaltyRule=id=>name(penalties,id)?.ruleset||'nfl_flag';
const bankFamilies=()=>penalties.filter(p=>p.ruleset===bankRule&&!p.archived_at);
const bankSignals=()=>signals.filter(s=>!s.archived_at);
const questionName=id=>name(questions,id)?.title||'Unknown scenario';
const signalName=id=>id==='no_signal'?'No signal':name(signals,id)?.name||'Signal';
const attemptTitle=a=>a.scenario_title||questionName(a.question_id);
const attemptSignal=(a,v)=>v==='no_signal'?'No signal':(a.signal_snapshot?.[v]?.name||signalName(v));
const attemptAnswer=(a,k,v)=>k==='signal'?attemptSignal(a,v):v;
function historicalAnswer(a,k,v){const label=esc(attemptAnswer(a,k,v));const path=k==='signal'&&a.signal_snapshot?.[v]?.image_path;return label+(path?'<br><img class="signal-thumb" data-media="'+esc(path)+'" alt="Historical signal illustration">':'')}

const options=(rows,first,sel,val,lab)=>'<option value="">'+esc(first)+'</option>'+rows.map(x=>'<option value="'+esc(val(x))+'" '+(String(val(x))===String(sel)?'selected':'')+'>'+esc(lab(x))+'</option>').join('');
const empty=(n,text)=>'<tr><td colspan="'+n+'" class="small">'+esc(text)+'</td></tr>';
const percent=v=>v==null?'—':Number(v).toFixed(1).replace(/\.0$/,'')+'%';
const resultClass=v=>v==null?'':v>=90?'high':v>=70?'mid':'low';
function rowRate(t){return '<td class="rate '+resultClass(t.pct)+'">'+esc(percent(t.pct))+'<div class="small">'+t.right+'/'+t.total+'</div></td>'}
function clear(){generation++;authorized=false;currentUserId=null;busy=false;referees=[];penalties=[];signals=[];questions=[];attempts=[];tasks=[];mastery=[];filtered=[];analyticsLoaded=false;page=0;onlyQuestion='';bankRule='nfl_flag';$('bankRuleset').disabled=false;$('bankRuleset').value=bankRule;$('analyticsRuleset').value='nfl_flag';clearMedia();$('app').classList.add('hidden');$('login').classList.remove('hidden');for(const id of ['refRows','penaltyList','signalList','signalOptions','questionRows','questionDetail','analyticsStats','topicRows','penaltyResults','matrixRows','performanceRows','standingRows','attemptRows','attemptDetail'])$(id).replaceChildren(); $('refForm').reset();resetPenaltyEditor();resetSignalEditor();resetQuestionEditor()}
function initEditors(){
 $('answerEditors').innerHTML=topics.filter(([k])=>k in defaultOptions).map(([k,label])=>'<div><label for="choices-'+k+'">'+esc(label)+' — one option per line</label><textarea id="choices-'+k+'" required '+(k==='decision'?'readonly':'')+'>'+esc(defaultOptions[k].join('\n'))+'</textarea><label for="correct-'+k+'">Correct '+esc(label.toLowerCase())+'</label><select id="correct-'+k+'" required></select></div>').join('');
 for(const k of Object.keys(defaultOptions)){
   const input=$('choices-'+k);input.oninput=()=>correctOptions(k);correctOptions(k);
 }
}
const lines=v=>[...new Set(String(v).split('\n').map(x=>x.trim()).filter(Boolean))];
function correctOptions(k){const out=$('correct-'+k);out.innerHTML=options(lines($('choices-'+k).value),'Choose the correct answer',out.value,x=>x,x=>x)}

function resetPenaltyEditor(){
 penaltyEdit=null;$('penaltyForm').reset();$('penaltyFormHeading').textContent='Add penalty family';$('penaltySave').textContent='Add penalty family';$('penaltyCancel').classList.add('hidden');
}
function resetSignalEditor(){
 signalEdit=null;$('signalForm').reset();$('signalFormHeading').textContent='Upload hand signal';$('signalSave').textContent='Upload signal';$('signalCancel').classList.add('hidden');$('signalImage').required=true;$('signalImageLabel').textContent='Signal image';$('signalPreview').replaceChildren();$('signalPreview').classList.add('hidden');
}
function resetQuestionEditor(){
 questionEdit=null;$('questionForm').reset();$('qFamily').value='';$('questionFormHeading').textContent='Publish scenario';$('questionFormNote').textContent='Create several different scenarios for each penalty family. Edit published scenarios in place below; completed attempts retain their original answer keys and scores.';$('publish').textContent='Publish scenario';$('questionCancel').classList.add('hidden');$('qDiagram').required=true;$('qDiagramLabel').textContent='Play diagram / image';$('diagramPreview').replaceChildren();$('diagramPreview').classList.add('hidden');initEditors();$('signalOptions').querySelectorAll('input').forEach(el=>el.checked=false);renderSignalCorrect();
}
function questionDraft(){
 return !!(questionEdit||['qTitle','qPrompt','qExplanation','qAnnouncement'].some(id=>$(id).value.trim())||$('qDiagram').files.length||$('qFamily').value||$('signalOptions').querySelectorAll('input:checked').length||Object.keys(defaultOptions).some(k=>$('correct-'+k).value||$('choices-'+k).value!==defaultOptions[k].join('\n')));
}
function goToEditor(id){$(id).scrollIntoView({block:'center',behavior:'smooth'});$(id).focus({preventScroll:true})}
function editPenalty(id){
 const p=name(penalties,id);if(!p||p.archived_at||p.ruleset!==bankRule||!authorized||busy)return;
 if((penaltyEdit||$('penaltyName').value.trim())&&!confirm('Discard the current penalty form and open this penalty?'))return;
 resetPenaltyEditor();penaltyEdit={id:p.id,name:p.name};$('penaltyName').value=p.name;$('penaltyFormHeading').textContent='Edit penalty family';$('penaltySave').textContent='Save changes';$('penaltyCancel').classList.remove('hidden');notice('penaltyStatus','Renaming updates this family and its scenario choices; prior attempts keep their original answers.');goToEditor('penaltyName');
}
function editSignal(id){
 const p=name(signals,id);if(!p||p.archived_at||!authorized||busy)return;
 if((signalEdit||$('signalName').value.trim()||$('signalImage').files.length)&&!confirm('Discard the current hand signal form and open this signal?'))return;
 resetSignalEditor();signalEdit={id:p.id,name:p.name,image_path:p.image_path};$('signalName').value=p.name;$('signalFormHeading').textContent='Edit hand signal';$('signalSave').textContent='Save changes';$('signalCancel').classList.remove('hidden');$('signalImage').required=false;$('signalImageLabel').textContent='Replacement image (optional)';$('signalPreview').classList.remove('hidden');$('signalPreview').innerHTML='<img class="signal-thumb" data-media="'+esc(p.image_path)+'" alt="Current signal"> <span class="small">Current image — keep it by leaving the file field empty.</span>';loadImages($('signalPreview'));notice('signalStatus','Replacing this image updates every scenario that uses this signal, in both rulesets.');goToEditor('signalName');
}
function editQuestion(id){
 const q=name(questions,id);if(!q||penaltyRule(q.penalty_id)!==bankRule||!authorized||busy)return;
 if(name(penalties,q.penalty_id)?.archived_at){notice('questionStatus','This retired scenario belongs to a deleted penalty family; its historical details are read-only.',true);return;}
 if(questionDraft()&&!confirm('Discard the current scenario form and open this scenario?'))return;
 resetQuestionEditor();questionEdit={id:q.id,revision:q.revision,diagram_path:q.diagram_path};
 $('questionFormHeading').textContent='Edit scenario';$('questionFormNote').textContent='Editing revision '+q.revision+'. Save to keep the same scenario ID and '+(q.active?'active':'retired')+' status. Previous attempts and scores are preserved.';if(!q.answer_key?.decision)$('questionFormNote').textContent+=' This legacy scenario needs a penalty-decision answer before saving.';
 $('publish').textContent='Save scenario changes';$('questionCancel').classList.remove('hidden');$('qDiagram').required=false;$('qDiagramLabel').textContent='Replacement play diagram (optional)';$('diagramPreview').classList.remove('hidden');$('diagramPreview').innerHTML='<img class="diagram" style="max-height:160px" data-media="'+esc(q.diagram_path)+'" alt="Current play diagram"><p class="small">Leave the file field empty to retain this diagram.</p>';loadImages($('diagramPreview'));
 $('qFamily').value=q.penalty_id;$('qTitle').value=q.title;$('qPrompt').value=q.prompt;$('qExplanation').value=q.explanation;$('qAnnouncement').value=q.announcement||'';
 for(const k of Object.keys(defaultOptions)){if(Array.isArray(q.choices?.[k]))$('choices-'+k).value=q.choices[k].join('\n');correctOptions(k);$('correct-'+k).value=q.answer_key?.[k]||''}
 $('signalOptions').querySelectorAll('input').forEach(el=>el.checked=(q.choices?.signal||[]).includes(el.value));renderSignalCorrect();$('correctSignal').value=q.answer_key?.signal||'';
 notice('questionStatus','');goToEditor('qTitle');
}
$('penaltyCancel').onclick=()=>{if(!busy){resetPenaltyEditor();notice('penaltyStatus','Edit cancelled.')}};
$('signalCancel').onclick=()=>{if(!busy){resetSignalEditor();notice('signalStatus','Edit cancelled.')}};
$('questionCancel').onclick=()=>{if(!busy){resetQuestionEditor();notice('questionStatus','Edit cancelled.')}};

function renderRefs(){
 $('refRows').innerHTML=referees.length?referees.map(r=>'<tr><td><b>'+esc(r.display_name)+'</b></td><td>'+esc(r.email)+'</td><td><span class="badge '+(r.active?'ok':'no')+'">'+(r.active?'Active':'Inactive')+'</span></td><td><button class="light" type="button" data-ref="'+esc(r.user_id)+'">'+(r.active?'Deactivate':'Activate')+'</button></td></tr>').join(''):empty(4,'No referees assigned yet.');
 $('refRows').querySelectorAll('[data-ref]').forEach(b=>b.onclick=async()=>{const r=name(referees,b.dataset.ref,'user_id');if(!r||!authorized||busy)return;if(!confirm((r.active?'Deactivate':'Activate')+' referee access for '+r.display_name+'? Training history is retained.'))return;await action('refStatus',b,()=>rpc('hff_ref_admin_set_active',{p_user_id:r.user_id,p_active:!r.active}),'Referee access updated.')});
}
async function deletePenalty(id,button){
 const p=name(penalties,id);if(!p||p.archived_at||p.ruleset!==bankRule||!authorized||busy)return;
 const used=questions.filter(q=>q.active&&q.penalty_id===p.id);
 if(used.length){notice('penaltyStatus','This penalty is the correct answer in '+used.length+' active scenario(s). Edit or retire those scenarios first: '+used.map(q=>q.title).join('; '),true);$('penaltyStatus').scrollIntoView({block:'nearest'});return}
 if(!confirm('Delete "'+p.name+'" from the '+rulesets[p.ruleset]+' library? It will be removed from active wrong-answer choices. Past attempts and scores are preserved.'))return;
 await action('penaltyStatus',button,async()=>{
   await rpc('hff_ref_admin_delete_penalty',{p_penalty_id:p.id,p_expected_name:p.name});
   if(penaltyEdit?.id===p.id)resetPenaltyEditor();$('questionDetail').replaceChildren();
 },'Penalty deleted from the library. Historical results retained.');$('penaltyStatus').scrollIntoView({block:'nearest'});
}
async function deleteSignal(id,button){
 const s=name(signals,id);if(!s||s.archived_at||!authorized||busy)return;
 const used=questions.filter(q=>q.active&&q.answer_key?.signal===s.id);
 if(used.length){notice('signalStatus','This signal is the correct answer in '+used.length+' active scenario(s). Edit or retire them first: '+used.map(q=>q.title+' ('+rulesets[penaltyRule(q.penalty_id)]+')').join('; '),true);$('signalStatus').scrollIntoView({block:'nearest'});return}
 if(!confirm('Delete "'+s.name+'" from the shared hand signal library? It will be removed from active wrong-answer choices in both rulesets. Past attempts and artwork are preserved.'))return;
 await action('signalStatus',button,async()=>{
   await rpc('hff_ref_admin_delete_signal',{p_signal_id:s.id,p_expected_name:s.name,p_expected_image_path:s.image_path});
   if(signalEdit?.id===s.id)resetSignalEditor();$('questionDetail').replaceChildren();
 },'Hand signal deleted from the library. Historical results retained.');$('signalStatus').scrollIntoView({block:'nearest'});
}
function renderBank(){
 const families=bankFamilies(),availableSignals=bankSignals(),bankQuestions=questions.filter(q=>penaltyRule(q.penalty_id)===bankRule);
 $('penaltyList').innerHTML=families.length?'<div style="margin-top:12px">'+families.map(p=>'<div class="row" style="justify-content:space-between;border-bottom:1px solid #e1e4eb;padding:7px 0"><span><b>'+esc(p.name)+'</b> · '+questions.filter(q=>q.penalty_id===p.id&&q.active).length+' active scenarios</span><span class="row"><button type="button" class="light" data-edit-penalty="'+esc(p.id)+'">Edit</button><button type="button" class="danger" data-delete-penalty="'+esc(p.id)+'">Delete</button></span></div>').join('')+'</div>':'No penalty families yet.';
 $('penaltyList').querySelectorAll('[data-edit-penalty]').forEach(b=>b.onclick=()=>editPenalty(b.dataset.editPenalty));
 $('penaltyList').querySelectorAll('[data-delete-penalty]').forEach(b=>b.onclick=()=>deletePenalty(b.dataset.deletePenalty,b));
 $('signalList').innerHTML=availableSignals.length?availableSignals.map(s=>'<div class="signal-card" style="flex-wrap:wrap"><img class="signal-thumb" data-media="'+esc(s.image_path)+'" alt=""><span style="overflow-wrap:anywhere;flex:1">'+esc(s.name)+'</span><div class="row"><button type="button" class="light" data-edit-signal="'+esc(s.id)+'">Edit</button><button type="button" class="danger" data-delete-signal="'+esc(s.id)+'">Delete</button></div></div>').join(''):'No hand signals uploaded yet.';
 $('signalList').querySelectorAll('[data-edit-signal]').forEach(b=>b.onclick=()=>editSignal(b.dataset.editSignal));
 $('signalList').querySelectorAll('[data-delete-signal]').forEach(b=>b.onclick=()=>deleteSignal(b.dataset.deleteSignal,b));
 const oldFamily=$('qFamily').value;$('qFamily').innerHTML=options(families,'Choose penalty',oldFamily,p=>p.id,p=>p.name);
 const previous=new Set([...$('signalOptions').querySelectorAll('input:checked')].map(el=>el.value));
 $('signalOptions').innerHTML=[{id:'no_signal',name:'No signal',image_path:''},...availableSignals].map(s=>'<label class="signal-card"><input type="checkbox" name="signalChoice" value="'+esc(s.id)+'" '+(previous.has(s.id)?'checked':'')+'>'+(s.image_path?'<img class="signal-thumb" data-media="'+esc(s.image_path)+'" alt="">':'')+esc(s.name)+'</label>').join('');
 $('signalOptions').querySelectorAll('input').forEach(el=>el.onchange=renderSignalCorrect);renderSignalCorrect();
 $('bankSummary').textContent=bankQuestions.filter(q=>q.active).length+' active scenarios · '+families.length+' penalty families · '+availableSignals.length+' uploaded signals. Aim for several different scenarios per penalty.';
 $('questionRows').innerHTML=bankQuestions.length?bankQuestions.map(q=>'<tr><td>'+esc(penName(q.penalty_id))+'</td><td><button type="button" class="link-btn" data-question="'+esc(q.id)+'">'+esc(q.title)+'</button></td><td><span class="badge '+(q.active?'ok':'no')+'">'+(q.active?'Active':'Retired')+'</span></td><td>'+'<div class="row">'+(name(penalties,q.penalty_id)?.archived_at?'<span class="small">Deleted penalty family</span>':'<button type="button" class="light" data-edit-question="'+esc(q.id)+'">Edit</button>')+(q.active?'<button type="button" class="light" data-retire="'+esc(q.id)+'">Retire</button>':'')+'</div>'+'</td></tr>').join(''):empty(4,'No scenarios published yet.');
 $('questionRows').querySelectorAll('[data-question]').forEach(b=>b.onclick=()=>showQuestion(b.dataset.question));
 $('questionRows').querySelectorAll('[data-edit-question]').forEach(b=>b.onclick=()=>editQuestion(b.dataset.editQuestion));
 $('questionRows').querySelectorAll('[data-retire]').forEach(b=>b.onclick=async()=>{if(!authorized||busy||!confirm('Retire this scenario? Its past attempt history is preserved.'))return;await action('questionStatus',b,()=>rpc('hff_ref_admin_retire_question',{p_question_id:b.dataset.retire}),'Scenario retired.')});
 loadImages($('bankPanel'));
}
function renderSignalCorrect(){const current=$('correctSignal').value,ids=[...$('signalOptions').querySelectorAll('input:checked')].map(el=>el.value);$('correctSignal').innerHTML=options(ids,'Choose correct signal',current,x=>x,signalName)}
function answerLabel(k,v){return k==='signal'?signalName(v):v}
function showQuestion(id){
 const q=name(questions,id);if(!q)return;
 $('questionDetail').innerHTML='<div class="card" style="margin-top:14px"><div class="row" style="justify-content:space-between"><h3>'+esc(q.title)+'</h3><div class="row">'+(name(penalties,q.penalty_id)?.archived_at?'':'<button id="editQuestionDetail" type="button" class="light">Edit</button>')+'<button id="closeQuestion" type="button" class="light">Close</button></div></div><img class="diagram" data-media="'+esc(q.diagram_path)+'" alt="Play diagram"><div class="prompt">'+esc(q.prompt)+'</div><h3>Answer key</h3>'+topicsFor(q.answer_key).map(([k,l])=>'<p><b>'+esc(l)+':</b> '+esc(answerLabel(k,q.answer_key[k]))+'</p>').join('')+(!q.answer_key.decision?'<p class="small">Legacy scenario: penalty decision is not assessed. Edit this scenario to add the seventh topic.</p>':'')+'<div class="answer-feedback">'+esc(q.explanation)+'</div>'+(q.announcement?'<p><b>Announcement:</b> '+esc(q.announcement)+'</p>':'')+'</div>';
 if($('editQuestionDetail'))$('editQuestionDetail').onclick=()=>editQuestion(id);$('closeQuestion').onclick=()=>$('questionDetail').replaceChildren();loadImages($('questionDetail'));
}
async function loadBase(token=generation){
 const [r,p,s,q]=await Promise.all([readAll('hff_referees','user_id'),readAll('hff_ref_penalties'),readAll('hff_ref_signals'),readAll('hff_ref_questions')]);
 if(!authorized||generation!==token)return;
 referees=r.sort((a,b)=>a.display_name.localeCompare(b.display_name));penalties=p.sort((a,b)=>a.name.localeCompare(b.name));signals=s.sort((a,b)=>a.name.localeCompare(b.name));questions=q.sort((a,b)=>b.created_at.localeCompare(a.created_at));renderRefs();renderBank();if(analyticsLoaded){renderFilters();renderAnalytics();} 
}
async function action(id,button,fn,done){
 if(!authorized||busy)return; const token=generation;busy=true;$('bankRuleset').disabled=true;if(button)button.disabled=true;$('refresh').disabled=true;notice(id,'Working…');
 try{await fn();if(!authorized||token!==generation)return;await loadBase(token);if(token===generation)notice(id,done)}
 catch(e){if(token===generation)notice(id,e.message,true)}
 finally{if(token===generation){busy=false;$('bankRuleset').disabled=false;if(button)button.disabled=false;$('refresh').disabled=false}}
}
$('refForm').onsubmit=e=>{e.preventDefault();action('refStatus',e.submitter,async()=>{await rpc('hff_ref_admin_set_referee',{p_email:$('refEmail').value.trim(),p_display_name:$('refName').value.trim(),p_active:true});$('refForm').reset()},'Referee access enabled.')};
$('penaltyForm').onsubmit=e=>{
 e.preventDefault();const edit=penaltyEdit,v=$('penaltyName').value.trim();
 action('penaltyStatus',e.submitter,async()=>{if(!v)throw Error('Enter a penalty name.');
 if(edit)await rpc('hff_ref_admin_rename_penalty',{p_penalty_id:edit.id,p_expected_name:edit.name,p_name:v});else{const {error}=await sb.from('hff_ref_penalties').insert({name:v,ruleset:bankRule});if(error)throw Error(error.message)}
 resetPenaltyEditor();$('questionDetail').replaceChildren()},edit?'Penalty family updated, including its scenario choices.':'Penalty family added.')
};
$('signalForm').onsubmit=e=>{
 e.preventDefault();const edit=signalEdit,v=$('signalName').value.trim(),file=$('signalImage').files[0];
 action('signalStatus',e.submitter,async()=>{if(!v)throw Error('Enter an internal signal name.');
 if(edit){const path=file?await upload(file,'signals'):edit.image_path;await rpc('hff_ref_admin_update_signal',{p_signal_id:edit.id,p_expected_name:edit.name,p_expected_image_path:edit.image_path,p_name:v,p_image_path:path})}
 else{const path=await upload(file,'signals');const {error}=await sb.from('hff_ref_signals').insert({name:v,image_path:path});if(error)throw Error(error.message)}
 resetSignalEditor();$('questionDetail').replaceChildren()},edit?'Hand signal updated for all linked scenarios.':'Signal uploaded.')
};
$('bankRuleset').onchange=()=>{
 if(!authorized||busy){$('bankRuleset').value=bankRule;return}
 const draft=questionDraft()||penaltyEdit||$('penaltyName').value.trim();
 if(draft&&!confirm('Switch question bank rulesets? Unsaved scenario and penalty edits will be cleared. The shared signal editor will remain.')){$('bankRuleset').value=bankRule;return}
 bankRule=$('bankRuleset').value;resetPenaltyEditor();resetQuestionEditor();$('questionDetail').replaceChildren();renderBank();notice('questionStatus','');notice('penaltyStatus','');
};
$('questionForm').onsubmit=e=>{
 e.preventDefault();const edit=questionEdit;
 action('questionStatus',e.submitter,async()=>{
   const family=name(penalties,$('qFamily').value);if(!family||family.archived_at||family.ruleset!==bankRule)throw Error('Choose a penalty family in the selected ruleset.');
   const families=bankFamilies();
   if(families.length<2)throw Error('Create at least two penalty families in this ruleset so penalty recognition has multiple choices.');
   const choices={penalty:families.map(p=>p.name)},keys={penalty:family.name};
   for(const k of Object.keys(defaultOptions)){choices[k]=lines($('choices-'+k).value);keys[k]=$('correct-'+k).value;if(choices[k].length<2||!choices[k].includes(keys[k]))throw Error('Provide at least two choices and the correct '+k+' response.')}
   choices.signal=[...$('signalOptions').querySelectorAll('input:checked')].map(x=>x.value);keys.signal=$('correctSignal').value;if(choices.signal.length<2||!choices.signal.includes(keys.signal))throw Error('Select at least two hand signal choices and the correct signal.');
   const file=$('qDiagram').files[0],args={p_penalty_id:family.id,p_title:$('qTitle').value.trim(),p_prompt:$('qPrompt').value.trim(),p_choices:choices,p_answer_key:keys,p_explanation:$('qExplanation').value.trim(),p_announcement:$('qAnnouncement').value.trim()};
   args.p_diagram_path=file?await upload(file,'diagrams'):edit?.diagram_path||'';
   if(!args.p_diagram_path)throw Error('Choose a play diagram.');
   if(edit)await rpc('hff_ref_admin_update_question',{...args,p_question_id:edit.id,p_expected_revision:edit.revision});
   else await rpc('hff_ref_admin_publish_question',args);
   resetQuestionEditor();$('questionDetail').replaceChildren();
 },edit?'Scenario updated. Existing assignments and prior scores are retained.':'Scenario published. A new weekly assignment can include it.');
};
async function loadAnalytics(token=generation){
 if(!authorized||busy)return;
 busy=true;$('refresh').disabled=true;notice('status','Loading Academy analytics…');
 try{
   const [a,t,m]=await Promise.all([readAll('hff_ref_attempts'),readAll('hff_ref_tasks'),readAll('hff_ref_mastery','referee_id')]);
   if(token!==generation||!authorized)return;
   attempts=a;tasks=t;mastery=m;analyticsLoaded=true;renderFilters();renderAnalytics();notice('status','');
 }catch(e){if(token===generation)notice('status',e.message,true)}
 finally{if(token===generation){busy=false;$('refresh').disabled=false}}
}
function currentWeek(){return model.weekStart()}
function renderFilters(){
 const w=[...new Set([currentWeek(),...[...attempts,...tasks].map(a=>a.week_start)])].sort().reverse();
 for(const [id,items,first,v,l] of [['weekFilter',w,'All weeks',x=>x,x=>x],['personFilter',referees,'All referees',x=>x.user_id,x=>x.display_name],['penaltyFilter',penalties.filter(p=>p.ruleset===$('analyticsRuleset').value),'All penalties',x=>x.id,x=>x.name+(x.archived_at?' (deleted)':'')]])$(id).innerHTML=options(items,first,$(id).value,v,l);
}
function renderAnalytics(){
 const person=$('personFilter').value,week=$('weekFilter').value,penalty=$('penaltyFilter').value,type=$('attemptFilter').value,rule=$('analyticsRuleset').value;
 filtered=attempts.filter(a=>penaltyRule(a.penalty_id)===rule&&(!person||a.referee_id===person)&&(!week||a.week_start===week)&&(!penalty||a.penalty_id===penalty)&&(type==='all'||(type==='first'?a.attempt_no===1:a.attempt_no>1)));
 const s=model.summarize(filtered);
 $('analyticsStats').innerHTML='<div class="stat"><span class="small">Attempts</span><div class="n">'+s.total+'</div></div><div class="stat"><span class="small">Fully correct scenarios</span><div class="n">'+esc(percent(s.fullPct))+'</div><span class="small">'+s.correct+' / '+s.total+'</span></div><div class="stat"><span class="small">Answer topic accuracy</span><div class="n">'+esc(percent(s.topicPct))+'</div></div>';
 $('topicRows').innerHTML=topics.map(([k,label])=>{const t=s.topics[k];return '<tr><td>'+esc(label)+'</td><td>'+t.right+'</td><td>'+(t.total-t.right)+'</td>'+rowRate(t)+'</tr>'}).join('');
 const families=model.group(filtered,a=>a.penalty_id).sort((a,b)=>a.fullPct-b.fullPct);
 $('penaltyResults').innerHTML=families.length?families.map(g=>'<tr><td>'+esc(penName(g.id))+'</td><td>'+g.total+'</td><td>'+esc(percent(g.fullPct))+'<div class="small">'+g.correct+'/'+g.total+'</div></td>'+topics.map(([k])=>rowRate(g.topics[k])).join('')+'</tr>').join(''):empty(10,'No penalty results yet.');
 const groups=model.group(filtered,a=>a.referee_id+'|'+a.penalty_id).sort((a,b)=>refName(a.rows[0].referee_id).localeCompare(refName(b.rows[0].referee_id))||penName(a.rows[0].penalty_id).localeCompare(penName(b.rows[0].penalty_id)));
 $('matrixRows').innerHTML=groups.length?groups.map(g=>{const a=g.rows[0],m=mastery.find(x=>x.referee_id===a.referee_id&&x.penalty_id===a.penalty_id);return '<tr><td>'+esc(refName(a.referee_id))+'</td><td>'+esc(penName(a.penalty_id))+'</td><td>'+g.total+'</td>'+topics.map(([k])=>rowRate(g.topics[k])).join('')+'<td>'+esc(m?.box||'—')+'</td></tr>'}).join(''):empty(11,'No attempts match these filters.');
 const q=model.group(filtered,a=>a.question_id),sort=$('questionSort').value;
 q.sort((a,b)=>sort==='incorrect'?b.incorrect-a.incorrect:sort==='correct'?b.correct-a.correct:sort==='lowest'?a.fullPct-b.fullPct:b.fullPct-a.fullPct);
 $('performanceRows').innerHTML=q.length?q.map(g=>'<tr><td><button class="link-btn" data-scenario="'+esc(g.id)+'">'+esc(questionName(g.id))+'</button></td><td>'+esc(penName(g.rows[0].penalty_id))+'</td><td>'+g.total+'</td><td>'+g.correct+'</td><td>'+g.incorrect+'</td><td>'+esc(percent(g.fullPct))+'</td><td>'+esc(percent(g.topicPct))+'</td></tr>').join(''):empty(7,'No scenario results yet.');
 $('performanceRows').querySelectorAll('[data-scenario]').forEach(b=>b.onclick=()=>{onlyQuestion=b.dataset.scenario;page=0;renderHistory();$('attemptRows').closest('.card').scrollIntoView({block:'start',behavior:'smooth'})});
 const weekStats=model.standings(tasks.filter(t=>t.ruleset===rule&&(!person||t.referee_id===person)&&(!week||t.week_start===week)));
 const nowWeek=currentWeek();
 if(!week||week===nowWeek)for(const r of referees.filter(r=>r.active&&(!person||r.user_id===person))){
   if(!weekStats.some(w=>w.referee_id===r.user_id&&w.week_start===nowWeek))weekStats.unshift({referee_id:r.user_id,week_start:nowWeek,ruleset:rule,completed:0,assigned:0,accuracy:null,score:0,standing:'Not started',bonus_eligible:false});
 }
 $('standingRows').innerHTML=weekStats.length?weekStats.map(w=>'<tr><td>'+esc(w.week_start)+'</td><td>'+esc(refName(w.referee_id))+'</td><td>'+w.completed+'/'+w.assigned+'</td><td>'+esc(percent(w.accuracy))+'</td><td>'+w.score+'/100</td><td>'+esc(w.standing)+(w.completed<w.assigned?' (provisional)':'')+'</td><td><span class="badge '+(w.bonus_eligible?'ok':'')+'">'+(w.bonus_eligible?'Yes':'No')+'</span></td></tr>').join(''):empty(7,'No weekly assignments yet.');
 renderHistory();
}
function renderHistory(){
 const list=filtered.filter(a=>!onlyQuestion||a.question_id===onlyQuestion).sort((a,b)=>b.attempted_at.localeCompare(a.attempted_at));
 page=Math.max(0,Math.min(page,Math.max(0,Math.ceil(list.length/40)-1)));
 const slice=list.slice(page*40,page*40+40);$('pageInfo').textContent=list.length?(page*40+1)+'–'+Math.min((page+1)*40,list.length)+' of '+list.length+' attempts':'0 attempts';$('previous').disabled=page===0;$('next').disabled=(page+1)*40>=list.length;$('clearQuestionFilter').classList.toggle('hidden',!onlyQuestion);
 $('attemptRows').innerHTML=slice.length?slice.map(a=>'<tr><td>'+esc(new Date(a.attempted_at).toLocaleString('en-CA',{timeZone:'America/Toronto'}))+'</td><td>'+esc(refName(a.referee_id))+'</td><td>'+esc(attemptTitle(a))+'</td><td>'+a.attempt_no+'</td><td><span class="badge '+(a.fully_correct?'ok':'no')+'">'+(a.fully_correct?'Correct':'Incorrect')+'</span> '+esc(percent(100*Number(a.score)))+'</td><td><button class="light" data-attempt="'+esc(a.id)+'">View</button></td></tr>').join(''):empty(6,'No attempts match these filters.');
 $('attemptDetail').replaceChildren();$('attemptRows').querySelectorAll('[data-attempt]').forEach(b=>b.onclick=()=>showAttempt(b.dataset.attempt));
}
function showAttempt(id){
 const a=name(attempts,id);if(!a)return;const q=name(questions,a.question_id);
 $('attemptDetail').innerHTML='<div class="card" style="margin-top:12px"><div class="row" style="justify-content:space-between"><h3>'+esc(refName(a.referee_id))+' · '+esc(attemptTitle(a))+'</h3><button class="light" id="closeAttempt">Close</button></div><p class="small">Scenario revision '+esc(a.question_revision??'—')+'</p>'+(a.scenario_diagram_path?'<img class="diagram" style="max-height:250px" data-media="'+esc(a.scenario_diagram_path)+'" alt="Diagram at time of attempt">':'')+'<p>'+esc(a.scenario_prompt??q?.prompt)+'</p><div class="table-wrap"><table><thead><tr><th>Topic</th><th>Submitted</th><th>Correct answer</th><th>Result</th></tr></thead><tbody>'+topicsFor(a.correct_answers).map(([k,l])=>'<tr><td>'+esc(l)+'</td><td>'+historicalAnswer(a,k,a.submitted[k])+'</td><td>'+historicalAnswer(a,k,a.correct_answers[k])+'</td><td class="'+(a.components[k]?'good':'error')+'">'+(a.components[k]?'Correct':'Incorrect')+'</td></tr>').join('')+'</tbody></table></div><p class="small">Box '+a.starting_box+' → Box '+a.resulting_box+' · Attempt '+a.attempt_no+'</p><div class="answer-feedback">'+esc(a.explanation)+'</div></div>';
 $('closeAttempt').onclick=()=>$('attemptDetail').replaceChildren();loadImages($('attemptDetail'));
}
function exportCSV(){
 const safe=v=>{let s=String(v??'');if(/^[=+\-@\r\n\t]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
 const headers=['Ruleset','Week','Date/time','Referee','Penalty','Scenario','Scenario revision','Attempt','Fully Correct','Score',...topics.flatMap(([,l])=>[l+' submitted',l+' correct answer',l+' correct'])];
 const rows=filtered.filter(a=>!onlyQuestion||a.question_id===onlyQuestion).map(a=>[rulesets[penaltyRule(a.penalty_id)],a.week_start,a.attempted_at,refName(a.referee_id),a.correct_answers?.penalty||penName(a.penalty_id),attemptTitle(a),a.question_revision,a.attempt_no,a.fully_correct,Number(a.score),...topics.flatMap(([k])=>[attemptAnswer(a,k,a.submitted[k]),attemptAnswer(a,k,a.correct_answers[k]),a.components[k]])]);
 const blob=new Blob([[headers,...rows].map(r=>r.map(safe).join(',')).join('\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='HFF-referee-attempts.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function selectTab(tab){activeTab=tab;for(const [key,btn,panel] of [['refs','tabRefs','refsPanel'],['bank','tabBank','bankPanel'],['analytics','tabAnalytics','analyticsPanel']]){$(btn).setAttribute('aria-selected',String(tab===key));$(panel).classList.toggle('hidden',tab!==key)}if(tab==='analytics'&&!analyticsLoaded)loadAnalytics()}
$('tabRefs').onclick=()=>selectTab('refs');$('tabBank').onclick=()=>selectTab('bank');$('tabAnalytics').onclick=()=>selectTab('analytics');
for(const id of ['weekFilter','personFilter','penaltyFilter','attemptFilter','questionSort'])$(id).onchange=()=>{page=0;onlyQuestion='';renderAnalytics()};
$('analyticsRuleset').onchange=()=>{page=0;onlyQuestion='';renderFilters();renderAnalytics()};
$('previous').onclick=()=>{page--;renderHistory()};$('next').onclick=()=>{page++;renderHistory()};$('clearQuestionFilter').onclick=()=>{onlyQuestion='';page=0;renderHistory()};$('export').onclick=exportCSV;
$('refresh').onclick=async()=>{if(!authorized||busy)return;const token=generation;try{await loadBase(token);if(activeTab==='analytics')await loadAnalytics(token);else notice('status','Refreshed.')}catch(e){notice('status',e.message,true)}};
async function boot(session){
 clear();const token=generation;initEditors();if(!session)return;
 try{if(!(await rpc('hff_ref_is_admin'))){if(token===generation)notice('loginStatus','HFF administrator access required.',true);return}if(token!==generation)return;authorized=true;currentUserId=session.user.id;$('login').classList.add('hidden');$('app').classList.remove('hidden');notice('status','Loading referee administration…');await loadBase(token);if(token===generation){notice('status','');selectTab(activeTab)}}catch(e){if(token===generation){notice(authorized?'status':'loginStatus',e.message,true)}}
}
$('loginForm').onsubmit=async e=>{e.preventDefault();notice('loginStatus','Signing in…');const {error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});$('password').value='';if(error)notice('loginStatus',error.message,true)};
$('logout').onclick=async()=>{clear();await sb.auth.signOut()};
initEditors();sb.auth.onAuthStateChange((event,s)=>{if(event==='SIGNED_OUT'){clear();notice('loginStatus','Signed out.')}else if(event==='INITIAL_SESSION'||(event==='SIGNED_IN'&&(!authorized||s?.user?.id!==currentUserId)))setTimeout(()=>boot(s),0)});
})();
