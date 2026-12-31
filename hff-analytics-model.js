(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.HFFAnalyticsModel=api;})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const pages=new Set('index.html scores&schedules.html standings.html shop.html rules.html abouthff.html register.html rep-home.html repregister.html adult_registration.html u18_register.html late_register.html ticats.html hustle-team.html hustle-u16-boys.html hustle-u16-girls.html hff.html rep.html schedulea1.html liability-waiver.html adult_team_create.html u18_team_create.html hustle-u16-boys-calendar.html hustle-u16-girls-calendar.html article.html'.split(' '));
const articlePattern=/^(?:[0-9]{1,18}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const pathKey=url=>{const p=(url.pathname.split('/').pop()||'index.html').toLowerCase();if(!pages.has(p))return null;if(p==='article.html'){const id=url.searchParams.get('id');return id&&articlePattern.test(id)?p+'?id='+id.toLowerCase():p;}return p;};
const display=p=>({'index.html':'Homepage','scores&schedules.html':'Scores & Schedules','standings.html':'Standings','shop.html':'Shop','rules.html':'Rules & Info','abouthff.html':'About HFF','register.html':'House registration','rep-home.html':'Hanover Hustle','repregister.html':'Rep registration','success.html':'Registration confirmation','article.html':'Article (no ID)','external':'External link','section':'In-page link','other':'Other link'})[p]||(p.startsWith('article.html?id=')?'Article · '+p.split('=')[1]:p);
const validDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'');
function day(d=new Date()){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).map(p=>[p.type,p.value]));return parts.year+'-'+parts.month+'-'+parts.day;}
function relativeDay(n){const d=new Date(day()+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
function duration(s){if(s==null||!Number.isFinite(s))return '—';s=Math.round(s);return Math.floor(s/60)+'m '+String(s%60).padStart(2,'0')+'s';}
function linkInfo(a,doc=document){let href;try{href=new URL(a.getAttribute('href'),doc.location.href);}catch{return null;}if(!['http:','https:'].includes(href.protocol))return null;const here=new URL(doc.location.href);const target=href.origin!==here.origin?'external':href.pathname===here.pathname&&href.search===here.search&&href.hash?'section':pathKey(href)||'other';
 const zone=a.closest('.hff-nav-links,.hff-nav-brand,#site-nav,header.site-header')?'nav':a.closest('.story-card,#latestStories')?'story':a.closest('footer')?'footer':a.closest('main')?'main':'other';
 // ordinal is relative to links with the same target and zone, not text or form attributes
 let i=0;for(const x of doc.querySelectorAll('a[href]')){if(x===a)break;try{const u=new URL(x.getAttribute('href'),here);const t=u.origin!==here.origin?'external':u.pathname===here.pathname&&u.search===here.search&&u.hash?'section':pathKey(u)||'other';const z=x.closest('.hff-nav-links,.hff-nav-brand,#site-nav,header.site-header')?'nav':x.closest('.story-card,#latestStories')?'story':x.closest('footer')?'footer':x.closest('main')?'main':'other';if(t===target&&z===zone)i++;}catch{}}
 return {target,element:zone+':'+Math.min(999,i)};
}

const sources=new Set(['Facebook','Instagram','Google','Bing','DuckDuckGo','YouTube','LinkedIn','X','Email','Internal','Other referral','Direct / unknown']);
function classify(ref,here){
 let host='',external=false;
 try{const u=new URL(ref);if(u.origin===here.origin)return 'Internal';host=u.hostname.toLowerCase();external=true;}catch{}
 const match=(...domains)=>domains.some(d=>host===d||host.endsWith('.'+d));
 if(match('facebook.com','fb.com','fb.me'))return 'Facebook';
 if(match('instagram.com'))return 'Instagram';
 if(/(^|\.)google\.(com|ca|co\.uk|[a-z]{2,3})$/.test(host))return 'Google';
 if(match('bing.com'))return 'Bing';if(match('duckduckgo.com'))return 'DuckDuckGo';
 if(match('youtube.com','youtu.be'))return 'YouTube';if(match('linkedin.com'))return 'LinkedIn';
 if(match('x.com','twitter.com','t.co'))return 'X';
 const known={facebook:'Facebook',fb:'Facebook',instagram:'Instagram',ig:'Instagram',google:'Google',bing:'Bing',duckduckgo:'DuckDuckGo',youtube:'YouTube',linkedin:'LinkedIn',twitter:'X',x:'X',email:'Email',newsletter:'Email'};
 const utm=here.searchParams.get('utm_source')?.toLowerCase();if(utm&&Object.hasOwn(known,utm))return known[utm];
 return external?'Other referral':'Direct / unknown';
}
function aggregate(d){const pages=new Map(),days=new Map(),sourcesMap=new Map(),links=new Map(),hour=new Map(),recent=[];let views=0,clicks=0,archivedViews=0,visits=0,visitAwareViews=0;const visitDays=new Map(),visitAwareDays=new Map();
 const inc=(m,k,n)=>m.set(k,(m.get(k)||0)+n);
 function add(r,archived){const n=Number(r.count);if(!Number.isSafeInteger(n)||n<0)return;
 if(r.kind==='view'){views+=n;inc(pages,r.page,n);inc(days,r.day,n);inc(sourcesMap,r.source,n);if(archived)archivedViews+=n;if(r.slot==='visit-v1'){visitAwareViews+=n;inc(visitAwareDays,r.day,n);}}
 if(r.kind==='visit'){visits+=n;inc(visitDays,r.day,n);}
 if(r.kind==='click'){clicks+=n;const k=JSON.stringify([r.page,r.target,r.slot]);const l=links.get(k)||{page:r.page,target:r.target,element:r.slot,count:0};l.count+=n;links.set(k,l);}
 }
 for(const r of d.daily||[])add(r,false);for(const r of d.archived||[])add(r,true);
 for(const r of d.hours||[])if(Number.isInteger(r.hour_of_day)&&r.hour_of_day>=0&&r.hour_of_day<24)inc(hour,r.hour_of_day,Number(r.count)||0);
 for(const r of d.recent||[])recent.push({hour:r.hour,count:Number(r.count)||0});
 return {views,clicks,archivedViews,visits,visitAwareViews,visitDays,visitAwareDays,pagesPerVisit:visits>0&&visitAwareViews>0?visitAwareViews/visits:null,pages,days,sources:sourcesMap,links:[...links.values()].sort((a,b)=>b.count-a.count),hours:hour,recent,entryViews:views-(sourcesMap.get('Internal')||0)};
}
const fields=['hour','kind','page','source','target','slot','count'];
function csv(rows){const cell=v=>'"'+String(v??'').replace(/"/g,'""')+'"';return fields.join(',')+'\r\n'+rows.map(r=>fields.map(k=>cell(r[k])).join(',')).join('\r\n')+'\r\n';}
function importCSV(input){if(input.length>25e6)throw Error('CSV exceeds 25 MB.');const matrix=[];let row=[],cell='',quote=false;for(let i=0;i<input.length;i++){const c=input[i];if(quote){if(c==='"'){if(input[i+1]==='"'){cell+='"';i++;}else quote=false;}else cell+=c;}else if(c==='"'&&cell==='')quote=true;else if(c===','){row.push(cell);cell='';}else if(c==='\n'){row.push(cell.replace(/\r$/,''));matrix.push(row);row=[];cell='';}else cell+=c;}if(quote)throw Error('Invalid CSV quoting.');if(cell||row.length){row.push(cell);matrix.push(row);}if(matrix.shift()?.map(x=>x.replace(/^\uFEFF/,'')).join(',')!==fields.join(','))throw Error('Select an HFF basic hourly analytics CSV.');const seen=new Set();return matrix.filter(r=>r.length>1).map(r=>{if(r.length!==fields.length)throw Error('Invalid CSV row.');const o=Object.fromEntries(fields.map((f,i)=>[f,r[i]]));o.count=Number(o.count);if(!Number.isSafeInteger(o.count)||o.count<=0||!Number.isFinite(Date.parse(o.hour))||pathKey(new URL(o.page,'https://hff.invalid/'))!==o.page||!['view','click','visit'].includes(o.kind))throw Error('Invalid counter.');if(o.kind==='view'&&(!sources.has(o.source)||o.target||!['','visit-v1'].includes(o.slot)))throw Error('Invalid view.');if(o.kind==='visit'&&(!sources.has(o.source)||o.target||o.slot))throw Error('Invalid visit.');if(o.kind==='click'&&(o.source||!(/^(nav|story|main|footer|other):[0-9]{1,3}$/.test(o.slot))||!(['external','section','other'].includes(o.target)||pathKey(new URL(o.target,'https://hff.invalid/'))===o.target)))throw Error('Invalid link.');const key=JSON.stringify(fields.slice(0,-1).map(f=>o[f]));if(seen.has(key))throw Error('Duplicate aggregate row in CSV.');seen.add(key);return o;});}
function fromCSV(rows){const hours=new Map(),recent=new Map();for(const r of rows)if(r.kind==='view'){const h=Number(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',hour:'2-digit',hourCycle:'h23'}).format(new Date(r.hour)));hours.set(h,(hours.get(h)||0)+r.count);recent.set(r.hour,(recent.get(r.hour)||0)+r.count);}return {daily:rows.map(r=>({...r,day:day(new Date(r.hour))})),archived:[],hours:[...hours].map(([hour_of_day,count])=>({hour_of_day,count})),recent:[...recent].map(([hour,count])=>({hour,count})).sort((a,b)=>a.hour.localeCompare(b.hour))};}
return {pages,pathKey,display,day,relativeDay,linkInfo,classify,aggregate,csv,importCSV,fromCSV,fields};
});
