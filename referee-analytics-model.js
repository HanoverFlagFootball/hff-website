(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.HFFRefAnalytics=api})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const keys=['penalty','action','yards','spot','down','signal','decision'];
const pct=(x,n)=>n?100*x/n:null;
// Same Saturday–Friday local calendar as the database, including DST.
function weekStart(now=new Date()){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(x=>[x.type,x.value]));
 const d=new Date(Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day)));
 d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+1)%7);
 return d.toISOString().slice(0,10);
}
function summarize(attempts){
 const total=attempts.length,correct=attempts.filter(a=>a.fully_correct===true).length;
 const topics=Object.fromEntries(keys.map(k=>{const applicable=attempts.filter(a=>typeof a.components?.[k]==='boolean');const answered=applicable.length;const right=applicable.filter(a=>a.components[k]).length;return [k,{right,total:answered,pct:pct(right,answered)}]}));
 const graded=Object.values(topics).reduce((a,t)=>a+t.total,0),right=Object.values(topics).reduce((a,t)=>a+t.right,0);
 return {total,correct,incorrect:total-correct,fullPct:pct(correct,total),topicPct:pct(right,graded),topics};
}
function group(attempts,key){
 const m=new Map();for(const a of attempts){const k=key(a);if(!m.has(k))m.set(k,[]);m.get(k).push(a)}
 return [...m].map(([id,rows])=>({id,...summarize(rows),rows}));
}
function standings(tasks){
 const m=new Map();for(const t of tasks){if(t.status==='cancelled')continue;const key=t.referee_id+'|'+t.week_start+'|'+(t.ruleset||'nfl_flag');if(!m.has(key))m.set(key,[]);m.get(key).push(t)}
 return [...m.values()].map(rows=>{const assigned=rows.length,completed=rows.filter(t=>t.status==='completed').length,first=rows.filter(t=>t.first_score!=null);const accuracy=first.length?first.reduce((a,t)=>a+Number(t.first_score),0)/first.length:0;
   const score=Math.round(70*accuracy+30*completed/assigned);
   return {referee_id:rows[0].referee_id,week_start:rows[0].week_start,ruleset:rows[0].ruleset||'nfl_flag',assigned,completed,attempted:first.length,accuracy:first.length?100*accuracy:null,score,standing:score>=90?'Gold':score>=80?'Silver':score>=70?'Bronze':'Needs review',bonus_eligible:assigned>=5&&completed===assigned&&score>=70};
 }).sort((a,b)=>b.week_start.localeCompare(a.week_start)||b.score-a.score);
}
return {keys,pct,summarize,group,standings,weekStart}
});
