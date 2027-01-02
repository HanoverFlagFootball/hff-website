(function (root, factory) {
  const api=factory(); if(typeof module==='object'&&module.exports)module.exports=api;else root.HFFPlayersAdminModel=api;
})(typeof globalThis==='object'?globalThis:this, function(){
  'use strict';
  const str=v=>String(v??'').trim(), norm=v=>str(v).toLowerCase();
  const year=v=>Number.isInteger(Number(v))&&Number(v)>=1900&&Number(v)<=2200?Number(v):null;
  const name=(a,b)=>[str(a),str(b)].filter(Boolean).join(' ');
  const notePresent=v=>{const n=norm(v).replace(/[.!]+$/,'').trim();return !!n&&!['none','no','n/a','na','nil','not applicable','no concerns','no health concerns','nothing','none known','no known health concerns'].includes(n)};
  const exp=v=>({'first-time':'First time',some:'Some experience',experienced:'Experienced'})[norm(v)]||str(v);
  const coaching=v=>({want:'Wants to coach',open:'Open to coaching'})[norm(v)]||str(v);
  function program(r){const f=norm(r.flow),p=norm(r.program);return f==='adult_flag'?'Adult Flag':p==='rep team'||['girls_team','u18_team'].includes(f)?'Rep / dedicated team':'House League'}
  function compose({orders=[],players=[],guardians=[],links=[],teams=[],memberships=[],tracking=[],ratings=[],applications=[]}){
    const playerMap=new Map(players.map(p=>[p.id,p])),teamMap=new Map(teams.map(t=>[t.id,t]));
    const linkMap=new Map(links.map(l=>[l.order_id,l])),trackMap=new Map(tracking.map(t=>[t.order_id||t.registration_key,t]));
    const ratingsMap=new Map(ratings.map(r=>[r.order_id,r.rating]));
    const group=new Map(),byOrder=new Map(),byPlayer=new Map();
    function ensure(pid,season,key,person){
      const id=pid?'player:'+pid+':'+(season??'unknown'):key;
      if(!group.has(id)){const profile=playerMap.get(pid)||null,p=profile||{};group.set(id,{id,playerId:pid||null,profile:profile?{...profile}:null,season,name:name(p.first_name,p.last_name)||person.name||'Unnamed player',dob:str(p.birth_date)||person.dob||'',orders:[],applications:[],teams:[],guardians:guardians.filter(g=>g.player_id===pid),programs:[],divisions:[]})}
      return group.get(id);
    }
    function addOnce(arr,v){if(v&&!arr.includes(v))arr.push(v)}
    for(const o of orders){
      const r=o.payload?.registration,p=r?.player;
      if(o.order_type!=='registration'||!p||typeof p!=='object')continue;
      const l=linkMap.get(o.id),t=trackMap.get(o.id)||{};
      const season=year(l?.season)||year(r.seasonYear)||year(r.season);
      const a=r.parent||{};
      const entry=ensure(l?.player_id,season,'order:'+o.id,{name:name(p.firstName,p.lastName)||str(o.player_name),dob:str(p.dob)});
      const reg={id:o.id,no:str(o.order_no),date:o.created_at,status:t.refunded===true?'refunded':str(o.status),active:o.status==='paid'&&t.refunded!==true,
        amount:o.amount_total_cents,currency:o.currency,program:program(r),division:str(t.division||r.tentativeDivision),team:str(t.team_name),
        dob:str(p.dob),name:name(p.firstName,p.lastName),guardian:str(a.name),email:str(a.email||p.email||o.stripe_customer_email),phone:str(a.phone||p.phone),town:str(a.homeTown||p.homeTown),
        health:str(r.health?.concerns),experience:exp(p.experience),coaching:coaching(r.coachInterest),buddy:str(r.buddyRequest),size:str(t.jersey_size||p.shirtSize),rating:ratingsMap.get(o.id)};
      entry.orders.push(reg);byOrder.set(o.id,entry.id);addOnce(entry.programs,reg.program);addOnce(entry.divisions,reg.division);
    }
    for(const m of memberships){
      const t=teamMap.get(m.team_id);if(m.active===false||!t||t.active===false)continue;
      const entry=ensure(m.player_id,year(t.season),'',{});
      entry.teams.push({id:t.id,name:t.team_name,division:str(t.division),program:norm(t.program)==='rep'?'Hanover Hustle':'House League',jersey:str(m.jersey_number)});
      addOnce(entry.programs,norm(t.program)==='rep'?'Hanover Hustle':'House League');addOnce(entry.divisions,str(t.division));
    }
    // Applications are kept distinct from paid league registrations: no guessing identity.
    for(const a of applications){
      if(a.payment_status!=='paid')continue;
      const t=teamMap.get(a.team_id),season=year(a.season)||year(t?.season);
      const entry=ensure(null,season,'application:'+a.id,{name:name(a.player_first_name,a.player_last_name),dob:str(a.player_birth_date)});
      entry.applications.push({id:a.id,team:str(t?.team_name),guardian:str(a.guardian_name),email:str(a.guardian_email),phone:str(a.guardian_phone),health:str(a.health_notes),status:str(a.selection_status),dob:str(a.player_birth_date)});
      addOnce(entry.programs,'Rep tryout');addOnce(entry.divisions,str(t?.division));
    }
    for(const p of players)if(![...group.values()].some(e=>e.playerId===p.id))ensure(p.id,null,'',{});
    for(const entry of group.values()){
      entry.orders.sort((a,b)=>str(b.date).localeCompare(str(a.date)));
      entry.activeOrders=entry.orders.filter(o=>o.active);
      entry.active=!!(entry.activeOrders.length||entry.teams.length||entry.applications.length||!entry.orders.length);
      entry.health=[...entry.activeOrders,...entry.applications].filter(o=>notePresent(o.health));
      if(entry.playerId){if(!byPlayer.has(entry.playerId))byPlayer.set(entry.playerId,[]);byPlayer.get(entry.playerId).push(entry)}
    }
    const entries=[...group.values()].sort((a,b)=>a.name.localeCompare(b.name)||Number(b.season||0)-Number(a.season||0));
    return {entries,byOrder,byPlayer};
  }
  function age(dob,now=new Date()){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(dob||''))return '';
    const [y,m,d]=dob.split('-').map(Number);const check=new Date(y,m-1,d);if(check.getFullYear()!==y||check.getMonth()!==m-1||check.getDate()!==d)return '';
    const v=now.getFullYear()-y-(now.getMonth()+1<m||(now.getMonth()+1===m&&now.getDate()<d)?1:0);return v>=0&&v<120?v:'';
  }
  function applyPlayerDetails(result,updated){
    if(!updated||!updated.id||!str(updated.first_name))throw Error('No saved player record was returned.');
    const entries=result.byPlayer.get(updated.id)||[];
    if(!entries.length)throw Error('Player record was not found.');
    for(const entry of entries){
      entry.profile={id:updated.id,first_name:updated.first_name,last_name:updated.last_name??null,birth_date:updated.birth_date??null};
      entry.name=name(updated.first_name,updated.last_name);
      entry.dob=str(updated.birth_date)||entry.orders.find(o=>o.dob)?.dob||'';
    }
    result.entries.sort((a,b)=>a.name.localeCompare(b.name)||Number(b.season||0)-Number(a.season||0));
    return entries;
  }
  function validateDetails(first,last,dob,originalDob,now=new Date()){
    first=str(first);last=str(last);dob=str(dob);
    if(!first||first.length>150||last.length>150||/[\x00-\x1f\x7f]/.test(first+last))throw Error('Enter a valid first name and last name (maximum 150 characters each).');
    const max=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
    if(!dob&&originalDob)throw Error('Enter a birthdate; an existing birthdate cannot be cleared.');
    if(dob){
      const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
      if(!match||dob<'1900-01-01'||dob>max)throw Error('Enter a valid date of birth.');
      const [,y,m,d]=match.map(Number),check=new Date(y,m-1,d);
      if(check.getFullYear()!==y||check.getMonth()!==m-1||check.getDate()!==d)throw Error('Enter a valid date of birth.');
    }
    return {first_name:first,last_name:last||null,birth_date:dob||null};
  }
  return {compose,age,notePresent,year,applyPlayerDetails,validateDetails};
});
