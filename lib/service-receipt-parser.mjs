/**
 * Pure parser for Malaysian vehicle & home-appliance service PDF invoices/receipts
 * (Perodua, Proton, Honda, Toyota, independent workshops, aircond/water-filter/electronics).
 */

const MONTHS_MAP = {
  jan: "01",
  feb: "02",
  mar: "03",
  mac: "03",
  apr: "04",
  may: "05",
  mei: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  ogo: "08",
  sep: "09",
  oct: "10",
  okt: "10",
  nov: "11",
  dec: "12",
  dis: "12",
};

function parseAmountStrToSen(raw) {
  const cleaned = String(raw ?? "").replace(/,/g, "").trim();
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(cleaned)) return null;
  const sen = Math.round(Number(cleaned) * 100);
  return Number.isSafeInteger(sen) && sen > 0 && sen <= 1_000_000_000 ? sen : null;
}

export function extractServiceDate(text) {
  const hay = String(text ?? "");

  // 1) Prefer labeled invoice/service date
  const labeled =
    /(?:invoice\s*date|service\s*date|tarikh\s*(?:servis|invois|resit)|date)\s*[:\-]?\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/i.exec(
      hay,
    );
  const candidates = [];
  if (labeled && labeled[1]) candidates.push(labeled[1]);

  // 2) Fallback: any ISO or DD/MM/YYYY or DD MMM YYYY date
  const anyIso = /\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/.exec(hay);
  if (anyIso) candidates.push(anyIso[0]);

  const anyDmy = /\b(0?[1-9]|[12]\d|3[01])[\/\-](0?[1-9]|1[0-2])[\/\-](20\d{2})\b/.exec(hay);
  if (anyDmy) candidates.push(anyDmy[0]);

  const anyNamed = /\b(0?[1-9]|[12]\d|3[01])\s+([A-Za-z]{3,9})\s+(20\d{2})\b/.exec(hay);
  if (anyNamed) candidates.push(anyNamed[0]);

  for (const raw of candidates) {
    const s = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const dmy = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(s);
    if (dmy) {
      return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
    }
    const named = /^(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})$/.exec(s);
    if (named) {
      const m = MONTHS_MAP[named[2].slice(0, 3).toLowerCase()];
      if (m) return `${named[3]}-${m}-${named[1].padStart(2, "0")}`;
    }
  }
  return null;
}

export function extractServiceOdometerKm(text) {
  const hay = String(text ?? "");
  const patterns = [
    /(?:odometer|mileage|perbatuan|km\s*in|curr(?:ent)?\s*km)\s*[:\-]?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{3,7})\s*(?:km)?/i,
    /\b([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{4,7})\s*km\b/i,
  ];
  for (const re of patterns) {
    const m = re.exec(hay);
    if (m && m[1]) {
      const km = Number(m[1].replace(/,/g, ""));
      if (Number.isSafeInteger(km) && km >= 100 && km <= 2_000_000) {
        return km;
      }
    }
  }
  return null;
}

export function extractServiceTotalSen(text) {
  const hay = String(text ?? "");
  const totalPatterns = [
    /(?:grand\s*total|net\s*total|total\s*payable|total\s*amount|amount\s*paid|jumlah\s*keseluruhan|jumlah\s*bayaran|jumlah\s*perlu\s*dibayar)\s*[:\-]?\s*(?:RM|MYR)?\s*([0-9]{1,7}(?:,[0-9]{3})*(?:\.[0-9]{2}))/i,
    /\btotal\b\s*(?:\(RM\)|\(MYR\))?\s*[:\-]?\s*(?:RM|MYR)?\s*([0-9]{1,7}(?:,[0-9]{3})*(?:\.[0-9]{2}))/i,
  ];
  for (const re of totalPatterns) {
    const m = re.exec(hay);
    if (m && m[1]) {
      const sen = parseAmountStrToSen(m[1]);
      if (sen !== null) return sen;
    }
  }

  // Fallback: largest RM/MYR decimal figure on the receipt
  let maxSen = null;
  const globalRe = /(?:RM|MYR)\s*([0-9]{1,7}(?:,[0-9]{3})*(?:\.[0-9]{2}))/gi;
  let hit;
  while ((hit = globalRe.exec(hay)) !== null) {
    const sen = parseAmountStrToSen(hit[1]);
    if (sen !== null && (maxSen === null || sen > maxSen)) {
      maxSen = sen;
    }
  }
  return maxSen;
}

export function extractServiceMerchant(text) {
  const lines = String(text ?? "")
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length >= 3 && l.length <= 120);

  const brandLine = lines.find((l) =>
    /\b(perodua|proton|honda|toyota|mazda|nissan|mitsubishi|mercedes|bmw|hyundai|kia|sdn\.?\s*bhd\.?|enterprise|bengkel|workshop|auto\s*service|tyre|tayar|aircond|air-?cond|cuckoo|coway|samsung|daikin|panasonic|sharp)\b/i.test(
      l,
    ),
  );
  if (brandLine) {
    return brandLine.replace(/\s*\(\d+[\-\w]*\)\s*$/, "").trim().slice(0, 120);
  }

  const firstClean = lines.find(
    (l) => !/^(tax\s*invoice|invoice|receipt|resit|invois|page\s+\d+|date|tarikh)/i.test(l),
  );
  return firstClean ? firstClean.slice(0, 120) : null;
}

export function extractServiceLineItems(text, totalSen) {
  const lines = String(text ?? "")
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const items = [];
  const skipRe =
    /\b(subtotal|sub\s*total|grand\s*total|net\s*total|total|sst|gst|tax|cukai|rounding|discount|diskaun|cash|change|balance|baki|paid|dibayar|bayaran|amount\s*due|deposit)\b/i;

  for (const line of lines) {
    if (items.length >= 6) break;
    if (skipRe.test(line)) continue;
    // Pattern: "<Description> ... <Qty?> ... <Amount XX.XX>"
    const m = /^([A-Za-z][A-Za-z0-9\s/()\-+&.]{2,75}?)\s+(?:(\d{1,2})\s+)?(?:RM|MYR)?\s*([0-9]{1,5}(?:,[0-9]{3})*\.[0-9]{2})$/.exec(
      line,
    );
    if (!m) continue;
    const desc = m[1].replace(/[-–:]+$/, "").trim();
    const qty = m[2] ? Math.max(1, Math.min(99, Number(m[2]))) : 1;
    const sen = parseAmountStrToSen(m[3]);
    if (!desc || desc.length < 3 || sen === null) continue;
    // Skip lines that look like a single item equal to grand total when we already have items
    if (totalSen && sen > totalSen) continue;
    items.push({
      name: desc.slice(0, 120),
      qty,
      amountSen: sen,
      amountRm: (sen / 100).toFixed(2),
    });
  }

  if (items.length === 0 && totalSen !== null) {
    items.push({
      name: "Servis Penyelenggaraan",
      qty: 1,
      amountSen: totalSen,
      amountRm: (totalSen / 100).toFixed(2),
    });
  }

  return items;
}

export function parseServiceReceiptText(text) {
  const raw = String(text ?? "").trim();
  if (!raw) {
    return {
      ok: false,
      merchant: null,
      serviceDate: null,
      odometerKm: null,
      totalSen: null,
      totalRm: null,
      items: [],
    };
  }

  const merchant = extractServiceMerchant(raw);
  const serviceDate = extractServiceDate(raw);
  const odometerKm = extractServiceOdometerKm(raw);
  const totalSen = extractServiceTotalSen(raw);
  const items = extractServiceLineItems(raw, totalSen);

  return {
    ok: Boolean(merchant || serviceDate || odometerKm !== null || totalSen !== null),
    merchant,
    serviceDate,
    odometerKm,
    totalSen,
    totalRm: totalSen !== null ? (totalSen / 100).toFixed(2) : null,
    items,
  };
}
