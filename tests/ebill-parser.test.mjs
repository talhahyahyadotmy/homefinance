import test from "node:test";
import assert from "node:assert/strict";
import {
  extractAccountTokens,
  extractBillAmountSen,
  extractBillDueDate,
  extractNewBillDetailsFromText,
  matchAndParseEbillEmail,
} from "../lib/ebill-parser.mjs";

const SAMPLE_COMMITMENTS = [
  { id: "c-air", name: "Air Johor Kluang", account_ref: "86445279-K6239180" },
  { id: "c-tnb", name: "TNB rumah kluang", account_ref: "210397611809" },
  { id: "c-fibre", name: "Celcom Fibre", account_ref: "922027859 AKAUN" },
  { id: "c-ayah", name: "Celcom Ayah", account_ref: "01120673714" },
  { id: "c-xox", name: "XOX Talhah", account_ref: "0197093696" },
  { id: "c-iwk", name: "IWK Kluang", account_ref: "10116432" },
];

test("extractAccountTokens extracts sub-tokens, strips descriptive words, and aliases 01x <-> 601x", () => {
  const airTokens = extractAccountTokens("86445279-K6239180");
  assert.ok(airTokens.includes("86445279"));
  assert.ok(airTokens.includes("k6239180"));

  const fibreTokens = extractAccountTokens("922027859 AKAUN Before 16hb");
  assert.ok(fibreTokens.includes("922027859"));
  assert.ok(!fibreTokens.includes("akaun"));

  const celcomTokens = extractAccountTokens("011-2067 3714");
  assert.ok(celcomTokens.includes("01120673714"));
  assert.ok(celcomTokens.includes("601120673714"));
});

test("extractBillAmountSen and extractBillDueDate parse Malaysian BM & EN utility e-Bills", () => {
  assert.equal(
    extractBillAmountSen("Tunggakan Lepas: RM 0.00 | Jumlah Perlu Dibayar: RM 218.50"),
    21850,
  );
  assert.equal(
    extractBillAmountSen("Previous Balance RM 120.00. Total Amount Due: MYR 139.00"),
    13900,
  );
  assert.equal(
    extractBillDueDate("Sila Bayar Sebelum: 20 Dis 2026 untuk elak pemotongan."),
    "2026-12-20",
  );
  assert.equal(
    extractBillDueDate("Payment Due Date: 16/01/2027"),
    "2027-01-16",
  );
});

test("matchAndParseEbillEmail matches TNB, Ranhill SAJ partial ref, and +60 telco phone numbers dynamically", () => {
  const tnb = matchAndParseEbillEmail(
    {
      subject: "myTNB e-Bil Bulanan Anda Sedia Disemak",
      body: "No. Akaun: 2103 9761 1809\nJumlah Bil Semasa: RM 194.65\nTarikh Akhir Bayaran: 22-12-2026",
    },
    SAMPLE_COMMITMENTS,
  );
  assert.ok(tnb);
  assert.equal(tnb.commitment.id, "c-tnb");
  assert.equal(tnb.amountSen, 19465);
  assert.equal(tnb.dueOn, "2026-12-22");

  const saj = matchAndParseEbillEmail(
    {
      subject: "Ranhill SAJ e-Bill",
      body: "Akaun Air: 86445279 | Jumlah Perlu Bayar RM 38.40 | Bayar Sebelum 18 Disember 2026",
    },
    SAMPLE_COMMITMENTS,
  );
  assert.ok(saj);
  assert.equal(saj.commitment.id, "c-air");
  assert.equal(saj.amountSen, 3840);
  assert.equal(saj.dueOn, "2026-12-18");

  const telco = matchAndParseEbillEmail(
    {
      subject: "CelcomDigi Monthly Statement",
      body: "Mobile Number: +6011-2067 3714. Total Amount Due: RM 68.00. Due Date: 05 Jan 2027",
    },
    SAMPLE_COMMITMENTS,
  );
  assert.ok(telco);
  assert.equal(telco.commitment.id, "c-ayah");
  assert.equal(telco.amountSen, 6800);
  assert.equal(telco.dueOn, "2027-01-05");
});

test("extractNewBillDetailsFromText accurately parses TNB, Ranhill SAJ, CelcomDigi, IWK, and Reload receipt layouts", () => {
  // Synthetic TNB layout with Deposit Sekuriti & Bayaran Bagi Tempoh distractors
  const tnbPdf = extractNewBillDetailsFromText(
    "TENAGA NASIONAL BERHAD\nDEPOSIT SEKURITI\nRM259.99\nNO. AKAUN\n210000112233\nBAYARAN BAGI TEMPOH\n01.11.2026 - 30.11.2026\nRM70.65\nBiller Code: 5454\nRef-1: 210000112233\nJumlah Bil Anda (RM)\n57.10\nSila bayar sebelum\n31 Dis 2026",
    "OPC2_210000112233.pdf",
  );
  assert.equal(tnbPdf.suggestedName, "Bil Elektrik TNB");
  assert.equal(tnbPdf.accountRef, "210000112233");
  assert.equal(tnbPdf.amountRm, "57.10");
  assert.equal(tnbPdf.dueOn, "2026-12-31");
  assert.equal(tnbPdf.variable, true);

  // Synthetic Ranhill SAJ layout (no RM prefix on payable total, SEGERA table due date)
  const sajPdf = extractNewBillDetailsFromText(
    "RANHILL SAJ SDN. BHD.\nNO. AKAUN\nDEPOSIT:\n70.00\n11223344-K9988776\nRINGKASAN BIL TARIKH AMAUN (RM) BAYAR SEBELUM\nTUNGGAKAN\nJUMLAH BIL SEMASA 12/11/2026 10.50\nSEGERA\n12/12/2026\nJUMLAH PERLU DIBAYAR 21.00",
    "Bill-2026-Dec.pdf",
  );
  assert.equal(sajPdf.suggestedName, "Bil Air Johor");
  assert.equal(sajPdf.accountRef, "11223344-K9988776");
  assert.equal(sajPdf.amountRm, "21.00");
  assert.equal(sajPdf.dueOn, "2026-12-12");

  // Synthetic CelcomDigi tabular summary
  const celcomPdf = extractNewBillDetailsFromText(
    "CelcomDigi\nService Number : 014-0001122\nAccount Number : 865900001\nOverdue Charges Current Charges Due Date Amount Due\nRM 0.00 RM 37.10 19/12/2026 RM 37.10",
    "CelcomDigiBill.pdf",
  );
  assert.equal(celcomPdf.accountRef, "865900001");
  assert.equal(celcomPdf.amountRm, "37.10");
  assert.equal(celcomPdf.dueOn, "2026-12-19");

  // Synthetic IWK layout with JomPAY Ref-1 & Caj Tetap RM 15.00 distractor
  const iwkPdf = extractNewBillDetailsFromText(
    "INDAH WATER KONSORTIUM\nBiller Code:68502\nRef-1:10110009999\nCaj Tetap RM 15.00 x 6 Bulan x 1 Unit 90.00\nJumlah Selepas Penggenapan RM 208.00\nSila bayar sebelum : 31/08/2026",
    "IWK.pdf",
  );
  assert.equal(iwkPdf.suggestedName, "Bil Pembetungan IWK");
  assert.equal(iwkPdf.accountRef, "10110009999");
  assert.equal(iwkPdf.amountRm, "208.00");
  assert.equal(iwkPdf.dueOn, "2026-08-31");
  assert.equal(iwkPdf.frequency, "half_yearly");

  // Synthetic Prepaid Reload receipt
  const reloadPdf = extractNewBillDetailsFromText(
    "CelcomDigi\nPayment Successful!\nTransaction Type\nReload\nAmount\nRM30.00",
    "Reload.pdf",
  );
  assert.equal(reloadPdf.isReloadReceipt, true);
  assert.equal(reloadPdf.amountRm, "30.00");
  assert.equal(reloadPdf.variable, false);
});

test("extractNewBillDetailsFromText parses PBT / MPK Cukai Harta payable amount and ignores property valuation", () => {
  const mpkSample = `
No. Bil : 20267T06Z4001042571125
Tarikh Bil : 2026-07-01
Taksiran Nilaian : RM 166,000.00
Kadar (%) : 0.18
Nilai Tahunan : RM 298.80
No. Akaun : T06Z4001042571
JULAI - DISEMBER 2026
Tunggakan (RM) Semasa (RM)
Cukai Harta 0.00 149.40
Jumlah 0.00 149.40
Jumlah Yang Perlu Dibayar (RM) 149.40
Biller Code: 9936
Ref-1: T06Z4001042571
  `;
  const parsed = extractNewBillDetailsFromText(
    mpkSample,
    "MPK_CUKAI_P2-26_EMAIL_T06Z4001042571.pdf",
  );
  assert.equal(parsed.amountSen, 14940);
  assert.equal(parsed.accountRef, "T06Z4001042571");
  assert.equal(parsed.provider, "Majlis Perbandaran Kluang (MPK)");
  assert.equal(parsed.suggestedName, "Cukai Harta MPK");
  assert.equal(parsed.frequency, "half_yearly");
});

