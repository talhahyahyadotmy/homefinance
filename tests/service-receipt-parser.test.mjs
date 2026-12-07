import test from "node:test";
import assert from "node:assert/strict";
import { parseServiceReceiptText } from "../lib/service-receipt-parser.mjs";

test("parseServiceReceiptText parses Perodua Service Centre PDF invoice", () => {
  const sample = `
PERODUA SERVICE CENTRE KLUANG SDN BHD
TAX INVOICE
Invoice Date: 05/12/2026
Odometer: 65,420 km
Fully Synthetic Engine Oil 0W-20 1 185.00
Oil Filter Element 1 18.50
Drain Plug Gasket 1 4.50
Labour Charges 1 95.00
SST 8% 7.60
Grand Total: RM 310.60
  `;
  const res = parseServiceReceiptText(sample);
  assert.equal(res.ok, true);
  assert.equal(res.merchant, "PERODUA SERVICE CENTRE KLUANG SDN BHD");
  assert.equal(res.serviceDate, "2026-12-05");
  assert.equal(res.odometerKm, 65420);
  assert.equal(res.totalSen, 31060);
  assert.equal(res.totalRm, "310.60");
  assert.equal(res.items.length, 4);
  assert.equal(res.items[0].name, "Fully Synthetic Engine Oil 0W-20");
  assert.equal(res.items[0].amountRm, "185.00");
});

test("parseServiceReceiptText parses aircond / appliance PDF receipt without odometer", () => {
  const sample = `
SEJUK AIRCOND ENTERPRISE
Resit Rasmi
Tarikh Servis: 14 Nov 2026
Chemical Overhaul 1.5HP 2 280.00
Topup Gas R32 1 80.00
Jumlah Keseluruhan: RM 360.00
  `;
  const res = parseServiceReceiptText(sample);
  assert.equal(res.ok, true);
  assert.equal(res.merchant, "SEJUK AIRCOND ENTERPRISE");
  assert.equal(res.serviceDate, "2026-11-14");
  assert.equal(res.odometerKm, null);
  assert.equal(res.totalSen, 36000);
  assert.equal(res.items.length, 2);
  assert.equal(res.items[0].qty, 2);
});

test("parseServiceReceiptText falls back to summary item when no individual lines match", () => {
  const sample = `
BENGKEL AUTO MAJU
Date: 2026-12-01
Mileage: 42000 km
Total Payable RM 450.00
  `;
  const res = parseServiceReceiptText(sample);
  assert.equal(res.ok, true);
  assert.equal(res.odometerKm, 42000);
  assert.equal(res.totalRm, "450.00");
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].name, "Servis Penyelenggaraan");
  assert.equal(res.items[0].amountRm, "450.00");
});

test("parseServiceReceiptText parses real Perodua PSS-015-D format ignoring Printed By and Registration Date", () => {
  const sample = `
Printed By : STAFF NAME(505799) Printed Date/Time : 04/03/2025 2:54:32 PM
PSS-015-D
PERODUA SALES SDN BHD (066332-U)
SUBANG JAYA SERVICE CENTRE (198101000227)
Registration Date : 30/01/2021
Wty Exp Date : 30/01/2026
Invoice Date / Time : 12/03/2025 4:23 PM
Current Mileage : 110571
LABOUR INFORMATION
1 431991 FRONT SUSPENSION (STRUT TYPE) OTHERS R&R 88.00 8.00 7.04 95.04
2 TYR03A Alignment & Balancing 55.00 8.00 4.40 59.40
PARTS INFORMATION
1 \`PART1 48609-BZ110 SUPPORT SUB-ASSY, FR SUSPENSION 2 91.20 182.40
2 \`PART1 48815-BZ250 BUSH, STABILIZER 2 5.30 10.60
Total Invoice Amount [RM]
400.25
Total Deposit Amount [RM] 245.80
Total Amt Payable [RM] 154.45
  `;
  const res = parseServiceReceiptText(sample);
  assert.equal(res.ok, true);
  assert.equal(res.merchant, "Perodua Subang Jaya Service Centre");
  assert.equal(res.serviceDate, "2025-03-12");
  assert.equal(res.odometerKm, 110571);
  assert.equal(res.totalRm, "400.25");
  assert.equal(res.items.length, 4);
  assert.equal(res.items[0].amountRm, "95.04");
  assert.equal(res.items[2].qty, 2);
});

test("parseServiceReceiptText parses ServAuto Official Receipt and V2.12 SQL migration is valid", async () => {
  const sample = `
Your Neighbourhood Auto Care Expert
SERVAUTO SDN.BHD. 202401012487(1558337V)
OFFICIAL RECEIPT
Create Date: 2026-10-13
OEM Oil Filter 1 20.00
PETRONAS NEXTA 0W-20 SP Fully Syn - 4L CSP 1 259.00
Service Price Standard Oil Change 1 30.00
Subtotal 309.00
Discount 62.62
Total 246.38
  `;
  const res = parseServiceReceiptText(sample);
  assert.equal(res.ok, true);
  assert.equal(res.merchant, "ServAuto Sdn Bhd");
  assert.equal(res.serviceDate, "2026-10-13");
  assert.equal(res.totalRm, "246.38");
  assert.equal(res.items.length, 3);

  const fs = await import("node:fs");
  const path = await import("node:path");
  const sql = fs.readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/20261207010000_v212_historical_service_and_edit.sql"),
    "utf8",
  );
  assert.match(sql, /add column if not exists is_historical boolean not null default false/i);
  assert.match(sql, /and not s\.is_historical/i);
  assert.match(sql, /create or replace function public\.update_uat_service_meta/i);
  assert.match(sql, /set search_path = ''/i);
});

