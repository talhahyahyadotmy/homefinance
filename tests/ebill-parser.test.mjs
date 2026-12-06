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

test("extractNewBillDetailsFromText auto-fills TNB, Ranhill SAJ, and IWK PDFs cleanly", () => {
  const tnbPdf = extractNewBillDetailsFromText(
    "TENAGA NASIONAL BERHAD\nNo. Akaun: 210397611809\nJumlah Perlu Dibayar: RM 245.80\nBayar Sebelum: 20 Dis 2026",
    "TNB_Dis2026.pdf",
  );
  assert.equal(tnbPdf.suggestedName, "Bil Elektrik TNB");
  assert.equal(tnbPdf.provider, "Tenaga Nasional Berhad (TNB)");
  assert.equal(tnbPdf.accountRef, "210397611809");
  assert.equal(tnbPdf.amountRm, "245.80");
  assert.equal(tnbPdf.dueOn, "2026-12-20");
  assert.equal(tnbPdf.variable, true);

  const iwkPdf = extractNewBillDetailsFromText(
    "Indah Water Konsortium Sdn Bhd\nAccount No: 10116432\nTotal Amount Due: RM 108.00\nDue Date: 31/01/2027",
    "IWK_2026.pdf",
  );
  assert.equal(iwkPdf.suggestedName, "Bil Pembetungan IWK");
  assert.equal(iwkPdf.accountRef, "10116432");
  assert.equal(iwkPdf.amountRm, "108.00");
  assert.equal(iwkPdf.frequency, "half_yearly");
  assert.equal(iwkPdf.variable, false);
});
