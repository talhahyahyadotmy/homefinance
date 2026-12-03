import test from "node:test";
import assert from "node:assert/strict";
import {parseOverview} from "../lib/dashboard-overview.mjs";
import {billFilter} from "../lib/bill-display-filter.mjs";
const fixture={
 "version":2,
 "scope":"sandbox",
 "household_id":"h",
 "as_of":"2026-12-03",
 "month_start":"2026-12-01",
 "current_month":{"count":3,"confirmed_total_sen":"30000","confirmed_paid_sen":"10000","confirmed_outstanding_sen":"20000","estimated_outstanding_sen":"5000","estimate_count":1,"excess_count":0},
 "arrears":{"count":1,"confirmed_sen":"10000","estimated_sen":"1000"},
 "required_funds":{"confirmed_sen":"30000","estimated_sen":"6000"},
 "forecast":[
  {"days":7,"confirmed_sen":"30000","estimated_sen":"6000","unknown_count":1,"noncash_reminder_count":2},
  {"days":14,"confirmed_sen":"30000","estimated_sen":"6000","unknown_count":1,"noncash_reminder_count":2},
  {"days":30,"confirmed_sen":"30000","estimated_sen":"6000","unknown_count":1,"noncash_reminder_count":2},
  {"days":90,"confirmed_sen":"30000","estimated_sen":"6000","unknown_count":1,"noncash_reminder_count":2}
 ],
 "attention":[{"event_id":"s","event_type":"unpaid_service","title":"Invoice","due_on":"2026-12-01","amount_sen":"1000","is_estimate":false,"date_status":"unpaid_invoice"}],
 "attention_count":1,
 "contribution":{"cash_out_sen":"10000","mismatch_count":1,"owners":[{"owner_kind":"joint","owner_user_id":null,"amount_sen":"8000"},{"owner_kind":"unallocated","owner_user_id":null,"amount_sen":"2000"}]},
 "coverage":{
  "unissued_scheduled_count":2,
  "unissued_scheduled_estimate_sen":"15000",
  "unissued_flexible_count":1,
  "mileage_only_count":3,
  "mileage_due_now_count":1,
  "mileage_unknown_count":1,
  "unscheduled_payable_debt_count":2,
  "undated_shopping_count":4,
  "required_funds_generated_only":true,
  "forecast_complete":false,
  "arbitrary_planned_spend_supported":false,
  "debt_schedule_supported":false
 },
 "payments":{
  "actual_month_allocated_sen":"25000",
  "progress_basis":"instance_period_start",
  "cash_basis":"transaction_occurred_on"
 }
};
test("v2 scope and month",()=>assert.equal(parseOverview(fixture,"h","u",30)?.k?.required,36000));
test("confirmed progress",()=>assert.equal(parseOverview(fixture,"h","u",30)?.k?.progress,33));
test("warranty not cash",()=>{const f=parseOverview(fixture,"h","u",7)?.f;assert.equal(f?.reminders,2);assert.equal(f?.unknown,1);});
test("unknown scope and household refused",()=>{assert.equal(parseOverview(fixture,"wrong","u",7),null);assert.equal(parseOverview({...fixture,scope:"live"},"h","u",7),null);});
test("version mismatch refused (v1 and v3)",()=>{assert.equal(parseOverview({...fixture,version:1},"h","u",7),null);assert.equal(parseOverview({...fixture,version:3},"h","u",7),null);});
test("totals mismatch refused",()=>assert.equal(parseOverview({...fixture,required_funds:{confirmed_sen:"1",estimated_sen:"6000"}},"h","u",7)?.k,null));
test("invalid money refused",()=>assert.equal(parseOverview({...fixture,current_month:{...fixture.current_month,confirmed_total_sen:"9007199254740992"}},"h","u",7)?.k,null));
test("joint & mismatch preserved",()=>{const c=parseOverview(fixture,"h","u",7)?.c;assert.equal(c?.groups[2].amount,8000);assert.equal(c?.mismatch,1);});
test("unpaid invoice not recategorized",()=>assert.equal(parseOverview(fixture,"h","u",7)?.attention?.rows[0].date_status,"unpaid_invoice"));
test("invalid attention duplicate refused",()=>assert.equal(parseOverview({...fixture,attention:[fixture.attention[0],fixture.attention[0]],attention_count:2},"h","u",7)?.attention,null));
test("filter by name and status",()=>assert.equal((()=>{const bills=[{id:"a",commitment_id:"x",due_on:"2026-12-01",outstanding_sen:100,paid_sen:0,is_estimate:false},{id:"b",commitment_id:"y",due_on:"2026-12-02",outstanding_sen:200,paid_sen:10,is_estimate:false}];return billFilter(bills,new Map([["x","Air"],["y","Internet"]]),"internet","partial","due")[0].id==="b"&&billFilter(bills,new Map(),"","all","outstanding")[0].id==="b"&&bills[0].id==="a";})(),true));
test("invalid calendar date refused",()=>assert.equal(parseOverview({...fixture,as_of:"2026-12-99"},"h","u",7),null));
test("v2 coverage parsed accurately",()=>{
 const cov=parseOverview(fixture,"h","u",30)?.coverage;
 assert.deepEqual(cov,{
  unissuedScheduledCount:2,
  unissuedScheduledEstimate:15000,
  unissuedFlexibleCount:1,
  mileageOnlyCount:3,
  mileageDueNowCount:1,
  mileageUnknownCount:1,
  unscheduledPayableDebtCount:2,
  undatedShoppingCount:4,
  requiredFundsGeneratedOnly:true,
  forecastComplete:false,
  arbitraryPlannedSpendSupported:false,
  debtScheduleSupported:false
 });
 const exactBoundary=parseOverview({...fixture,coverage:{...fixture.coverage,mileage_only_count:2,mileage_due_now_count:1,mileage_unknown_count:1}},"h","u",30)?.coverage;
 assert.equal(exactBoundary?.mileageOnlyCount,2);
});
test("v2 payments parsed accurately and distinct from period progress",()=>{
 const ov=parseOverview(fixture,"h","u",30);
 assert.deepEqual(ov?.payments,{
  actualMonthAllocated:25000,
  progressBasis:"instance_period_start",
  cashBasis:"transaction_occurred_on"
 });
 assert.equal(ov?.k?.paid,10000);
});
test("invalid coverage container fails closed to null",()=>{
 for(const bad of [null,undefined,[],"coverage",42]){
  const ov=parseOverview({...fixture,coverage:bad},"h","u",30);
  assert.equal(ov?.coverage,null);
  assert.equal(ov?.k?.required,36000);
 }
});
test("invalid coverage counts rejected",()=>{
 const countKeys=["unissued_scheduled_count","unissued_flexible_count","mileage_only_count","mileage_due_now_count","mileage_unknown_count","unscheduled_payable_debt_count","undated_shopping_count"];
 for(const key of countKeys){
  for(const bad of [-1,1.5,"1",null,Number.MAX_SAFE_INTEGER+1]){
   assert.equal(parseOverview({...fixture,coverage:{...fixture.coverage,[key]:bad}},"h","u",30)?.coverage,null,`${key}=${String(bad)}`);
  }
 }
});
test("invalid coverage money string rejected",()=>{
 for(const bad of [15000,"-1","150.00","9007199254740992","",null]){
  assert.equal(parseOverview({...fixture,coverage:{...fixture.coverage,unissued_scheduled_estimate_sen:bad}},"h","u",30)?.coverage,null);
 }
});
test("invalid coverage booleans rejected",()=>{
 const boolKeys=["required_funds_generated_only","forecast_complete","arbitrary_planned_spend_supported","debt_schedule_supported"];
 for(const key of boolKeys){
  for(const bad of ["true","false",1,0,null,undefined]){
   assert.equal(parseOverview({...fixture,coverage:{...fixture.coverage,[key]:bad}},"h","u",30)?.coverage,null,`${key}=${String(bad)}`);
  }
 }
});
test("coverage mileage_due_now + mileage_unknown > mileage_only rejected",()=>{
 assert.equal(parseOverview({...fixture,coverage:{...fixture.coverage,mileage_only_count:2,mileage_due_now_count:2,mileage_unknown_count:1}},"h","u",30)?.coverage,null);
 assert.equal(parseOverview({...fixture,coverage:{...fixture.coverage,mileage_only_count:Number.MAX_SAFE_INTEGER,mileage_due_now_count:Number.MAX_SAFE_INTEGER,mileage_unknown_count:1}},"h","u",30)?.coverage,null);
});
test("invalid payments container and money rejected",()=>{
 for(const bad of [null,undefined,[],"payments"]){
  const ov=parseOverview({...fixture,payments:bad},"h","u",30);
  assert.equal(ov?.payments,null);
  assert.equal(ov?.coverage?.unissuedScheduledCount,2);
 }
 for(const bad of [25000,"-100","250.5","9007199254740992",null]){
  assert.equal(parseOverview({...fixture,payments:{...fixture.payments,actual_month_allocated_sen:bad}},"h","u",30)?.payments,null);
 }
});
test("wrong payments basis strings rejected",()=>{
 assert.equal(parseOverview({...fixture,payments:{...fixture.payments,progress_basis:"due_on"}},"h","u",30)?.payments,null);
 assert.equal(parseOverview({...fixture,payments:{...fixture.payments,progress_basis:"transaction_occurred_on"}},"h","u",30)?.payments,null);
 assert.equal(parseOverview({...fixture,payments:{...fixture.payments,cash_basis:"instance_period_start"}},"h","u",30)?.payments,null);
 assert.equal(parseOverview({...fixture,payments:{...fixture.payments,cash_basis:"due_on"}},"h","u",30)?.payments,null);
});
