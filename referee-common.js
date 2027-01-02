(function(){
  'use strict';
  const sb=supabase.createClient('https://wnhzgxnwlmohfldnhhyt.supabase.co','sb_publishable_x5Xkl7tfpUwhz_ENftiaqQ_am915vqY');
  const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const topics=[['penalty','Penalty name'],['action','Whistle / flag'],['yards','Yardage'],['spot','Enforcement spot'],['down','Resulting down'],['signal','Hand signal'],['decision','Penalty decision']];
  const rulesets={nfl_flag:'NFL FLAG — House League',ifaf:'IFAF — Hanover Hustle'};
  const topicsFor=values=>topics.filter(([key])=>Object.prototype.hasOwnProperty.call(values||{},key));
  async function rpc(name,args){const {data,error}=await sb.rpc(name,args||{});if(error)throw Error(error.message);return data}
  async function readAll(table,sort='id',columns='*'){const out=[];for(let i=0;;i+=500){let q=sb.from(table).select(columns).order(sort);if(table==='hff_ref_mastery')q=q.order('penalty_id');const {data,error}=await q.range(i,i+499);if(error)throw Error(error.message);out.push(...(data||[]));if(!data||data.length<500)return out}}
  async function signed(path){if(!path)return '';const {data,error}=await sb.storage.from('hff-referee-media').createSignedUrl(path,1800);if(error)throw Error(error.message);return data.signedUrl}
  const cache=new Map();
  async function loadImages(root=document,strict=false){
    const results=await Promise.all([...root.querySelectorAll('img[data-media]')].map(async img=>{const p=img.dataset.media;if(!p)return false;try{const cached=cache.get(p);const url=cached&&cached.expires>Date.now()?cached.url:await signed(p);cache.set(p,{url,expires:Date.now()+25*60*1000});if(img.isConnected&&img.dataset.media===p){img.src=url;if(strict&&typeof img.decode==='function')await img.decode();return true}return false}catch{if(img.isConnected&&img.dataset.media===p){img.alt='Image unavailable';img.classList.add('error')}return false}}));return results.every(Boolean);
  }
  async function upload(file,folder){if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8*1024*1024)throw Error('Choose a PNG, JPG or WebP image under 8 MB.');const ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[file.type];const path=folder+'/'+crypto.randomUUID()+'.'+ext;const {error}=await sb.storage.from('hff-referee-media').upload(path,file,{contentType:file.type,upsert:false});if(error)throw Error(error.message);return path}
  function notice(id,text,error=false){$(id).textContent=text;$(id).classList.toggle('error',error)}
  window.HFFRef={sb,$,esc,topics,topicsFor,rulesets,rpc,readAll,signed,loadImages,upload,notice,clearMedia:()=>cache.clear()};
})();
