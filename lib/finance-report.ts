export type FinanceRow={id:string;occurred_on:string;description:string;kind:string;category:string;amount_sen:number;cash_in_sen:number;cash_out_sen:number;expense_sen:number|null;principal_repaid_sen:number|null;recorded_by:string;paid_by:string|null};
export type FinanceReport={summary:Record<string,number>;categories:{category:string;cash_out_sen:number;known_expense_sen:number|null}[];contributions:{category:string;owner_kind:string;owner_user_id:string|null;amount_sen:number}[];transactions:FinanceRow[]};
export function period(value:unknown){
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kuala_Lumpur",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const p=typeof value==="string"&&(/^(19|20)\d{2}(-(?:0[1-9]|1[0-2]))?$/.test(value)||value==="all")?value:today.slice(0,7);
 if(p==="all")return {period:p,from:null,to:null};
 if(p.length===4)return {period:p,from:p+"-01-01",to:p+"-12-31"};
 const [y,m]=p.split("-").map(Number);
 return {period:p,from:p+"-01",to:new Date(Date.UTC(y,m,0)).toISOString().slice(0,10)};
}
export function reportCsv(report:FinanceReport){
 // Prevent spreadsheet formula injection in user-authored cells.
 const cell=(value:unknown)=>{let s=value===null||value===undefined?"":String(value);if(typeof value==="string"&&/^[\s\u0000-\u001f]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
 const cols=["id","occurred_on","description","kind","category","amount_sen","cash_in_sen","cash_out_sen","expense_sen","principal_repaid_sen","recorded_by","paid_by"] as const;
 return "\uFEFF"+[cols.map(cell).join(","),...report.transactions.map(r=>cols.map(c=>cell(r[c])).join(","))].join("\r\n");
}
