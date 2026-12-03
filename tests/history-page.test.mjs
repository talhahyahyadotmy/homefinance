import test from "node:test";
import assert from "node:assert/strict";
import {
  buildHistoryHref,
  normalizeHistoryQuery,
  parseHistoryPage,
} from "../lib/history-page.mjs";

function makeActiveRow(overrides = {}) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    kind: "commitment_payment",
    description: "Tenaga Nasional payment",
    occurred_on: "2026-12-03",
    amount_sen: "15000",
    personal_sen: "5000",
    revision: 0,
    recorded_by: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    paid_by: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    deleted_at: null,
    protected_link: false,
    restore_expires_at: null,
    ...overrides,
  };
}

function makeDeletedRow(overrides = {}) {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    kind: "commitment_payment",
    description: "Removed payment",
    occurred_on: "2026-12-02",
    amount_sen: "8000",
    personal_sen: "0",
    revision: 2,
    recorded_by: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    paid_by: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    deleted_at: "2026-12-03T05:00:00.123456+00:00",
    protected_link: false,
    restore_expires_at: "2026-12-17T05:00:00.123456+00:00",
    ...overrides,
  };
}

function makePayload(overrides = {}) {
  return {
    version: 1,
    scope: "active",
    kind: "all",
    offset: 0,
    limit: 25,
    total_count: 2,
    rows: [
      makeActiveRow(),
      makeActiveRow({
        id: "33333333-3333-4333-8333-333333333333",
        kind: "income",
        description: "Salary",
        occurred_on: "2026-12-01",
        amount_sen: "500000",
        personal_sen: "0",
        revision: 1,
        paid_by: null,
        protected_link: false,
      }),
    ],
    ...overrides,
  };
}

test("parseHistoryPage parses valid active, deleted, and kind-filtered payloads", () => {
  const activeAll = parseHistoryPage(makePayload(), "active", "all");
  assert.ok(activeAll);
  assert.equal(activeAll.version, 1);
  assert.equal(activeAll.scope, "active");
  assert.equal(activeAll.kind, "all");
  assert.equal(activeAll.offset, 0);
  assert.equal(activeAll.limit, 25);
  assert.equal(activeAll.total_count, 2);
  assert.equal(activeAll.totalCount, 2);
  assert.equal(activeAll.rows.length, 2);
  assert.equal(activeAll.rows[0].amount_sen, "15000");
  assert.equal(activeAll.rows[0].amount, 15000);
  assert.equal(activeAll.rows[0].personal_sen, "5000");
  assert.equal(activeAll.rows[0].personal, 5000);
  assert.equal(activeAll.rows[0].revision, 0);
  assert.equal(activeAll.rows[0].deleted_at, null);
  assert.equal(activeAll.rows[0].restore_expires_at, null);
  assert.equal(activeAll.rows[1].kind, "income");
  assert.equal(activeAll.rows[1].paid_by, null);

  const activePayments = parseHistoryPage(
    makePayload({
      kind: "commitment_payment",
      limit: 20,
      offset: 20,
      total_count: 21,
      rows: [makeActiveRow()],
    }),
    "active",
    "commitment_payment"
  );
  assert.ok(activePayments);
  assert.equal(activePayments.kind, "commitment_payment");
  assert.equal(activePayments.offset, 20);
  assert.equal(activePayments.limit, 20);
  assert.equal(activePayments.total_count, 21);

  const deletedBin = parseHistoryPage(
    {
      version: 1,
      scope: "deleted",
      kind: "commitment_payment",
      offset: 0,
      limit: 20,
      total_count: 1,
      rows: [makeDeletedRow({ protected_link: true })],
    },
    "deleted",
    "commitment_payment"
  );
  assert.ok(deletedBin);
  assert.equal(deletedBin.scope, "deleted");
  assert.equal(deletedBin.rows[0].amount, 8000);
  assert.equal(deletedBin.rows[0].personal, 0);
  assert.equal(deletedBin.rows[0].protected_link, true);
  assert.equal(deletedBin.rows[0].deleted_at, "2026-12-03T05:00:00.123456+00:00");
  assert.equal(deletedBin.rows[0].restore_expires_at, "2026-12-17T05:00:00.123456+00:00");

  const emptyAndPastEnd = parseHistoryPage(
    {
      version: 1,
      scope: "deleted",
      kind: "expense",
      offset: 50,
      limit: 25,
      total_count: 10,
      rows: [],
    },
    "deleted",
    "expense"
  );
  assert.ok(emptyAndPastEnd);
  assert.equal(emptyAndPastEnd.rows.length, 0);
});

test("parseHistoryPage fails closed on version, scope, kind, or top-level pagination violations", () => {
  assert.equal(parseHistoryPage(null, "active", "all"), null);
  assert.equal(parseHistoryPage([], "active", "all"), null);
  assert.equal(parseHistoryPage(makePayload({ version: 2 }), "active", "all"), null);
  assert.equal(parseHistoryPage(makePayload({ version: "1" }), "active", "all"), null);

  // Scope and kind mismatches
  assert.equal(parseHistoryPage(makePayload({ scope: "active" }), "deleted", "all"), null);
  assert.equal(parseHistoryPage(makePayload({ scope: "archived" }), "active", "all"), null);
  assert.equal(parseHistoryPage(makePayload({ kind: "expense" }), "active", "all"), null);
  assert.equal(parseHistoryPage(makePayload({ kind: "transfer" }), "active", "all"), null);
  assert.equal(
    parseHistoryPage(
      makePayload({
        kind: "commitment_payment",
        rows: [makeActiveRow({ kind: "expense" })],
        total_count: 1,
      }),
      "active",
      "commitment_payment"
    ),
    null,
    "rejects row kind that does not match filtered page kind"
  );

  // Pagination bounds
  assert.equal(parseHistoryPage(makePayload({ offset: -1 }), "active", "all"), null);
  assert.equal(parseHistoryPage(makePayload({ offset: 1.5 }), "active", "all"), null);
  assert.equal(parseHistoryPage(makePayload({ limit: 0 }), "active", "all"), null);
  assert.equal(parseHistoryPage(makePayload({ limit: 101 }), "active", "all"), null);
  assert.equal(parseHistoryPage(makePayload({ total_count: -1 }), "active", "all"), null);
  assert.equal(parseHistoryPage(makePayload({ limit: 1 }), "active", "all"), null);
  assert.equal(parseHistoryPage(makePayload({ total_count: 1 }), "active", "all"), null);
});

test("parseHistoryPage fails closed on duplicate IDs, unsafe integers, invalid dates, negative revision, and malformed fields", () => {
  const unsafe = "9007199254740992"; // Number.MAX_SAFE_INTEGER + 1

  // Duplicate IDs
  const dup = makeActiveRow();
  assert.equal(
    parseHistoryPage(makePayload({ rows: [dup, { ...dup }], total_count: 2 }), "active", "all"),
    null
  );

  // Unsafe integer & non-string money
  for (const badAmount of [unsafe, "-100", "150.00", "", 15000, null]) {
    assert.equal(
      parseHistoryPage(
        makePayload({ rows: [makeActiveRow({ amount_sen: badAmount })], total_count: 1 }),
        "active",
        "all"
      ),
      null,
      `bad amount_sen ${String(badAmount)}`
    );
    assert.equal(
      parseHistoryPage(
        makePayload({ rows: [makeActiveRow({ personal_sen: badAmount })], total_count: 1 }),
        "active",
        "all"
      ),
      null,
      `bad personal_sen ${String(badAmount)}`
    );
  }

  // Invalid ISO dates
  for (const badDate of ["2026-02-30", "2026-12-99", "2026-12-3", "not-a-date", ""]) {
    assert.equal(
      parseHistoryPage(
        makePayload({ rows: [makeActiveRow({ occurred_on: badDate })], total_count: 1 }),
        "active",
        "all"
      ),
      null,
      `bad occurred_on ${badDate}`
    );
  }

  // Invalid revision
  for (const badRev of [-1, 1.5, "0", null, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(
      parseHistoryPage(
        makePayload({ rows: [makeActiveRow({ revision: badRev })], total_count: 1 }),
        "active",
        "all"
      ),
      null,
      `bad revision ${String(badRev)}`
    );
  }

  // Invalid booleans and strings
  assert.equal(
    parseHistoryPage(
      makePayload({ rows: [makeActiveRow({ protected_link: "false" })], total_count: 1 }),
      "active",
      "all"
    ),
    null
  );
  assert.equal(
    parseHistoryPage(
      makePayload({ rows: [makeActiveRow({ id: "" })], total_count: 1 }),
      "active",
      "all"
    ),
    null
  );
  assert.equal(
    parseHistoryPage(
      makePayload({ rows: [makeActiveRow({ description: "   " })], total_count: 1 }),
      "active",
      "all"
    ),
    null
  );
  assert.equal(
    parseHistoryPage(
      makePayload({ rows: [makeActiveRow({ recorded_by: "" })], total_count: 1 }),
      "active",
      "all"
    ),
    null
  );
  assert.equal(
    parseHistoryPage(
      makePayload({ rows: [makeActiveRow({ paid_by: "" })], total_count: 1 }),
      "active",
      "all"
    ),
    null
  );

  // Scope vs deleted_at / restore_expires_at consistency
  assert.equal(
    parseHistoryPage(
      makePayload({
        scope: "active",
        rows: [makeDeletedRow()],
        total_count: 1,
      }),
      "active",
      "all"
    ),
    null,
    "rejects deleted row inside active scope"
  );
  assert.equal(
    parseHistoryPage(
      makePayload({
        scope: "deleted",
        rows: [makeActiveRow()],
        total_count: 1,
      }),
      "deleted",
      "all"
    ),
    null,
    "rejects active row inside deleted scope"
  );
  assert.equal(
    parseHistoryPage(
      makePayload({
        scope: "deleted",
        rows: [
          makeDeletedRow({
            deleted_at: "2026-12-17T05:00:00Z",
            restore_expires_at: "2026-12-03T05:00:00Z",
          }),
        ],
        total_count: 1,
      }),
      "deleted",
      "all"
    ),
    null,
    "rejects restore_expires_at <= deleted_at"
  );
  assert.equal(
    parseHistoryPage(
      makePayload({
        scope: "deleted",
        rows: [makeDeletedRow({ deleted_at: "2026-02-30T05:00:00Z" })],
        total_count: 1,
      }),
      "deleted",
      "all"
    ),
    null,
    "rejects impossible timestamp date"
  );
});

test("normalizeHistoryQuery validates scope, kind, offset, and limit (default 25)", () => {
  assert.deepEqual(normalizeHistoryQuery(undefined), {
    scope: "active",
    kind: "all",
    offset: 0,
    limit: 25,
  });

  assert.deepEqual(
    normalizeHistoryQuery({
      scope: "deleted",
      kind: "commitment_payment",
      offset: "40",
      limit: "20",
    }),
    {
      scope: "deleted",
      kind: "commitment_payment",
      offset: 40,
      limit: 20,
    }
  );

  assert.deepEqual(
    normalizeHistoryQuery({
      scope: "invalid",
      kind: "transfer",
      offset: "-5",
      limit: "101",
    }),
    {
      scope: "active",
      kind: "all",
      offset: 0,
      limit: 25,
    }
  );

  for (const badOffset of ["", " 25 ", "25px", "1.5", "1e2", "abc", "-1", "9007199254740992", -1, 1.5, NaN]) {
    assert.equal(
      normalizeHistoryQuery({ offset: badOffset }).offset,
      0,
      `bad offset ${String(badOffset)}`
    );
  }

  for (const badLimit of ["0", "101", "-1", "abc", 0, 101, 25.5]) {
    assert.equal(
      normalizeHistoryQuery({ limit: badLimit }).limit,
      25,
      `bad limit ${String(badLimit)}`
    );
  }
});

test("buildHistoryHref preserves non-default query params cleanly across transactions and UAT pages", () => {
  assert.equal(buildHistoryHref("/dashboard/transactions", {}), "/dashboard/transactions");
  assert.equal(
    buildHistoryHref("/dashboard/transactions", {
      scope: "active",
      kind: "all",
      offset: 0,
      limit: 25,
      activeOffset: 0,
      deletedOffset: 0,
    }),
    "/dashboard/transactions"
  );
  assert.equal(
    buildHistoryHref("/dashboard/transactions", {
      scope: "deleted",
      kind: "expense",
      offset: 25,
      limit: 50,
    }),
    "/dashboard/transactions?scope=deleted&kind=expense&offset=25&limit=50"
  );
  assert.equal(
    buildHistoryHref("/dashboard/transactions", {
      kind: "debt_repayment",
      activeOffset: 25,
      deletedOffset: 50,
    }),
    "/dashboard/transactions?kind=debt_repayment&activeOffset=25&deletedOffset=50"
  );
  assert.equal(
    buildHistoryHref("/dashboard/uat", {
      q: "  TNB  ",
      filter: "partial",
      sort: "outstanding",
      offset: 25,
      payOffset: 20,
      binOffset: 40,
    }),
    "/dashboard/uat?q=TNB&filter=partial&sort=outstanding&offset=25&payOffset=20&binOffset=40"
  );
  assert.equal(
    buildHistoryHref("/dashboard/uat", {
      q: "",
      filter: "all",
      sort: "due",
      offset: 0,
      payOffset: 0,
      binOffset: 20,
    }),
    "/dashboard/uat?binOffset=20"
  );
  assert.equal(
    buildHistoryHref("/dashboard/uat", {
      q: "Water",
      filter: "invalid",
      sort: "invalid",
      payOffset: "-20",
      binOffset: "abc",
    }),
    "/dashboard/uat?q=Water"
  );
});
