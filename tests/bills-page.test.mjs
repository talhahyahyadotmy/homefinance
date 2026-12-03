import test from "node:test";
import assert from "node:assert/strict";
import { buildBillsHref, normalizeBillsQuery, parseBillsPage } from "../lib/bills-page.mjs";

function makeRow(overrides = {}) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    commitment_id: "22222222-2222-4222-8222-222222222222",
    name: "Tenaga Nasional",
    priority: 1,
    period_start: "2026-12-01",
    due_on: "2026-12-15",
    amount_sen: "15000",
    paid_sen: "5000",
    outstanding_sen: "10000",
    is_estimate: false,
    expected_debit: true,
    status: "partial",
    ...overrides,
  };
}

function makePayload(overrides = {}) {
  return {
    version: 1,
    offset: 0,
    limit: 25,
    total_count: 4,
    matched_count: 2,
    totals: {
      amount_sen: "50000",
      paid_sen: "15000",
      outstanding_sen: "35000",
      confirmed_outstanding_sen: "25000",
      estimated_outstanding_sen: "10000",
      excess_count: 0,
    },
    rows: [
      makeRow(),
      makeRow({
        id: "33333333-3333-4333-8333-333333333333",
        commitment_id: "44444444-4444-4444-8444-444444444444",
        name: "Air Selangor",
        priority: 3,
        period_start: "2026-12-01",
        due_on: "2026-12-20",
        amount_sen: "10000",
        paid_sen: "0",
        outstanding_sen: "10000",
        is_estimate: true,
        expected_debit: false,
        status: "estimate",
      }),
    ],
    ...overrides,
  };
}

test("parseBillsPage parses valid payload with totals conservation and row fields", () => {
  const parsed = parseBillsPage(makePayload());
  assert.ok(parsed);
  assert.equal(parsed.version, 1);
  assert.equal(parsed.offset, 0);
  assert.equal(parsed.limit, 25);
  assert.equal(parsed.total_count, 4);
  assert.equal(parsed.matched_count, 2);
  assert.equal(parsed.totals.amount, 50000);
  assert.equal(parsed.totals.paid, 15000);
  assert.equal(parsed.totals.outstanding, 35000);
  assert.equal(parsed.totals.confirmedOutstanding, 25000);
  assert.equal(parsed.totals.estimatedOutstanding, 10000);
  assert.equal(parsed.totals.excessCount, 0);
  assert.equal(parsed.totals.amount_sen, "50000");
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].name, "Tenaga Nasional");
  assert.equal(parsed.rows[0].priority, 1);
  assert.equal(parsed.rows[0].amount, 15000);
  assert.equal(parsed.rows[0].paid, 5000);
  assert.equal(parsed.rows[0].outstanding, 10000);
  assert.equal(parsed.rows[0].status, "partial");
  assert.equal(parsed.rows[1].is_estimate, true);
  assert.equal(parsed.rows[1].status, "estimate");
});

test("parseBillsPage supports empty rows, multi-page offset/limit, and excess_count", () => {
  const empty = parseBillsPage({
    version: 1,
    offset: 0,
    limit: 25,
    total_count: 0,
    matched_count: 0,
    totals: {
      amount_sen: "0",
      paid_sen: "0",
      outstanding_sen: "0",
      confirmed_outstanding_sen: "0",
      estimated_outstanding_sen: "0",
      excess_count: 0,
    },
    rows: [],
  });
  assert.ok(empty);
  assert.equal(empty.rows.length, 0);
  assert.equal(empty.totals.outstanding, 0);

  const paged = parseBillsPage(
    makePayload({
      offset: 25,
      limit: 25,
      total_count: 107,
      matched_count: 105,
      totals: {
        amount_sen: "107000",
        paid_sen: "5000",
        outstanding_sen: "105000",
        confirmed_outstanding_sen: "105000",
        estimated_outstanding_sen: "0",
        excess_count: 2,
      },
      rows: [
        makeRow({
          id: "55555555-5555-4555-8555-555555555555",
          status: "paid",
          paid_sen: "15000",
          outstanding_sen: "0",
        }),
        makeRow({
          id: "66666666-6666-4666-8666-666666666666",
          status: "unpaid",
          paid_sen: "0",
          outstanding_sen: "15000",
          priority: 4,
        }),
      ],
    })
  );
  assert.ok(paged);
  assert.equal(paged.offset, 25);
  assert.equal(paged.limit, 25);
  assert.equal(paged.total_count, 107);
  assert.equal(paged.matched_count, 105);
  assert.equal(paged.totals.excess_count, 2);
  assert.equal(paged.totals.excessCount, 2);
  assert.equal(paged.rows[0].status, "paid");
  assert.equal(paged.rows[1].status, "unpaid");

  const pastEnd = parseBillsPage(
    makePayload({
      offset: 200,
      limit: 25,
      total_count: 10,
      matched_count: 10,
      rows: [],
    })
  );
  assert.ok(pastEnd);
  assert.equal(pastEnd.rows.length, 0);
});

test("parseBillsPage fails closed on wrong version or malformed top-level values", () => {
  assert.equal(parseBillsPage(null), null);
  assert.equal(parseBillsPage([]), null);
  assert.equal(parseBillsPage(makePayload({ version: 2 })), null);
  assert.equal(parseBillsPage(makePayload({ version: "1" })), null);
  assert.equal(parseBillsPage(makePayload({ offset: -1 })), null);
  assert.equal(parseBillsPage(makePayload({ limit: 0 })), null);
  assert.equal(parseBillsPage(makePayload({ limit: 101 })), null);
  assert.equal(parseBillsPage(makePayload({ total_count: 2, matched_count: 3 })), null);
  assert.equal(
    parseBillsPage(makePayload({ limit: 1 })),
    null,
    "rejects rows.length > limit"
  );
  assert.equal(
    parseBillsPage(makePayload({ matched_count: 1 })),
    null,
    "rejects rows.length > matched_count"
  );
});

test("parseBillsPage fails closed on unsafe integers and broken totals invariants", () => {
  const unsafe = "9007199254740992"; // Number.MAX_SAFE_INTEGER + 1
  const base = makePayload();

  assert.equal(
    parseBillsPage(makePayload({ totals: { ...base.totals, amount_sen: unsafe } })),
    null
  );
  assert.equal(
    parseBillsPage(
      makePayload({
        totals: {
          ...base.totals,
          confirmed_outstanding_sen: "20000",
          estimated_outstanding_sen: "10000",
          outstanding_sen: "35000",
        },
      })
    ),
    null
  );
  assert.equal(
    parseBillsPage(
      makePayload({
        totals: {
          ...base.totals,
          confirmed_outstanding_sen: "9007199254740991",
          estimated_outstanding_sen: "1",
          outstanding_sen: "9007199254740991",
        },
      })
    ),
    null
  );
  assert.equal(
    parseBillsPage(makePayload({ totals: { ...base.totals, excess_count: -1 } })),
    null
  );
  assert.equal(
    parseBillsPage(makePayload({ totals: { ...base.totals, amount_sen: 50000 } })),
    null
  );
  assert.equal(
    parseBillsPage(
      makePayload({
        rows: [makeRow({ amount_sen: unsafe })],
        matched_count: 1,
      })
    ),
    null
  );
  assert.equal(
    parseBillsPage(
      makePayload({
        rows: [makeRow({ paid_sen: "-100" })],
        matched_count: 1,
      })
    ),
    null
  );
});

test("parseBillsPage fails closed on invalid status, duplicate IDs, bad dates, priority, or booleans", () => {
  assert.equal(
    parseBillsPage(makePayload({ rows: [makeRow({ status: "overdue" })], matched_count: 1 })),
    null
  );
  const dup = makeRow();
  assert.equal(
    parseBillsPage(makePayload({ rows: [dup, { ...dup }], matched_count: 2 })),
    null
  );
  assert.equal(
    parseBillsPage(makePayload({ rows: [makeRow({ id: "" })], matched_count: 1 })),
    null
  );
  assert.equal(
    parseBillsPage(makePayload({ rows: [makeRow({ priority: 0 })], matched_count: 1 })),
    null
  );
  assert.equal(
    parseBillsPage(makePayload({ rows: [makeRow({ priority: 5 })], matched_count: 1 })),
    null
  );
  assert.equal(
    parseBillsPage(makePayload({ rows: [makeRow({ due_on: "2026-02-30" })], matched_count: 1 })),
    null
  );
  assert.equal(
    parseBillsPage(makePayload({ rows: [makeRow({ period_start: "2026-12-99" })], matched_count: 1 })),
    null
  );
  assert.equal(
    parseBillsPage(makePayload({ rows: [makeRow({ is_estimate: "false" })], matched_count: 1 })),
    null
  );
  assert.equal(
    parseBillsPage(makePayload({ rows: [makeRow({ expected_debit: 1 })], matched_count: 1 })),
    null
  );
});

test("normalizeBillsQuery trims, caps q at 120 chars, and sanitizes filter/sort/offset/limit", () => {
  assert.deepEqual(normalizeBillsQuery(undefined), {
    q: "",
    filter: "all",
    sort: "due",
    offset: 0,
    limit: 25,
  });

  const longQuery = `   ${"a".repeat(150)}   `;
  assert.equal(normalizeBillsQuery({ q: longQuery }).q, "a".repeat(120));
  assert.equal(normalizeBillsQuery({ q: "  100% TNB  " }).q, "100% TNB");

  assert.deepEqual(
    normalizeBillsQuery({
      q: "  Water  ",
      filter: "partial",
      sort: "outstanding",
      offset: "50",
      limit: "100",
    }),
    {
      q: "Water",
      filter: "partial",
      sort: "outstanding",
      offset: 50,
      limit: 100,
    }
  );

  assert.deepEqual(
    normalizeBillsQuery({
      q: 123,
      filter: "overdue",
      sort: "random",
      offset: "-25",
      limit: "101",
    }),
    {
      q: "",
      filter: "all",
      sort: "due",
      offset: 0,
      limit: 25,
    }
  );

  for (const badOffset of ["", " 25 ", "25px", "1.5", "1e2", "abc", "-1", "9007199254740992", -5, 1.5, NaN]) {
    assert.equal(normalizeBillsQuery({ offset: badOffset }).offset, 0, `bad offset ${String(badOffset)}`);
  }

  for (const badLimit of ["0", "101", "-1", "abc", 0, 101]) {
    assert.equal(normalizeBillsQuery({ limit: badLimit }).limit, 25, `bad limit ${String(badLimit)}`);
  }
});

test("buildBillsHref retains non-default q/filter/sort and omits offset=0", () => {
  assert.equal(buildBillsHref({}), "/dashboard/uat");
  assert.equal(
    buildBillsHref({ q: "   ", filter: "all", sort: "due", offset: 0 }),
    "/dashboard/uat"
  );
  assert.equal(
    buildBillsHref({ q: "TNB", filter: "unpaid", sort: "outstanding", offset: 0 }),
    "/dashboard/uat?q=TNB&filter=unpaid&sort=outstanding"
  );
  assert.equal(
    buildBillsHref({ q: "TNB", filter: "unpaid", sort: "outstanding", offset: 25 }),
    "/dashboard/uat?q=TNB&filter=unpaid&sort=outstanding&offset=25"
  );
  assert.equal(
    buildBillsHref({ q: "100% bill", filter: "estimate", sort: "latest", offset: "50" }),
    "/dashboard/uat?q=100%25+bill&filter=estimate&sort=latest&offset=50"
  );
  assert.equal(
    buildBillsHref({ q: "Water", filter: "invalid", sort: "invalid", offset: "-10" }),
    "/dashboard/uat?q=Water"
  );
});
