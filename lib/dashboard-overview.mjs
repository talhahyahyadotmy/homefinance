/** @param {any} data @param {string} household @param {string} user @param {number} days */
export function parseOverview(data,household,user,days){
 const record=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
 const money=x=>typeof x==="string"&&/^\d+$/.test(x)&&Number.isSafeInteger(Number(x))?Number(x):null;
 const count=x=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=0?x:null;
 const bool=x=>typeof x==="boolean"?x:null;
 const date=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+"T00:00:00Z"))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
 const sum=(...v)=>v.every(x=>x!==null)&&Number.isSafeInteger(v.reduce((a,b)=>a+b,0))?v.reduce((a,b)=>a+b,0):null;
 if(!record(data)||data.version!==2||data.scope!=="sandbox"||data.household_id!==household||!date(data.as_of)||!date(data.month_start)||data.month_start!==data.as_of.slice(0,7)+"-01")return null;
 const m=data.current_month,a=data.arrears,q=data.required_funds;
 let k=null,f=null,c=null,attention=null,coverage=null,payments=null;
 if(record(m)&&record(a)&&record(q)){
  const total=money(m.confirmed_total_sen),paid=money(m.confirmed_paid_sen),mo=money(m.confirmed_outstanding_sen),me=money(m.estimated_outstanding_sen),ac=money(a.confirmed_sen),ae=money(a.estimated_sen),confirmed=money(q.confirmed_sen),estimate=money(q.estimated_sen);
  const currentOutstanding=sum(mo,me),arrears=sum(ac,ae),required=sum(confirmed,estimate);
  if([total,paid,mo,me,ac,ae,confirmed,estimate,currentOutstanding,arrears,required].every(v=>v!==null)&&sum(paid,mo)===total&&sum(mo,ac)===confirmed&&sum(me,ae)===estimate&&paid<=total&&count(m.estimate_count)!==null&&count(m.excess_count)!==null&&count(m.count)!==null&&count(a.count)!==null)
   k={total,paid,currentOutstanding,arrears,required,confirmed,estimate,estimateCount:m.estimate_count,excessCount:m.excess_count,currentCount:m.count,arrearsCount:a.count,progress:total>0?Math.round(100*paid/total):null};
 }
 if(Array.isArray(data.forecast)&&data.forecast.length===4&&[7,14,30,90].every(d=>data.forecast.filter(x=>record(x)&&x.days===d).length===1)){
  const row=data.forecast.find(x=>x.days===days);
  if(row){const confirmed=money(row.confirmed_sen),estimate=money(row.estimated_sen),known=sum(confirmed,estimate),unknown=count(row.unknown_count),reminders=count(row.noncash_reminder_count);if(known!==null&&unknown!==null&&reminders!==null)f={confirmed,estimate,known,unknown,reminders};}
 }
 if(Array.isArray(data.attention)&&data.attention.length<=12&&count(data.attention_count)!==null&&data.attention.length===Math.min(12,data.attention_count)&&new Set(data.attention.map(x=>x?.event_id)).size===data.attention.length&&data.attention.every(x=>record(x)&&typeof x.event_id==="string"&&typeof x.event_type==="string"&&typeof x.title==="string"&&date(x.due_on)&&typeof x.is_estimate==="boolean"&&["unpaid_invoice","noncash_reminder","past_date","upcoming"].includes(x.date_status)&&(x.amount_sen===null||money(x.amount_sen)!==null)))
 attention={rows:data.attention.map(x=>({...x,amount:money(x.amount_sen)})),count:data.attention_count};
 const contribution=data.contribution;
 if(record(contribution)&&Array.isArray(contribution.owners)&&count(contribution.mismatch_count)!==null&&money(contribution.cash_out_sen)!==null){
  const groups=new Map();let valid=true;
  for(const o of contribution.owners){
   if(!record(o)||!["member","joint","external","unallocated"].includes(o.owner_kind)||money(o.amount_sen)===null||(o.owner_kind==="member"?(typeof o.owner_user_id!=="string"||!o.owner_user_id):o.owner_user_id!==null)){valid=false;break;}
   const key=o.owner_kind==="member"?(o.owner_user_id===user?"you":"partner"):o.owner_kind;
   const next=sum(groups.get(key)??0,money(o.amount_sen));if(next===null){valid=false;break;}groups.set(key,next);
  }
  const total=money(contribution.cash_out_sen);if(valid&&sum(...groups.values())===total)c={sum:total,mismatch:contribution.mismatch_count,groups:["you","partner","joint","external","unallocated"].map(key=>({key,amount:groups.get(key)??0}))};
 }
 const cov=data.coverage;
 if(record(cov)){
  const unissuedScheduledCount=count(cov.unissued_scheduled_count),unissuedScheduledEstimate=money(cov.unissued_scheduled_estimate_sen),unissuedFlexibleCount=count(cov.unissued_flexible_count),mileageOnlyCount=count(cov.mileage_only_count),mileageDueNowCount=count(cov.mileage_due_now_count),mileageUnknownCount=count(cov.mileage_unknown_count),unscheduledPayableDebtCount=count(cov.unscheduled_payable_debt_count),undatedShoppingCount=count(cov.undated_shopping_count);
  const requiredFundsGeneratedOnly=bool(cov.required_funds_generated_only),forecastComplete=bool(cov.forecast_complete),arbitraryPlannedSpendSupported=bool(cov.arbitrary_planned_spend_supported),debtScheduleSupported=bool(cov.debt_schedule_supported);
  const mileageAccounted=sum(mileageDueNowCount,mileageUnknownCount);
  if([unissuedScheduledCount,unissuedScheduledEstimate,unissuedFlexibleCount,mileageOnlyCount,mileageDueNowCount,mileageUnknownCount,unscheduledPayableDebtCount,undatedShoppingCount,requiredFundsGeneratedOnly,forecastComplete,arbitraryPlannedSpendSupported,debtScheduleSupported,mileageAccounted].every(v=>v!==null)&&mileageAccounted<=mileageOnlyCount)
   coverage={unissuedScheduledCount,unissuedScheduledEstimate,unissuedFlexibleCount,mileageOnlyCount,mileageDueNowCount,mileageUnknownCount,unscheduledPayableDebtCount,undatedShoppingCount,requiredFundsGeneratedOnly,forecastComplete,arbitraryPlannedSpendSupported,debtScheduleSupported};
 }
 const pay=data.payments;
 if(record(pay)){
  const actualMonthAllocated=money(pay.actual_month_allocated_sen);
  if(actualMonthAllocated!==null&&pay.progress_basis==="instance_period_start"&&pay.cash_basis==="transaction_occurred_on")
   payments={actualMonthAllocated,progressBasis:pay.progress_basis,cashBasis:pay.cash_basis};
 }
 return {asOf:data.as_of,monthStart:data.month_start,k,f,c,attention,coverage,payments};
}
