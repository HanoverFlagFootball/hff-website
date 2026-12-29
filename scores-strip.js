/* HFF score strip - live House League season from Schedule Admin. */
(function(){
  'use strict';
  // Some older pages include this script twice. Start only once.
  if(window.__hffLiveScoreStripInitialized)return;
  window.__hffLiveScoreStripInitialized=true;
  const source=document.currentScript?.src||document.baseURI;
  const version='20261229';
  const page='scores&schedules.html';
  const loadScript=src=>new Promise((resolve,reject)=>{
    const s=document.createElement('script');
    s.src=src;s.async=true;
    s.onload=resolve;s.onerror=()=>reject(Error('Could not load '+src));
    document.head.appendChild(s);
  });
  async function getLoader(){
    if(!window.supabase?.createClient)await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2');
    if(window.HFF_SCHEDULE_DB?.version!==version){
      await loadScript(new URL('schedule-db.js?v='+version,source).href);
    }
    if(window.HFF_SCHEDULE_DB?.version!==version)throw Error('Schedule loader could not be loaded.');
    return window.HFF_SCHEDULE_DB;
  }
  function installStyles(){
    if(document.getElementById('hff-score-strip-equal-width'))return;
    const style=document.createElement('style');
    style.id='hff-score-strip-equal-width';
    style.textContent=`
      #scoreRow { width:100%; min-width:0; }
      #scoreRow > .score-box { box-sizing:border-box;min-width:0;max-width:none;flex:0 0 calc((100% - (var(--hff-visible-scores,1) - 1) * 8px) / var(--hff-visible-scores,1));overflow:hidden; }
      #scoreRow .team-row,#scoreRow .team-left {min-width:0;}
      #scoreRow .team-left {flex:1 1 0;overflow:hidden;}
      #scoreRow .team-logo {flex:0 0 22px;}
      #scoreRow .team-name {display:block;flex:1 1 0;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;}
      #scoreRow .team-score {flex:0 0 auto;}
      #scoreRow .hff-schedule-status {display:flex;flex:1 1 100%;justify-content:center;align-items:center;gap:.65rem;flex-wrap:wrap;min-height:44px;padding:8px;text-align:center;color:#182335;text-decoration:none;font-size:clamp(.75rem,2vw,.92rem);}
      #scoreRow .hff-schedule-status strong {font-weight:800;letter-spacing:.035em;}
    `;
    document.head.appendChild(style);
  }
  function message(row,title,detail){
    row.replaceChildren();
    const status=document.createElement('a');
    status.className='hff-schedule-status';
    status.href=page;
    const bold=document.createElement('strong');
    bold.textContent=title;
    const copy=document.createElement('span');
    copy.textContent=detail;
    status.append(bold,copy);
    row.appendChild(status);
  }
  function pickGames(data,loader) {
    // Compare actual dates, not administrator-defined section order.
    const games=data.weeks.flatMap(w=>w.games||[]).filter(g=>g.home&&g.away&&['game','exhibition','playoff','championship','tournament'].includes(String(g.type).toLowerCase()))
      .sort((a,b)=>String(a.sortKey).localeCompare(String(b.sortKey)));
    const completed=g=>loader.score(g.homeScore)!==null&&loader.score(g.awayScore)!==null;
    const finalDates=games.filter(completed).map(g=>g.eventDate);
    let selected;
    if(finalDates.length){
      const recent=finalDates[finalDates.length-1];
      const next=games.find(g=>g.eventDate>recent)?.eventDate;
      selected=games.filter(g=>g.eventDate===recent||g.eventDate===next);
    }else{
      selected=games.length?games.filter(g=>g.eventDate===games[0].eventDate):[];
    }
    return selected.map(g=>{
      const [y,m,d]=String(g.eventDate).split('-').map(Number);
      const month=new Date(y,m-1,d).toLocaleString('en-CA',{month:'short'});
      const time=String(g.datetime||'').includes('·')?g.datetime.split('·').pop().trim().replace(/ (AM|PM)$/,'$1'):'';
      const final=completed(g);
      return {title:month+' '+d+(time?' - '+time:''),status:final?'Final':g.field?'Field '+g.field:'Upcoming',
        home:g.home,away:g.away,homeDisplay:final?g.homeScore:g.homeRecord,awayDisplay:final?g.awayScore:g.awayRecord};
    });
  }
  function size(row){
    if(!row.clientWidth||!row.children.length)return;
    const visible=Math.max(1,Math.min(row.children.length,Math.floor((row.clientWidth+8)/158)));
    row.style.setProperty('--hff-visible-scores',visible);
    Array.from(row.children).forEach((box,i)=>{box.style.display=i<visible?'flex':'none';});
  }
  function draw(row,games,loader){
    row.replaceChildren();
    for(const g of games){
      const box=document.createElement('a');
      box.className='score-box';box.href=page;
      box.style.textDecoration='none';box.style.color='#000';
      const e=loader.escapeHTML;
      const team=(name,value)=>`<div class="team-row"><div class="team-left"><img src="${e(loader.logo(name))}" alt="" class="team-logo"><span class="team-name" style="color:#000;">${e(name)}</span></div><span class="team-score" style="color:#000;">${e(value)}</span></div>`;
      box.innerHTML=`<div class="score-title" style="color:#000;">${e(g.title)}</div>${team(g.home,g.homeDisplay)}${team(g.away,g.awayDisplay)}<div class="score-status" style="color:#000;">${e(g.status)}</div>`;
      box.querySelectorAll('img').forEach(img=>img.addEventListener('error',()=>{img.src='Logo.jpg';},{once:true}));
      row.appendChild(box);
    }
    size(row);
    window.addEventListener('resize',()=>size(row));
    if(row.children.length>1&&!window.__hffScoreStripRotator){
      window.__hffScoreStripRotator=setInterval(()=>{
        if(row.firstElementChild){row.appendChild(row.firstElementChild);size(row);}
      },5000);
    }
  }
  async function start(){
    const row=document.getElementById('scoreRow');
    if(!row)return;
    installStyles();
    message(row,'House League','Loading schedule…');
    try{
      const loader=await getLoader();
      const data=await loader.load('house');
      const games=pickGames(data,loader);
      if(games.length)draw(row,games,loader);
      else message(row,data.season+' SEASON',data.events.length?'View the schedule':'Schedule to be announced');
    }catch(e){
      console.warn('HFF score strip:',e.message||e);
      message(row,'House League','Schedule temporarily unavailable');
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
