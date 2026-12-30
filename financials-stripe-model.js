/* Read-only reconciliation of website records and Stripe balance activity. */
(function(root){
'use strict';
const M=typeof module==='object'&&module.exports?require('./financials-model.js'):root.HFFFinance;
const refs=x=>[x.id,x.sourceId,x.chargeId,x.paymentIntentId,x.checkoutReference].filter(Boolean);
const orderRefs=o=>[o.checkout_reference,o.payment_reference].filter(Boolean);
const isCharge=t=>t.category==='charge'||['charge','payment'].includes(t.type);
const refundCats=new Set(['refund','refund_failure','payment_failure_refund','payment_reversal','chargeback','chargeback_reversal','dispute','dispute_reversal']);
const feeCats=new Set(['fee','stripe_fee','stripe_fx_fee','tax_fee','network_cost','payment_network_reserve_hold_fee']);
const ignoredCats=new Set(['payout','payout_reversal','payout_cancel','payout_failure','transfer','transfer_reversal','topup','topup_reversal','reserve_transaction','reserve_hold','reserve_release','reserved_funds','payment_network_reserve_hold','payment_network_reserve_release','payout_minimum_balance_hold','payout_minimum_balance_release','advance','advance_funding']);
const integer=n=>Number.isSafeInteger(n)?n:0;
const registrationPrograms=new Set(['House League','Rep Team','Adult Flag','U18 Team']);
const eligibleRegistration=o=>M.eligibleOrder(o)&&o.gross_cents>0&&registrationPrograms.has(o.program);
function reconcile(orders,entries,repSessions,snapshot,includeUnmatched=false,reconciliations=[]){
  const base=M.makeRows(orders,[]), excluded=new Map(M.manualIncomeDuplicates(orders,entries).map(e=>[e.id,'Matches website sale']));
  const issues=[],auto=[],usedRep=new Set(),verified=new Set(),associations=new Map(),events=new Map(),refsToOrders=new Map(),repByRef=new Map();
  const candidates=[],savedActive=new Map(reconciliations.filter(r=>r.active!==false).map(r=>[r.transaction_id,r])),applied=new Map();
  const reconciled=()=>[...savedActive.values()].map(r=>({...r,applied:applied.has(r.transaction_id),transaction:applied.get(r.transaction_id)||candidates.find(t=>t.id===r.transaction_id)||null}));
  const result=(rows,autoCount)=>({rows,issues,excluded,usedRep,verified,autoCount,candidates,reconciled:reconciled()});
  const issue=(t,reason)=>issues.push({date:t.date||'',reference:t.id||t.checkoutReference||t.reference||'',category:t.category||'Reconciliation',currency:(t.currency||'cad').toUpperCase(),amount:t.amount??null,fee:t.fee??null,reason,paymentIntentId:t.paymentIntentId||'',sourceId:t.sourceId||''});
  for(const o of orders)for(const r of orderRefs(o)){if(!refsToOrders.has(r))refsToOrders.set(r,[]);refsToOrders.get(r).push(o);}
  for(const r of repSessions)repByRef.set(r.checkout_reference,r);
  const txs=snapshot?.transactions;
  if(!snapshot?.complete||!Array.isArray(txs))return result(M.makeRows(orders,entries),0);
  const charges=txs.filter(isCharge),chargeMatch=new Map(),byOrder=new Map(),blockedRefs=new Set();
  for(const t of charges){
    const match=[...new Set(refs(t).flatMap(r=>refsToOrders.get(r)||[]))];
    if(match.length>1){issue(t,'Payment references match several website orders; review duplicates.');chargeMatch.set(t.id,{blocked:true});continue;}
    if(match.length===1){
      const o=match[0];if(!M.eligibleOrder(o)){issue(t,'Matched website order is excluded from CAD sales; review status/currency.');chargeMatch.set(t.id,{blocked:true});continue;}
      const b=base.find(r=>r.id===o.order_id);
      chargeMatch.set(t.id,{base:b});
      if(!byOrder.has(b.id))byOrder.set(b.id,[]);byOrder.get(b.id).push(t.id);
    }
  }
  function add(t,link,kind,amount,description,tax=null,suffix=kind){
    if(!amount)return null;
    const row={id:t.id+'-'+suffix,kind,date:t.date,program:link.program,season:link.season??null,division:link.division||'',category:kind==='fee'?'Payment processing':description,amount,tax:integer(tax),taxKnown:tax!==null,recoverable:0,reference:t.id,orderId:link.orderId||'',checkoutReference:t.checkoutReference||link.checkoutReference||'',paymentReference:t.paymentIntentId||link.paymentReference||'',description,counterparty:'Stripe',source:'Stripe sync',items:[],stripeVerified:true,stripeRefs:refs(t)};
    auto.push(row);if(!events.has(t.id))events.set(t.id,[]);events.get(t.id).push(row);return row;
  }
  const unknown=()=>({program:'Unclassified',season:null,division:'',orderId:''});
  // Establish links before reading refunds, disputes and other associated activity.
  for(const t of charges){
    const m=chargeMatch.get(t.id);let link;
    if(m?.blocked){refs(t).forEach(r=>blockedRefs.add(r));continue;}
    if(t.currency!=='cad'||t.amount<=0){issue(t,'Non-CAD or non-positive charge; not counted as a CAD sale.');refs(t).forEach(r=>blockedRefs.add(r));continue;}
    if(m?.base){
      if(savedActive.has(t.id))issue(t,'Saved reconciliation conflicts with a website payment reference; the original website sale is retained. Undo the saved mapping.');
      const b=m.base;
      if(byOrder.get(b.id).length!==1){issue(t,'Multiple Stripe charges match one website order; retain website amount for review.');refs(t).forEach(r=>blockedRefs.add(r));continue;}
      if(b.amount!==t.amount)issue(t,'Stripe charge differs from website amount; Stripe amount is used.');
      b.amount=t.amount;b.date=t.date;b.stripeVerified=true;b.stripeRefs=refs(t);b.paymentReference=t.paymentIntentId||b.paymentReference;b.checkoutReference=t.checkoutReference||b.checkoutReference;
      if(t.taxCents!==null&&t.taxCents!==undefined){
        if(b.taxKnown&&b.tax!==t.taxCents)issue(t,'Stripe tax differs from saved website/administrator tax; retained saved value for review.');
        else{b.tax=t.taxCents;b.taxKnown=true;}
      }
      if(b.tax>b.amount){b.tax=0;b.taxKnown=false;issue(t,'Saved tax exceeds Stripe amount; tax requires review.');}
      verified.add(b.id);link=b;
    }else{
      const rep=repByRef.get(t.checkoutReference);
      const possible=orders.some(o=>M.eligibleOrder(o)&&!orderRefs(o).length&&o.gross_cents===t.amount&&o.sale_date===t.date);
      const saved=savedActive.get(t.id);
      // Never remap a paid Rep application or a normal website sale. Other unmatched
      // positive CAD charges can be explicitly verified by an administrator.
      const knownRep=!!rep||t.programHint==='Rep Tryouts';
      if(!knownRep)candidates.push({...t,possibleDuplicate:possible});
      if(saved&&!knownRep){
        const target=orders.find(o=>o.order_id===saved.order_id);
        const goodTax=saved.tax_cents==null||Number.isSafeInteger(saved.tax_cents)&&saved.tax_cents>=0&&saved.tax_cents<=t.amount;
        const valid=saved.amount_cents===t.amount&&saved.payment_date===t.date&&goodTax&&
          (saved.classification==='registration_payment'?!!target&&eligibleRegistration(target):saved.classification==='income'&&M.PROGRAMS.includes(saved.program)&&!saved.order_id);
        if(!valid){
          issue(t,'Saved Stripe reconciliation is invalid or its amount/date no longer matches. Edit or undo the mapping; no supplementary receipt counted.');
          refs(t).forEach(r=>blockedRefs.add(r));continue;
        }
        const allocation=saved.classification==='registration_payment'?
          {program:target.program,season:target.season??null,division:target.division||'',orderId:target.order_id}:
          {program:saved.program,season:saved.season??null,division:saved.division||'',orderId:''};
        const description=saved.classification==='registration_payment'?'Additional registration payment':saved.program==='Sponsorship'?'Sponsorship payment':'Other Stripe income';
        let tax=saved.tax_cents??t.taxCents??null;
        if(saved.tax_cents!=null&&t.taxCents!=null&&saved.tax_cents!==t.taxCents)issue(t,'Verified tax annotation differs from recorded Stripe checkout tax; review the annotation.');
        link=add(t,allocation,'income',t.amount,description,tax,'reconciled-income');
        link.reconciled=true;link.reconciliationId=t.id;
        if(saved.notes)link.description+=' · '+saved.notes;
        applied.set(t.id,t);
        // Do not guess whether unrelated manual income is the same payment; flag it.
        if(entries.some(e=>!e.voided_at&&e.entry_type==='income'&&e.amount_cents===t.amount&&e.entry_date===t.date&&!refs(t).includes(String(e.reference||'').trim())))
          issue(t,'Possible same-date manual income with the same amount. Check the manual ledger for duplicate receipts.');
      }else{
        if(saved&&knownRep)issue(t,'Saved reconciliation conflicts with a paid Rep tryout. Undo the mapping.');
        // A reference-less saved order may describe the same charge. Do not guess.
        if(possible){issue(t,'Possible website receipt without Stripe references; verify whether this is a genuinely additional payment before reconciling.');refs(t).forEach(r=>blockedRefs.add(r));continue;}
        if(!rep&&!['Rep Tryouts','Shop'].includes(t.programHint)&&!includeUnmatched){issue(t,'Unmatched Stripe charge; reconcile to an existing registration or other income.');continue;}
        link={...unknown(),program:rep?'Rep Tryouts':t.programHint||'Unclassified',season:rep?.season??null};
        link=add(t,link,'sale',t.amount,rep?'Rep tryout payment':'Stripe payment (no website order)',t.taxCents??null);
        if(rep)usedRep.add(rep.checkout_reference);
        if(!rep)issue(t,'Included as Stripe-only income; check program/season and possible historical duplicates.');
      }
    }
    if(repByRef.has(t.checkoutReference))usedRep.add(t.checkoutReference);
    for(const r of refs(t))if(!associations.has(r))associations.set(r,link);else if(associations.get(r)!==link)associations.set(r,null);
  }
  for(const b of base)if(!verified.has(b.id)&&b.amount>0)issue({date:b.date,reference:b.reference,amount:b.amount,category:'Website order'},'Website receipt retained; no unique settled Stripe charge matched. Fees/refunds may be missing.');
  for(const t of txs){
    if(t.currency!=='cad'){if(!isCharge(t))issue(t,'Non-CAD balance activity excluded; reconcile separately.');continue;}
    const matches=[...new Set(refs(t).map(r=>associations.get(r)).filter(Boolean))];
    let link=matches.length===1?matches[0]:null;
    if(matches.length>1){issue(t,'Conflicting Stripe payment links; excluded from automated adjustments.');continue;}
    // Unmatched charge fees are excluded, even with broad scope, if the sale was blocked above.
    if(isCharge(t)&&!link)continue;
    if(!link&&refs(t).some(r=>blockedRefs.has(r))){if(!isCharge(t))issue(t,'Related charge was excluded for reconciliation; adjustment withheld.');continue;}
    if(!link&&!includeUnmatched){
      if(!ignoredCats.has(t.category)||t.fee)issue(t,'No linked HFF payment; account-level adjustment excluded pending review.');
      continue;
    }
    link=link||{...unknown(),program:'General overhead'};
    if(!isCharge(t)){
      if(refundCats.has(t.category)||refundCats.has(t.type)||['adjustment','payment_refund'].includes(t.type)&&String(t.sourceId||'').startsWith('dp_')){
        const dispute=['chargeback','chargeback_reversal','dispute','dispute_reversal'].includes(t.category)||String(t.sourceId||'').startsWith('dp_');
        let tax=null;
        if(['sale','income'].includes(link.kind)&&link.taxKnown&&link.tax===0)tax=0;
        else if(!dispute&&t.amount<0&&['sale','income'].includes(link.kind)&&link.taxKnown&&-t.amount===link.amount)tax=link.tax;
        if(t.amount)add(t,link,'refund',-t.amount,dispute?'Stripe dispute / chargeback activity':t.amount<0?'Stripe refund':'Stripe refund reversal',tax);
      }else if(feeCats.has(t.category)||feeCats.has(t.type)){
        add(t,link,'fee',-t.amount,'Stripe account fee',null,'account-fee');
      }else if(!ignoredCats.has(t.category)&&t.amount!==0){
        issue(t,'Unsupported balance adjustment; not automatically classified. Review Stripe.');
      }
    }
    // Fee on a transaction is distinct from its principal, and can be negative for a reversal.
    if(t.fee)add(t,link,'fee',t.fee,'Stripe transaction fee',null,'transaction-fee');
  }
  const rowsByOrder=new Map();
  for(const r of auto)if(r.orderId){const k=r.orderId+'|'+r.kind;if(!rowsByOrder.has(k))rowsByOrder.set(k,[]);rowsByOrder.get(k).push(r);}
  // Keep manual adjustments in the ledger, but exclude duplicates from totals. Exact
  // Stripe references and amounts may supply administrator-verified tax annotations.
  for(const e of entries){
    if(e.voided_at||excluded.has(e.id))continue;
    const kind=e.entry_type;
    if(!['income','refund','fee'].includes(kind))continue;
    const rref=String(e.reference||'').trim();
    const candidates=[...base,...auto].filter(r=> (kind==='income'?r.kind==='sale'||r.kind==='income':r.kind===kind)&&(rref&&r.stripeRefs?.includes(rref)));
    const exact=candidates.filter(r=>r.amount===e.amount_cents);
    const linked=rowsByOrder.get((e.order_id||'')+'|'+kind)||[];
    const like=linked.filter(r=>r.amount===e.amount_cents);
    let match=exact.length===1?exact[0]:null;
    if(!match&&like.length===1&&linked.length===1&&!rref)match=like[0];
    if(match){
      excluded.set(e.id,'Duplicate of Stripe activity');
      if(['fee','refund'].includes(kind)&&exact.length===1&&!match.taxKnown&&Number.isSafeInteger(e.tax_cents)&&e.tax_cents>=0&&e.tax_cents<=Math.abs(match.amount)){
        match.tax=e.tax_cents;match.taxKnown=true;match.recoverable=kind==='fee'?Math.min(e.tax_cents,integer(e.recoverable_tax_cents)):0;
      }
    }else if(candidates.length||linked.length||kind==='fee'&&(!e.order_id||verified.has(e.order_id))||kind==='refund'&&!e.order_id&&auto.some(r=>r.kind==='refund'&&r.amount===e.amount_cents&&r.date===e.entry_date)){
      excluded.set(e.id,'Needs review: possible overlap with Stripe activity');
      issue({date:e.entry_date,reference:rref||e.id,amount:e.amount_cents,category:'Manual '+kind},'Manual entry excluded from synchronized totals until overlap is resolved; retained in ledger.');
    }
  }
  for(const r of auto)if(!r.taxKnown&&r.kind==='refund')issue({date:r.date,id:r.reference,amount:r.amount,category:'Refund / dispute'},'Tax portion unknown; confirm actual GST/HST reversal separately.');
  for(const p of snapshot.pendingCheckouts||[])issue({...p,date:p.timestamp?new Date(p.timestamp*1000).toISOString().slice(0,10):'',category:'Pending balance transaction'},'Paid checkout has no matching balance charge yet. Refresh later.');
  for(const saved of savedActive.values())if(!applied.has(saved.transaction_id)&&!issues.some(i=>i.reference===saved.transaction_id))
    issue({id:saved.transaction_id,date:saved.payment_date,amount:saved.amount_cents,category:'Saved Stripe reconciliation'},'Saved mapping has no eligible Stripe charge in this snapshot; supplementary amount not included.');
  const manual=M.makeRows(orders,entries).filter(r=>r.source==='Manual ledger'&&!excluded.has(r.id));
  return result([...base,...auto,...manual].sort((a,b)=>b.date.localeCompare(a.date)||a.kind.localeCompare(b.kind)||String(a.id).localeCompare(String(b.id))),auto.length);
}
const api={reconcile,eligibleRegistration};if(typeof module==='object'&&module.exports)module.exports=api;else root.HFFStripeFinance=api;
})(typeof window==='object'?window:globalThis);
