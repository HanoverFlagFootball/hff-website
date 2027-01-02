(() => {
  'use strict';
  const model=window.HFFPlayersAdminModel;
  const sb=supabase.createClient('https://wnhzgxnwlmohfldnhhyt.supabase.co','sb_publishable_x5Xkl7tfpUwhz_ENftiaqQ_am915vqY');
  const $=id=>document.getElementById(id), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), norm=v=>String(v??'').trim().toLowerCase();
  const params=new URLSearchParams(location.search), currentYear=new Date().getFullYear();
  let result=null, healthOnly=false, authorized=false, generation=0, initial=true, userId=null;
  const unique=a=>[...new Set(a.filter(Boolean))], sort=a=>unique(a).sort((a,b)=>String(a).localeCompare(String(b),undefined,{numeric:true}));
  const teamNames=e=>e.teams.length?e.teams.map(t=>t.name):unique(e.activeOrders.map(o=>o.team).concat(e.applications.map(a=>a.team)));
  const contacts=e=>unique(e.activeOrders.concat(e.applications,e.guardians).flatMap(o=>[o.guardian||o.guardian_name,o.email||o.guardian_email,o.phone]));
  const divisions=e=>e.teams.length?unique(e.teams.map(t=>t.division)):e.divisions;
  const status=e=>e.applications.length?'Rep tryout':e.activeOrders.length?'Registered':e.teams.length?'Roster only':e.orders.length?'Not active':'Player record only';
  const date=v=>v?String(v).slice(0,10):'';
  const amount=(n,currency)=>{if(n==null)return '';try{return new Intl.NumberFormat('en-CA',{style:'currency',currency:String(currency||'cad').toUpperCase()}).format(Number(n)/100)}catch{return ''}};
  function clear(){
    result=null;authorized=false;userId=null;$('back').disabled=false;$('rows').replaceChildren();$('profileBody').replaceChildren();$('directory').classList.add('hidden');$('profile').classList.add('hidden');$('app').classList.add('hidden');$('status').textContent='';
  }
  function notice(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error)}
  async function readAll(table,columns,key='id',filter=q=>q){
    let out=[];for(let i=0;;i+=500){const {data,error}=await filter(sb.from(table).select(columns)).order(key).range(i,i+499);if(error)throw new Error(table+': '+error.message);out.push(...(data||[]));if(!data||data.length<500)return out}
  }
  async function load(token){
    $('refresh').disabled=true;$('directory').classList.add('hidden');$('profile').classList.add('hidden');notice('Loading player records…');
    try{
      const warnings=[];
      const optional=async (label,fn)=>{try{return await fn()}catch{warnings.push(label+' could not be loaded.');return []}};
      const [orders,players,guardians,links,teams,memberships,tracking,ratings,applications]=await Promise.all([
        readAll('orders','id,order_no,order_type,status,stripe_customer_email,player_name,amount_total_cents,currency,created_at,payload','id',q=>q.eq('order_type','registration')),
        readAll('hff_players','id,first_name,last_name,birth_date'),
        readAll('hff_player_guardians','id,player_id,guardian_name,guardian_email,relationship_label'),
        readAll('hff_house_league_registrations','order_id,player_id,season','order_id'),
        readAll('hff_teams','id,season,program,team_name,division,active'),
        readAll('hff_team_players','id,player_id,team_id,active,jersey_number'),
        readAll('registration_tracking_v1','registration_key,order_id,division,team_name,jersey_size,refunded','registration_key'),
        optional('Player evaluations',()=>readAll('hff_team_builder_evaluations','order_id,rating','order_id')),
        optional('Rep tryout applications',()=>readAll('hff_rep_applications','id,team_id,season,player_first_name,player_last_name,player_birth_date,guardian_name,guardian_email,guardian_phone,health_notes,selection_status,payment_status','id',q=>q.eq('payment_status','paid')))
      ]);
      if(token!==generation||!authorized)return;
      result=model.compose({orders,players,guardians,links,teams,memberships,tracking,ratings,applications});
      const previous=$('season').value||'';
      const seasons=sort(result.entries.map(e=>e.season).concat(teams.map(t=>model.year(t.season)),currentYear)).reverse();
      options('season',[['all','All seasons'],...seasons.map(y=>[String(y),String(y)]),['unknown','Season not recorded']],previous||String(currentYear));
      if(initial&&params.get('season')&&seasons.includes(Number(params.get('season'))))$('season').value=params.get('season');
      refreshOptions();render();notice(warnings.join(' '),warnings.length>0);
      if(initial){initial=false;openInitial()}
    }catch(e){if(token!==generation)return;result=null;$('rows').replaceChildren();$('profileBody').replaceChildren();notice('Could not load the player directory. '+e.message,true);$('directory').classList.remove('hidden')}
    finally{if(token===generation)$('refresh').disabled=false}
  }
  function options(id, values, selected){
    const el=$(id);el.replaceChildren(...values.map(([v,l])=>new Option(l,v)));
    if(values.some(([v])=>v===selected))el.value=selected;
  }
  function scoped(){
    if(!result)return [];
    const s=$('season').value;
    return result.entries.filter(e=>e.active&&(s==='all'||(s==='unknown'?e.season==null:String(e.season)===s)));
  }
  function refreshOptions(){
    const pool=scoped();
    const program=$('program').value,div=$('division').value,team=$('team').value;
    options('program',[['','All programs'],...sort(pool.flatMap(e=>e.programs)).map(v=>[v,v])],program);
    const p=pool.filter(e=>!$('program').value||e.programs.includes($('program').value));
    options('division',[['','All divisions'],...sort(p.flatMap(divisions)).map(v=>[v,v]),['__none','Not assigned']],div);
    const d=p.filter(e=>!$('division').value||($('division').value==='__none'?!divisions(e).length:divisions(e).includes($('division').value)));
    options('team',[['','All teams'],...sort(d.flatMap(teamNames)).map(v=>[v,v]),['__none','Unassigned']],team);
  }
  function filtered(){
    const q=norm($('search').value),p=$('program').value,d=$('division').value,t=$('team').value;
    return scoped().filter(e=>(!p||e.programs.includes(p))&&(!d||(d==='__none'?!divisions(e).length:divisions(e).includes(d)))&&(!t||(t==='__none'?!teamNames(e).length:teamNames(e).includes(t)))&&(!q||norm([e.name,...e.orders.map(o=>o.name),...contacts(e)].join(' ')).includes(q)));
  }
  function render(){
    if(!authorized||!result)return;
    $('profile').classList.add('hidden');$('profileBody').replaceChildren();$('directory').classList.remove('hidden');
    const pool=filtered(), flagged=pool.filter(e=>e.health.length), show=healthOnly?flagged:pool;
    $('allCount').textContent='('+pool.length+')';$('healthCount').textContent='('+flagged.length+')';
    $('allTab').setAttribute('aria-selected',String(!healthOnly));$('healthTab').setAttribute('aria-selected',String(healthOnly));
    $('columns').innerHTML=['Player','Date of birth','Division / season','Team','Guardian / contact',healthOnly?'Health concerns':'Registration / health'].map(x=>'<th scope="col">'+x+'</th>').join('');
    $('resultsSummary').textContent=show.length+' '+(healthOnly?'player records with reported concerns':'player records')+($('season').value==='all'?' across all seasons.':' in this view.');
    $('rows').innerHTML=show.length?show.map(e=>{
      const contact=contacts(e).map(esc).join('<span class="small"></span>');
      const health=healthOnly?e.health.map(o=>'<div class="health-text">'+esc(o.health)+'</div><span class="small">'+esc(o.date?date(o.date):'Rep tryout')+'</span>').join('<hr>'):esc(status(e))+(e.health.length?'<div><span class="alert">Health concern</span></div>':'');
      return '<tr><td><button type="button" class="name-btn" data-record="'+esc(e.id)+'">'+esc(e.name)+'</button><span class="small">'+esc(e.programs.join(', '))+'</span></td><td>'+esc(e.dob||'Not recorded')+'</td><td>'+esc(divisions(e).join(', ')||'Not assigned')+'<span class="small">'+esc(e.season||'Season not recorded')+'</span></td><td>'+esc(teamNames(e).join(', ')||'Unassigned')+'</td><td>'+contact+'</td><td>'+health+'</td></tr>';
    }).join(''):'<tr><td colspan="6" class="empty">'+(healthOnly?'No reported concerns match these filters.':'No player records match these filters.')+'</td></tr>';
    $('rows').querySelectorAll('[data-record]').forEach(b=>b.onclick=()=>openRecord(b.dataset.record));
  }
  function card(title,content){return '<section class="card"><h2>'+esc(title)+'</h2>'+content+'</section>'}
  function fields(list){return '<dl class="data-grid">'+list.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v===0?'0':v==null||v===''?'Not recorded':v)+'</dd></div>').join('')+'</dl>'}
  function openRecord(id,orderId){
    if(!authorized||!result)return;
    const e=result.entries.find(x=>x.id===id);if(!e){notice('This player record was not found.',true);return}
    const related=e.playerId?(result.byPlayer.get(e.playerId)||[e]):[e];
    const regs=related.flatMap(x=>x.orders.map(o=>({...o,season:x.season}))).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
    const focus=e.orders.find(o=>o.id===orderId)||e.activeOrders[0]||e.orders[0],app=e.applications[0];
    const current=focus||app||{};const dob=e.profile?.birth_date||e.dob||current.dob;
    const header='<div class="card"><h2 style="font-size:1.55rem">'+esc(e.name)+'</h2><div class="small">'+esc(status(e)+' · '+(e.season||'Season not recorded')+' · '+(e.programs.join(', ')||'Program not recorded'))+'</div></div>';
    const person=card('Personal information',fields([['Date of birth',dob],['Age today',model.age(dob)],['Name at registration',current.name],['Birthdate at registration',current.dob],['Season',e.season],['Division',divisions(e).join(', ')],['Assigned team',teamNames(e).join(', ')||'Unassigned']])+playerEditor(e));
    const guardian=card('Guardian / contact',fields([['Name',current.guardian],['Email',current.email],['Phone',current.phone],['Hometown',current.town]])+(e.guardians.length?'<div class="profile-record"><h3>Linked guardians</h3>'+e.guardians.map(g=>'<div class="small">'+esc([g.guardian_name,g.guardian_email,g.relationship_label].filter(Boolean).join(' · '))+'</div>').join('')+'</div>':''));
    const notes=[...e.orders,...e.applications].filter(o=>model.notePresent(o.health));
    const health=card('Health concerns',notes.length?notes.map(o=>'<div class="profile-record"><span class="small">'+esc([o.date?date(o.date):'Rep tryout',o.status==='refunded'?'Refunded':null].filter(Boolean).join(' · '))+'</span><p class="health-text">'+esc(o.health)+'</p></div>').join(''):'<p class="small">No health concern recorded for this record.</p>');
    const football=card('Football information',fields([['Experience',current.experience],['Evaluation /10',current.rating],['Coaching interest',current.coaching],['Buddy request',current.buddy],['Jersey size',current.size],['Jersey number',e.teams.map(t=>t.jersey).filter(Boolean).join(', ')]]));
    const history=card('Registration history',regs.length?regs.map(o=>'<div class="profile-record"><h3>'+esc((o.season||'Unknown season')+' · '+o.program+(o.no?' · Order '+o.no:''))+'</h3>'+fields([['Registered',date(o.date)],['Payment status',o.status],['Amount',amount(o.amount,o.currency)],['Division',o.division],['Name at registration',o.name],['Birthdate at registration',o.dob],['Jersey size',o.size]])+'</div>').join(''):'<p class="small">No paid registration order linked to this player record.</p>');
    $('profileBody').innerHTML=header+'<div class="profile-grid">'+person+guardian+health+football+'<div class="full">'+history+'</div></div>';
    $('directory').classList.add('hidden');$('profile').classList.remove('hidden');window.scrollTo(0,0);
    bindPlayerEditor(e,orderId);
  }
  function playerEditor(e){
    if(!e.profile)return '<p class="small edit-notice">This registration or application has no linked player profile. Link it to the correct player record before editing; the original registration is read-only.</p>';
    const p=e.profile,today=new Date(),max=[today.getFullYear(),String(today.getMonth()+1).padStart(2,'0'),String(today.getDate()).padStart(2,'0')].join('-');
    return '<button type="button" id="editPlayerBtn" class="btn light edit-trigger" aria-expanded="false" aria-controls="playerEditForm">Edit Player Details</button>'+
      '<form id="playerEditForm" class="edit-form hidden"><div class="data-grid">'+
      '<div><label for="editFirst">First name</label><input id="editFirst" type="text" maxlength="150" required value="'+esc(p.first_name)+'"></div>'+
      '<div><label for="editLast">Last name</label><input id="editLast" type="text" maxlength="150" value="'+esc(p.last_name)+'"></div>'+
      '<div><label for="editDob">Date of birth</label><input id="editDob" type="date" min="1900-01-01" max="'+max+'" '+(p.birth_date?'required ':'')+'value="'+esc(p.birth_date)+'"></div></div>'+
      '<p class="small edit-notice">Changes apply to this player across all seasons. The original registration, division, team and payment remain unchanged.</p>'+
      '<div class="edit-actions"><button type="submit" class="btn" id="savePlayerBtn">Save Changes</button><button type="button" class="btn light" id="cancelPlayerBtn">Cancel</button></div><div id="playerEditStatus" class="status" role="status"></div></form>';
  }
  function bindPlayerEditor(e,orderId){
    if(!e.profile)return;
    const edit=$('editPlayerBtn'),form=$('playerEditForm'),cancel=$('cancelPlayerBtn'),save=$('savePlayerBtn'),message=$('playerEditStatus');
    const setOpen=open=>{
      form.classList.toggle('hidden',!open);edit.setAttribute('aria-expanded',String(open));
      if(open)$('editFirst').focus();
    };
    edit.onclick=()=>setOpen(form.classList.contains('hidden'));
    cancel.onclick=()=>{form.reset();message.textContent='';setOpen(false);edit.focus()};
    form.onsubmit=async event=>{
      event.preventDefault();if(!authorized||save.disabled||!result)return;
      const previous=e.profile,token=generation,loaded=result;
      let details;
      try{details=model.validateDetails($('editFirst').value,$('editLast').value,$('editDob').value,previous.birth_date)}catch(err){message.textContent=err.message;message.classList.add('error');return}
      if(details.first_name===previous.first_name&&details.last_name===(previous.last_name??null)&&details.birth_date===(previous.birth_date??null)){message.classList.remove('error');message.textContent='No changes to save.';return}
      if(details.birth_date!==(previous.birth_date??null)&&!confirm('Change this player’s date of birth? Their current division, team assignment and registration fee will not change automatically.'))return;
      message.classList.remove('error');message.textContent='Saving player details…';
      const inputs=[...form.querySelectorAll('input,button'),edit,$('back')];
      inputs.forEach(el=>el.disabled=true);
      try{
        const {data,error}=await sb.rpc('hff_admin_update_player_details',{
          p_player_id:e.playerId,p_first_name:details.first_name,p_last_name:details.last_name,p_birth_date:details.birth_date,
          p_expected_first_name:previous.first_name,p_expected_last_name:previous.last_name??null,p_expected_birth_date:previous.birth_date??null
        });
        if(token!==generation||!authorized||loaded!==result)return;
        if(error)throw error;
        const updated=Array.isArray(data)?data[0]:data;
        if(!updated||updated.id!==e.playerId||!updated.first_name)throw Error('The database did not return the saved player record. Refresh to check its current details.');
        model.applyPlayerDetails(result,updated);
        notice('Player details saved. The original registration and payment are unchanged.');
        openRecord(e.id,orderId);
      }catch(err){
        if(token!==generation||!authorized||loaded!==result)return;
        message.textContent='Could not save: '+(err.message||'Please try again.');message.classList.add('error');
      }finally{
        if(token===generation&&authorized&&loaded===result)inputs.forEach(el=>el.disabled=false);
      }
    };
  }
  function openInitial(){
    if(params.get('order')){
      const id=result.byOrder.get(params.get('order'));
      if(id)openRecord(id,params.get('order'));else notice('Registration record not found.',true);
    }else if(params.get('player')){
      const entries=result.byPlayer.get(params.get('player'))||[];
      const e=entries.find(x=>String(x.season)===params.get('season'))||entries.slice().sort((a,b)=>(b.season||0)-(a.season||0))[0];
      if(e)openRecord(e.id);else notice('Player record not found.',true);
    }
  }
  async function authorize(session){
    const token=++generation;clear();
    $('login').classList.remove('hidden');
    if(!session)return;
    const {data,error}=await sb.from('hff_admins').select('user_id').eq('user_id',session.user.id).maybeSingle();
    if(token!==generation)return;
    if(error||!data){$('loginStatus').textContent='Administrator access is required.';return}
    authorized=true;userId=session.user.id;$('login').classList.add('hidden');$('app').classList.remove('hidden');$('loginStatus').textContent='';
    await load(token);
  }
  $('loginForm').onsubmit=async e=>{e.preventDefault();$('loginStatus').textContent='Signing in…';const {error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});$('password').value='';if(error)$('loginStatus').textContent=error.message};
  $('logout').onclick=async()=>{++generation;clear();$('login').classList.remove('hidden');await sb.auth.signOut()};
  $('refresh').onclick=async()=>{const {data}=await sb.auth.getSession();await authorize(data.session)};
  $('allTab').onclick=()=>{healthOnly=false;render()};$('healthTab').onclick=()=>{healthOnly=true;render()};
  $('search').oninput=render;for(const id of ['season','program','division','team'])$(id).onchange=()=>{refreshOptions();render()};
  $('back').onclick=()=>{history.replaceState(null,'',location.pathname);render()};
  sb.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'){++generation;clear();$('login').classList.remove('hidden');return}if(event==='INITIAL_SESSION'||(event==='SIGNED_IN'&&(!authorized||session?.user?.id!==userId)))setTimeout(()=>authorize(session),0)});
})();
