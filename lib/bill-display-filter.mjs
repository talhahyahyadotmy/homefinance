/** @param {any[]} rows @param {Map<string,string>} names @param {unknown} query @param {any} status @param {any} sort */
export function billFilter(rows,names,query,status,sort){
 const q=typeof query==="string"?query.trim().slice(0,120).toLocaleLowerCase("ms-MY"):"";
 const s=["all","estimate","paid","partial","unpaid"].includes(status)?status:"all";
 const order=["due","latest","outstanding"].includes(sort)?sort:"due";
 const nameOf=id=>names.get(id)??"UAT bill";
 const kindOf=b=>b.is_estimate?"estimate":Number(b.outstanding_sen)===0?"paid":Number(b.paid_sen)>0?"partial":"unpaid";
 return rows.filter(b=>(!q||[nameOf(b.commitment_id),b.due_on].some(v=>String(v).toLocaleLowerCase("ms-MY").includes(q)))&&(s==="all"||kindOf(b)===s)).sort((a,b)=>order==="outstanding"?Number(b.outstanding_sen)-Number(a.outstanding_sen)||a.due_on.localeCompare(b.due_on):order==="latest"?b.due_on.localeCompare(a.due_on):a.due_on.localeCompare(b.due_on));
}
