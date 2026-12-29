/* HFF public schedule source - Supabase (Schedule Admin).
 * The public House League season is an explicit administrator setting.
 * Never fall back to a previous season or the old static schedule on errors.
 */
(function () {
  'use strict';
  const VERSION = '20261229';
  if (window.HFF_SCHEDULE_DB?.version === VERSION) return;
  const URL = 'https://wnhzgxnwlmohfldnhhyt.supabase.co';
  const KEY = 'sb_publishable_x5Xkl7tfpUwhz_ENftiaqQ_am915vqY';
  const loads = new Map();
  const metadata = new Map();
  let client;

  function db() {
    if (!client) {
      // Public schedule queries are deliberately anonymous, even on admin pages.
      client = window.supabase.createClient(URL, KEY, {
        auth: {persistSession: false, autoRefreshToken: false, detectSessionInUrl: false}
      });
    }
    return client;
  }
  async function allRows(query) {
    const rows = [];
    for (let from = 0; ; from += 1000) {
      const {data, error} = await query().range(from, from + 999);
      if (error) throw error;
      rows.push(...(data || []));
      if (!data || data.length < 1000) return rows;
    }
  }
  const validSeason = x => Number.isInteger(Number(x)) && Number(x) >= 2000 && Number(x) <= 2100;
  const teamKey = name => String(name || '').trim().toLowerCase();
  const typeOf = row => String(row.event_type || row.type || '').trim().toLowerCase();
  function score(value) {
    if (value === null || value === undefined || String(value).trim() === '') return null;
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  function formatDate(value) {
    const [year, month, day] = String(value).split('-').map(Number);
    return new Date(year, month - 1, day).toLocaleDateString('en-CA', {
      weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'
    });
  }
  function formatTime(value) {
    if (!value) return '';
    let [hour, minute] = String(value).slice(0, 5).split(':').map(Number);
    const suffix = hour >= 12 ? 'PM' : 'AM';
    hour = hour % 12 || 12;
    return hour + ':' + String(minute).padStart(2, '0') + ' ' + suffix;
  }
  function chronology(a,b) {
    return String(a.event_date || '').localeCompare(String(b.event_date || '')) ||
      String(a.start_time || '').localeCompare(String(b.start_time || '')) ||
      String(a.id || '').localeCompare(String(b.id || ''));
  }
  function isRegularResult(row) {
    const a=score(row.home_score), b=score(row.away_score);
    const h=teamKey(row.home_team_name), w=teamKey(row.away_team_name);
    return typeOf(row)==='game' && h && w && h!==w && a!==null && b!==null;
  }
  function buildRecords(rows) {
    const records = new Map(), gameRecords = new Map();
    function get(name) {
      const key = teamKey(name);
      if (!records.has(key)) records.set(key,{wins:0,losses:0,ties:0});
      return records.get(key);
    }
    function display(name) {
      const r=get(name);
      return r.wins+'-'+r.losses+(r.ties?'-'+r.ties:'');
    }
    rows.slice().sort(chronology).forEach(row=>{
      const h=row.home_team_name, a=row.away_team_name;
      if (isRegularResult(row)) {
        const hs=score(row.home_score), as=score(row.away_score);
        if(hs>as){get(h).wins++;get(a).losses++;}
        else if(as>hs){get(a).wins++;get(h).losses++;}
        else {get(h).ties++;get(a).ties++;}
      }
      gameRecords.set(row,{homeRecord:h?display(h):'',awayRecord:a?display(a):''});
    });
    return gameRecords;
  }
  function transform(rows,sections) {
    const records = buildRecords(rows);
    const configured = sections.map(section=>({...section,rows:[]}));
    const other = [];
    rows.forEach(row=>{
      const section=configured.find(s=>row.event_date>=s.start_date && row.event_date<=s.end_date);
      (section?section.rows:other).push(row);
    });
    const groups=configured.filter(s=>s.rows.length).map(s=>({title:s.title,rows:s.rows}));
    if(other.length) groups.push({title:'Other Events',rows:other});
    return groups.map(group=>{
      const games=[],practices=[];
      group.rows.slice().sort(chronology).forEach(row=>{
        const type=typeOf(row), isPractice=type==='practice';
        const base={
          id:row.id, type:isPractice?'Practice':type, title:row.title||'',
          division:row.division||'', participant:row.participant_team_name||'',
          dateText:formatDate(row.event_date), eventDate:row.event_date,
          datetime:formatDate(row.event_date)+(row.start_time?' · '+formatTime(row.start_time):''),
          sortKey:row.event_date+'T'+String(row.start_time||'00:00').slice(0,5),
          field:row.field||'', location:row.location||''
        };
        if(isPractice) practices.push({...base,practiceTeam:row.participant_team_name||''});
        else games.push({...base,...records.get(row),
          home:row.home_team_name||'',away:row.away_team_name||'',
          homeScore:score(row.home_score)??'',awayScore:score(row.away_score)??''
        });
      });
      return {weekTitle:group.title,weekDate:'',games,practices};
    });
  }
  async function getMeta(program) {
    if(metadata.has(program)) return metadata.get(program);
    const request=(async()=>{
      const sb=db();
      const {data:setting,error}=await sb.from('hff_schedule_public_seasons')
        .select('season').eq('program',program).maybeSingle();
      if(error) throw error;
      const published=await allRows(()=>sb.from('hff_events').select('season,id')
        .eq('program',program).eq('published',true).order('season',{ascending:false}).order('id'));
      const available=[...new Set(published.map(x=>Number(x.season)).filter(validSeason))];
      let active=setting?.season;
      // Rep keeps its previous latest-published behaviour unless configured.
      // House must have an explicit season; do not silently use last year's results.
      if(!validSeason(active) && program!=='house') active=available[0];
      if(!validSeason(active)) throw Error('The public schedule season has not been configured.');
      active=Number(active);
      const seasons=[...new Set([active,...available])].sort((a,b)=>b-a);
      return {activeSeason:active,seasons};
    })().catch(e=>{metadata.delete(program);throw e;});
    metadata.set(program,request);
    return request;
  }
  async function load(program='house', requestedSeason=null) {
    if(!['house','rep'].includes(program)) throw Error('Unknown schedule program.');
    const meta=await getMeta(program);
    const year=validSeason(requestedSeason)&&meta.seasons.includes(Number(requestedSeason))?Number(requestedSeason):meta.activeSeason;
    const key=program+':'+year;
    if(loads.has(key))return loads.get(key);
    const request=(async()=>{
      const sb=db();
      const [rows,sections]=await Promise.all([
        allRows(()=>sb.from('hff_events')
          .select('id,season,event_type,title,event_date,start_time,location,field,division,home_team_name,away_team_name,participant_team_name,home_score,away_score')
          .eq('program',program).eq('published',true).eq('season',year)
          .order('event_date').order('start_time').order('id')),
        allRows(()=>sb.from('hff_schedule_sections').select('id,title,start_date,end_date,sort_order')
          .eq('program',program).eq('season',year).order('sort_order').order('start_date').order('id'))
      ]);
      const teams=[...new Set(rows.flatMap(r=>[r.home_team_name,r.away_team_name,r.participant_team_name]).filter(Boolean))].sort();
      return {...meta,season:year,weeks:transform(rows,sections),teams,events:rows};
    })().catch(e=>{loads.delete(key);throw e;});
    loads.set(key,request);
    return request;
  }
  function logo(name) {
    const clean=String(name||'').trim().replace(/\s*\([^)]*\)/g,'').trim();
    if(!clean || /^(#|winner\b|loser\b|tba\b|tbd\b)/i.test(clean))return 'Logo.jpg';
    return encodeURIComponent(clean.split(' ')[0])+'.png';
  }
  const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  window.HFF_SCHEDULE_DB={version:VERSION,load,score,logo,escapeHTML,isRegularResult};
})();
