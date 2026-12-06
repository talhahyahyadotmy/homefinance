// Pure Malaysian e-Bill email matcher & RM/due-date extractor (RM0, zero external deps).
// Matches incoming billing emails dynamically against household commitments' `account_ref`
// so adding a new commitment in Zaimu UI requires ZERO script or code changes.

const MONTH_MAP = {
  jan: "01",
  januari: "01",
  january: "01",
  feb: "02",
  februari: "02",
  february: "02",
  mac: "03",
  mar: "03",
  march: "03",
  apr: "04",
  april: "04",
  mei: "05",
  may: "05",
  jun: "06",
  june: "06",
  jul: "07",
  julai: "07",
  july: "07",
  ogo: "08",
  ogos: "08",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  okt: "10",
  oktober: "10",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  dis: "12",
  disember: "12",
  dec: "12",
  december: "12",
};

/**
 * Extract normalized candidate account/phone tokens from a commitment's `account_ref`.
 * Handles composite refs like "86445279-K6239180", "922027859 AKAUN", or "011-2067 3714"
 * while ignoring short/non-numeric words like "Before", "20HB", "AKAUN".
 *
 * @param {string | null | undefined} accountRef
 * @returns {string[]}
 */
export function extractAccountTokens(accountRef) {
  if (typeof accountRef !== "string") return [];
  const raw = accountRef.trim();
  if (!raw) return [];

  const tokens = new Set();

  const addCandidate = (cand) => {
    const clean = cand.toLowerCase().replace(/[^a-z0-9]/g, "");
    const digitCount = (clean.match(/\d/g) || []).length;
    if (clean.length >= 6 && digitCount >= 5) {
      tokens.add(clean);
      // Malaysian mobile number alias: 01xxxxxxxx <-> 601xxxxxxxx
      if (/^01\d{8,9}$/.test(clean)) {
        tokens.add(`6${clean}`);
      } else if (/^601\d{8,9}$/.test(clean)) {
        tokens.add(clean.slice(1));
      }
    }
  };

  // Split on common separators (spaces, hyphens, slashes, parens, commas)
  for (const part of raw.split(/[\s\-/|,;()]+/)) {
    addCandidate(part);
  }

  // Also add full combined alnum if the entire ref looks like one formatted account code (no long words)
  const wordsOnly = raw.replace(/[^a-zA-Z]+/g, " ").trim().split(/\s+/).filter(Boolean);
  const hasDescriptiveWord = wordsOnly.some((w) => w.length >= 4);
  if (!hasDescriptiveWord) {
    addCandidate(raw);
  }

  return Array.from(tokens).sort((a, b) => b.length - a.length);
}

/**
 * Normalize email text so formatted account numbers like "2103 9761 1809" or "011-2067 3714"
 * match cleanly alongside raw text.
 *
 * @param {string} text
 */
function buildSearchHaystacks(text) {
  const lower = String(text || "").toLowerCase();
  // Collapse spaces/hyphens between alphanumeric chunks that contain digits
  const collapsed = lower.replace(/[^a-z0-9]+/g, "");
  return { lower, collapsed };
}

/**
 * Parse a Malaysian RM currency string into integer sen.
 * @param {string} rawNum
 * @returns {number | null}
 */
function parseRmToSen(rawNum) {
  if (typeof rawNum !== "string") return null;
  const cleaned = rawNum.replace(/,/g, "").trim();
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ""] = cleaned.split(".");
  const sen = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return Number.isSafeInteger(sen) && sen > 0 && sen <= 1_000_000_000 ? sen : null;
}

/**
 * Extract the payable bill amount in sen from Malaysian e-Bill subject + body text.
 * Prioritizes explicit BM/EN "Amount Due / Jumlah Perlu Dibayar" phrases before general RM amounts.
 *
 * @param {string} text
 * @returns {number | null}
 */
export function extractBillAmountSen(text) {
  const src = String(text || "").replace(/\u00a0/g, " ");

  const priorityPatterns = [
    /(?:jumlah\s+perlu\s+dibayar|jumlah\s+perlu\s+bayar|jumlah\s+bil\s+semasa|jumlah\s+keseluruhan|jumlah\s+bayaran|baki\s+semasa|amaun\s+perlu\s+dibayar|amaun\s+bil|total\s+amount\s+due|amount\s+due|total\s+payable|current\s+charges|new\s+charges|total\s+bill|bill\s+amount)[^0-9rR]{0,45}(?:rm|myr)\s*([0-9]{1,6}(?:,[0-9]{3})*(?:\.[0-9]{2})?)/gi,
    /(?:rm|myr)\s*([0-9]{1,6}(?:,[0-9]{3})*\.[0-9]{2})[^a-z0-9]{0,20}(?:perlu\s+dibayar|due|payable)/gi,
  ];

  for (const re of priorityPatterns) {
    let m;
    while ((m = re.exec(src)) !== null) {
      const sen = parseRmToSen(m[1]);
      if (sen !== null && sen >= 100) return sen;
    }
  }

  // Fallback: first explicit decimal RM/MYR amount (e.g. RM 218.50 or MYR 139.00)
  const decimalRm = /(?:rm|myr)\s*([0-9]{1,6}(?:,[0-9]{3})*\.[0-9]{2})\b/gi;
  let m;
  while ((m = decimalRm.exec(src)) !== null) {
    const sen = parseRmToSen(m[1]);
    if (sen !== null && sen >= 100) return sen;
  }

  // Fallback: whole-ringgit RM amount (e.g. RM 139)
  const wholeRm = /(?:rm|myr)\s*([0-9]{1,6}(?:,[0-9]{3})*)\b/gi;
  while ((m = wholeRm.exec(src)) !== null) {
    const sen = parseRmToSen(m[1]);
    if (sen !== null && sen >= 100) return sen;
  }

  return null;
}

/**
 * Extract an optional ISO due date (YYYY-MM-DD) when preceded by a due-date label.
 *
 * @param {string} text
 * @returns {string | null}
 */
export function extractBillDueDate(text) {
  const src = String(text || "").replace(/\u00a0/g, " ");
  const labelPrefix =
    "(?:tarikh\\s+akhir(?:\\s+bayaran)?|bayar\\s+sebelum|sila\\s+bayar\\s+sebelum|tarikh\\s+matang|payment\\s+due\\s+date|due\\s+date|pay\\s+before|pay\\s+by)[^0-9a-zA-Z]{0,30}";

  // 1) YYYY-MM-DD
  const isoMatch = new RegExp(`${labelPrefix}(20\\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])`, "i").exec(src);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  // 2) DD/MM/YYYY or DD-MM-YYYY
  const dmySlash = new RegExp(`${labelPrefix}(0?[1-9]|[12]\\d|3[01])[\\/-](0?[1-9]|1[0-2])[\\/-](20\\d{2})`, "i").exec(
    src,
  );
  if (dmySlash) {
    const dd = dmySlash[1].padStart(2, "0");
    const mm = dmySlash[2].padStart(2, "0");
    return `${dmySlash[3]}-${mm}-${dd}`;
  }

  // 3) DD MMM YYYY (Malay & English months, e.g. "20 Dis 2026" or "18 Dec 2026")
  const dmyWord = new RegExp(
    `${labelPrefix}(0?[1-9]|[12]\\d|3[01])[\\s\\-]+([a-zA-Z]{3,9})[\\s,\\-]+(20\\d{2})`,
    "i",
  ).exec(src);
  if (dmyWord) {
    const mm = MONTH_MAP[dmyWord[2].toLowerCase()];
    if (mm) {
      const dd = dmyWord[1].padStart(2, "0");
      return `${dmyWord[3]}-${mm}-${dd}`;
    }
  }

  return null;
}

/**
 * Match an incoming email `{ subject, body, from }` against a household's active commitments
 * using `account_ref` tokens, and extract `{ commitment, matchedToken, amountSen, dueOn }`.
 *
 * @param {{ subject?: string, body?: string, from?: string }} email
 * @param {Array<{ id: string, name: string, provider?: string | null, account_ref?: string | null }>} commitments
 */
export function matchAndParseEbillEmail(email, commitments) {
  const combined = `${email?.subject ?? ""}\n${email?.body ?? ""}`;
  if (!combined.trim() || !Array.isArray(commitments) || commitments.length === 0) {
    return null;
  }

  const { lower, collapsed } = buildSearchHaystacks(combined);

  let bestCommitment = null;
  let bestToken = "";

  for (const c of commitments) {
    const tokens = extractAccountTokens(c.account_ref);
    for (const tok of tokens) {
      if (lower.includes(tok) || collapsed.includes(tok)) {
        if (tok.length > bestToken.length) {
          bestCommitment = c;
          bestToken = tok;
        }
      }
    }
  }

  if (!bestCommitment) return null;

  const amountSen = extractBillAmountSen(combined);
  if (amountSen === null) return null;

  const dueOn = extractBillDueDate(combined);

  return {
    commitment: bestCommitment,
    matchedToken: bestToken,
    amountSen,
    dueOn,
  };
}
