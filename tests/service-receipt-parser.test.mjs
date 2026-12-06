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
