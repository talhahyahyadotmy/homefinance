import test from "node:test";
import assert from "node:assert/strict";
import {
  availablePeriods,
  parseFinanceReport,
  period,
  reportCsv,
  reportExactJson,
} from "../lib/finance-report.ts";
import {
  inspectZipEntries,
  reportXlsx,
  zipFiles,
} from "../lib/report-archive.ts";

function makeValidReport(overrides = {}) {
  const base = {
    summary: {
      count: 4,
      cash_out_sen: 35000,
      cash_in_sen: 100000,
      known_expense_sen: 25000,
      principal_repaid_sen: 0,
      income_sen: 100000,
      borrowed_sen: 0,
      collected_sen: 0,
      internal_movement_sen: 0,
      unknown_debt_split: 1,
      funding_mismatch: 1,
    },
    categories: [
      { category: "Hutang & Pembiayaan", cash_out_sen: 10000, known_expense_sen: null },
      { category: "Lain-lain", cash_out_sen: 0, known_expense_sen: 0 },
      { category: "Makanan & Minuman", cash_out_sen: 25000, known_expense_sen: 25000 },
    ],
    contributions: [
      {
        category: "Hutang & Pembiayaan",
        owner_kind: "unallocated",
        owner_user_id: null,
        amount_sen: 10000,
      },
      {
        category: "Makanan & Minuman",
        owner_kind: "member",
        owner_user_id: "00000000-0000-4000-8000-000000000001",
        amount_sen: 10000,
      },
      {
        category: "Makanan & Minuman",
        owner_kind: "joint",
        owner_user_id: null,
        amount_sen: 10000,
      },
      {
        category: "Makanan & Minuman",
        owner_kind: "external",
        owner_user_id: null,
        amount_sen: 5000,
      },
    ],
    transactions: [
      {
        id: "tx-1",
        occurred_on: "2026-12-03",
        description: "Groceries & Market <fresh> \"test\"",
        kind: "expense",
        category: "Makanan & Minuman",
        amount_sen: 20000,
        cash_in_sen: 0,
        cash_out_sen: 20000,
        expense_sen: 20000,
        principal_repaid_sen: 0,
        recorded_by: "00000000-0000-4000-8000-000000000001",
        paid_by: "00000000-0000-4000-8000-000000000001",
      },
      {
        id: "tx-2",
        occurred_on: "2026-12-02",
        description: "Lunch subsidy",
        kind: "expense",
        category: "Makanan & Minuman",
        amount_sen: 5000,
        cash_in_sen: 0,
        cash_out_sen: 5000,
        expense_sen: 5000,
        principal_repaid_sen: 0,
        recorded_by: "00000000-0000-4000-8000-000000000001",
        paid_by: null,
      },
      {
        id: "tx-3",
        occurred_on: "2026-12-01",
        description: "Loan repayment without split",
        kind: "debt_repayment",
        category: "Hutang & Pembiayaan",
        amount_sen: 10000,
        cash_in_sen: 0,
        cash_out_sen: 10000,
        expense_sen: null,
        principal_repaid_sen: null,
        recorded_by: "00000000-0000-4000-8000-000000000002",
        paid_by: "00000000-0000-4000-8000-000000000002",
      },
      {
        id: "tx-4",
        occurred_on: "2026-12-01",
        description: "Salary",
        kind: "income",
        category: "Lain-lain",
        amount_sen: 100000,
        cash_in_sen: 100000,
        cash_out_sen: 0,
        expense_sen: 0,
        principal_repaid_sen: 0,
        recorded_by: "00000000-0000-4000-8000-000000000001",
        paid_by: null,
      },
    ],
  };
  return { ...base, ...overrides };
}

test("parseFinanceReport accepts valid report with all 4 owner kinds and nullable debt split", () => {
  const input = makeValidReport();
  const parsed = parseFinanceReport(input);
  assert.ok(parsed);
  assert.equal(parsed.summary.cash_out_sen, 35000);
  assert.equal(parsed.contributions.length, 4);
  assert.equal(parsed.transactions.length, 4);
  assert.equal(parsed.transactions[2].expense_sen, null);
  assert.equal(parsed.transactions[2].principal_repaid_sen, null);
});

test("parseFinanceReport accepts empty report", () => {
  const empty = {
    summary: {
      count: 0,
      cash_out_sen: 0,
      cash_in_sen: 0,
      known_expense_sen: 0,
      principal_repaid_sen: 0,
      income_sen: 0,
      borrowed_sen: 0,
      collected_sen: 0,
      internal_movement_sen: 0,
      unknown_debt_split: 0,
      funding_mismatch: 0,
    },
    categories: [],
    contributions: [],
    transactions: [],
  };
  const parsed = parseFinanceReport(empty);
  assert.ok(parsed);
  assert.equal(parsed.summary.count, 0);
});

test("parseFinanceReport fails closed on unsafe integer (> Number.MAX_SAFE_INTEGER)", () => {
  const unsafeInt = Number.MAX_SAFE_INTEGER + 1; // 9007199254740992
  const badSummary = makeValidReport();
  badSummary.summary.cash_out_sen = unsafeInt;
  assert.equal(parseFinanceReport(badSummary), null);

  const badTx = makeValidReport();
  badTx.transactions[0].amount_sen = unsafeInt;
  assert.equal(parseFinanceReport(badTx), null);

  const badContrib = makeValidReport();
  badContrib.contributions[0].amount_sen = unsafeInt;
  assert.equal(parseFinanceReport(badContrib), null);

  const badCat = makeValidReport();
  badCat.categories[0].cash_out_sen = unsafeInt;
  assert.equal(parseFinanceReport(badCat), null);
});

test("parseFinanceReport fails closed on NaN, Infinity, floats, and negatives", () => {
  for (const badVal of [Number.NaN, Number.POSITIVE_INFINITY, 12.5, -1, "100"]) {
    const r = makeValidReport();
    r.summary.income_sen = badVal;
    assert.equal(parseFinanceReport(r), null, `Expected rejection for ${String(badVal)}`);
  }
});

test("parseFinanceReport fails closed on broken contribution conservation", () => {
  const broken = makeValidReport();
  broken.contributions[0].amount_sen = 9999; // sum is 34999 != 35000
  assert.equal(parseFinanceReport(broken), null);
});

test("parseFinanceReport fails closed on unknown owner_kind or invalid owner_user_id", () => {
  const badKind = makeValidReport();
  badKind.contributions[0].owner_kind = "spouse";
  assert.equal(parseFinanceReport(badKind), null);

  const memberWithoutUser = makeValidReport();
  memberWithoutUser.contributions[1].owner_user_id = null;
  assert.equal(parseFinanceReport(memberWithoutUser), null);

  const jointWithUser = makeValidReport();
  jointWithUser.contributions[2].owner_user_id = "00000000-0000-4000-8000-000000000001";
  assert.equal(parseFinanceReport(jointWithUser), null);
});

test("period() validates YYYY-MM, YYYY, all, leap years, and safely falls back on invalid inputs", () => {
  assert.deepEqual(period("2026-12", "2026-12-03"), {
    period: "2026-12",
    from: "2026-12-01",
    to: "2026-12-31",
  });
  assert.deepEqual(period("2026", "2026-12-03"), {
    period: "2026",
    from: "2026-01-01",
    to: "2026-12-31",
  });
  assert.deepEqual(period("all", "2026-12-03"), {
    period: "all",
    from: null,
    to: null,
  });
  // Leap year February
  assert.deepEqual(period("2024-02", "2026-12-03"), {
    period: "2024-02",
    from: "2024-02-01",
    to: "2024-02-29",
  });
  // Non-leap year February
  assert.deepEqual(period("2025-02", "2026-12-03"), {
    period: "2025-02",
    from: "2025-02-01",
    to: "2025-02-28",
  });
  // Invalid values fall back safely to current month
  for (const invalid of [null, undefined, "", "2026-13", "2026-00", "1899-05", "2026-12-03", "all;drop", 2026]) {
    assert.deepEqual(period(invalid, "2026-12-03"), {
      period: "2026-12",
      from: "2026-12-01",
      to: "2026-12-31",
    });
  }
});

test("availablePeriods() generates canonical monthly, yearly, and all choices with year rollover", () => {
  const decChoices = availablePeriods("2026-12-03");
  assert.deepEqual(
    decChoices.map((c) => [c.value, c.kind]),
    [
      ["2026-12", "month"],
      ["2026-11", "month"],
      ["2026", "year"],
      ["2025", "year"],
      ["all", "all"],
    ],
  );
  const janChoices = availablePeriods("2026-01-05");
  assert.equal(janChoices[0].value, "2026-01");
  assert.equal(janChoices[1].value, "2025-12");
  assert.equal(janChoices[2].value, "2026");
  assert.equal(janChoices[3].value, "2025");
  assert.equal(janChoices[4].value, "all");
});

test("reportCsv neutralizes spreadsheet formula injection, escapes quotes, uses UTF-8 BOM, CRLF, and exact integers", () => {
  const vectors = [
    "=SUM(A1)",
    "+cmd|' /C calc'!A0",
    "-1+1",
    "@SUM(1+1)",
    "  =1+1",
    "\t=1+1",
    "\tplain",
    "\r=2+2",
    '\n+3+3 "quoted", value',
    "\u0000=4+4",
  ];
  const report = makeValidReport({
    summary: {
      count: vectors.length + 1,
      cash_out_sen: Number.MAX_SAFE_INTEGER,
      cash_in_sen: 0,
      known_expense_sen: Number.MAX_SAFE_INTEGER,
      principal_repaid_sen: 0,
      income_sen: 0,
      borrowed_sen: 0,
      collected_sen: 0,
      internal_movement_sen: 0,
      unknown_debt_split: 0,
      funding_mismatch: 0,
    },
    categories: [
      { category: "Utiliti", cash_out_sen: Number.MAX_SAFE_INTEGER, known_expense_sen: Number.MAX_SAFE_INTEGER },
    ],
    contributions: [
      { category: "Utiliti", owner_kind: "joint", owner_user_id: null, amount_sen: Number.MAX_SAFE_INTEGER },
    ],
    transactions: [
      ...vectors.map((desc, idx) => ({
        id: `vec-${idx}`,
        occurred_on: "2026-12-03",
        description: desc,
        kind: "expense",
        category: "Utiliti",
        amount_sen: 0,
        cash_in_sen: 0,
        cash_out_sen: 0,
        expense_sen: 0,
        principal_repaid_sen: 0,
        recorded_by: "u1",
        paid_by: null,
      })),
      {
        id: "safe-max",
        occurred_on: "2026-12-03",
        description: 'Normal "Bil Air" - Mac',
        kind: "expense",
        category: "Utiliti",
        amount_sen: Number.MAX_SAFE_INTEGER,
        cash_in_sen: 0,
        cash_out_sen: Number.MAX_SAFE_INTEGER,
        expense_sen: Number.MAX_SAFE_INTEGER,
        principal_repaid_sen: 0,
        recorded_by: "u1",
        paid_by: null,
      },
    ],
  });

  const csv = reportCsv(report);
  assert.ok(csv.startsWith("\uFEFF"), "CSV must start with UTF-8 BOM");
  assert.ok(csv.includes("\r\n"), "CSV must use CRLF line endings");
  for (const v of vectors) {
    const expectedEscaped = `"'${v.replace(/"/g, '""')}"`;
    assert.ok(csv.includes(expectedEscaped), `Expected formula-neutralized CSV cell for ${JSON.stringify(v)}`);
  }
  // Normal text with quotes gets RFC 4180 doubled quotes without formula prefix
  assert.ok(csv.includes('"Normal ""Bil Air"" - Mac"'));
  // Exact max safe integer formatted without scientific notation
  assert.ok(csv.includes('"9007199254740991"'));
  assert.ok(!csv.includes("9.007"));
});

test("reportExactJson emits schema v2 metadata, backward-compatible report, and exact decimal sen strings", () => {
  const report = parseFinanceReport(makeValidReport());
  assert.ok(report);
  const rawJson = reportExactJson(report, "2026-12");
  const parsed = JSON.parse(rawJson);

  assert.equal(parsed.schema_version, 2);
  assert.equal(parsed.currency, "MYR");
  assert.equal(parsed.amount_unit, "sen");
  assert.equal(parsed.exact_integer_strings, true);
  assert.equal(parsed.workspace, "UAT");
  assert.equal(parsed.period, "2026-12");

  // Backward-compatible report still validates cleanly
  assert.ok(parseFinanceReport(parsed.report));

  // Exact string mirrors
  assert.equal(parsed.exact.summary.cash_out_sen, "35000");
  assert.equal(parsed.exact.summary.cash_in_sen, "100000");
  assert.equal(parsed.exact.summary.known_expense_sen, "25000");
  assert.equal(parsed.exact.summary.count, 4);
  assert.equal(parsed.exact.categories[0].cash_out_sen, "10000");
  assert.equal(parsed.exact.categories[0].known_expense_sen, null);
  assert.equal(parsed.exact.contributions[0].amount_sen, "10000");
  assert.equal(parsed.exact.transactions[0].amount_sen, "20000");
  assert.equal(parsed.exact.transactions[2].expense_sen, null);
  assert.equal(parsed.exact.transactions[2].principal_repaid_sen, null);

  // Deterministic serialization regardless of input summary key insertion order
  const reordered = {
    ...report,
    summary: Object.fromEntries(Object.entries(report.summary).reverse()),
  };
  assert.equal(reportExactJson(reordered, "2026-12"), rawJson);
});

test("zipFiles and inspectZipEntries verify UTF-8 names/contents and detect CRC-32 tampering", () => {
  const utf8Name = "laporan—ujian-2026.txt";
  const utf8Content = "Ringkasan kewangan — RM 350.00 (ujian) ✓";
  const archive = zipFiles({ [utf8Name]: utf8Content });
  const entries = inspectZipEntries(archive);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].name, utf8Name);
  assert.equal(entries[0].text, utf8Content);
  assert.equal(entries[0].size, Buffer.byteLength(utf8Content, "utf8"));
  assert.equal(entries[0].utf8Flag, true);

  // Tamper one payload byte -> CRC-32 check must fail
  const tampered = Buffer.from(archive);
  const payloadOffset = 30 + Buffer.byteLength(utf8Name, "utf8");
  tampered[payloadOffset] ^= 0x01;
  assert.throws(() => inspectZipEntries(tampered), /CRC-32 mismatch/);

  // Truncated archive -> must fail
  assert.throws(() => inspectZipEntries(archive.subarray(0, 15)), /Invalid ZIP/);
});

test("reportXlsx and full ZIP bundle pass complete binary roundtrip and formula neutralization checks", () => {
  const report = makeValidReport();
  report.transactions[0].description = '=SUM(A1) & <tag> "x"';
  report.transactions[1].description = "  +cmd|' /C calc'!A0";
  report.transactions[2].description = "\t-1+1";
  report.transactions[3].description = "@HYPERLINK(\"http://example.test\")";
  const validated = parseFinanceReport(report);
  assert.ok(validated);

  const xlsxBuf = reportXlsx(validated);
  const xlsxEntries = inspectZipEntries(xlsxBuf);
  const byName = new Map(xlsxEntries.map((e) => [e.name, e]));

  for (const expectedPart of [
    "[Content_Types].xml",
    "_rels/.rels",
    "xl/workbook.xml",
    "xl/_rels/workbook.xml.rels",
    "xl/worksheets/sheet1.xml",
    "xl/worksheets/sheet2.xml",
    "xl/worksheets/sheet3.xml",
    "xl/worksheets/sheet4.xml",
  ]) {
    assert.ok(byName.has(expectedPart), `Missing XLSX part ${expectedPart}`);
    const xmlText = byName.get(expectedPart).text;
    assert.ok(xmlText.startsWith('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'));
  }

  const workbookXml = byName.get("xl/workbook.xml").text;
  assert.ok(workbookXml.includes('name="Summary"'));
  assert.ok(workbookXml.includes('name="Categories"'));
  assert.ok(workbookXml.includes('name="Contributions"'));
  assert.ok(workbookXml.includes('name="Transactions"'));

  const txSheetXml = byName.get("xl/worksheets/sheet4.xml").text;
  // Formula neutralization + clean XML escaping
  assert.ok(txSheetXml.includes("<t xml:space=\"preserve\">'=SUM(A1) &amp; &lt;tag&gt; &quot;x&quot;</t>"));
  assert.ok(txSheetXml.includes("<t xml:space=\"preserve\">'  +cmd|' /C calc'!A0</t>"));
  assert.ok(txSheetXml.includes("<t xml:space=\"preserve\">'\t-1+1</t>"));
  assert.ok(txSheetXml.includes("<t xml:space=\"preserve\">'@HYPERLINK(&quot;http://example.test&quot;)</t>"));
  // Exact numeric values inside <v>
  assert.ok(txSheetXml.includes("<v>20000</v>"));
  assert.ok(txSheetXml.includes("<v>100000</v>"));

  // Full ZIP export bundle roundtrip
  const csv = reportCsv(validated);
  const json = reportExactJson(validated, "2026-12");
  const bundleZip = zipFiles({
    "report.xlsx": xlsxBuf,
    "report.csv": csv,
    "report.json": json,
  });

  const bundleEntries = inspectZipEntries(bundleZip);
  assert.deepEqual(
    bundleEntries.map((e) => e.name),
    ["report.xlsx", "report.csv", "report.json"],
  );

  const bundleMap = new Map(bundleEntries.map((e) => [e.name, e]));
  // Nested report.xlsx is byte-identical and passes full ZIP/CRC verification
  assert.ok(bundleMap.get("report.xlsx").data.equals(xlsxBuf));
  assert.equal(inspectZipEntries(bundleMap.get("report.xlsx").data).length, 8);

  // report.csv in bundle matches and starts with BOM
  assert.equal(bundleMap.get("report.csv").text, csv);
  assert.ok(bundleMap.get("report.csv").text.startsWith("\uFEFF"));

  // report.json in bundle parses cleanly as schema v2
  const bundleJson = JSON.parse(bundleMap.get("report.json").text);
  assert.equal(bundleJson.schema_version, 2);
  assert.equal(bundleJson.exact_integer_strings, true);
  assert.equal(bundleJson.exact.summary.cash_out_sen, "35000");
});
