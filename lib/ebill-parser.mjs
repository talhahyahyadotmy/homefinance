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

  // 1) Highest priority: explicit Malaysian payable totals (with OR without "RM" before the number)
  // Covers TNB ("Jumlah Bil Anda (RM)\n57.10"), Ranhill SAJ ("JUMLAH PERLU DIBAYAR 21.00"),
  // IWK ("Jumlah Selepas Penggenapan RM 208.00" / "Jumlah selepas penggenapan : 208.00"),
  // and generic BM/EN statements.
  const exactTotalPatterns = [
    /(?:jumlah\s+selepas\s+penggenapan|jumlah\s+bil\s+anda|jumlah\s+(?:yang\s+)?perlu\s+dibayar|jumlah\s+(?:yang\s+)?perlu\s+bayar|jumlah\s+keseluruhan|amaun\s+(?:yang\s+)?perlu\s+dibayar|total\s+amount\s+due|total\s+payable|amount\s+due)\s*(?:\(\s*(?:rm|myr)\s*\))?[\s:\-]{0,18}(?:(?:rm|myr)\s*)?([0-9]{1,6}(?:,[0-9]{3})*\.[0-9]{2})\b/gi,
    // CelcomDigi tabular summary: "Overdue Charges Current Charges Due Date Amount Due\nRM 0.00 RM 37.10 19/12/2026 RM 37.10"
    /due\s+date\s+amount\s+due[\s\S]{0,90}?\d{1,2}[\/\-]\d{1,2}[\/\-]20\d{2}\s+(?:rm|myr)\s*([0-9]{1,6}(?:,[0-9]{3})*\.[0-9]{2})\b/gi,
    /(?:jumlah\s+bil\s+semasa|jumlah\s+bil|jumlah\s+bayaran|baki\s+semasa|amaun\s+bil|current\s+charges|new\s+charges|total\s+bill|bill\s+amount)\s*(?:\(\s*(?:rm|myr)\s*\))?[\s:\-]{0,18}(?:(?:rm|myr)\s*)?([0-9]{1,6}(?:,[0-9]{3})*\.[0-9]{2})\b/gi,
    /(?:rm|myr)\s*([0-9]{1,6}(?:,[0-9]{3})*\.[0-9]{2})[^a-z0-9]{0,20}(?:perlu\s+dibayar|due|payable)/gi,
  ];

  for (const re of exactTotalPatterns) {
    let m;
    while ((m = re.exec(src)) !== null) {
      const sen = parseRmToSen(m[1]);
      if (sen !== null && sen >= 100) return sen;
    }
  }

  // 2) Fallback: RM/MYR decimal amounts while skipping non-payable noise lines
  // (e.g. TNB "DEPOSIT SEKURITI RM259.99", PBT "Taksiran Nilaian : RM 166,000.00" / "Nilai Tahunan")
  const filteredLines = src
    .split(/\r?\n/)
    .filter(
      (line, idx, arr) => {
        const ctx = `${arr[idx - 1] ?? ""} ${line}`.toLowerCase();
        return !/(deposit|sekuriti|bayaran\s+bagi\s+tempoh|bayaran\s+telah\s+diterima|previous\s+balance|credit\s+limit|caj\s+tetap|rebat|rebate|taksiran\s+nilaian|nilai\s+tahunan|nilai\s+harta|anggaran\s+nilai)/.test(
          ctx,
        );
      },
    )
    .join("\n");

  const decimalRm = /(?:rm|myr)\s*([0-9]{1,6}(?:,[0-9]{3})*\.[0-9]{2})\b/gi;
  let m;
  while ((m = decimalRm.exec(filteredLines)) !== null) {
    const sen = parseRmToSen(m[1]);
    if (sen !== null && sen >= 100) return sen;
  }

  // 3) Fallback: whole-ringgit RM amount (e.g. RM 139)
  const wholeRm = /(?:rm|myr)\s*([0-9]{1,6}(?:,[0-9]{3})*)\b/gi;
  while ((m = wholeRm.exec(filteredLines)) !== null) {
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

  // 3) DD MMM YYYY (Malay & English months, e.g. "31 Dis 2026" or "18 Dec 2026")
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

  // 4) CelcomDigi tabular header: "Due Date Amount Due\nRM 0.00 RM 37.10 19/12/2026 RM 37.10"
  const celcomTable = /due\s+date\s+amount\s+due[\s\S]{0,90}?(0?[1-9]|[12]\d|3[01])[\/\-](0?[1-9]|1[0-2])[\/\-](20\d{2})/i.exec(
    src,
  );
  if (celcomTable) {
    return `${celcomTable[3]}-${celcomTable[2].padStart(2, "0")}-${celcomTable[1].padStart(2, "0")}`;
  }

  // 5) Ranhill SAJ tabular header: "BAYAR SEBELUM ... SEGERA\n12/12/2026"
  const sajTable = /bayar\s+sebelum[\s\S]{0,120}?segera\s+(0?[1-9]|[12]\d|3[01])[\/\-](0?[1-9]|1[0-2])[\/\-](20\d{2})/i.exec(
    src,
  );
  if (sajTable) {
    return `${sajTable[3]}-${sajTable[2].padStart(2, "0")}-${sajTable[1].padStart(2, "0")}`;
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

const KNOWN_PROVIDERS = [
  {
    match: /\b(tenaga\s+nasional|mytnb|tnb)\b/i,
    provider: "Tenaga Nasional Berhad (TNB)",
    suggestedName: "Bil Elektrik TNB",
    frequency: "monthly",
    variable: true,
    priority: "2",
  },
  {
    match: /\b(ranhill\s*saj|saj\s*ranhill|air\s+johor|syarikat\s+air\s+johor)\b/i,
    provider: "Ranhill SAJ (Air Johor)",
    suggestedName: "Bil Air Johor",
    frequency: "monthly",
    variable: true,
    priority: "2",
  },
  {
    match: /\b(air\s+selangor|syabas)\b/i,
    provider: "Pengurusan Air Selangor",
    suggestedName: "Bil Air Selangor",
    frequency: "monthly",
    variable: true,
    priority: "2",
  },
  {
    match: /\b(indah\s+water|iwk|pembetungan)\b/i,
    provider: "Indah Water Konsortium (IWK)",
    suggestedName: "Bil Pembetungan IWK",
    frequency: "half_yearly",
    variable: false,
    priority: "3",
  },
  {
    match: /\b(celcom\s*fibre|celcomdigi\s*fibre)\b/i,
    provider: "CelcomDigi Fibre",
    suggestedName: "Celcom Fibre",
    frequency: "monthly",
    variable: false,
    priority: "2",
  },
  {
    match: /\b(celcomdigi|celcom)\b/i,
    provider: "CelcomDigi",
    suggestedName: "Bil Celcom",
    frequency: "monthly",
    variable: false,
    priority: "3",
  },
  {
    match: /\b(onexox|xox\s*mobile|xox)\b/i,
    provider: "XOX Mobile",
    suggestedName: "Bil XOX",
    frequency: "monthly",
    variable: false,
    priority: "3",
  },
  {
    match: /\b(unifi|telekom\s+malaysia|\btm\b)\b/i,
    provider: "Telekom Malaysia (Unifi)",
    suggestedName: "Internet Unifi",
    frequency: "monthly",
    variable: false,
    priority: "2",
  },
  {
    match: /\b(maxis|hotlink)\b/i,
    provider: "Maxis",
    suggestedName: "Bil Maxis",
    frequency: "monthly",
    variable: false,
    priority: "3",
  },
  {
    match: /\b(time\s+dotcom|time\s+fibre)\b/i,
    provider: "TIME Internet",
    suggestedName: "Internet TIME",
    frequency: "monthly",
    variable: false,
    priority: "2",
  },
  {
    match: /\b(coway)\b/i,
    provider: "Coway Malaysia",
    suggestedName: "Sewaan Coway",
    frequency: "monthly",
    variable: false,
    priority: "3",
  },
  {
    match: /\b(cuckoo)\b/i,
    provider: "Cuckoo Malaysia",
    suggestedName: "Sewaan Cuckoo",
    frequency: "monthly",
    variable: false,
    priority: "3",
  },
  {
    match: /\b(takaful|prudential|etiqa|aia|zurich|great\s+eastern)\b/i,
    provider: "Takaful / Insurans",
    suggestedName: "Caruman Takaful",
    frequency: "monthly",
    variable: false,
    priority: "2",
  },
  {
    match: /\b(majlis\s+perbandaran\s+kluang|biller\s*code[:\s]*9936|mpk[_\s\-]*cukai)\b/i,
    provider: "Majlis Perbandaran Kluang (MPK)",
    suggestedName: "Cukai Harta MPK",
    frequency: "half_yearly",
    variable: false,
    priority: "3",
  },
  {
    match: /\b(cukai\s+harta|cukai\s+taksiran|majlis\s+perbandaran|majlis\s+bandaraya|dbkl|mbjb|mbpj|mbsa|mbsj|mbpp|mbip)\b/i,
    provider: "Majlis Perbandaran (PBT)",
    suggestedName: "Cukai Harta / Taksiran",
    frequency: "half_yearly",
    variable: false,
    priority: "3",
  },
];

/**
 * Extract the primary account / reference number from a Malaysian utility or telco PDF e-Bill.
 * @param {string} text
 * @returns {string | null}
 */
export function extractBillAccountRef(text) {
  const src = String(text || "").replace(/\u00a0/g, " ");

  const labeledPatterns = [
    // JomPAY Ref-1 is the cleanest universal account number on TNB, IWK, Unifi, Air Selangor, etc.
    /\bref-?1[ \t]*[:#\-]?[ \t]*([A-Z0-9][A-Z0-9\-]{5,22})/gi,
    /(?:nombor\s+akaun\s+pembetungan|no\.?\s*akaun|nombor\s+akaun|account\s*(?:no\.?|number|#)|no\.?\s*kontrak|contract\s*account|no\.?\s*pelanggan|customer\s*(?:no\.?|id)|bill\s*account|akaun\s*bil)(?:[ \t]*[:#\-]?[ \t]*|\r?\n[ \t]*)([A-Z0-9][A-Z0-9\- \t]{5,24})/gi,
    /(?:no\.?\s*telefon|mobile\s*(?:no\.?|number)|service\s*(?:no\.?|number)|nombor\s+talian)(?:[ \t]*[:#\-]?[ \t]*|\r?\n[ \t]*)(\+?6?01[0-9\- \t]{7,12})/gi,
  ];

  for (const re of labeledPatterns) {
    let m;
    while ((m = re.exec(src)) !== null) {
      // Keep only the leading code tokens (stop before any alphabetic word >= 3 letters)
      const tokens = m[1].trim().split(/[ \t]+/);
      const kept = [];
      for (const tok of tokens) {
        if (/^[A-Za-z]{3,}$/.test(tok)) break;
        kept.push(tok);
      }
      const compact = kept.join("").replace(/[^A-Za-z0-9\-]/g, "");
      const digits = (compact.match(/\d/g) || []).length;
      if (digits >= 6 && compact.length <= 24) {
        return compact;
      }
    }
  }

  // Fallback 1: Ranhill SAJ style composite account (e.g. 86445279-K6239180)
  const sajMatch = /\b(\d{7,10}-[A-Z]\d{6,9})\b/.exec(src);
  if (sajMatch) return sajMatch[1];

  // Fallback 2: TNB 12-digit contract account starting with 21 or 22
  const tnbMatch = /\b(2[12]\d{10})\b/.exec(src.replace(/(\d{4})\s+(\d{4})\s+(\d{4})/g, "$1$2$3"));
  if (tnbMatch) return tnbMatch[1];

  // Fallback 3: Malaysian mobile number (01x-xxxxxxxx)
  const phoneMatch = /\b(\+?6?01[0-9][-\s]?\d{3,4}[-\s]?\d{4})\b/.exec(src);
  if (phoneMatch) return phoneMatch[1].replace(/[^\d]/g, "");

  return null;
}

/**
 * Extract structured fields from a PDF e-Bill text to auto-fill "+ Komitmen Baharu" once.
 *
 * @param {string} text
 * @param {string} [filename]
 */
export function extractNewBillDetailsFromText(text, filename = "") {
  const src = String(text || "").replace(/\u00a0/g, " ");
  const probe = `${filename}\n${src}`;

  const matchedProvider = KNOWN_PROVIDERS.find((p) => p.match.test(probe)) ?? null;
  const accountRef = extractBillAccountRef(src);
  const amountSen = extractBillAmountSen(src);
  const dueOn = extractBillDueDate(src);
  const isReloadReceipt =
    /\b(transaction\s+type[\s:\n]+reload|payment\s+successful|top[\s\-]?up\s+successful)\b/i.test(src) &&
    !accountRef;

  const fallbackName = String(filename || "")
    .replace(/\.pdf$/i, "")
    .replace(/[_\-]+/g, " ")
    .trim()
    .slice(0, 80);

  return {
    suggestedName: isReloadReceipt
      ? `Topup ${matchedProvider?.provider || "Telco"}`
      : matchedProvider?.suggestedName || fallbackName || "Bil Utiliti Baharu",
    provider: matchedProvider?.provider || "",
    accountRef: accountRef || "",
    amountSen,
    amountRm: amountSen !== null ? (amountSen / 100).toFixed(2) : "",
    dueOn: dueOn || "",
    frequency: matchedProvider?.frequency || "monthly",
    variable: isReloadReceipt ? false : matchedProvider ? matchedProvider.variable : true,
    priority: matchedProvider?.priority || "3",
    isReloadReceipt,
  };
}

