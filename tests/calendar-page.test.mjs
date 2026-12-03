import test from "node:test";
import assert from "node:assert/strict";
import {
  CALENDAR_HORIZONS,
  DEFAULT_CALENDAR_DAYS,
  DEFAULT_CALENDAR_LIMIT,
  buildCalendarHref,
  normalizeCalendarQuery,
  parseCalendarPage,
} from "../lib/calendar-page.mjs";

const UNTIL_BY_HORIZON = {
  7: "2026-12-09",
  14: "2026-12-16",
  30: "2027-01-01",
  90: "2027-03-02",
};

function makeFixture(days = 30, overrides = {}) {
  const base = {
    version: 1,
    as_of: "2026-12-03",
    until: UNTIL_BY_HORIZON[days],
    days,
    offset: 50,
    limit: 50,
    matched_count: 105,
    forecast_complete: false,
    summary: {
      days,
      confirmed_sen: "35000",
      estimated_sen: "12000",
      unknown_count: 1,
      noncash_reminder_count: 1,
      prior_date_known_sen: "15000",
    },
    rows: [
      {
        event_id: "evt-bill-past",
        event_type: "bill",
        title: "Electricity Bill",
        due_on: "2026-11-30",
        amount_sen: "10000",
        is_estimate: false,
        date_status: "past_date",
      },
      {
        event_id: "evt-unpaid-service",
        event_type: "unpaid_service",
        title: "Car Service Invoice",
        due_on: "2026-12-01",
        amount_sen: "5000",
        is_estimate: false,
        date_status: "unpaid_invoice",
      },
      {
        event_id: "evt-proj-past",
        event_type: "projected_bill",
        title: "Water Projection",
        due_on: "2026-12-02",
        amount_sen: "4000",
        is_estimate: true,
        date_status: "past_date",
      },
      {
        event_id: "evt-warranty",
        event_type: "warranty",
        title: "Laptop Warranty",
        due_on: "2026-12-05",
        amount_sen: null,
        is_estimate: false,
        date_status: "noncash_reminder",
      },
      {
        event_id: "evt-unknown-upcoming",
        event_type: "road_tax",
        title: "Road Tax Renewal",
        due_on: "2026-12-08",
        amount_sen: null,
        is_estimate: false,
        date_status: "upcoming",
      },
      {
        event_id: "evt-est-upcoming",
        event_type: "projected_bill",
        title: "Internet Projection",
        due_on: "2026-12-09",
        amount_sen: "8000",
        is_estimate: true,
        date_status: "upcoming",
      },
    ],
  };

  return {
    ...base,
    ...overrides,
    summary: overrides.summary
      ? { ...base.summary, ...overrides.summary }
      : base.summary,
  };
}

test("parseCalendarPage parses valid responses for all 4 horizons with statuses and pagination metadata", () => {
  for (const days of CALENDAR_HORIZONS) {
    const parsed = parseCalendarPage(makeFixture(days), days);
    assert.ok(parsed, `expected horizon ${days} to parse`);
    assert.equal(parsed.version, 1);
    assert.equal(parsed.asOf, "2026-12-03");
    assert.equal(parsed.until, UNTIL_BY_HORIZON[days]);
    assert.equal(parsed.days, days);
    assert.equal(parsed.offset, 50);
    assert.equal(parsed.limit, 50);
    assert.equal(parsed.matchedCount, 105);
    assert.equal(parsed.forecastComplete, false);

    assert.deepEqual(parsed.summary, {
      days,
      confirmed: 35000,
      estimated: 12000,
      known: 47000,
      priorDateKnown: 15000,
      unknownCount: 1,
      noncashReminderCount: 1,
    });

    assert.equal(parsed.rows.length, 6);
    assert.equal(parsed.rows[0].date_status, "past_date");
    assert.equal(parsed.rows[0].amount, 10000);
    assert.equal(parsed.rows[1].date_status, "unpaid_invoice");
    assert.equal(parsed.rows[1].amount, 5000);
    assert.equal(parsed.rows[3].date_status, "noncash_reminder");
    assert.equal(parsed.rows[3].amount, null);
    assert.equal(parsed.rows[4].date_status, "upcoming");
    assert.equal(parsed.rows[4].amount, null);
    assert.equal(parsed.rows[5].is_estimate, true);
    assert.equal(parsed.rows[5].amount, 8000);
  }
});

test("parseCalendarPage allows empty horizon and empty out-of-range page", () => {
  const empty = parseCalendarPage(
    makeFixture(30, {
      offset: 0,
      matched_count: 0,
      summary: {
        confirmed_sen: "0",
        estimated_sen: "0",
        prior_date_known_sen: "0",
        unknown_count: 0,
        noncash_reminder_count: 0,
      },
      rows: [],
    }),
    30
  );
  assert.ok(empty);
  assert.equal(empty.matchedCount, 0);
  assert.equal(empty.summary.known, 0);
  assert.deepEqual(empty.rows, []);

  const pastEnd = parseCalendarPage(
    makeFixture(7, {
      offset: 100,
      matched_count: 5,
      rows: [],
    }),
    7
  );
  assert.ok(pastEnd);
  assert.equal(pastEnd.offset, 100);
  assert.deepEqual(pastEnd.rows, []);
});

test("parseCalendarPage fails closed on wrong version or malformed top-level payload", () => {
  assert.equal(parseCalendarPage(null, 30), null);
  assert.equal(parseCalendarPage([], 30), null);
  assert.equal(parseCalendarPage("bad", 30), null);
  assert.equal(parseCalendarPage(makeFixture(30, { version: 2 }), 30), null);
  assert.equal(parseCalendarPage(makeFixture(30, { version: "1" }), 30), null);
  assert.equal(
    parseCalendarPage(makeFixture(30, { forecast_complete: "false" }), 30),
    null
  );
});

test("parseCalendarPage fails closed on horizon mismatch or unsupported horizon", () => {
  assert.equal(parseCalendarPage(makeFixture(30), 7), null);
  assert.equal(parseCalendarPage(makeFixture(30, { days: 14 }), 30), null);
  assert.equal(
    parseCalendarPage(makeFixture(30, { summary: { days: 7 } }), 30),
    null
  );
  assert.equal(parseCalendarPage(makeFixture(30, { days: 60 }), 60), null);
});

test("parseCalendarPage fails closed on invalid ISO dates and date boundary inconsistencies", () => {
  assert.equal(
    parseCalendarPage(makeFixture(7, { as_of: "2026-02-30" }), 7),
    null
  );
  assert.equal(
    parseCalendarPage(makeFixture(7, { until: "2026-02-30" }), 7),
    null
  );
  assert.equal(
    parseCalendarPage(makeFixture(7, { until: "2026-12-10" }), 7),
    null
  );
  const badRowDate = makeFixture(7);
  badRowDate.rows[0].due_on = "2026-02-30";
  assert.equal(parseCalendarPage(badRowDate, 7), null);

  const pastHorizonRow = makeFixture(7);
  pastHorizonRow.rows[0].due_on = "2026-12-10";
  assert.equal(parseCalendarPage(pastHorizonRow, 7), null);
});

test("parseCalendarPage fails closed on invalid date_status, duplicate event_id, or empty fields", () => {
  const badStatus = makeFixture(30);
  badStatus.rows[0].date_status = "overdue";
  assert.equal(parseCalendarPage(badStatus, 30), null);

  const duplicate = makeFixture(30);
  duplicate.rows[1].event_id = duplicate.rows[0].event_id;
  assert.equal(parseCalendarPage(duplicate, 30), null);

  const emptyTitle = makeFixture(30);
  emptyTitle.rows[0].title = "   ";
  assert.equal(parseCalendarPage(emptyTitle, 30), null);

  const emptyType = makeFixture(30);
  emptyType.rows[0].event_type = "";
  assert.equal(parseCalendarPage(emptyType, 30), null);

  const badEstimate = makeFixture(30);
  badEstimate.rows[0].is_estimate = "false";
  assert.equal(parseCalendarPage(badEstimate, 30), null);
});

test("parseCalendarPage fails closed on unsafe integer overflow and invalid monetary strings", () => {
  assert.equal(
    parseCalendarPage(
      makeFixture(30, { summary: { confirmed_sen: "9007199254740992" } }),
      30
    ),
    null
  );
  assert.equal(
    parseCalendarPage(
      makeFixture(30, {
        summary: {
          confirmed_sen: String(Number.MAX_SAFE_INTEGER),
          estimated_sen: "1",
        },
      }),
      30
    ),
    null
  );
  assert.equal(
    parseCalendarPage(
      makeFixture(30, { summary: { confirmed_sen: 35000 } }),
      30
    ),
    null
  );
  assert.equal(
    parseCalendarPage(
      makeFixture(30, { summary: { prior_date_known_sen: "50000" } }),
      30
    ),
    null
  );

  const overflowRow = makeFixture(30);
  overflowRow.rows[0].amount_sen = "9007199254740992";
  assert.equal(parseCalendarPage(overflowRow, 30), null);

  const decimalRow = makeFixture(30);
  decimalRow.rows[0].amount_sen = "100.50";
  assert.equal(parseCalendarPage(decimalRow, 30), null);

  const numericRow = makeFixture(30);
  numericRow.rows[0].amount_sen = 10000;
  assert.equal(parseCalendarPage(numericRow, 30), null);
});

test("parseCalendarPage fails closed on invalid pagination bounds", () => {
  assert.equal(parseCalendarPage(makeFixture(30, { offset: -1 }), 30), null);
  assert.equal(parseCalendarPage(makeFixture(30, { limit: 0 }), 30), null);
  assert.equal(parseCalendarPage(makeFixture(30, { limit: 101 }), 30), null);
  assert.equal(
    parseCalendarPage(makeFixture(30, { matched_count: -1 }), 30),
    null
  );
  assert.equal(parseCalendarPage(makeFixture(30, { limit: 2 }), 30), null);
  assert.equal(
    parseCalendarPage(makeFixture(30, { matched_count: 2 }), 30),
    null
  );
  assert.equal(
    parseCalendarPage(makeFixture(30, { offset: 105, matched_count: 105 }), 30),
    null
  );
});

test("normalizeCalendarQuery handles valid values and malformed inputs safely", () => {
  assert.deepEqual(normalizeCalendarQuery(), {
    days: DEFAULT_CALENDAR_DAYS,
    offset: 0,
    limit: DEFAULT_CALENDAR_LIMIT,
  });
  assert.deepEqual(normalizeCalendarQuery(null), {
    days: 30,
    offset: 0,
    limit: 50,
  });

  for (const d of CALENDAR_HORIZONS) {
    assert.equal(normalizeCalendarQuery({ days: String(d) }).days, d);
    assert.equal(normalizeCalendarQuery({ days: d }).days, d);
  }

  assert.deepEqual(
    normalizeCalendarQuery({ days: "7", offset: "50", limit: "25" }),
    { days: 7, offset: 50, limit: 25 }
  );
  assert.deepEqual(
    normalizeCalendarQuery({
      days: "99",
      offset: "-10",
      limit: "0",
    }),
    { days: 30, offset: 0, limit: 50 }
  );
  assert.deepEqual(
    normalizeCalendarQuery({
      days: "7.0",
      offset: "12.5",
      limit: "101",
    }),
    { days: 30, offset: 0, limit: 50 }
  );
  assert.deepEqual(
    normalizeCalendarQuery({
      days: " 7",
      offset: "50abc",
      limit: "abc",
    }),
    { days: 30, offset: 0, limit: 50 }
  );
  assert.deepEqual(
    normalizeCalendarQuery({
      days: ["14"],
      offset: "9007199254740992",
      limit: "100",
    }),
    { days: 30, offset: 0, limit: 100 }
  );
  assert.equal(normalizeCalendarQuery({ offset: "2147483647" }).offset, 2147483647);
  assert.equal(normalizeCalendarQuery({ offset: "2147483648" }).offset, 0);
  assert.equal(
    normalizeCalendarQuery({ offset: String(Number.MAX_SAFE_INTEGER) }).offset,
    0
  );
});

test("buildCalendarHref omits zero/invalid offset and preserves valid horizon and positive offset", () => {
  assert.equal(buildCalendarHref(30, 0), "/dashboard/calendar?days=30");
  assert.equal(buildCalendarHref(7), "/dashboard/calendar?days=7");
  assert.equal(buildCalendarHref(14, 50), "/dashboard/calendar?days=14&offset=50");
  assert.equal(
    buildCalendarHref("90", "100"),
    "/dashboard/calendar?days=90&offset=100"
  );
  assert.equal(buildCalendarHref(7, -5), "/dashboard/calendar?days=7");
  assert.equal(buildCalendarHref(45, 25), "/dashboard/calendar?days=30&offset=25");
  assert.equal(buildCalendarHref("bad", "bad"), "/dashboard/calendar?days=30");
});
