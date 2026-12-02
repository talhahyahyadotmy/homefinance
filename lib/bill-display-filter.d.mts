type BillDisplayRow={commitment_id:string;due_on:string;outstanding_sen:unknown;paid_sen:unknown;is_estimate:boolean};
export function billFilter<T extends BillDisplayRow>(rows:T[],names:Map<string,string>,query:unknown,status:unknown,sort:unknown):T[];
