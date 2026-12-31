(()=>{
const U='https://wnhzgxnwlmohfldnhhyt.supabase.co',K='sb_publishable_x5Xkl7tfpUwhz_ENftiaqQ_am915vqY';
const sb=supabase.createClient(U,K), cfg=window.HFF_VISUAL_EDITOR||{}, rep=cfg.mode==='rep';
const tables=rep?{settings:'rep_settings',news:'rep_news',dates:'rep_dates'}:{settings:'homepage_settings',news:'homepage_news',dates:'homepage_dates'};
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let dirtyText=new Map();
function status(s){const e=$('#veStatus');if(e)e.textContent=s}
async function isAdmin(){const {data:{session}}=await sb.auth.getSession();if(!session)return false;const {data}=await sb.from('hff_admins').select('user_id').eq('user_id',session.user.id).maybeSingle();return !!data}
function login(){document.body.insertAdjacentHTML('beforeend',`<div class="ve-login" id="veLogin"><div class="ve-login-box"><h1>HFF Admin</h1><p>Sign in to edit this homepage.</p><input id="veEmail" type="email" placeholder="Email"><input id="vePassword" type="password" placeholder="Password"><button id="veLoginBtn">Sign In</button><div class="ve-login-error" id="veLoginError"></div></div></div>`);$('#veLoginBtn').onclick=async()=>{const {error}=await sb.auth.signInWithPassword({email:$('#veEmail').value.trim(),password:$('#vePassword').value});if(error){$('#veLoginError').textContent=error.message;return}if(await isAdmin()){location.reload()}else{$('#veLoginError').textContent='This account is not an HFF administrator.';await sb.auth.signOut()}}}
function toolbar(){document.body.insertAdjacentHTML('afterbegin',`<div class="ve-toolbar"><strong>${rep?'HUSTLE':'HFF'} HOMEPAGE EDITOR</strong><span class="ve-help">${rep?'Click text to edit · × removes · + adds media/content':'Click Edit on a story · Click headings to edit'}</span><span class="spacer"></span><span class="ve-status" id="veStatus">Changes publish when saved</span><button class="ve-btn" id="veDashboard">Admin Dashboard</button><button class="ve-btn" id="vePreview">View Live Page</button><button class="ve-btn primary" id="veSave">Save Heading Changes</button><button class="ve-btn" id="veLogout">Sign Out</button></div>`);$('#veDashboard').onclick=()=>location.href='admin-dashboard.html';$('#vePreview').onclick=()=>window.open(rep?'rep-home.html':'index.html','_blank');$('#veLogout').onclick=async()=>{await sb.auth.signOut();location.reload()};$('#veSave').onclick=saveText}
function markText(){document.querySelectorAll('[data-cms-key]').forEach(el=>{el.contentEditable='true';el.classList.add('ve-edit');el.addEventListener('input',()=>{dirtyText.set(el.dataset.cmsKey,el.textContent.trim());status('Unsaved heading changes')})})}
async function loadText(){const {data}=await sb.from('hff_page_text').select('*').eq('page',cfg.page);for(const x of data||[]){const el=document.querySelector(`[data-cms-key="${CSS.escape(x.content_key)}"]`);if(el)el.textContent=x.content_value}}
async function saveText(){if(!dirtyText.size){status('No unsaved heading changes. Story changes are saved in the post editor.');return}status('Saving…');const rows=[...dirtyText].map(([content_key,content_value])=>({page:cfg.page,content_key,content_value,updated_at:new Date().toISOString()}));const {error}=await sb.from('hff_page_text').upsert(rows,{onConflict:'page,content_key'});if(error){status(error.message);return}dirtyText.clear();status('Heading changes saved and published')}
async function upload(file,folder){const ext=(file.name.split('.').pop()||'bin').replace(/[^a-z0-9]/gi,'');const path=`${folder}/${Date.now()}-${Math.random().toString(36).slice(2,8)}.${ext}`;const {error}=await sb.storage.from('homepage-media').upload(path,file);if(error)throw error;return sb.storage.from('homepage-media').getPublicUrl(path).data.publicUrl}
function filePick(accept,cb){const i=document.createElement('input');i.type='file';i.accept=accept;i.className='ve-hidden-input';document.body.appendChild(i);i.onchange=async()=>{if(i.files[0])await cb(i.files[0]);i.remove()};i.click()}
function mediaControls(container,onReplace,onRemove,accept='image/*'){
 if(container.querySelector('.ve-media-controls'))return;
 container.classList.add('ve-media');
 const c=document.createElement('div');
 c.className='ve-media-controls';
 c.innerHTML='<button class="ve-icon" type="button" title="Replace hero image">+</button><button class="ve-icon" type="button" title="Remove hero image">×</button>';
 c.children[0].onclick=e=>{e.preventDefault();e.stopPropagation();filePick(accept,onReplace)};
 c.children[1].onclick=e=>{e.preventDefault();e.stopPropagation();onRemove()};
 container.appendChild(c)
}
async function renderDynamic(){
 const [{data:news,error:newsError},{data:dates,error:datesError},{data:settings,error:settingsError}]=await Promise.all([
  sb.from(tables.news).select('*').order('sort_order').order('created_at',{ascending:false}),
  sb.from(tables.dates).select('*').order('sort_order').order('event_date'),
  sb.from(tables.settings).select('*').eq('id','hero').maybeSingle()
 ]);
 if(newsError)status('Could not load stories: '+newsError.message);
 if(datesError)status('Could not load important dates: '+datesError.message);

 // Rep homepage uses a simple, always-editable image hero.
 if(rep){
  const fallback=$('#heroFallback'), video=$('#heroVideo');
  if(fallback){
   if(settings?.poster_url){fallback.src=settings.poster_url;fallback.style.display='block'}
   else{fallback.removeAttribute('src');fallback.style.display='none'}
  }
  if(video){video.pause?.();video.removeAttribute('src');video.style.display='none'}
  if(settingsError)status('Hero image could not be loaded: '+settingsError.message);
 }
 renderDates(dates||[]);
 renderNews(news||[])
}
function editable(el,field,id,table){el.contentEditable='true';el.classList.add('ve-edit');el.onblur=async()=>{const v=el.textContent.trim();const {error}=await sb.from(table).update({[field]:v}).eq('id',id);status(error?error.message:'Change published')}}
function imageBox(url,alt,onReplace,onRemove){const wrap=document.createElement('div');wrap.className='date-thumb ve-media';if(url)wrap.innerHTML=`<img src="${esc(url)}" alt="${esc(alt||'')}">`;else{wrap.classList.add('ve-add');wrap.innerHTML='<div>+<small>Add image</small></div>'}wrap.onclick=e=>{if(!url){e.preventDefault();filePick('image/*',onReplace)}};if(url)mediaControls(wrap,onReplace,onRemove);return wrap}
function showError(prefix,error){const msg=prefix+': '+(error?.message||error||'Unknown error');status(msg);alert(msg)}
function renderDates(items){
 const root=$('#importantDatesList');if(!root)return;root.innerHTML='';
 items.forEach(x=>{
  const row=document.createElement('div');row.className='date-item ve-card';row.dataset.id=x.id;
  const replace=async f=>{try{const url=await upload(f,`${cfg.page}/dates`);const {error}=await sb.from(tables.dates).update({image_url:url}).eq('id',x.id);if(error)throw error;await renderDynamic();status('Image published')}catch(e){showError('Could not upload image',e)}};
  const remove=async()=>{const {error}=await sb.from(tables.dates).update({image_url:null}).eq('id',x.id);if(error)return showError('Could not remove image',error);await renderDynamic()};
  row.appendChild(imageBox(x.image_url,x.title,replace,remove));
  const copy=document.createElement('div');copy.className='date-copy';
  copy.innerHTML=`<input class="ve-date-input" type="date" value="${esc(x.event_date||'')}"><h3>${esc(x.title||'')}</h3><p>${esc(x.description||'')}</p>`;
  const dateInput=copy.querySelector('.ve-date-input');
  dateInput.onchange=async()=>{const {error}=await sb.from(tables.dates).update({event_date:dateInput.value||null}).eq('id',x.id);if(error)showError('Could not save date',error);else status('Date published')};
  editable(copy.querySelector('h3'),'title',x.id,tables.dates);editable(copy.querySelector('p'),'description',x.id,tables.dates);row.appendChild(copy);
  const del=document.createElement('button');del.className='ve-delete';del.textContent='×';del.title='Delete date';del.onclick=async()=>{if(confirm('Delete this important date?')){const {error}=await sb.from(tables.dates).delete().eq('id',x.id);if(error)return showError('Could not delete date',error);await renderDynamic()}};row.appendChild(del);root.appendChild(row)
 });
 const add=document.createElement('button');add.type='button';add.className='ve-add ve-add-button';add.innerHTML='<div>+<small>Add important date</small></div>';add.onclick=async e=>{e.preventDefault();e.stopPropagation();await addDate()};root.appendChild(add)
}
async function addDate(){
 status('Adding important date…');
 const today=new Date();const yyyy=today.getFullYear();const mm=String(today.getMonth()+1).padStart(2,'0');const dd=String(today.getDate()).padStart(2,'0');
 const {error}=await sb.from(tables.dates).insert({event_date:`${yyyy}-${mm}-${dd}`,title:'New Important Date',description:'Click here to add details.',sort_order:999,published:true});
 if(error)return showError('Could not add important date',error);
 await renderDynamic();status('New date added — edit the date and text directly')
}
function renderNews(items){const root=$('#latestStories');if(!root)return;if(!rep&&window.HFFStoryEditor){window.HFFStoryEditor.render({root,items,sb,upload,onRefresh:renderDynamic,status,showError});return;}root.innerHTML='';items.forEach(x=>{const card=document.createElement('article');card.className='story-card ve-card';if(x.image_url){const m=document.createElement('div');m.className='ve-media';m.innerHTML=`<img src="${esc(x.image_url)}" alt="${esc(x.title||'')}">`;mediaControls(m,async f=>{try{const url=await upload(f,`${cfg.page}/news`);await sb.from(tables.news).update({image_url:url}).eq('id',x.id);renderDynamic();status('Image published')}catch(e){status(e.message)}},async()=>{await sb.from(tables.news).update({image_url:null}).eq('id',x.id);renderDynamic()});card.appendChild(m)}else{const add=document.createElement('div');add.className='ve-add';add.innerHTML='<div>+<small>Add image</small></div>';add.onclick=()=>filePick('image/*',async f=>{const url=await upload(f,`${cfg.page}/news`);await sb.from(tables.news).update({image_url:url}).eq('id',x.id);renderDynamic()});card.appendChild(add)}const copy=document.createElement('div');copy.className='story-copy';copy.innerHTML=`<div class="eyebrow">${esc(x.eyebrow||'')}</div><h3>${esc(x.title||'')}</h3><p>${esc(x.description||'')}</p>`;editable(copy.querySelector('.eyebrow'),'eyebrow',x.id,tables.news);editable(copy.querySelector('h3'),'title',x.id,tables.news);editable(copy.querySelector('p'),'description',x.id,tables.news);card.appendChild(copy);const del=document.createElement('button');del.className='ve-delete';del.textContent='×';del.title='Delete story';del.onclick=async()=>{if(confirm('Delete this story?')){await sb.from(tables.news).delete().eq('id',x.id);renderDynamic()}};card.appendChild(del);root.appendChild(card)});const add=document.createElement('div');add.className='ve-add';add.innerHTML='<div>+<small>Add story</small></div>';add.onclick=addNews;root.appendChild(add)}
async function addNews(){status('Adding story…');const {error}=await sb.from(tables.news).insert({eyebrow:rep?'Hanover Hustle':'HFF Update',title:'New Story',description:'Click here to add the story.',sort_order:999,published:true});if(error)return showError('Could not add story',error);await renderDynamic();status('New story added — click its text to edit')}
function enableRepHero(){
 if(!rep)return;
 const hero=$('.rep-hero'), fallback=$('#heroFallback'), video=$('#heroVideo');
 if(!hero||!fallback)return;
 // Controls are installed immediately, regardless of whether the database read succeeds.
 mediaControls(hero,async file=>{
  try{
   status('Uploading Hustle hero image…');
   const url=await upload(file,`${cfg.page}/hero`);
   const {error}=await sb.from(tables.settings).upsert({
    id:'hero',poster_url:url,video_enabled:false,updated_at:new Date().toISOString()
   });
   if(error)throw error;
   fallback.src=url;fallback.style.display='block';
   if(video){video.pause?.();video.removeAttribute('src');video.style.display='none'}
   status('Hustle hero image published');
  }catch(error){showError('Could not publish Hustle hero image',error)}
 },async()=>{
  if(!confirm('Remove the Hustle hero image?'))return;
  try{
   const {error}=await sb.from(tables.settings).upsert({
    id:'hero',poster_url:null,video_enabled:false,updated_at:new Date().toISOString()
   });
   if(error)throw error;
   fallback.removeAttribute('src');fallback.style.display='none';
   if(video){video.pause?.();video.removeAttribute('src');video.style.display='none'}
   status('Hustle hero image removed');
  }catch(error){showError('Could not remove Hustle hero image',error)}
 });
}
async function init(){if(!(await isAdmin())){login();return}toolbar();enableRepHero();await loadText();markText();setTimeout(renderDynamic,350)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
