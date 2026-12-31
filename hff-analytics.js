(() => {
'use strict';
const M=window.HFFAnalyticsModel,C=window.HFFAnalyticsConfig;
if(!M||!C||window.__hffAnalyticsLoaded)return;window.__hffAnalyticsLoaded=true;
const here=new URL(location.href),page=M.pathKey(here);
if(!page||here.searchParams.has('edit'))return;
const ss=(key,value)=>{try{if(value===undefined)return sessionStorage.getItem(key);if(value===null)sessionStorage.removeItem(key);else sessionStorage.setItem(key,value);}catch{}return null;};
// This storage is a preference only, never a visitor ID. Remove any ID from
// the earlier local-only patch. Do not access HFF account/session information.
let declined=false;try{localStorage.removeItem('hff_analytics_visitor_v1');sessionStorage.removeItem('hff_analytics_session_v1');declined=localStorage.getItem('hff_analytics_choice_v1')==='no';}catch{}
// GPC's do-not-sell/share preference is respected by limiting this feature to
// internal aggregate counters, never advertising, visitor profiles or data sale.
// Keep broader Do Not Track and explicit previous HFF opt-out preferences.
const privacy=()=>navigator.doNotTrack==='1'||window.doNotTrack==='1'||declined;
let warned=false;
function warn(reason){
 if(warned)return;warned=true;
 console.warn('[HFF Analytics] Could not record aggregate traffic ('+reason+'). The website remains available.');
}
function send(kind,source='',target='',slot=''){
 if(privacy()||!['http:','https:'].includes(here.protocol))return;
 try{
 fetch(C.url+'/rest/v1/rpc/hff_basic_track',{method:'POST',headers:{apikey:C.key,'Content-Type':'application/json'},body:JSON.stringify({p_kind:kind,p_page:page,p_source:source,p_target:target,p_slot:slot}),keepalive:true,credentials:'omit',referrerPolicy:'no-referrer'})
 .then(async r=>{if(!r.ok){warn('HTTP '+r.status);return;}if(typeof r.json==='function'){try{if(await r.json()===false){if(kind==='view'&&slot==='visit-v1')send('view',source);else warn('counter rejected by database');}}catch{}}}).catch(()=>warn('network or browser restriction'));
 }catch{warn('request could not be started');}
}
// No popup, visitor ID, tracking cookies, fingerprint, per-visit records,
// session stitching, form recording, dwell timing or transmitted raw URL/referrer.
// A timestamp stays in sessionStorage to approximate a tab's visit start.
// The timestamp is never sent to Supabase; only an aggregate counter is sent.
const VISIT_KEY='hff_basic_visit_activity_v1',VISIT_IDLE_MS=30*60*1000;
function touchVisit(){
 try{
  const now=Date.now(),raw=sessionStorage.getItem(VISIT_KEY),previous=Number(raw);
  const start=raw===null||!Number.isFinite(previous)||previous<=0||previous>now||now-previous>=VISIT_IDLE_MS;
  sessionStorage.setItem(VISIT_KEY,String(now));
  return {measured:true,start};
 }catch{return {measured:false,start:false};}
}
function initTrack(){
 if(privacy())try{sessionStorage.removeItem(VISIT_KEY);}catch{}
 // Respect an existing decline preference across tabs without adding public UI.
 addEventListener('storage',e=>{
  if(e.key==='hff_analytics_choice_v1'||e.key===null){
   try{declined=localStorage.getItem('hff_analytics_choice_v1')==='no';if(declined)sessionStorage.removeItem(VISIT_KEY);}catch{}
  }
 });
 // Queue only once when a real page is displayed, not when prerendered.
 let sent=false;const view=()=>{
  if(sent||privacy()||!['http:','https:'].includes(here.protocol)||document.visibilityState!=='visible')return;
  sent=true;
  const source=M.classify(document.referrer,here),v=touchVisit();
  // The slot is a fixed measurement-coverage label, not a session ID.
  send('view',source,'',v.measured?'visit-v1':'');
  if(v.start)send('visit',source);
 };
 view();document.addEventListener('visibilitychange',view);
 document.addEventListener('click',e=>{if(privacy()||!e.isTrusted)return;const a=e.target.closest?.('a[href]');if(!a)return;const c=M.linkInfo(a);if(c)send('click','',c.target,c.element);},true);
}
function style(){if(document.getElementById('hff-an-style'))return;const s=document.createElement('style');s.id='hff-an-style';s.textContent=`
.hff-an-bar{position:fixed;top:0;left:0;right:0;background:#241641;color:white;z-index:2147483001;font:13px Arial,sans-serif;padding:10px;display:flex;align-items:center;gap:10px;justify-content:center;flex-wrap:wrap;box-shadow:0 3px 12px #0004}.hff-an-bar button,.hff-an-bar a{font:600 13px Arial,sans-serif;padding:8px 12px;border:0;border-radius:5px;background:white;color:#241641;cursor:pointer;text-decoration:none}.hff-an-tip{position:fixed;z-index:2147483002;max-width:min(310px,calc(100vw - 24px));background:#17122a;color:#fff;padding:14px;border-radius:9px;box-shadow:0 8px 28px #0006;font:13px/1.55 Arial,sans-serif;pointer-events:none;white-space:pre-line}.hff-an-heat{outline:3px solid var(--hff-an-color)!important;outline-offset:-2px!important}.hff-an-bar-space{margin-top:55px!important}
`;document.head.append(s);}
async function sdk(){if(!window.supabase){await new Promise((ok,no)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';s.onload=ok;s.onerror=no;document.head.append(s);});}return window.supabase.createClient(C.url,C.key);}
async function overlay(){style();const bar=document.createElement('div');bar.className='hff-an-bar';bar.innerHTML='<strong>HFF ANALYTICS</strong><span>Checking administrator access…</span><button type="button" id="hff-an-heat">Heatmap</button><a href="analytics-admin.html">Dashboard</a><button type="button" id="hff-an-exit">Exit</button>';document.body.append(bar);document.documentElement.classList.add('hff-an-bar-space');bar.querySelector('#hff-an-exit').onclick=()=>{ss('hff_an_overlay',null);location.reload();};
 const status=bar.querySelector('span');let result;try{const sb=await sdk(),dates=JSON.parse(ss('hff_an_dates')||'null')||[M.relativeDay(-6),M.day()];const {data,error}=await sb.rpc('hff_basic_report',{p_from:dates[0],p_to:dates[1]});if(error)throw error;result=M.aggregate(data);status.textContent=dates.join(' → ')+' · Hover or focus links';}catch(e){status.textContent='Analytics unavailable. Sign in as an HFF admin.';bar.querySelector('#hff-an-heat').disabled=true;return;}
 const tip=document.createElement('div');tip.className='hff-an-tip';tip.hidden=true;document.body.append(tip);
 function stats(a){const info=M.linkInfo(a);if(!info)return null;return {info,count:result.links.find(l=>l.page===page&&l.target===info.target&&l.element===info.element)?.count||0,views:result.pages.get(info.target)||0};}
 function show(a){if(a.closest('.hff-an-bar'))return;const s=stats(a);if(!s)return;tip.textContent=M.display(s.info.target)+'\nClicks on this link: '+s.count+'\nDestination page views: '+s.views;tip.hidden=false;const r=a.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;tip.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left))+'px';tip.style.top=Math.max(8,Math.min(innerHeight-h-8,r.bottom+8))+'px';}
 document.addEventListener('pointerover',e=>{const a=e.target.closest?.('a[href]');if(a)show(a);});document.addEventListener('pointerout',e=>{const a=e.target.closest?.('a[href]');if(a&&!a.contains(e.relatedTarget))tip.hidden=true;});document.addEventListener('focusin',e=>{const a=e.target.closest?.('a[href]');if(a)show(a);});document.addEventListener('focusout',()=>tip.hidden=true);addEventListener('scroll',()=>tip.hidden=true,{passive:true});
 let heat=false;bar.querySelector('#hff-an-heat').onclick=()=>{heat=!heat;bar.querySelector('#hff-an-heat').textContent=heat?'Hide heatmap':'Heatmap';const links=[...document.querySelectorAll('a[href]')].filter(a=>!a.closest('.hff-an-bar')),counts=links.map(a=>stats(a)?.count||0),max=Math.max(1,...counts);links.forEach((a,i)=>{a.classList.toggle('hff-an-heat',heat&&counts[i]>0);a.style.setProperty('--hff-an-color','hsl('+Math.round(125*(1-counts[i]/max))+' 85% 48%)');});};
}
const ready=()=>ss('hff_an_overlay')==='1'?overlay():initTrack();
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});else ready();
})();
