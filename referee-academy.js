(() => {
'use strict';
const {sb,$,esc,topicsFor,rulesets,rpc,loadImages,notice,clearMedia}=window.HFFRef;
let question=null,request=null,busy=false,epoch=0,active=false,currentUserId=null,ruleset='nfl_flag';
const labels=['Learning','Developing','Proficient','Mastered'];
function formatWeek(v){if(!v)return '';const d=new Date(v+'T12:00:00');return d.toLocaleDateString('en-CA',{month:'long',day:'numeric',year:'numeric'})}
function showSummary(s){
 $('weekLabel').textContent=rulesets[s.ruleset]+' · Week of '+formatWeek(s.week_start)+' · Saturday–Friday';
 const accuracy=s.attempted?Number(s.accuracy).toFixed(1).replace(/\.0$/,'')+'%':'—';
 const standing=s.standing.toLowerCase().replace(/[^a-z]/g,'');
 $('stats').innerHTML='<div class="stat"><span class="small">Weekly training</span><div class="n">'+esc(s.completed)+' / '+esc(s.assigned)+'</div><span class="small">Assigned questions complete</span></div><div class="stat"><span class="small">First-attempt topic accuracy</span><div class="n">'+esc(accuracy)+'</div></div><div class="stat"><span class="small">Training standing'+(s.completed<s.assigned?' · provisional':'')+'</span><div class="n '+esc(standing)+'">'+esc(s.standing)+'</div><span class="small">'+esc(s.score)+'/100 · '+(s.bonus_eligible?'Bonus eligible':'Not yet bonus eligible')+'</span></div>';
 $('progressBar').style.width=(s.assigned?Math.min(100,100*s.completed/s.assigned):0)+'%';
 $('boxes').innerHTML=labels.map((label,i)=>'<div class="box-cell"><span class="small">Box '+(i+1)+' · '+label+'</span><strong>'+esc(s.boxes?.[String(i+1)]||0)+'</strong><span class="small">Penalty families</span></div>').join('');
}
function renderQuestion(q){
 question=q;request=null;
 $('workspace').classList.remove('hidden');$('empty').classList.add('hidden');$('feedback').classList.add('hidden');$('feedback').replaceChildren();$('answerForm').classList.remove('hidden');$('submit').disabled=true;notice('answerStatus','Loading play and signal images…');
 $('questionTitle').textContent=q.retry?'Review scenario':'Play scenario';
 $('prompt').textContent=q.prompt;
 const img=$('diagram');img.removeAttribute('src');img.alt='Play diagram';img.dataset.media=q.diagram_path;
 $('topics').innerHTML=topicsFor(q.choices).map(([key,label])=>{
   if(key==='signal')return '<div class="topic"><fieldset><legend>'+esc(label)+'</legend><div class="signal-grid">'+q.choices[key].map((v,i)=>'<label class="signal-choice"><input type="radio" name="signal" value="'+esc(v)+'" required>'+(v==='no_signal'?'<span>No signal</span>':'<img data-media="'+esc(q.signal_paths[v]||'')+'" alt="Signal '+(i+1)+'"><span>Signal '+(i+1)+'</span>')+'</label>').join('')+'</div></fieldset></div>';
   return '<div class="topic"><label for="answer-'+key+'">'+esc(label)+'</label><select required id="answer-'+key+'" name="'+key+'"><option value="">Choose an answer</option>'+q.choices[key].map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('')+'</select></div>';
 }).join('');
 loadImages($('workspace'),true).then(ok=>{if(active&&question===q){$('submit').disabled=!ok;notice('answerStatus',ok?'':'One or more images could not load. Refresh before submitting.',!ok)}});
}
function emptyState(s){
 question=null;$('workspace').classList.add('hidden');$('topics').replaceChildren();$('feedback').replaceChildren();$('empty').classList.remove('hidden');
 $('emptyTitle').textContent=s.assigned?'Weekly training complete':'No training assigned yet';
 $('emptyText').textContent=s.assigned?'You have completed all available assigned questions. Return next week for your next scheduled reviews.':'No weekly questions are available for '+rulesets[ruleset]+'. Check back once the question bank is ready.';
}
async function load(){
 if(!active||busy)return;const token=epoch;busy=true;$('quizRuleset').disabled=true;$('reload').disabled=true;notice('status','Loading weekly training…');
 try{const data=await rpc('hff_ref_week',{p_ruleset:ruleset});if(token!==epoch||!active)return;showSummary(data.summary);if(data.question)renderQuestion(data.question);else emptyState(data.summary);notice('status','')}
 catch(e){if(token===epoch){notice('status',e.message,true)}}
 finally{if(token===epoch){busy=false;$('quizRuleset').disabled=false;$('reload').disabled=false}}
}
function signalText(q,v){return v==='no_signal'?'No signal':'<img class="signal-thumb" data-media="'+esc(q.signal_paths[v]||'')+'" alt="Correct signal">'}
$('answerForm').onsubmit=async e=>{
 e.preventDefault();if(!active||busy||!question)return;
 const q=question,token=epoch,submitted=Object.fromEntries(new FormData(e.currentTarget));if(topicsFor(q.choices).some(([k])=>!submitted[k])){notice('answerStatus','Complete every answer topic.',true);return}
 // Idempotent request ID is retained if the network response is lost.
 const encoded=JSON.stringify([q.revision,submitted]);if(!request||request.encoded!==encoded)request={id:crypto.randomUUID(),encoded};
 busy=true;$('quizRuleset').disabled=true;$('submit').disabled=true;$('reload').disabled=true;notice('answerStatus','Checking answers…');
 try{
   const d=await rpc('hff_ref_submit',{p_task_id:q.task_id,p_question_id:q.question_id,p_request_id:request.id,p_submitted:submitted,p_revision:q.revision});
   if(!active||token!==epoch)return;
   showSummary(d.summary);$('answerForm').classList.add('hidden');
   $('feedback').classList.remove('hidden');
   const items=topicsFor(d.correct_answers).map(([k,label])=>'<div class="feedback-item"><div><b>'+esc(label)+'</b><div class="small">Correct: '+(k==='signal'?signalText(q,d.correct_answers[k]):esc(d.correct_answers[k]))+'</div></div><span class="badge '+(d.components[k]?'ok':'no')+'">'+(d.components[k]?'Correct':'Incorrect')+'</span></div>').join('');
   $('feedback').innerHTML='<h3 class="'+(d.correct?'good':'error')+'">'+(d.correct?'Correct — assignment completed':'Review your call and try another scenario')+'</h3>'+items+'<div class="answer-feedback">'+esc(d.explanation)+'</div>'+(d.announcement?'<div class="answer-feedback"><b>Referee announcement</b><br>'+esc(d.announcement)+'</div>':'')+'<button id="nextQuestion" type="button">'+(d.correct?'Continue':'Retry this penalty')+'</button>';
   $('nextQuestion').onclick=load;loadImages($('feedback'));notice('answerStatus','');question=null;request=null;
 }catch(err){if(token===epoch){if(err.message.includes('scenario was updated')){question=null;request=null;notice('answerStatus',err.message,true)}else notice('answerStatus',err.message+' You can retry the submission or refresh.',true)}}
 finally{if(token===epoch){busy=false;$('quizRuleset').disabled=false;$('reload').disabled=false;$('submit').disabled=!question}}
};
function clear(){$('quizRuleset').disabled=false;ruleset='nfl_flag';$('quizRuleset').value=ruleset;epoch++;active=false;currentUserId=null;busy=false;question=null;request=null;clearMedia();$('app').classList.add('hidden');$('workspace').classList.add('hidden');$('empty').classList.add('hidden');$('topics').replaceChildren();$('feedback').replaceChildren();$('diagram').removeAttribute('src');$('prompt').textContent='';$('stats').replaceChildren();$('boxes').replaceChildren();$('refName').textContent='Weekly training';$('gate').classList.remove('hidden')}
async function boot(session){
 clear();const token=epoch;
 if(!session){$('gateStatus').textContent='Sign in to your existing My HFF account.';$('signIn').classList.remove('hidden');return}
 try{const me=await rpc('hff_ref_me');if(token!==epoch)return;if(!me.active){$('gateStatus').textContent='This account has not been assigned active referee access. Contact HFF administration.';$('signIn').classList.add('hidden');return}active=true;currentUserId=session.user.id;$('refName').textContent=me.name;$('gate').classList.add('hidden');$('app').classList.remove('hidden');await load()}
 catch(e){if(token===epoch)$('gateStatus').textContent='Could not check referee access: '+e.message}
}
$('quizRuleset').onchange=()=>{
 if(!active||busy){$('quizRuleset').value=ruleset;return}
 ruleset=$('quizRuleset').value;question=null;request=null;
 $('workspace').classList.add('hidden');$('empty').classList.add('hidden');
 $('topics').replaceChildren();$('feedback').replaceChildren();$('diagram').removeAttribute('src');
 $('stats').replaceChildren();$('boxes').replaceChildren();$('progressBar').style.width='0%';$('weekLabel').textContent='';
 load();
};
$('reload').onclick=load;
$('logout').onclick=async()=>{clear();$('gateStatus').textContent='Sign in to your existing My HFF account.';$('signIn').classList.remove('hidden');await sb.auth.signOut()};
sb.auth.onAuthStateChange((event,s)=>{if(event==='SIGNED_OUT'){clear();$('gateStatus').textContent='Sign in to My HFF.';$('signIn').classList.remove('hidden')}else if(event==='INITIAL_SESSION'||(event==='SIGNED_IN'&&(!active||s?.user?.id!==currentUserId)))setTimeout(()=>boot(s),0)});
})();
