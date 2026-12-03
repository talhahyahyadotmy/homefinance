type Money = number;
type DashboardMetrics = {total:Money;paid:Money;currentOutstanding:Money;arrears:Money;required:Money;confirmed:Money;estimate:Money;estimateCount:number;excessCount:number;currentCount:number;arrearsCount:number;progress:number|null};
type Forecast = {confirmed:Money;estimate:Money;known:Money;unknown:number;reminders:number};
type AttentionRow = {event_id:string;event_type:string;title:string;due_on:string;amount_sen:string|null;amount:Money|null;is_estimate:boolean;date_status:"unpaid_invoice"|"noncash_reminder"|"past_date"|"upcoming"};
type Contribution = {sum:Money;mismatch:number;groups:{key:string;amount:Money}[]};
type Coverage = {unissuedScheduledCount:number;unissuedScheduledEstimate:Money;unissuedFlexibleCount:number;mileageOnlyCount:number;mileageDueNowCount:number;mileageUnknownCount:number;unscheduledPayableDebtCount:number;undatedShoppingCount:number;requiredFundsGeneratedOnly:boolean;forecastComplete:boolean;arbitraryPlannedSpendSupported:boolean;debtScheduleSupported:boolean};
type Payments = {actualMonthAllocated:Money;progressBasis:"instance_period_start";cashBasis:"transaction_occurred_on"};
export function parseOverview(data:unknown,household:string,user:string,days:number):{asOf:string;monthStart:string;k:DashboardMetrics|null;f:Forecast|null;c:Contribution|null;attention:{rows:AttentionRow[];count:number}|null;coverage:Coverage|null;payments:Payments|null}|null;
