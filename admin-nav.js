(() => {
  if (document.getElementById('hffAdminNav')) return;
  const page = (location.pathname.split('/').pop() || '').toLowerCase();
  const current = page === 'registrations_database.html' && new URLSearchParams(location.search).get('view') === 'teams' ? page + '?view=teams' : page;
  const groups = [
    ['Website', [['homepage-admin.html','Edit HFF Website'],['rep-admin.html','Edit Hustle Website'],['hustle-team-admin.html','Hustle Team Pages'],['seasonal-controls-admin.html','Seasonal Controls']]],
    ['Data & Reports', [['analytics-admin.html','Analytics'],['financials-admin.html','Financials'],['account-management.html','Account Management']]],
    ['League Operations', [['registrations_database.html','Registrations'],['players-admin.html','Players'],['registrations_database.html?view=teams','Team Builder'],['teams-admin.html','Teams'],['referee-admin.html','Referees'],['schedule-admin.html','Schedule Admin']]],
    ['Shop & Inventory', [['adminaccess.html','Shop Orders'],['shop-products-admin.html','Shop Products'],['inventory-admin.html','Inventory']]]
  ];
  const style=document.createElement('style');
  style.textContent=`
    #hffAdminNav{position:relative;z-index:9998;background:#000;border-bottom:1px solid #333;font-family:Arial,Helvetica,sans-serif;color:#fff}
    #hffAdminNav .han-inner{max-width:1600px;margin:auto;padding:9px 2%;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    #hffAdminNav .han-brand{font-weight:900;letter-spacing:.08em;margin-right:8px;color:#fff;white-space:nowrap}
    #hffAdminNav a,#hffAdminNav summary{color:#eee;text-decoration:none;font-size:.85rem;font-weight:800;padding:9px 12px;border-radius:5px;cursor:pointer;display:block;white-space:nowrap}
    #hffAdminNav a:hover,#hffAdminNav a.active,#hffAdminNav summary:hover,#hffAdminNav details.current>summary,#hffAdminNav details[open]>summary{background:#fff;color:#000}
    #hffAdminNav details{position:relative;margin:0;padding:0}
    #hffAdminNav summary{list-style:none}
    #hffAdminNav summary::-webkit-details-marker{display:none}
    #hffAdminNav summary::after{content:' ▾';font-size:.75em}
    #hffAdminNav .han-menu{position:absolute;top:calc(100% + 5px);left:0;background:#171717;border:1px solid #555;border-radius:7px;padding:5px;min-width:190px;box-shadow:0 8px 22px #0003}
    #hffAdminNav details:last-child .han-menu{left:auto;right:0}
    #hffAdminNav .han-menu a{margin:2px 0}
    @media(max-width:640px){#hffAdminNav .han-inner{gap:3px;padding:8px}#hffAdminNav .han-brand{flex-basis:100%}#hffAdminNav .han-menu{position:fixed;left:8px!important;right:8px!important;top:auto;min-width:0}#hffAdminNav a,#hffAdminNav summary{font-size:.8rem;padding:8px 9px}}
  `;
  document.head.appendChild(style);
  const nav=document.createElement('nav');nav.id='hffAdminNav';nav.setAttribute('aria-label','HFF administration');
  const inner=document.createElement('div');inner.className='han-inner';
  const brand=document.createElement('span');brand.className='han-brand';brand.textContent='HFF ADMIN';inner.append(brand);
  function link(href,label){const a=document.createElement('a');a.href=href;a.textContent=label;if(current===href){a.className='active';a.setAttribute('aria-current','page')}return a}
  inner.append(link('admin-dashboard.html','Dashboard'));
  for(const [label,items] of groups){
    const d=document.createElement('details');if(items.some(([href])=>href===current))d.className='current';
    const summary=document.createElement('summary');summary.textContent=label;d.append(summary);
    const menu=document.createElement('div');menu.className='han-menu';for(const [href,name] of items)menu.append(link(href,name));
    d.append(menu);inner.append(d);d.addEventListener('toggle',()=>{if(d.open)for(const other of inner.querySelectorAll('details'))if(other!==d)other.open=false});
  }
  nav.append(inner);
  nav.addEventListener('keydown',e=>{if(e.key==='Escape'){const d=nav.querySelector('details[open]');if(d){d.open=false;d.querySelector('summary').focus()}}});
  document.addEventListener('click',e=>{if(!nav.contains(e.target))nav.querySelectorAll('details[open]').forEach(d=>d.open=false)});
  if(document.body)document.body.prepend(nav);else document.addEventListener('DOMContentLoaded',()=>document.body.prepend(nav),{once:true});
})();
