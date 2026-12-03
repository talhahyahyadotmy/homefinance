/** @param {unknown} value */
export function sen(value){
 if(typeof value!=="number" && (typeof value!=="string" || !/^\d+$/.test(value))) return null;
 const n=Number(value);return Number.isSafeInteger(n)&&n>=0?n:null;
}

/** @param {unknown[]} values */
export function add(values){
 let sum=0;for(const v of values){const n=sen(v);if(n===null||!Number.isSafeInteger(sum+n))return null;sum+=n;}return sum;
}

/** @param {Record<string, any>[]} rows @param {string} key */
export function unique(rows,key){return rows.every(row=>typeof row[key]==="string"&&row[key].length>0)&&new Set(rows.map(row=>row[key])).size===rows.length;}

/** @param {Record<string, any>[]} rows @param {string} first @param {string} last */
export function balances(rows,first,last){
 if(!unique(rows,"id")||rows.some(r=>typeof r.due_on!=="string"||! /^\d{4}-\d{2}-\d{2}$/.test(r.due_on)||r.due_on>last||typeof r.is_estimate!=="boolean"||[r.amount_sen,r.paid_sen,r.outstanding_sen].some(v=>sen(v)===null)))return null;
 const current=rows.filter(r=>r.due_on>=first);
 const older=rows.filter(r=>r.due_on<first);
 const currentOutstanding=add(current.map(r=>r.outstanding_sen)), arrears=add(older.map(r=>r.outstanding_sen)), total=add(current.map(r=>r.amount_sen)), paid=add(current.map(r=>r.paid_sen)), estimate=add(rows.filter(r=>r.is_estimate).map(r=>r.outstanding_sen)),confirmed=add(rows.filter(r=>!r.is_estimate).map(r=>r.outstanding_sen));
 if([currentOutstanding,arrears,total,paid,estimate,confirmed].some(v=>v===null))return null;
 const required=add([currentOutstanding,arrears]);if(required===null)return null;
 return {required,currentOutstanding,arrears,total,paid,estimate,confirmed,currentCount:current.length,progress:total!==null&&paid!==null&&total>0&&paid<=total?Math.round(100*paid/total):null};
}

/** @param {Record<string, any>[]} rows @param {string} today @param {string} until @param {string} monthEnd */
export function forecast(rows,today,until,monthEnd){
 if(!unique(rows,"event_id")||rows.some(r=>typeof r.due_on!=="string"||! /^\d{4}-\d{2}-\d{2}$/.test(r.due_on)||typeof r.is_estimate!=="boolean"||(r.amount_sen!==null&&sen(r.amount_sen)===null)))return null;
 const chosen=rows.filter(r=>r.due_on<=until);
 const known=add(chosen.filter(r=>r.amount_sen!==null).map(r=>r.amount_sen));
 const estimate=add(chosen.filter(r=>r.is_estimate&&r.amount_sen!==null).map(r=>r.amount_sen));
 const overdue=add(chosen.filter(r=>r.due_on<today&&r.amount_sen!==null).map(r=>r.amount_sen));
 if(known===null||estimate===null||overdue===null)return null;
 return {known,estimate,overdue,unknown:chosen.filter(r=>r.amount_sen===null).length,projectionCount:rows.filter(r=>r.event_type==="projected_bill"&&r.due_on<=monthEnd).length,attention:chosen.filter(r=>r.due_on<=today||r.amount_sen===null||r.is_estimate).sort((a,b)=>a.due_on.localeCompare(b.due_on)).slice(0,6)};
}

/** @param {Record<string, any>[]} rows @param {Record<string, any>} summary @param {string} user */
export function contribution(rows,summary,user){
 if(!Array.isArray(rows)||!summary||sen(summary.cash_out_sen)===null||sen(summary.funding_mismatch)!==0)return null;
 const groups=new Map();
 for(const row of rows){
  if(!["member","joint","external","unallocated"].includes(row.owner_kind)||sen(row.amount_sen)===null||(row.owner_kind==="member"&&(typeof row.owner_user_id!=="string"||!row.owner_user_id)))return null;
  const key=row.owner_kind==="member"?(row.owner_user_id===user?"you":"partner"):row.owner_kind;
  const next=add([groups.get(key)??0,row.amount_sen]);if(next===null)return null;groups.set(key,next);
 }
 const sum=add([...groups.values()]);if(sum===null||sum!==sen(summary.cash_out_sen))return null;
 return {sum,groups:["you","partner","joint","external","unallocated"].map(key=>({key,amount:groups.get(key)??0}))};
}

/** @param {string} value @param {unknown} known */
export function funds(value,known){
 if(typeof value!=="string"||! /^\d{1,10}(\.\d{1,2})?$/.test(value)||sen(known)===null)return null;
 const [w,f=""]=value.split(".");return Number(w)*100+Number(f.padEnd(2,"0"))-Number(known);
}
