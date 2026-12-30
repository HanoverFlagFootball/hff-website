/* HFF admin finance UI. The browser never receives Stripe secrets or private registration payloads. */
'use strict';
const M=window.HFFFinance;
const S=window.HFFStripeFinance;
const STRIPE_REPORT_URL="https://hff-server.onrender.com/admin/financials/stripe";
const sb=supabase.createClient('https://wnhzgxnwlmohfldnhhyt.supabase.co','sb_publishable_x5Xkl7tfpUwhz_ENftiaqQ_am915vqY');
const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD'});
const money=n=>fmt.format((Number(n)||0)/100);
const dollars=n=>n==null?'':(Number(n)/100).toFixed(2);
const pct=n=>n==null?'—':(n*100).toFixed(1)+'%';
const labels=M.KIND_LABEL;
const categories=['Equipment','Uniforms','Officials','Facilities','Insurance','Advertising','Technology','Payment processing','Tournaments','Transportation','Office supplies','Merchandise inventory','Sponsorship','Rep tryout payment','Other income','Customer refund','GST/HST remittance','GST/HST refund received','Other'];
const defaults={income:'Other income',expense:'',refund:'Customer refund',fee:'Payment processing',tax_remittance:'GST/HST remittance',tax_recovery:'GST/HST refund received'};
let userId=null,authEpoch=0,loadEpoch=0,loaded=false,orders=[],entries=[],details=[],repSessions=[],rows=[],thresholdCents=3000000,chosen=[],entryId=null,entryOriginal=null,detailId=null,txPage=1,ledgerPage=1,loadedAt='',selectedTab='overview',busy=false;
let initializedFilters=false;
let stripeSnapshot=null,stripeError='',stripeReport=null,stripeScope=false,reconciliations=[],orderNames=new Map(),reconcileId=null;
function scopePreference(){try{return localStorage.getItem('hff-finance-stripe-scope:'+userId)==='1';}catch{return false;}}
function setRows(){stripeReport=S.reconcile(orders,entries,repSessions,stripeSnapshot,stripeScope,reconciliations);rows=stripeReport.rows;}
async function fetchStripe(force){
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),90000);
  try{
    const {data,error}=await sb.auth.getSession();
    if(error||!data?.session?.access_token)throw Error('Administrator session unavailable.');
    const response=await fetch(STRIPE_REPORT_URL+(force?'?refresh=1':''),{headers:{Authorization:'Bearer '+data.session.access_token},cache:'no-store',signal:controller.signal});
    if(!response.ok)throw Error('Stripe report unavailable (HTTP '+response.status+').');
    const snapshot=await response.json();
    if(snapshot.complete!==true||!Array.isArray(snapshot.transactions)||!snapshot.syncedAt)throw Error('Incomplete Stripe response.');
    return {snapshot};
  }catch(e){return {error:e.name==='AbortError'?'Stripe synchronization timed out.':(e.message||'Stripe synchronization failed.')};}
  finally{clearTimeout(timeout);}
}
function missingRep(){return M.repUnrecorded(repSessions,entries.filter(e=>!stripeReport?.excluded.has(e.id))).filter(r=>!stripeReport?.usedRep.has(r.checkout_reference));}


function status(message,kind=''){const el=$('status');el.className='status'+(kind?' '+kind:'');el.textContent=message;el.hidden=!message;}
function dialogStatus(id,message){const el=$(id);el.textContent=message;el.hidden=!message;}
function opt(value,label=value){return new Option(label,value);}
function fill(select,list,first){select.replaceChildren(...(first?[opt(first[0],first[1])]:[]),...list.map(v=>Array.isArray(v)?opt(v[0],v[1]):opt(v)));}
function adminControls(enabled){for(const id of ['addExpense','addEntry','printBtn','export','refresh'])$(id).disabled=!enabled;}
function fail(message){
  loaded=false;$('report').hidden=true;adminControls(false);
  $('loadFailure').textContent=message+' Refresh the page to retry. No financial totals are being shown from an incomplete load.';
  $('loadFailure').hidden=false;status('');
}
function resetPrivate(){
  ++loadEpoch;stripeSnapshot=null;stripeError="";stripeReport=null;stripeScope=false;reconciliations=[];orderNames=new Map();reconcileId=null;loaded=false;orders=[];entries=[];details=[];repSessions=[];rows=[];chosen=[];entryId=null;entryOriginal=null;detailId=null;initializedFilters=false;
  $('app').classList.add('hidden');$('report').hidden=true;adminControls(false);
  for(const id of ['entryDialog','detailDialog','reconcileDialog'])if($(id).open)$(id).close();
  for(const id of ['stats','revenueBars','cashSummary','programTable','divisionTable','expenseTable','productTable','seasonTable','transactionTable','ledgerTable','thresholdCards','quarterTable','taxSummary','reconcileSummary','refundTable','repTable','excludedTable','existingReceipt','stripeIssueTable','stripeStatus','costBreakdownTotals','costBreakdownTable','ledgerScopeNote','ledgerPager','savedReconTable','savedReconCount','reconcilePaymentSummary','reconcilePaymentLink','reconcileOrderSummary'])$(id).replaceChildren();
  for(const id of ['entryForm','detailForm','reconcileForm'])$(id).reset();
  $('entryOrder').replaceChildren();$('reconcileOrder').replaceChildren();
  $('ledgerSearch').value='';$('ledgerKind').value='all';$('ledgerSource').value='all';$('includeVoids').checked=false;$('includeVoids').disabled=false;
  selectedTab='overview';ledgerPage=txPage=1;
}
async function authenticate(){
  const epoch=++authEpoch;
  try{
    const {data:{user},error}=await sb.auth.getUser();
    if(epoch!==authEpoch)return;
    if(error||!user){
      userId=null;resetPrivate();$('login').classList.remove('hidden');$('loginStatus').textContent='';return;
    }
    const check=await sb.from('hff_admins').select('user_id').eq('user_id',user.id).maybeSingle();
    if(epoch!==authEpoch)return;
    if(check.error||!check.data){
      userId=null;resetPrivate();$('login').classList.remove('hidden');$('loginStatus').textContent='An HFF administrator account is required.';return;
    }
    if(userId===user.id&&loaded)return;
    userId=user.id;stripeScope=scopePreference();$('stripeScope').checked=stripeScope;$('login').classList.add('hidden');$('app').classList.remove('hidden');
    await load();
  }catch(e){if(epoch===authEpoch){userId=null;resetPrivate();$('login').classList.remove('hidden');$('loginStatus').textContent=e.message||'Could not verify administrator access.';}}
}
$('loginForm').addEventListener('submit',async e=>{
  e.preventDefault();$('loginBtn').disabled=true;$('loginStatus').textContent='Signing in…';
  try{
    const {error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});
    $('password').value='';
    if(error)throw error;
    await authenticate();
  }catch(err){$('loginStatus').textContent=err.message;}
  finally{$('loginBtn').disabled=false;}
});
$('logoutBtn').onclick=async()=>{++authEpoch;userId=null;resetPrivate();$('login').classList.remove('hidden');$('loginStatus').textContent='Signing out…';const {error}=await sb.auth.signOut();$('loginStatus').textContent=error?.message||'';};
// Do not call Supabase auth methods synchronously inside an auth-state callback.
sb.auth.onAuthStateChange((event,session)=>{
  if(event==='SIGNED_OUT'){++authEpoch;userId=null;resetPrivate();$('login').classList.remove('hidden');$('loginStatus').textContent='';}
  else if(event==='SIGNED_IN'&&session?.user?.id!==userId){if(userId){++authEpoch;userId=null;resetPrivate();$('login').classList.remove('hidden');$('loginStatus').textContent='Checking administrator access…';}setTimeout(authenticate,0);}
});
async function paginated(makeQuery){
  const out=[];const pageSize=500;
  for(let from=0; ;from+=pageSize){
    const {data,error}=await makeQuery().range(from,from+pageSize-1);
    if(error)throw error;
    const page=data||[];out.push(...page);
    if(page.length<pageSize)return out;
    if(from>=1000000)throw Error('Result limit reached; a complete report could not be loaded.');
  }
}
async function load(message='',forceStripe=false){
  if(!userId)return;
  const epoch=++loadEpoch,owner=userId;
  adminControls(false);$('loadFailure').hidden=true;status('Loading financial records and Stripe activity…');$('report').hidden=true;
  loaded=false;
  try{
    const [o,en,d,r,s,stripeResult,recon,names]=await Promise.all([
      paginated(()=>sb.rpc('hff_financial_order_rows').order('sale_date').order('order_id')),
      paginated(()=>sb.from('hff_financial_entries').select('*').order('entry_date').order('id')),
      paginated(()=>sb.from('hff_financial_order_details').select('order_id,season_override,program_override,division_override,tax_cents').order('order_id')),
      paginated(()=>sb.rpc('hff_financial_rep_sessions').order('paid_date').order('checkout_reference')),
      sb.from('hff_financial_settings').select('monitor_threshold_cents').eq('id',1).single(),
      fetchStripe(forceStripe),
      paginated(()=>sb.from('hff_financial_stripe_reconciliations').select('*').order('transaction_id')),
      paginated(()=>sb.rpc('hff_financial_reconciliation_order_names').order('order_id'))
    ]);
    if(s.error||!s.data)throw s.error||Error('Financial settings are missing.');
    if(epoch!==loadEpoch||owner!==userId)return;
    orders=o;entries=en;details=d;repSessions=r;reconciliations=recon;orderNames=new Map(names.map(n=>[n.order_id,n.player_name||'']));thresholdCents=Number(s.data.monitor_threshold_cents);
    stripeError=stripeResult.error||"";if(stripeResult.snapshot)stripeSnapshot=stripeResult.snapshot;setRows();
    loadedAt=new Intl.DateTimeFormat('en-CA',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Toronto'}).format(new Date());
    initFilters();loaded=true;$('report').hidden=false;adminControls(true);render();status(message,message?'ok':'');
  }catch(e){if(epoch===loadEpoch&&owner===userId)fail('Financial data could not load: '+(e.message||'Unknown error'));}
}
function initFilters(){
  const current=Number(M.today().slice(0,4));
  if(!initializedFilters){
    fill($('program'),M.PROGRAMS,['all','All programs']);$('program').value='all';
    $('mode').value='calendar';$('quarter').value='all';initializedFilters=true;populateYears(String(current));
  }else populateYears($('year').value);
  $('threshold').value=dollars(thresholdCents);
}
function populateYears(preferred){
  const current=Number(M.today().slice(0,4)),seasonMode=$('mode').value==='season';
  const years=new Set([current,current+1,current-1]);
  for(const r of rows){const y=seasonMode?r.season:Number(r.date.slice(0,4));if(Number.isInteger(y)&&y>=2000&&y<=2100)years.add(y);}
  const options=[...years].sort((a,b)=>b-a).map(y=>[String(y),String(y)]);
  if(seasonMode)options.push(['unassigned','Unassigned season']);
  fill($('year'),options);
  const fallback=seasonMode?Math.max(current,...rows.filter(r=>r.season).map(r=>r.season)):current;
  $('year').value=options.some(v=>v[0]===String(preferred))?String(preferred):String(fallback);
  $('yearWrap').hidden=$('mode').value==='all';
  $('quarterWrap').hidden=$('mode').value!=='calendar';
  $('yearLabel').textContent=seasonMode?'League season':'Calendar year';
}
function filters(){return {mode:$('mode').value,year:$('year').value,quarter:$('quarter').value,program:$('program').value};}
function matches(r,f){return M.inPeriod(r,f)&&(f.program==='all'||r.program===f.program);}
function table(target,heads,body,empty='No recorded transactions.'){
  $(target).innerHTML='<table><thead><tr>'+heads.map(h=>'<th'+(typeof h==='object'&&h.n?' class="num"':'')+'>'+esc(typeof h==='object'?h.t:h)+'</th>').join('')+'</tr></thead><tbody>'+(body.length?body.join(''):'<tr><td colspan="'+heads.length+'" class="empty">'+esc(empty)+'</td></tr>')+'</tbody></table>';
}
const td=(s,cls='')=>'<td'+(cls?' class="'+cls+'"':'')+'>'+s+'</td>';
const cell=(s,cls='')=>td(esc(s),cls);
const num=n=>cell(money(n),'num');
const nh=t=>({t,n:true});
const row=(...cells)=>'<tr>'+cells.join('')+'</tr>';
const tag=(s,kind='')=>'<span class="tag '+kind+'">'+esc(s)+'</span>';
const action=(label,name,id,cls='')=>'<button class="btn light mini '+cls+'" type="button" data-action="'+esc(name)+'" data-id="'+esc(id)+'">'+esc(label)+'</button>';
function totalsList(el,values){$(el).innerHTML=values.map(([l,v])=>'<div class="subtotal"><span>'+esc(l)+'</span><strong>'+esc(v)+'</strong></div>').join('');}
function showTab(tab){
  selectedTab=tab;
  for(const el of document.querySelectorAll('.tab'))el.setAttribute('aria-selected',String(el.dataset.tab===tab));
  for(const el of document.querySelectorAll('.pane'))el.hidden=el.id!==tab;
}
$('tabs').onclick=e=>{const b=e.target.closest('[data-tab]');if(b)showTab(b.dataset.tab);};
function render(){
  if(!loaded)return;
  const f=filters();chosen=rows.filter(r=>matches(r,f));const s=M.summarize(chosen);
  const title=f.mode==='all'?'All recorded dates':f.mode==='season'?(f.year==='unassigned'?'Unassigned season':f.year+' league season'):(f.year+(f.quarter==='all'?' calendar year':' Q'+f.quarter));
  $('scopeLabel').textContent=title+(f.program==='all'?' · All programs':' · '+f.program);
  $('asOf').textContent='Loaded '+loadedAt+' ET';
  const items=[
    ['Net revenue',s.netRevenue,'After refunds and entered sales tax'],
    ['Operating costs',s.operatingCosts,'After verified recoverable tax'],
    ['Recorded operating result',s.result,'Not final accounting profit',s.result>=0?'pos':'neg'],
    ['Operating margin',pct(s.margin),'Result ÷ net revenue']
  ];
  $('stats').innerHTML=items.map(([l,v,h,c])=>{
    const value=esc(typeof v==='number'?money(v):v);
    if(l==='Operating costs')return '<button type="button" class="tile cost-link" data-cost-drilldown="true" aria-label="Operating costs '+value+'; view breakdown"><span class="eyebrow">'+esc(l)+'</span><span class="value">'+value+'</span><span class="caption">'+esc(h)+'</span><span class="cost-cta">View breakdown →</span></button>';
    return '<article class="tile"><div class="eyebrow">'+esc(l)+'</div><div class="value '+(c||'')+'">'+value+'</div><div class="caption">'+esc(h)+'</div></article>';
  }).join('');
  const warnings=M.refundWarnings(rows).length;
  const duplicateCount=stripeReport.excluded.size;
  const repMissing=missingRep().length;
  const synced=stripeSnapshot?new Date(stripeSnapshot.syncedAt).toLocaleString('en-CA',{timeZone:'America/Toronto'}):'';
  $('stripeStatus').className='status '+(stripeError||!stripeSnapshot?'error':'ok');
  $('stripeStatus').textContent=stripeError?(stripeSnapshot?'Stripe refresh failed. Showing last successful snapshot ('+synced+' ET); totals may be stale. ':'Stripe not synchronized. Showing website and manual records only; additional income, fees and refunds may be missing. ')+stripeError:'Stripe synchronized '+synced+' ET · '+stripeReport.verified.size+' matched website charge(s) · '+stripeReport.autoCount+' automatic financial entries.';
  $('reportNotice').innerHTML='<strong>Recorded figures, not final accounting profit.</strong> '+(stripeSnapshot?'Stripe charge amounts, fees and refund/dispute activity are reconciled without modifying orders. ':'Stripe fees and refunds are not confirmed. ')+esc(s.unknownTaxOrders+' receipt(s) have no confirmed tax split. '+stripeReport.issues.length+' Stripe item(s) need review across all dates.')+(warnings?' '+esc(warnings+' marked refund(s) need verification.'):'')+(repMissing?' '+esc(repMissing+' paid Rep checkout(s) need verification.'):'')+(duplicateCount?' '+esc(duplicateCount+' overlapping manual entry(s) excluded from totals; originals retained.'):'')+' <button class="btn light mini no-print" data-tab-jump="tax" type="button">Review reconciliation</button>';
  const programs=M.groups(chosen,r=>r.program).sort((a,b)=>b.netRevenue-a.netRevenue);
  const max=Math.max(1,...programs.map(g=>Math.max(0,g.netRevenue)));
  $('revenueBars').innerHTML=programs.some(g=>g.gross||g.refunds)?programs.filter(g=>g.gross||g.refunds).map(g=>'<div class="bar-row"><span>'+esc(g.name)+'</span><div class="bar-track"><div class="bar-fill" style="width:'+Math.max(0,Math.min(100,100*g.netRevenue/max))+'%"></div></div><span class="bar-val">'+esc(money(g.netRevenue))+'</span></div>').join(''):'<div class="muted">No revenue recorded for this period.</div>';
  totalsList('cashSummary',[
    ['Gross recorded receipts',money(s.gross)],['Refunds / dispute activity',money(s.refunds)],['Net GST/HST collected',money(s.netTaxCollected)],
    ['Operating costs paid (gross)',money(s.expenseGross)],['Of which: payment fees',money(s.fees)],['Verified recoverable tax',money(s.recoverable)],
    ['GST/HST remitted',money(s.remitted)],['GST/HST refunds received',money(s.authorityRefund)],['Recorded net cash movement',money(s.cashMovement)]
  ]);
  table('programTable',['Program',nh('Gross receipts'),nh('Refunds'),nh('Net revenue'),nh('Costs'),nh('Result'),nh('Margin')],programs.map(g=>row(cell(g.name),num(g.gross),num(g.refunds),num(g.netRevenue),num(g.operatingCosts),num(g.result),cell(pct(g.margin),'num'))));
  const house=M.groups(chosen.filter(r=>r.program==='House League'),r=>r.division||'Unassigned division').sort((a,b)=>(parseInt(a.name.slice(1))||999)-(parseInt(b.name.slice(1))||999));
  table('divisionTable',['Division',nh('Paid registrations'),nh('Net revenue'),nh('Allocated costs')],house.map(g=>row(cell(g.name),cell(g.houseRegistrations,'num'),num(g.netRevenue),num(g.operatingCosts))));
  const categories=M.groups(chosen.filter(r=>['expense','fee'].includes(r.kind)),r=>r.category||'Other').sort((a,b)=>b.expenseGross-a.expenseGross);
  table('expenseTable',['Category',nh('Gross paid'),nh('Net cost')],categories.map(g=>row(cell(g.name),num(g.expenseGross),num(g.operatingCosts))));
  const products=M.productSummary(chosen);
  $('productWarning').textContent=products.unmatchedOrders?products.unmatchedOrders+' shop order(s) with '+money(products.unmatched)+' in recorded pre-tax receipts could not be assigned exactly to product values. Those receipts remain in Shop revenue.':'';
  table('productTable',['Product',nh('Paid quantity'),nh('Reconciled gross product value'),nh('Unmatched quantity')],products.products.map(g=>row(cell(g.name,'wrap-text'),cell(g.quantity,'num'),num(g.value),cell(g.unmatchedQuantity,'num'))));
  const seasons=M.groups(rows,r=>r.season==null?'Unassigned':String(r.season)).sort((a,b)=>b.name.localeCompare(a.name));
  table('seasonTable',['Season',nh('Paid House registrations'),nh('Net revenue'),nh('Operating costs'),nh('Result'),nh('Margin')],seasons.map(g=>row(cell(g.name),cell(g.houseRegistrations,'num'),num(g.netRevenue),num(g.operatingCosts),num(g.result),cell(pct(g.margin),'num'))));
  renderTransactions();renderLedger();renderTax(s);showTab(selectedTab);
}
function searchMatch(r,searchText){const q=searchText.trim().toLowerCase();return !q||[r.reference,r.description,r.counterparty,r.program,r.category,r.season,r.orderId,r.checkoutReference,r.paymentReference,r.division].join(' ').toLowerCase().includes(q);}
function paginate(list,requested,size,target,kind){
  const max=Math.max(1,Math.ceil(list.length/size)),page=Math.max(1,Math.min(requested,max)),start=(page-1)*size,end=Math.min(start+size,list.length);
  if(kind==='tx')txPage=page;else ledgerPage=page;
  $(target).innerHTML='<span class="muted">'+(list.length?(start+1)+'–'+end+' of '+list.length:'0 entries')+'</span><div class="actions"><button class="btn light mini" data-page="'+kind+'" data-step="-1" '+(page===1?'disabled':'')+'>Previous</button><span class="muted">Page '+page+' / '+max+'</span><button class="btn light mini" data-page="'+kind+'" data-step="1" '+(page===max?'disabled':'')+'>Next</button></div>';
  return list.slice(start,end);
}
function stripePaymentLink(t){
  const pi=t?.paymentIntentId||'',ch=t?.sourceId||t?.chargeId||'';
  const id=/^pi_[A-Za-z0-9_]+$/.test(pi)?pi:/^ch_[A-Za-z0-9_]+$/.test(ch)?ch:null;
  return id?'<a class="ledger-detail-link" href="https://dashboard.stripe.com/payments/'+esc(id)+'" target="_blank" rel="noopener noreferrer">View in Stripe ↗</a>':'';
}
function renderTransactions(){
  const kind=$('kindFilter').value;
  const list=chosen.filter(r=>(kind==='all'||kind===r.kind)&&searchMatch(r,$('search').value));
  const page=paginate(list,txPage,Number($('txPageSize').value),'txPager','tx');
  table('transactionTable',['Date','Type','Reference / description','Program','Season',nh('Amount'),nh('GST/HST'), 'Actions'],
    page.map(r=>row(cell(r.date),td(tag(r.reconciled?r.category:r.source==='Stripe sync'&&r.kind==='sale'?'Stripe sale':labels[r.kind]||r.kind)+(r.stripeVerified?' '+tag('Stripe','ok'):'')),cell([r.reference,r.orderId&&r.source==='Stripe sync'?'Order '+(orders.find(o=>o.order_id===r.orderId)?.order_no||r.orderId):'',r.description||r.category].filter(Boolean).join(' · '),'wrap-text'),
      cell(r.program+(r.division?' · '+r.division:'')),cell(r.season??'—'),num(r.amount),cell(!r.taxKnown?'Unknown':money(r.tax),'num'),
      td(r.source==='Stripe sync'?tag('Automatic','ok'):r.kind==='sale'?action('Details','details',r.id)+(r.stripeVerified?'':' '+action('Refund','refund',r.id)+' '+action('Fee','fee',r.id)):action('Edit','edit',r.id)+(r.receiptPath?' '+action('Receipt','receipt',r.id):'')))));
}
const isOperating=r=>r.kind==='expense'||r.kind==='fee';
function renderCostBreakdown(){
  const costRows=chosen.filter(isOperating);
  const total=M.summarize(costRows);
  const automatic=M.summarize(costRows.filter(r=>r.source==='Stripe sync'));
  const manual=M.summarize(costRows.filter(r=>r.source==='Manual ledger'));
  $('costBreakdownTotals').innerHTML=[
    ['Automatic Stripe costs (gross)',automatic.expenseGross],
    ['Manual expenses (gross)',manual.expenseGross],
    ['Total operating costs (net)',total.operatingCosts]
  ].map(([l,v])=>'<div class="tile"><div class="eyebrow">'+esc(l)+'</div><div class="value">'+esc(money(v))+'</div></div>').join('');
  const groups=new Map();
  for(const r of costRows){const key=r.category||'Other';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
  const items=[...groups].map(([category,rs])=>({category,rs,...M.summarize(rs)})).sort((a,b)=>b.operatingCosts-a.operatingCosts||a.category.localeCompare(b.category));
  const cells=items.map(g=>row(cell(g.category),num(M.summarize(g.rs.filter(r=>r.source==='Stripe sync')).expenseGross),num(M.summarize(g.rs.filter(r=>r.source==='Manual ledger')).expenseGross),num(g.expenseGross),num(g.recoverable),num(g.operatingCosts)));
  cells.push('<tr class="cost-total">'+cell('Total')+num(automatic.expenseGross)+num(manual.expenseGross)+num(total.expenseGross)+num(total.recoverable)+num(total.operatingCosts)+'</tr>');
  table('costBreakdownTable',['Expense category',nh('Automatic · Stripe'),nh('Manual'),nh('Gross cost'),nh('Recoverable tax'),nh('Net cost')],cells);
}
function ledgerRows(){
  const f=filters(),entryRows=rows.filter(r=>r.source==='Manual ledger'),byId=new Map(entryRows.map(r=>[r.id,r])),duplicateIds=stripeReport.excluded;
  const orderMap=new Map(orders.map(o=>[o.order_id,o]));
  const manual=entries.map(e=>{
    const active=byId.get(e.id),o=orderMap.get(e.order_id);
    const r=active||{id:e.id,date:e.entry_date,kind:e.entry_type,program:o?.program||e.program,season:o?(o.season??e.season):e.season,
      category:e.category,description:e.description,counterparty:e.counterparty,reference:e.reference,orderId:e.order_id||'',amount:e.amount_cents,tax:e.tax_cents,taxKnown:true,recoverable:e.recoverable_tax_cents||0,division:e.division,receiptPath:e.receipt_path};
    return {...r,source:'Manual ledger',orderNumber:o?.order_no||'',voidedAt:e.voided_at,voidReason:e.void_reason,duplicate:duplicateIds.get(e.id)||'',included:!!active&&!e.voided_at&&!duplicateIds.has(e.id)};
  });
  // Only non-sale automatic activity belongs in the expense and adjustment ledger.
  // Use reconciled report rows (never the raw Stripe feed) to avoid duplicate or excluded amounts.
  const automatic=rows.filter(r=>r.source==='Stripe sync'&&r.kind!=='sale').map(r=>({...r,orderNumber:orderMap.get(r.orderId)?.order_no||'',included:true}));
  const kind=$('ledgerKind').value,source=$('ledgerSource').value;
  return [...manual,...automatic].filter(r=>matches(r,f)
    &&(!r.voidedAt||$('includeVoids').checked)
    &&(kind==='all'||(kind==='operating'?isOperating(r)&&r.included:kind===r.kind))
    &&(source==='all'||(source==='stripe'?r.source==='Stripe sync':r.source==='Manual ledger'))
    &&(searchMatch(r,$('ledgerSearch').value)||String(r.orderNumber||'').toLowerCase().includes($('ledgerSearch').value.trim().toLowerCase())))
    .sort((a,b)=>b.date.localeCompare(a.date)||String(a.id).localeCompare(String(b.id)));
}
function renderLedger(){
  renderCostBreakdown();
  const operating=$('ledgerKind').value==='operating';
  $('includeVoids').disabled=operating;
  if(operating)$('includeVoids').checked=false;
  const list=ledgerRows(),page=paginate(list,ledgerPage,50,'ledgerPager','ledger');
  const includedCosts=list.filter(r=>r.included&&isOperating(r));
  $('ledgerScopeNote').textContent=(operating?'Included operating costs only. ':'')+'Net operating costs in these filtered entries: '+money(M.summarize(includedCosts).operatingCosts)+'.'+(operating?' Excluded/voided entries are available under All entries.':'');
  table('ledgerTable',['Date','Type / status','Category','Source','Supplier / description','Program','Season',nh('Gross amount'),nh('GST/HST'),nh('Net cost'),'Actions'],
    page.map(r=>row(cell(r.date),td(tag(labels[r.kind]||r.kind)+(r.voidedAt?' '+tag('Voided','bad'):r.duplicate?' '+tag('Excluded: '+r.duplicate,'warn'):'')),
      cell(r.category),td(r.source==='Stripe sync'?tag('Automatic · Stripe','ok'):tag('Manual')),
      cell([r.counterparty,r.description,r.orderNumber?'Order '+r.orderNumber:'',r.reference,r.voidReason].filter(Boolean).join(' · '),'wrap-text'),cell(r.program),cell(r.season??'—'),num(r.amount),cell(r.taxKnown===false?'Unknown':money(r.tax),'num'),cell(r.included&&isOperating(r)?money(r.amount-(r.recoverable||0)):'—','num'),
      td(r.source==='Stripe sync'?tag('Read-only','ok'):(r.receiptPath?action('Receipt','receipt',r.id)+' ':'')+(r.voidedAt?'':action('Edit','edit',r.id)+' '+action('Void','void',r.id,'danger'))))),
    'No entries match the selected period and filters.');
}
function openOperatingCosts(){
  if(!loaded)return;
  $('ledgerKind').value='operating';$('ledgerSearch').value='';$('ledgerSource').value='all';$('includeVoids').checked=false;ledgerPage=1;
  renderLedger();showTab('ledger');
  $('costBreakdownHeading').scrollIntoView?.({block:'start',behavior:'smooth'});
}
function renderTax(s){
  const f=filters(),year=f.mode==='calendar'?Number(f.year):Number(M.today().slice(0,4)),m=M.monitor(rows,year);
  const cards=[['Current quarter to date',m.current.quarter],['Current + prior 3 calendar quarters',m.current.rolling]];
  $('thresholdCards').innerHTML=cards.map(([l,v])=>'<div class="tile"><div class="eyebrow">'+esc(l)+'</div><div class="value">'+esc(money(v))+'</div><div class="meter"><span class="'+(v>=thresholdCents*.85?'warn':'')+'" style="width:'+Math.min(100,Math.max(0,100*v/thresholdCents))+'%"></span></div><div class="caption">'+esc(pct(v/thresholdCents)+' of '+money(thresholdCents))+' '+(v>thresholdCents?tag('Above monitoring amount','warn'):'')+'</div></div>').join('');
  table('quarterTable',['Calendar quarter',nh('Recorded receipts before refunds'),nh('Rolling 4-quarter total'),'Monitor'],m.quarters.map(q=>row(cell(q.label),cell(q.future?'—':money(q.quarter),'num'),cell(q.future?'—':money(q.rolling),'num'),td(q.future?'Future quarter':q.quarter>thresholdCents||q.rolling>thresholdCents?tag('Above amount','warn'):tag('Below / at amount','ok')))));
  totalsList('taxSummary',[['GST/HST included in receipts',money(s.taxCollected)],['GST/HST returned with refunds',money(s.taxReturned)],['Net collected',money(s.netTaxCollected)],['GST/HST included in expenses / fees',money(s.expenseTax)],['Verified recoverable amount',money(s.recoverable)],['Remittances paid',money(s.remitted)],['Refunds received from tax authority',money(s.authorityRefund)],['Recorded period tax movement',money(s.trackedTaxBalance)]]);
  const warnings=M.refundWarnings(rows),rep=missingRep(),excluded=orders.filter(o=>!M.eligibleOrder(o));
  const all=M.summarize(rows),unassigned=rows.filter(r=>r.season==null).length,dupes=stripeReport.excluded.size;
  $('reconcileSummary').innerHTML='<div class="notice"><p>Stripe payouts are transfers, not new income. Account scope: '+esc(stripeScope?'All eligible CAD Stripe activity (HFF-only account)':'Matched HFF activity only')+'. Compare with Stripe payout reports, bank records and expenses. Unknown tax is not estimated; Stripe fee tax is not assumed recoverable. '+esc(stripeSnapshot?'Stripe data is read-only.':'Stripe has not synchronized; review fees and refunds before relying on totals.')+'</p><p>'+esc('Fees recorded: '+money(all.fees)+' · Refunds / disputes: '+money(all.refunds)+' · Receipts without confirmed tax: '+all.unknownTaxOrders+' · Entries without season: '+unassigned+' · Manual overlaps excluded: '+dupes)+'</p></div>';
  $('stripeIssueCount').textContent=stripeReport.issues.length;
  const candidateIds=new Set(stripeReport.candidates.map(t=>t.id));
  const reconciledIds=new Set(stripeReport.reconciled.map(r=>r.transaction_id));
  table('stripeIssueTable',['Date','Category / reference','Currency','Amount','Fee','Reason','Actions'],stripeReport.issues.map(t=>row(
    cell(t.date),td(esc([t.category,t.reference].filter(Boolean).join(' · '))+(stripePaymentLink(t)?'<div>'+stripePaymentLink(t)+'</div>':''),'wrap-text'),
    cell(t.currency),cell(t.amount==null?'—':t.currency==='CAD'?money(t.amount):t.amount+' minor units','num'),cell(t.fee==null?'—':t.currency==='CAD'?money(t.fee):t.fee+' minor units','num'),
    cell(t.reason,'wrap-text'),td(candidateIds.has(t.reference)&&!stripeError?action(reconciledIds.has(t.reference)?'Edit reconciliation':'Reconcile','reconcile',t.reference):'—')
  )),stripeSnapshot?'No Stripe reconciliation issues identified.':'Stripe data has not synchronized.');
  $('savedReconCount').textContent=stripeReport.reconciled.length;
  table('savedReconTable',['Payment date','Payment / classification','Linked registration or program',nh('Amount'),'Status','Actions'],stripeReport.reconciled.map(r=>{
    const o=orders.find(o=>o.order_id===r.order_id);
    return row(cell(r.payment_date),td(esc(r.transaction_id)+'<div class="muted">'+esc(r.classification==='registration_payment'?'Additional registration payment':'Other income')+'</div>'+(stripePaymentLink(r.transaction)?'<div>'+stripePaymentLink(r.transaction)+'</div>':''),'wrap-text'),
      cell(o?registrationLabel(o):[r.program,r.season,r.division].filter(Boolean).join(' · '),'wrap-text'),num(r.amount_cents),
      td(r.applied?tag(stripeError?'Last snapshot':'Reconciled',stripeError?'warn':'ok'):tag('Not applied','warn')),
      td((candidateIds.has(r.transaction_id)&&!stripeError?action('Edit','reconcile',r.transaction_id)+' ':'')+action('Undo','undo-reconcile',r.transaction_id,'danger')));
  }),'No saved Stripe reconciliations.');


  $('refundCount').textContent=warnings.length;$('repCount').textContent=rep.length;$('excludedCount').textContent=excluded.length;
  table('refundTable',['Order','Date','Program',nh('Original charge'),'Action'],warnings.map(r=>row(cell(r.reference),cell(r.date),cell(r.program),num(r.amount),td(action('Record actual refund','refund',r.id)))),'No flagged orders without a linked refund entry.');
  table('repTable',['Checkout reference','Paid date',nh('Applications'),'Action'],rep.map(r=>row(cell(r.checkout_reference,'wrap-text'),cell(r.paid_date||'Check Stripe'),cell(r.applications,'num'),td(action('Record verified income','rep',r.checkout_reference)))),'No unreconciled Rep tryout checkouts.');
  table('excludedTable',['Order','Date','Status','Currency','Amount','Reason'],excluded.map(o=>row(cell(o.order_no||o.order_id),cell(o.sale_date),cell(o.order_status),cell(o.currency||'Missing'),cell(o.gross_cents===null?'Missing':dollars(o.gross_cents)),cell(String(o.checkout_reference||'').startsWith('cs_test_')?'Stripe test mode':String(o.currency||'').toLowerCase()!=='cad'?'Not confirmed CAD':!Number.isSafeInteger(o.gross_cents)||o.gross_cents<0?'Invalid amount':'Unsupported status / date'))),'No orders excluded.');
}
function registrationLabel(o){
  return ['Order '+(o.order_no||o.order_id),orderNames.get(o.order_id),o.program,o.division||'Unassigned division',o.season?'Season '+o.season:'Unassigned season',o.sale_date,money(o.gross_cents)].filter(Boolean).join(' · ');
}
function currentReconcileTx(){return stripeReport?.candidates.find(t=>t.id===reconcileId);}
function updateReconcileOrders(preferred){
  const search=$('reconcileOrderSearch').value.trim().toLowerCase();
  const current=preferred??$('reconcileOrder').value;
  const options=orders.filter(S.eligibleRegistration).filter(o=>!search||registrationLabel(o).toLowerCase().includes(search)||(current&&o.order_id===current))
    .sort((a,b)=>b.sale_date.localeCompare(a.sale_date)||String(b.order_no).localeCompare(String(a.order_no))).map(o=>[o.order_id,registrationLabel(o)]);
  fill($('reconcileOrder'),options,['','Select original registration']);
  $('reconcileOrder').value=options.some(([id])=>id===current)?current:'';
  updateReconcileOrderSummary();
}
function updateReconcileOrderSummary(){
  const o=orders.find(o=>o.order_id===$('reconcileOrder').value),t=currentReconcileTx();
  $('reconcileOrderSummary').hidden=!o||!t;
  if(!o||!t){$('reconcileOrderSummary').textContent='';return;}
  const other=rows.filter(r=>r.reconciled&&r.orderId===o.order_id&&r.reconciliationId!==t.id).reduce((sum,r)=>sum+r.amount,0);
  const original=rows.find(r=>r.kind==='sale'&&r.orderId===o.order_id)?.amount??o.gross_cents;
  $('reconcileOrderSummary').textContent=registrationLabel(o)+' · Original receipt '+money(original)+' + other linked payments '+money(other)+' + this payment '+money(t.amount)+' = '+money(original+other+t.amount)+' gross registration receipts, before refunds. One existing registration.';
}
function reconcileTypeChanged(){
  const linked=$('reconcileType').value==='registration_payment';
  $('reconcileRegistrationFields').hidden=!linked;$('reconcileIncomeFields').hidden=linked;
  $('reconcileOrder').required=linked;$('reconcileProgram').required=!linked;
}
function openReconcile(id){
  if(!loaded||busy||stripeError||!stripeSnapshot)return;
  const t=stripeReport.candidates.find(t=>t.id===id);if(!t)return;
  reconcileId=id;
  const saved=reconciliations.find(r=>r.transaction_id===id&&r.active!==false);
  $('reconcileForm').reset();dialogStatus('reconcileStatus','');
  $('reconcilePaymentSummary').textContent=money(t.amount)+' received · '+t.date+' · Stripe fee '+money(t.fee)+' · '+t.id+(t.possibleDuplicate?' · Possible duplicate website receipt: verify this is an additional payment.':'');
  $('reconcilePaymentLink').innerHTML=stripePaymentLink(t)||'Find this balance transaction in Stripe using its reference above.';
  $('reconcileType').value=saved?.classification||'registration_payment';
  $('reconcileOrderSearch').value='';$('reconcileCorrectDivision').value='';
  $('reconcileProgram').value=saved?.program||'Sponsorship';$('reconcileSeason').value=saved?.season??'';$('reconcileDivision').value=saved?.division||'';
  $('reconcileTax').value=dollars(saved?.tax_cents??t.taxCents);$('reconcileNotes').value=saved?.notes||'';$('reconcileConfirmed').checked=false;
  updateReconcileOrders(saved?.order_id||'');reconcileTypeChanged();
  $('reconcileDialog').showModal();
}
$('reconcileType').onchange=reconcileTypeChanged;
$('reconcileOrderSearch').addEventListener('input',()=>updateReconcileOrders());
$('reconcileOrder').onchange=()=>{$('reconcileCorrectDivision').value='';updateReconcileOrderSummary();};
$('reconcileForm').addEventListener('submit',async e=>{
  e.preventDefault();if(busy||!loaded||stripeError)return;
  try{
    const t=currentReconcileTx();if(!t)throw Error('Payment is no longer available. Refresh Stripe.');
    if(!$('reconcileConfirmed').checked)throw Error('Verify the payment in Stripe first.');
    const classification=$('reconcileType').value,linked=classification==='registration_payment';
    const o=linked?orders.find(o=>o.order_id===$('reconcileOrder').value):null;
    if(linked&&(!o||!S.eligibleRegistration(o)))throw Error('Select the original paid registration.');
    const tax=M.cents($('reconcileTax').value,true);
    if(tax!==null&&tax>t.amount)throw Error('Verified tax cannot exceed this payment.');
    const corrected=linked?$('reconcileCorrectDivision').value.trim()||null:null;
    if(corrected&&corrected!==o.division&&!confirm('Change the original registration’s financial reporting division from '+(o.division||'unassigned')+' to '+corrected+'? The actual player/team assignment is not changed.'))return;
    const stored={p_transaction_id:t.id,p_classification:classification,p_order_id:o?.order_id||null,p_program:linked?null:$('reconcileProgram').value,
      p_season:linked?null:getSeason('reconcileSeason'),p_division:linked?null:$('reconcileDivision').value.trim()||null,
      p_amount_cents:t.amount,p_payment_date:t.date,p_tax_cents:tax,p_notes:$('reconcileNotes').value.trim(),p_correct_order_division:corrected};
    busy=true;$('saveReconcile').disabled=true;dialogStatus('reconcileStatus','Saving…');
    const {error}=await sb.rpc('hff_financial_save_stripe_reconciliation',stored);if(error)throw error;
    $('reconcileDialog').close();await load('Stripe payment reconciliation saved. No Stripe payment or registration was changed.');
  }catch(err){dialogStatus('reconcileStatus',err.message||'Could not save reconciliation.');}
  finally{busy=false;$('saveReconcile').disabled=false;}
});
async function undoReconcile(id){
  if(busy||!loaded||!reconciliations.some(r=>r.transaction_id===id&&r.active!==false))return;
  if(!confirm('Undo this financial mapping? The payment returns to the review list. Any separately saved original order division correction will remain. Stripe payments and registrations are unchanged.'))return;
  busy=true;
  try{const {error}=await sb.rpc('hff_financial_undo_stripe_reconciliation',{p_transaction_id:id});if(error)throw error;await load('Reconciliation undone.');}
  catch(err){status(err.message||'Could not undo reconciliation.','error');}finally{busy=false;}
}
function getSeason(id){const v=$(id).value.trim();if(!v)return null;const n=Number(v);if(!Number.isInteger(n)||n<2000||n>2100)throw Error('Enter a valid league season (2000–2100).');return n;}
function setLinkedOrder(){
  const type=$('entryType').value,order=orders.find(o=>o.order_id===$('entryOrder').value);
  if(!['refund','fee'].includes(type)){$('entryOrder').value='';$('entryOrder').disabled=true;$('orderHint').textContent='No order link for this entry type.';return;}
  $('entryOrder').disabled=false;
  if(order){
    $('entryProgram').value=order.program||'Unclassified';$('entrySeason').value=order.season??'';$('entryDivision').value=order.division||'';
    const prior=entries.filter(e=>!e.voided_at&&e.entry_type==='refund'&&e.order_id===order.order_id&&e.id!==entryId).reduce((a,e)=>a+e.amount_cents,0);
    $('orderHint').textContent='Original charge '+money(order.gross_cents)+'; previously recorded linked refunds '+money(prior)+'. Record only the actual '+(type==='refund'?'refund':'Stripe fee')+'.';
  }else $('orderHint').textContent='Optional. Use this link for an order-specific refund or fee; leave blank for a verified aggregate.';
}
function entryTypeChanged(resetCategory=false){
  const kind=$('entryType').value;
  $('taxFields').hidden=!['expense','fee','income','refund'].includes(kind);
  $('recoverableField').hidden=!['expense','fee'].includes(kind);
  if(resetCategory)$('entryCategory').value=defaults[kind]||'';
  $('amountLabel').textContent=kind==='refund'?'Actual refunded amount (CAD)':kind==='fee'?'Actual fee paid (CAD)':kind==='income'?'Total received (CAD)':'Total amount paid / received (CAD)';
  setLinkedOrder();
}
function openEntry(kind='expense',id=null,linked=null,session=null){
  if(!loaded||busy)return;
  entryOriginal=id?entries.find(e=>e.id===id):null;entryId=entryOriginal?.id||null;
  if(id&&(!entryOriginal||entryOriginal.voided_at))return;
  const e=entryOriginal;
  $('entryForm').reset();dialogStatus('entryStatus','');$('entryTitle').textContent=e?'Edit '+labels[e.entry_type]:kind==='expense'?'Add Expense':'Add '+labels[kind];
  fill($('entryOrder'),orders.filter(M.eligibleOrder).sort((a,b)=>b.sale_date.localeCompare(a.sale_date)).map(o=>[o.order_id,(o.order_no||o.order_id)+' · '+o.sale_date+' · '+money(o.gross_cents)+' · '+o.program]),['','None / aggregate entry']);
  $('entryType').value=e?.entry_type||kind;$('entryDate').max=M.today();$('entryDate').value=e?.entry_date||session?.paid_date||M.today();
  $('entryProgram').value=e?.program|| (session?'Rep Tryouts':kind==='income'?'Sponsorship':'General overhead');
  $('entrySeason').value=e?.season??session?.season??(filters().mode==='season'&&filters().year!=='unassigned'?filters().year:'');
  $('entryDivision').value=e?.division||'';$('entryCategory').value=e?.category||(session?'Rep tryout payment':defaults[kind]||'');
  $('entryAmount').value=dollars(e?.amount_cents);$('entryTax').value=dollars(e?.tax_cents??0);$('entryRecoverable').value=dollars(e?.recoverable_tax_cents??0);
  $('entryCounterparty').value=e?.counterparty||'';$('entryReference').value=e?.reference||session?.checkout_reference||'';
  $('entryOrder').value=e?.order_id||linked||'';$('entryDescription').value=e?.description||(session?'Verified Stripe total for '+session.applications+' tryout application(s).':'');
  $('existingReceipt').innerHTML=e?.receipt_path?action('Open current receipt','receipt',e.id)+' <span class="muted">Uploading a new file replaces the receipt link.</span>':'';
  const cats=[...new Set([...categories,...entries.map(e=>e.category).filter(Boolean)])].sort();$('categories').replaceChildren(...cats.map(v=>opt(v)));
  entryTypeChanged();$('entryDialog').showModal();
}
async function saveEntry(e){
  e.preventDefault();if(busy||!loaded)return;
  const owner=userId,token=authEpoch;let filePath=entryOriginal?.receipt_path||null;
  try{
    const kind=$('entryType').value,amount=M.cents($('entryAmount').value);
    const tax=['expense','fee','income','refund'].includes(kind)?M.cents($('entryTax').value||'0'):0;
    const recoverable=['expense','fee'].includes(kind)?M.cents($('entryRecoverable').value||'0'):0;
    if(amount<=0||tax>amount||recoverable>tax)throw Error('Check the amount, included tax and recoverable tax.');
    const payload={entry_type:kind,entry_date:$('entryDate').value,program:$('entryProgram').value,
      season:getSeason('entrySeason'),division:$('entryDivision').value.trim()||null,category:$('entryCategory').value.trim(),
      amount_cents:amount,tax_cents:tax,recoverable_tax_cents:recoverable,counterparty:$('entryCounterparty').value.trim(),
      description:$('entryDescription').value.trim(),reference:$('entryReference').value.trim()||null,
      order_id:['refund','fee'].includes(kind)?$('entryOrder').value||null:null};
    if(!payload.category)throw Error('Enter a category.');
    if(!payload.entry_date||payload.entry_date>M.today())throw Error('Use the actual date, no later than today.');
    if(payload.order_id){
      const o=orders.find(o=>o.order_id===payload.order_id);if(!o||!M.eligibleOrder(o))throw Error('Select a valid website order.');
      payload.program=o.program;payload.season=o.season;payload.division=o.division;
      if(kind==='refund'){
        const prior=entries.filter(x=>x.id!==entryId&&!x.voided_at&&x.entry_type==='refund'&&x.order_id===o.order_id).reduce((a,x)=>a+x.amount_cents,0);
        if(prior+amount>o.gross_cents)throw Error('Recorded refunds would exceed the original charge.');
      }
    }
    busy=true;$('saveEntry').disabled=true;document.querySelectorAll('[data-close="entryDialog"]').forEach(b=>b.disabled=true);dialogStatus('entryStatus','Saving…');
    const file=$('entryReceipt').files[0];
    if(file){
      const types={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
      if(!types[file.type]||file.size>10485760||file.size===0)throw Error('Choose a non-empty PDF, JPG, PNG or WebP under 10 MB.');
      filePath='receipts/'+crypto.randomUUID()+'.'+types[file.type];
      const {error}=await sb.storage.from('hff-financial-receipts').upload(filePath,file,{contentType:file.type,upsert:false});if(error)throw error;
    }
    if(!userId||owner!==userId||token!==authEpoch)throw Error('Sign-in changed. Please reopen the entry.');
    payload.receipt_path=filePath;
    const query=entryId?sb.from('hff_financial_entries').update(payload).eq('id',entryId).is('voided_at',null):sb.from('hff_financial_entries').insert({...payload,id:crypto.randomUUID()});
    const {data,error}=await query.select('id').single();if(error||!data)throw error||Error('Entry could not be saved.');
    $('entryDialog').close();await load('Financial entry saved.');
  }catch(err){dialogStatus('entryStatus',err.message||'Could not save.');}
  finally{busy=false;$('saveEntry').disabled=false;document.querySelectorAll('[data-close="entryDialog"]').forEach(b=>b.disabled=false);}
}
$('entryForm').addEventListener('submit',saveEntry);
$('entryType').onchange=()=>entryTypeChanged(true);$('entryOrder').onchange=setLinkedOrder;
function openDetails(id){
  const o=orders.find(x=>x.order_id===id);if(!o||!loaded||busy)return;const d=details.find(x=>x.order_id===id);detailId=id;
  $('detailForm').reset();dialogStatus('detailStatus','');
  $('detailSummary').textContent='Order '+(o.order_no||id)+' · '+o.sale_date+' · '+money(o.gross_cents)+' · '+o.program+(o.division?' · '+o.division:'')+' · Season '+(o.season??'unassigned');
  $('detailProgram').value=d?.program_override||'';$('detailSeason').value=d?.season_override??'';$('detailDivision').value=d?.division_override||'';$('detailTax').value=dollars(d?.tax_cents);
  $('detailDialog').showModal();
}
$('detailForm').addEventListener('submit',async e=>{
  e.preventDefault();if(busy||!loaded)return;
  try{
    const o=orders.find(x=>x.order_id===detailId);if(!o)throw Error('Order not found.');
    const tax=M.cents($('detailTax').value,true);if(tax!==null&&tax>o.gross_cents)throw Error('GST/HST cannot exceed the total charge.');
    const value={order_id:detailId,program_override:$('detailProgram').value||null,season_override:getSeason('detailSeason'),division_override:$('detailDivision').value.trim()||null,tax_cents:tax};
    busy=true;$('saveDetails').disabled=true;document.querySelectorAll('[data-close="detailDialog"]').forEach(b=>b.disabled=true);
    const {data,error}=await sb.from('hff_financial_order_details').upsert(value,{onConflict:'order_id'}).select('order_id').single();if(error||!data)throw error||Error('Could not save.');
    $('detailDialog').close();await load('Reporting details saved. The website order was not changed.');
  }catch(err){dialogStatus('detailStatus',err.message||'Could not save.');}
  finally{busy=false;$('saveDetails').disabled=false;document.querySelectorAll('[data-close="detailDialog"]').forEach(b=>b.disabled=false);}
});
async function voidEntry(id){
  const e=entries.find(x=>x.id===id);if(!e||e.voided_at||busy)return;
  const reason=prompt('Void this manual financial entry? The original record remains in the ledger. Enter a reason:');
  if(!reason?.trim())return;
  busy=true;
  try{
    const {data,error}=await sb.from('hff_financial_entries').update({voided_at:new Date().toISOString(),void_reason:reason.trim().slice(0,1000)}).eq('id',id).is('voided_at',null).select('id').single();
    if(error||!data)throw error||Error('Entry could not be voided.');
    await load('Entry voided. No Stripe payment or original website order was changed.');
  }catch(err){status(err.message||'Could not void entry.','error');}
  finally{busy=false;}
}
async function openReceipt(id){
  const e=entries.find(x=>x.id===id);if(!e?.receipt_path||!loaded)return;
  const tab=window.open('about:blank','_blank');if(tab)tab.opener=null;
  try{
    const {data,error}=await sb.storage.from('hff-financial-receipts').createSignedUrl(e.receipt_path,60);
    if(error||!data?.signedUrl)throw error||Error('Could not access receipt.');
    if(tab)tab.location.href=data.signedUrl;else{
      const a=document.createElement('a');a.href=data.signedUrl;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Open private receipt (expires in 60 seconds)';
      const target=$('entryDialog').open?$('existingReceipt'):$('status');target.append(document.createTextNode(' '),a);target.hidden=false;
    }
  }catch(err){if(tab)tab.close();if($('entryDialog').open)dialogStatus('entryStatus',err.message);else status(err.message||'Could not open receipt.','error');}
}
$('thresholdForm').addEventListener('submit',async e=>{
  e.preventDefault();if(busy||!loaded)return;
  try{
    const val=M.cents($('threshold').value);if(val<=0)throw Error('Enter a positive monitoring amount.');
    busy=true;
    const {data,error}=await sb.from('hff_financial_settings').update({monitor_threshold_cents:val}).eq('id',1).select('id').single();if(error||!data)throw error||Error('Could not save threshold.');
    thresholdCents=val;renderTax(M.summarize(chosen));status('Monitoring amount saved. No checkout or tax collection settings were changed.','ok');
  }catch(err){status(err.message||'Could not save threshold.','error');}finally{busy=false;}
});
function exportCSV(){
  if(!loaded)return;
  if((stripeError||!stripeSnapshot||stripeReport.issues.length)&&!confirm('This report has unresolved or unavailable Stripe reconciliation data. Export recorded amounts anyway?'))return;
  const headers=['Date (Toronto)','League season','Program','Division','Type','Category','Reference','Website order ID','Stripe checkout reference','Stripe payment reference','Supplier / payer','Description','Gross amount CAD','Included GST/HST CAD','Verified recoverable GST/HST CAD','Net revenue effect CAD','Operating cost effect CAD','Net cash movement CAD','Source','Tax confirmed','Private receipt attached'];
  const csv=M.csv([headers,...chosen.map(r=>{
    const x=M.summarize([r]);
    return [r.date,r.season??'',r.program,r.division,labels[r.kind],r.category,r.reference,r.orderId,r.checkoutReference||'',r.paymentReference||'',r.counterparty,r.description,r.amount/100,!r.taxKnown?'':r.tax/100,r.recoverable/100,x.netRevenue/100,x.operatingCosts/100,x.cashMovement/100,r.source,r.taxKnown?'Yes':'No',r.receiptPath?'Yes':'No'];
  })]);
  const f=filters(),name='HFF-Financials-'+f.mode+'-'+(f.mode==='all'?'all':f.year+(f.mode==='calendar'&&f.quarter!=='all'?'-Q'+f.quarter:''))+'.csv';
  const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.close){if(!busy)$(b.dataset.close).close();return;}
  if(b.dataset.costDrilldown){openOperatingCosts();return;}
  if(b.dataset.tabJump){showTab(b.dataset.tabJump);return;}
  if(b.dataset.add){openEntry(b.dataset.add);return;}
  if(b.dataset.page){const step=Number(b.dataset.step);if(b.dataset.page==='tx'){txPage+=step;renderTransactions();}else{ledgerPage+=step;renderLedger();}return;}
  if(!b.dataset.action)return;
  const id=b.dataset.id;
  switch(b.dataset.action){
    case 'reconcile':openReconcile(id);break;
    case 'undo-reconcile':undoReconcile(id);break;
    case 'details':openDetails(id);break;
    case 'refund':openEntry('refund',null,id);break;
    case 'fee':openEntry('fee',null,id);break;
    case 'edit':openEntry('expense',id);break;
    case 'void':voidEntry(id);break;
    case 'receipt':openReceipt(id);break;
    case 'rep':{const session=repSessions.find(x=>x.checkout_reference===id);if(session)openEntry('income',null,null,session);break;}
  }
});
for(const id of ['entryDialog','detailDialog','reconcileDialog'])$(id).addEventListener('cancel',e=>{if(busy)e.preventDefault();});
$('mode').onchange=()=>{populateYears($('mode').value==='season'?null:String(M.today().slice(0,4)));txPage=ledgerPage=1;render();};
for(const id of ['year','quarter','program'])$(id).onchange=()=>{txPage=ledgerPage=1;render();};
for(const id of ['search','kindFilter','txPageSize'])$(id).addEventListener(id==='search'?'input':'change',()=>{txPage=1;renderTransactions();});
for(const id of ['ledgerSearch','ledgerKind','ledgerSource','includeVoids'])$(id).addEventListener(id==='ledgerSearch'?'input':'change',()=>{ledgerPage=1;renderLedger();});
$('refresh').onclick=()=>load('',true);
$('stripeScope').onchange=()=>{
  if(!loaded)return;
  if($('stripeScope').checked&&!confirm('Only enable this if this Stripe account receives exclusively Hanover Flag Football payments. Unmatched receipts and account-level fees may need review. Continue?')){$('stripeScope').checked=false;return;}
  stripeScope=$('stripeScope').checked;try{localStorage.setItem('hff-finance-stripe-scope:'+userId,stripeScope?'1':'0');}catch{}
  setRows();populateYears($('year').value);txPage=ledgerPage=1;render();
};$('export').onclick=exportCSV;$('printBtn').onclick=()=>{showTab('overview');window.print();};
$('addExpense').onclick=()=>openEntry('expense');$('addEntry').onclick=()=>openEntry('income');
fill($('entryType'),Object.entries(labels).filter(([k])=>k!=='sale'));
fill($('kindFilter'),Object.entries(labels),['all','All types']);
fill($('ledgerKind'),[['operating','Operating costs (included)'],...Object.entries(labels).filter(([k])=>k!=='sale')],['all','All entries']);
fill($('reconcileProgram'),M.PROGRAMS);fill($('entryProgram'),M.PROGRAMS);fill($('detailProgram'),M.PROGRAMS.filter(p=>p!=='General overhead'),['','Use detected program']);
adminControls(false);authenticate();
