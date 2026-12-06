/**
 * Pure parser for auto-detected Malaysian expenses from:
 * - iPhone Apple Shortcuts (Apple Pay / PayWave Wallet transaction trigger)
 * - Android MacroDroid / Tasker notifications (Maybank MAE, CIMB OCTO, Affin, AEON Bank, TnG eWallet)
 * - Gmail bank alert emails (Online / FPX / Debit Card / DuitNow)
 *
 * Zero Node-only imports so it works cleanly in Next.js server routes & unit tests.
 */

const IGNORE_PATTERNS = [
  /\b(tac|otp|pac|msos|secure2u|verification\s+code|kod\s+pengesahan|one[- ]time\s+password)\b/i,
  /\b(successful\s+login|new\s+device\s+login|log\s+masuk|password\s+changed)\b/i,
  /\b(you\s+have\s+received|you\s+received|credited\s+to|has\s+been\s+credited|received\s+(?:rm|myr)|terima\s+(?:rm|myr)|bayaran\s+diterima|duit\s+masuk|salary\s+credited)\b/i,
];

const PROVIDER_RULES = [
  { name: "Maybank", pattern: /\b(maybank|maybank2u|m2u|mae)\b/i },
  { name: "CIMB", pattern: /\b(cimb|cimb\s*octo|cimb\s*clicks|octo)\b/i },
  { name: "Affin", pattern: /\b(affin|affinalways|affin\s*bank)\b/i },
  { name: "AEON Bank", pattern: /\b(aeon\s*bank|aeon\s*credit|aeon\s*visa|aeon\s*wallet)\b/i },
  { name: "TnG eWallet", pattern: /\b(tng|touch\s*'?n\s*go|tngo|go\+|rfid)\b/i },
  { name: "Apple Pay", pattern: /\b(apple\s*pay|wallet)\b/i },
  { name: "GrabPay", pattern: /\b(grabpay|grab\s*wallet)\b/i },
  { name: "ShopeePay", pattern: /\b(shopeepay)\b/i },
  { name: "Public Bank", pattern: /\b(public\s*bank|pbe|pb\s*engage)\b/i },
  { name: "RHB", pattern: /\b(rhb|rhb\s*now)\b/i },
  { name: "Bank Islam", pattern: /\b(bank\s*islam|bimb|go\s*by\s*bank\s*islam)\b/i },
  { name: "Hong Leong", pattern: /\b(hong\s*leong|hlb\s*connect)\b/i },
];

const CATEGORY_RULES = [
  {
    category: "Langganan Digital",
    pattern:
      /\b(netflix|spotify|canva|chatgpt|openai|claude|anthropic|cursor|gemini|apple\.com\/bill|icloud|google\s*one|youtube|disney\+|viu|iqiyi|microsoft\s*365|adobe|midjourney|perplexity)\b/i,
  },
  {
    category: "Pengangkutan",
    pattern:
      /\b(petronas|shell|petron|bhp|caltex|setel|toll|tol\b|rfid|plus\s*expressway|smarttag|parking|parkir|jomparking|flexiparking|grab\s*ride|airasia\s*ride|ktmb|rapidkl|erl|myrapid)\b/i,
  },
  {
    category: "Barangan Dapur",
    pattern:
      /\b(lotus'?s?|mydin|nsk|jaya\s*grocer|village\s*grocer|aeon\s*big|99\s*speedmart|speedmart|kk\s*super|eco-?shop|tf\s*value|econsave|giant|hero\s*market|pasar|grocer|supermarket|mart\b)\b/i,
  },
  {
    category: "Makan & Minum",
    pattern:
      /\b(zus|starbucks|kfc|mcdonald|mcd\b|tealive|chagee|mixue|kopitiam|mamak|restoran|restaurant|cafe|coffee|bakery|rotiboy|grabfood|foodpanda|shopeefood|domino|pizza\s*hut|subway|nando|marrybrown|secret\s*recipe|kenangan|gigi\s*coffee|boost\s*juice|baskin|familymart|cu\s*mart|emart24|7-?eleven)\b/i,
  },
  {
    category: "Kesihatan",
    pattern:
      /\b(watson|guardian|alpro|big\s*pharmacy|caring\s*pharmacy|aa\s*pharmacy|farmasi|pharmacy|klinik|clinic|hospital|dental|pergigian)\b/i,
  },
  {
    category: "Beli-belah",
    pattern:
      /\b(shopee|lazada|tiktok\s*shop|mr\.?\s*diy|mr\s*dollar|uniqlo|decathlon|ikea|daiso|kaison|padini|watsons|harvey\s*norman|senheng|machines|switch)\b/i,
  },
  {
    category: "Utiliti & Bil",
    pattern:
      /\b(tnb|tenaga\s*nasional|ranhill|saj|syabas|airselangor|celcom|digi|maxis|hotlink|unifi|tm\b|u\s*mobile|xox|indah\s*water|iwk|astro)\b/i,
  },
];

export function todayMytIso(now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Parse MYR amount from raw number or Malaysian currency string (RM / MYR).
 * Returns integer sen (> 0) or null.
 */
export function parseExpenseAmountSen(input) {
  if (typeof input === "number" && Number.isFinite(input) && input > 0) {
    const sen = Math.round(input * 100);
    return sen > 0 && sen <= 1_000_000_000 ? sen : null;
  }
  const text = String(input ?? "").trim();
  if (!text) return null;

  // Bare decimal string (e.g. "18.50" or "1,250.00") from Apple Shortcuts
  if (/^\d{1,7}(?:,\d{3})*(?:\.\d{1,2})?$/.test(text)) {
    const cleaned = text.replace(/,/g, "");
    const sen = Math.round(Number(cleaned) * 100);
    return Number.isSafeInteger(sen) && sen > 0 && sen <= 1_000_000_000 ? sen : null;
  }

  // Currency-prefixed pattern (RM 18.50 / MYR 1,250.00 / RM12)
  const m = /(?:RM|MYR)\s*([0-9]{1,7}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)/i.exec(text);
  if (!m) return null;
  const cleaned = m[1].replace(/,/g, "");
  const sen = Math.round(Number(cleaned) * 100);
  return Number.isSafeInteger(sen) && sen > 0 && sen <= 1_000_000_000 ? sen : null;
}

export function detectProvider(text) {
  const hay = String(text ?? "");
  for (const rule of PROVIDER_RULES) {
    if (rule.pattern.test(hay)) return rule.name;
  }
  return null;
}

export function detectPaymentChannel(text, source) {
  const hay = String(text ?? "");
  if (source === "apple_pay" || /\b(apple\s*pay|paywave|contactless|visa\s*wave|mastercard\s*contactless)\b/i.test(hay)) {
    return "PayWave";
  }
  if (/\b(rfid|toll|tol\b|plus\s*expressway)\b/i.test(hay)) {
    return "Tol / RFID";
  }
  if (/\b(duitnow\s*qr|qr\s*pay|scan\s*&\s*pay)\b/i.test(hay)) {
    return "DuitNow QR";
  }
  if (/\b(fpx|online\s*purchase|online\s*banking|e-?commerce|internet\s*banking)\b/i.test(hay)) {
    return "Online / FPX";
  }
  if (/\b(debit\s*card|kad\s*debit|visa\s*debit|mastercard\s*debit|debit-i)\b/i.test(hay)) {
    return "Kad Debit";
  }
  if (/\b(credit\s*card|kad\s*kredit)\b/i.test(hay)) {
    return "Kad Kredit";
  }
  if (/\b(tng|touch\s*'?n\s*go|ewallet|e-wallet|grabpay|shopeepay)\b/i.test(hay)) {
    return "e-Wallet";
  }
  if (/\b(duitnow|instant\s*transfer|ibft)\b/i.test(hay)) {
    return "DuitNow";
  }
  return "Transaksi";
}

export function suggestExpenseCategory(merchant, rawText = "") {
  const hay = `${merchant ?? ""} ${rawText ?? ""}`;
  for (const rule of CATEGORY_RULES) {
    if (rule.pattern.test(hay)) return rule.category;
  }
  return null;
}

function cleanMerchantName(raw) {
  let s = String(raw ?? "")
    .replace(/\r?\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Strip leading bank card phrase (e.g. "your CIMB Debit Card at LOTUS'S KLUANG")
  s = s.replace(/^(?:your\s+)?[a-z0-9\s-]{0,40}\b(?:debit|credit|visa|mastercard|card|account)\b[^.\n]{0,20}\b(?:at|di)\s+/i, "");

  // Strip common trailing bank boilerplate
  s = s.replace(
    /\s+(?:on\s+\d{1,2}[/-]\d{1,2}|at\s+\d{1,2}:\d{2}|via\s+(?:duitnow|fpx|apple\s*pay|debit|visa|mastercard|tng|mae|cimb|affin|aeon)|using\s+(?:card|account|your)|with\s+card|from\s+(?:your|account)|if\s+you\s+did\s+not|ref(?:\s*no)?[:.]|transaction\s*id|balance|baki).*$/i,
    "",
  );
  s = s.replace(/\s*\(?\*{2,4}\d{3,4}\)?.*$/, "");
  s = s.replace(/[.,;:\-–]+$/, "").trim();

  if (s.length > 140) s = s.slice(0, 140).trim();
  return s;
}

export function extractMerchantFromText(text) {
  const hay = String(text ?? "").replace(/\r?\n/g, " ").replace(/\s+/g, " ").trim();
  if (!hay) return null;

  const patterns = [
    // "Merchant: ZUS COFFEE" / "To: LOTUS'S KLUANG" / "Recipient: ..."
    /(?:merchant|recipient|beneficiary|payee|kedai|penerima)\s*[:\-]\s*([^.;\n]{2,90})/i,
    // "spent MYR 18.50 at ZUS COFFEE" / "charged to your CIMB Debit Card at LOTUS'S KLUANG"
    /(?:spent|charged|purchase[d]?|transaction|payment|paid|bayaran|belanja)\b[^.\n]{0,90}?\b(?:at|di)\s+([^.;\n]{2,90})/i,
    // "You paid RM12.50 to TEALIVE KLUANG MALL"
    /(?:spent|charged|purchase[d]?|transaction|payment|paid|bayaran|belanja)\b[^.\n]{0,80}?\b(?:to|kepada)\s+([^.;\n]{2,90})/i,
    // "RM12.00 at ZUS COFFEE" / "MYR 45.00 to GRABFOOD"
    /(?:RM|MYR)\s*[0-9,]+(?:\.[0-9]{1,2})?\s+(?:at|to|di|kepada)\s+([^.;\n]{2,90})/i,
    // "Toll RM4.80 - PLUS" / "RFID RM3.50 (SUNGAI BESI)"
    /\b(?:toll|tol|rfid)\b[^.\n]{0,30}?(?:RM|MYR)\s*[0-9,.]+\s*(?:[-–@(]\s*([^.);\n]{2,70}))?/i,
  ];

  for (const re of patterns) {
    const m = re.exec(hay);
    if (m && m[1]) {
      const cleaned = cleanMerchantName(m[1]);
      if (cleaned && cleaned.length >= 2 && !/^(your|card|account|akaun|bank)$/i.test(cleaned)) {
        return cleaned;
      }
    }
  }

  return null;
}

export function extractIsoDateFromText(text, fallbackIso) {
  const hay = String(text ?? "");
  const iso = /\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/.exec(hay);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const dmy = /\b(0?[1-9]|[12]\d|3[01])[\/\-](0?[1-9]|1[0-2])[\/\-](20\d{2})\b/.exec(hay);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  return fallbackIso;
}

export function buildExpenseDedupeKey({ provider, merchant, amountSen, occurredOn }) {
  const mNorm = String(merchant ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 28);
  const pNorm = String(provider ?? "any")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 16);
  return `${occurredOn}|${amountSen}|${mNorm || pNorm}`;
}

/**
 * Parses a single incoming webhook item (Apple Pay shortcut, Android notification, or Gmail alert).
 * Returns `{ ignored: true, reason }` or `{ ignored: false, draft }`.
 */
export function parseIncomingExpense(item, opts = {}) {
  const now = opts.now instanceof Date ? opts.now : new Date();
  const fallbackDate = todayMytIso(now);

  if (!item || typeof item !== "object") {
    return { ignored: true, reason: "Payload kosong." };
  }

  const rawSource = typeof item.source === "string" ? item.source.trim().toLowerCase() : "";
  const source = ["apple_pay", "android_notification", "gmail_alert", "manual_webhook"].includes(
    rawSource,
  )
    ? rawSource
    : item.subject || item.body
      ? "gmail_alert"
      : item.app || item.text
        ? "android_notification"
        : item.card || item.merchant
          ? "apple_pay"
          : "manual_webhook";

  const combinedText = [
    item.app,
    item.from,
    item.title,
    item.subject,
    item.text,
    item.body,
    item.card,
  ]
    .filter((v) => typeof v === "string" && v.trim())
    .join(" · ");

  // Filter out OTP/TAC/login/incoming-credit alerts unless structured Apple Pay merchant+amount is explicitly sent
  const isStructuredDirect =
    typeof item.merchant === "string" &&
    item.merchant.trim().length > 0 &&
    (item.amount_rm !== undefined || item.amount_sen !== undefined);

  if (!isStructuredDirect) {
    for (const pat of IGNORE_PATTERNS) {
      if (pat.test(combinedText)) {
        return { ignored: true, reason: "Bukan transaksi perbelanjaan (OTP/Log masuk/Wang masuk)." };
      }
    }
  }

  let amountSen = null;
  if (typeof item.amount_sen === "number" && Number.isSafeInteger(item.amount_sen) && item.amount_sen > 0) {
    amountSen = item.amount_sen;
  } else if (item.amount_rm !== undefined && item.amount_rm !== null && item.amount_rm !== "") {
    amountSen = parseExpenseAmountSen(item.amount_rm);
  }
  if (amountSen === null) {
    amountSen = parseExpenseAmountSen(combinedText);
  }
  if (amountSen === null) {
    return { ignored: true, reason: "Tiada amaun RM yang sah dikesan." };
  }

  const provider =
    (typeof item.provider === "string" && item.provider.trim()) ||
    detectProvider(combinedText) ||
    (source === "apple_pay" ? "Apple Pay" : null);

  let merchant =
    typeof item.merchant === "string" && item.merchant.trim()
      ? cleanMerchantName(item.merchant)
      : extractMerchantFromText(combinedText);

  if (!merchant) {
    if (/\b(rfid|toll|tol\b)\b/i.test(combinedText)) {
      merchant = "Tol / RFID";
    } else if (provider) {
      merchant = `Transaksi ${provider}`;
    } else {
      merchant = "Perbelanjaan Automatik";
    }
  }

  const paymentChannel =
    (typeof item.channel === "string" && item.channel.trim().slice(0, 40)) ||
    detectPaymentChannel(combinedText, source);

  const occurredOn =
    typeof item.occurred_on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.occurred_on.trim())
      ? item.occurred_on.trim()
      : extractIsoDateFromText(combinedText, fallbackDate);

  const suggestedCategory = suggestExpenseCategory(merchant, combinedText);
  const rawExcerpt = combinedText ? combinedText.slice(0, 380) : `${merchant} (${paymentChannel})`;
  const dedupeKey = buildExpenseDedupeKey({ provider, merchant, amountSen, occurredOn });

  return {
    ignored: false,
    draft: {
      source,
      provider,
      merchant,
      amountSen,
      occurredOn,
      paymentChannel,
      suggestedCategory,
      rawExcerpt,
      dedupeKey,
    },
  };
}
