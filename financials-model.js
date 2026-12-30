/* HFF Financials — integer-cent accounting and display-period helpers. */
(function (root) {
  'use strict';
  const PROGRAMS = ['House League','Rep Team','Rep Tryouts','Adult Flag','U18 Team','Shop','Sponsorship','Other','General overhead','Unclassified'];
  const KIND_LABEL = {sale:'Website sale',income:'Other income',expense:'Expense',refund:'Refund',fee:'Payment processing fee',tax_remittance:'GST/HST remittance',tax_recovery:'GST/HST refund received'};
  const todayToronto = (date=new Date()) => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).reduce((o,p)=>(o[p.type]=p.value,o),{});
  function today(){const t=todayToronto();return t.year+'-'+t.month+'-'+t.day;}
  function cents(value,optional=false){
    if(value===null||value===undefined||String(value).trim()===''){if(optional)return null;throw Error('Enter an amount.');}
    const s=String(value).trim();if(!/^\d+(\.\d{1,2})?$/.test(s))throw Error('Enter a non-negative amount with at most two decimal places.');
    const [whole,decimal='']=s.split('.');const n=Number(whole)*100+Number(decimal.padEnd(2,'0'));
    if(!Number.isSafeInteger(n)||n>2147483647)throw Error('Amount is too large.');
    return n;
  }
  function integer(v){return Number.isSafeInteger(Number(v))&&v!==null&&v!==''?Number(v):0;}
  function periodKey(d){return d&&/^\d{4}-\d{2}-\d{2}$/.test(d)?Number(d.slice(0,4))*4+Math.floor((Number(d.slice(5,7))-1)/3):null;}
  function quarterLabel(key){return Math.floor(key/4)+' Q'+(key%4+1);}
  function eligibleOrder(o){
    return !String(o.checkout_reference||'').startsWith('cs_test_') &&
      ['paid','refunded','partially_refunded','partial_refund'].includes(String(o.order_status||'').toLowerCase()) &&
      String(o.currency||'').toLowerCase()==='cad' &&
      Number.isSafeInteger(o.gross_cents) && o.gross_cents>=0 && !!o.sale_date;
  }
  function manualIncomeDuplicates(orders,entries){
    const refs=new Set(orders.filter(eligibleOrder).flatMap(o=>[o.checkout_reference,o.payment_reference]).filter(Boolean).map(x=>String(x).trim().toLowerCase()));
    return entries.filter(e=>!e.voided_at&&e.entry_type==='income'&&e.reference&&refs.has(String(e.reference).trim().toLowerCase()));
  }
  function makeRows(orders, entries){
    const map=new Map(orders.map(o=>[o.order_id,o]));
    const rows=orders.filter(eligibleOrder).map(o=>({
      id:o.order_id, kind:'sale', date:o.sale_date, program:o.program||'Unclassified', season:o.season??null,
      division:o.division||'', category:'Website sales', amount:integer(o.gross_cents),
      tax:integer(o.sales_tax_cents), recoverable:0, taxKnown:o.sales_tax_cents!==null&&o.sales_tax_cents!==undefined,
      reference:o.order_no||o.checkout_reference||'', orderId:o.order_id, checkoutReference:o.checkout_reference||'', paymentReference:o.payment_reference||'',
      description:'', counterparty:'', source:'Website order', refundMarked:!!o.refund_marked, items:Array.isArray(o.product_items)?o.product_items:[]
    }));
    const duplicateIds=new Set(manualIncomeDuplicates(orders,entries).map(e=>e.id));
    for(const e of entries){
      if(e.voided_at||duplicateIds.has(e.id))continue;
      const related=e.order_id?map.get(e.order_id):null;
      rows.push({id:e.id,kind:e.entry_type,date:e.entry_date,program:related?.program||e.program,
        season:related?(related.season??e.season??null):(e.season??null),division:related?(related.division||e.division||''):(e.division||''),
        category:e.category, amount:integer(e.amount_cents),tax:integer(e.tax_cents),recoverable:integer(e.recoverable_tax_cents),
        taxKnown:true,reference:e.reference||'',orderId:e.order_id||'',description:e.description||'',counterparty:e.counterparty||'',source:'Manual ledger',receiptPath:e.receipt_path||''});
    }
    return rows.sort((a,b)=>b.date.localeCompare(a.date)||a.kind.localeCompare(b.kind)||String(a.id).localeCompare(String(b.id)));
  }
  function inPeriod(r,f){
    if(f.mode==='season')return f.year==='unassigned'?r.season==null:Number(r.season)===Number(f.year);
    if(f.mode==='all')return true;
    if(!r.date||r.date.slice(0,4)!==String(f.year))return false;
    return f.quarter==='all'||Number(f.quarter)===Math.floor((Number(r.date.slice(5,7))-1)/3)+1;
  }
  function summarize(rows){
    const s={gross:0,refunds:0,taxCollected:0,taxReturned:0,expenseGross:0,fees:0,expenseTax:0,recoverable:0,remitted:0,authorityRefund:0,houseRegistrations:0,paidOrders:0,unknownTaxOrders:0,unclassified:0};
    for(const r of rows){
      if(r.kind==='sale'||r.kind==='income'){
        s.gross+=r.amount;s.taxCollected+=r.tax;
        if(!r.taxKnown)s.unknownTaxOrders++;
        if(r.kind==='sale'){
          s.paidOrders++;
          if(r.program==='House League')s.houseRegistrations++;
        }
      }else if(r.kind==='refund'){s.refunds+=r.amount;s.taxReturned+=r.tax;}
      else if(r.kind==='expense'||r.kind==='fee'){
        s.expenseGross+=r.amount;s.expenseTax+=r.tax;s.recoverable+=r.recoverable;
        if(r.kind==='fee')s.fees+=r.amount;
      }else if(r.kind==='tax_remittance')s.remitted+=r.amount;
      else if(r.kind==='tax_recovery')s.authorityRefund+=r.amount;
      if(r.program==='Unclassified')s.unclassified++;
    }
    s.netTaxCollected=s.taxCollected-s.taxReturned;
    s.netRevenue=s.gross-s.refunds-s.netTaxCollected;
    s.operatingCosts=s.expenseGross-s.recoverable;
    s.result=s.netRevenue-s.operatingCosts;
    s.margin=s.netRevenue>0?s.result/s.netRevenue:null;
    s.cashMovement=s.gross-s.refunds-s.expenseGross-s.remitted+s.authorityRefund;
    s.trackedTaxBalance=s.netTaxCollected-s.recoverable-s.remitted+s.authorityRefund;
    return s;
  }
  function groups(rows,key){
    const m=new Map();
    for(const r of rows){const name=key(r);if(!m.has(name))m.set(name,[]);m.get(name).push(r);}
    return [...m.entries()].map(([name,rs])=>({name,...summarize(rs)}));
  }
  function monitor(rows,selectedYear,currentDate=today()){
    // Gross recorded HFF inflows before refunds and expenses, minus entered sales tax.
    // This is intentionally only a monitoring proxy, not the legal taxable-supply test.
    const actual=periodKey(currentDate), sums=new Map();
    for(const r of rows){
      if(!['sale','income'].includes(r.kind)||r.date>currentDate)continue;
      const k=periodKey(r.date);if(k===null)continue;
      sums.set(k,(sums.get(k)||0)+r.amount-r.tax);
    }
    const quarter=k=>({key:k,label:quarterLabel(k),quarter:sums.get(k)||0,rolling:[0,1,2,3].reduce((sum,i)=>sum+(sums.get(k-i)||0),0),future:k>actual});
    return {current:quarter(actual),quarters:[0,1,2,3].map(i=>quarter(Number(selectedYear)*4+i))};
  }
  function refundWarnings(rows){
    const assigned=new Map();
    for(const r of rows)if(r.kind==='refund'&&r.orderId)assigned.set(r.orderId,(assigned.get(r.orderId)||0)+r.amount);
    return rows.filter(r=>r.kind==='sale'&&r.refundMarked&&!(assigned.get(r.id)>0));
  }
  function repUnrecorded(sessions,entries){
    const recorded=new Set(entries.filter(e=>!e.voided_at&&e.entry_type==='income'&&e.program==='Rep Tryouts'&&e.reference).map(e=>String(e.reference).trim().toLowerCase()));
    return sessions.filter(s=>!recorded.has(String(s.checkout_reference).trim().toLowerCase()));
  }
  function productSummary(rows){
    // Show paid product quantities. Recognize gross product totals ONLY when line totals exactly reconcile.
    // Order totals remain the authoritative financial amount, and refunds stay separate.
    const products=new Map();
    let unmatched=0,unmatchedOrders=0;
    for(const r of rows){
      if(r.kind!=='sale'||r.program!=='Shop')continue;
      const lines=r.items.map(i=>{
        try{
          const q=Number(i.quantity),u=cents(i.unit_price);
          if(!Number.isSafeInteger(q)||q<1||u<0)return null;
          return {name:String(i.name||'Item'),q,total:q*u};
        }catch{return null;}
      });
      const total=lines.reduce((a,l)=>a+(l?.total||0),0);
      const matched=lines.length>0&&lines.every(Boolean)&&total===r.amount-r.tax;
      if(!matched){unmatched+=r.amount-r.tax;unmatchedOrders++;}
      for(const l of lines.filter(Boolean)){
        if(!products.has(l.name))products.set(l.name,{name:l.name,quantity:0,value:0,unmatchedQuantity:0});
        const p=products.get(l.name);p.quantity+=l.q;
        if(matched)p.value+=l.total;else p.unmatchedQuantity+=l.q;
      }
    }
    return {products:[...products.values()].sort((a,b)=>b.value-a.value||a.name.localeCompare(b.name)),unmatched,unmatchedOrders};
  }
  function csvCell(value){
    if(typeof value==='number')return Number.isFinite(value)?String(value):'';
    let s=String(value??'');if(/^[\s]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;
    return '"'+s.replace(/"/g,'""')+'"';
  }
  function csv(rows){return rows.map(row=>row.map(csvCell).join(',')).join('\r\n');}
  const api={PROGRAMS,KIND_LABEL,today,cents,eligibleOrder,manualIncomeDuplicates,makeRows,inPeriod,summarize,groups,monitor,refundWarnings,repUnrecorded,productSummary,csv};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.HFFFinance=api;
})(typeof window==='object'?window:globalThis);
