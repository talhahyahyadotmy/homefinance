/**
 * Pure parser for Malaysian vehicle & home-appliance service PDF invoices/receipts.
 * Tuned against real Malaysian service PDFs:
 * - Perodua Sales Sdn Bhd (`PSS-015-D` Repair Order Invoice, `PSS-019` Part Retail, `PSS-016-A` Official Receipt)
 * - ServAuto Sdn Bhd (Official Receipt & Invoice)
 * - Proton / Honda / Toyota / independent workshops & aircond/appliance service receipts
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

  // 1) Prefer explicit invoice/service/create date (avoid Registration Date / Wty Exp Date / Printed Date)
  const labeledPatterns = [
    /(?:invoice\s*date(?:\s*\/\s*time)?|part\s*retail\s*invoice\s*date|service\s*date|create\s*date|tarikh\s*(?:servis|invois|resit))\s*[:\-]?\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/i,
    /(?:^|\n)\s*date\s*[:\-]\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/im,
  ];
  const candidates = [];
  for (const re of labeledPatterns) {
    const m = re.exec(hay);
    if (m && m[1]) candidates.push(m[1]);
  }

  // 2) Fallback: strip registration/warranty/printed lines first so we don't grab car reg date (e.g. 30/01/2021)
  const cleanedHay = hay
    .split(/\r?\n/)
    .filter((l) => !/(registration\s*date|wty\s*exp|warranty\s*exp|printed\s*date|next\s*maintenance)/i.test(l))
    .join("\n");

  const anyIso = /\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/.exec(cleanedHay);
  if (anyIso) candidates.push(anyIso[0]);

  const anyDmy = /\b(0?[1-9]|[12]\d|3[01])[\/\-](0?[1-9]|1[0-2])[\/\-](20\d{2})\b/.exec(cleanedHay);
  if (anyDmy) candidates.push(anyDmy[0]);

  const anyNamed = /\b(0?[1-9]|[12]\d|3[01])\s+([A-Za-z]{3,9})\s+(20\d{2})\b/.exec(cleanedHay);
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
    /(?:current\s*mileage|odometer|mileage|perbatuan|km\s*in|curr(?:ent)?\s*km)\s*[:\-]?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{3,7})\s*(?:km)?/i,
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
  // Prioritize full invoice total (e.g. Perodua "Total Invoice Amount [RM]\n400.25")
  // over deposit-deducted balance ("Total Amt Payable [RM]\n154.45")
  const totalPatterns = [
    /(?:total\s+invoice\s+amount|grand\s+total|net\s+total|jumlah\s+keseluruhan|total\s+paid)\s*(?:\[\s*(?:RM|MYR)\s*\]|\(\s*(?:RM|MYR)\s*\))?\s*[:\-]?\s*(?:RM|MYR)?\s*([0-9]{1,7}(?:,[0-9]{3})*(?:\.[0-9]{2}))/i,
    /(?:total\s+amount\s+payable|total\s+amt\s+payable|total\s+payable|total\s+amount|amount\s+paid|jumlah\s+bayaran|jumlah\s+perlu\s+dibayar)\s*(?:\[\s*(?:RM|MYR)\s*\]|\(\s*(?:RM|MYR)\s*\))?\s*[:\-]?\s*(?:RM|MYR)?\s*([0-9]{1,7}(?:,[0-9]{3})*(?:\.[0-9]{2}))/i,
    /\btotal\b\s*(?:\[\s*(?:RM|MYR)\s*\]|\(\s*(?:RM|MYR)\s*\))?\s*[:\-]?\s*(?:RM|MYR)?\s*([0-9]{1,7}(?:,[0-9]{3})*(?:\.[0-9]{2}))/i,
  ];
  for (const re of totalPatterns) {
    const m = re.exec(hay);
    if (m && m[1]) {
      const sen = parseAmountStrToSen(m[1]);
      if (sen !== null) return sen;
    }
  }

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
  const raw = String(text ?? "");

  // 1) Perodua specific outlet name on official PSS-015/016/019 slips (e.g. "SUBANG JAYA SERVICE CENTRE (198101000227)")
  const peroduaOutlet = /\b([A-Z][A-Z\s]{2,40}SERVICE\s+CENTRE)\b/.exec(raw);
  if (peroduaOutlet && /pss-015|pss-016|pss-019/i.test(raw)) {
    const cleanOutlet = peroduaOutlet[1]
      .toLowerCase()
      .replace(/\b\w/g, (ch) => ch.toUpperCase())
      .trim();
    return cleanOutlet.startsWith("Perodua") ? cleanOutlet : `Perodua ${cleanOutlet}`;
  }

  // 2) ServAuto specific
  if (/\bservauto\b/i.test(raw)) {
    const storeMatch = /\bStore\s*[:\-]?\s*([A-Za-z][A-Za-z\s]{2,30})/i.exec(raw);
    return storeMatch ? `ServAuto ${storeMatch[1].trim()}` : "ServAuto Sdn Bhd";
  }

  const noiseLineRe =
    /^(printed\s*by|issued\s*by|printed\s*date|page\s+\d|all\s+spare\s+parts|thank\s+you|do\s+give\s+us|this\s+is\s+a\s+computer|pss-\d|sst\s+reg|tax\s*invoice|invoice|official\s+receipt|receipt|resit|invois|date|tarikh|your\s+neighbourhood)/i;

  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length >= 3 && l.length <= 120 && !noiseLineRe.test(l));

  const brandLine = lines.find((l) =>
    /\b(perodua|proton|honda|toyota|mazda|nissan|mitsubishi|mercedes|bmw|hyundai|kia|sdn\.?\s*bhd\.?|enterprise|bengkel|workshop|auto\s*service|tyre|tayar|aircond|air-?cond|cuckoo|coway|samsung|daikin|panasonic|sharp)\b/i.test(
      l,
    ),
  );
  if (brandLine) {
    return brandLine.replace(/\s*\(\d+[\-\w]*\)\s*$/, "").trim().slice(0, 120);
  }

  return lines[0] ? lines[0].slice(0, 120) : null;
}

export function extractServiceLineItems(text, totalSen) {
  const lines = String(text ?? "")
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const items = [];
  const skipRe =
    /\b(subtotal|sub\s*total|grand\s*total|net\s*total|total\s+payable|total\s+amt|total\s+amount|total\s+invoice|total\s+deposit|total\s+evoucher|^total\b|additional\s+part\s+listing|sst|gst|tax\s+amt|service\s+tax|cukai|rounding|discount|diskaun|cash\s+change|balance|baki|paid|dibayar|bayaran|amount\s+due|deposit|other\s+discount)\b/i;

  for (const line of lines) {
    if (items.length >= 10) break;
    if (skipRe.test(line)) continue;

    // A) Perodua LABOUR row: "1 MSM23 MAINTENANCE SERVICE OM [100,000 km] 77.00 8.00 6.16 83.16"
    const peroduaLabour =
      /^\d{1,2}\s+[A-Z0-9`]{3,10}\s+(.{3,85}?)\s+\d+\.\d{2}\s+\d+\.\d{2}\s+\d+\.\d{2}\s+([0-9,]+\.\d{2})$/.exec(
        line,
      );
    if (peroduaLabour) {
      const desc = peroduaLabour[1].trim();
      const sen = parseAmountStrToSen(peroduaLabour[2]);
      if (desc && sen && sen > 0) {
        items.push({ name: desc.slice(0, 120), qty: 1, amountSen: sen, amountRm: (sen / 100).toFixed(2) });
        continue;
      }
    }

    // B) Perodua PARTS row: "1 MSM23 15601-P2A13 ELEMENT S/A, OIL FILTER 1 12.50 12.50"
    const peroduaPart =
      /^\d{1,2}\s+[A-Z0-9`]{3,10}\s+[A-Z0-9\-]{4,20}\s+(.{3,85}?)\s+(\d+(?:\.\d+)?)\s+[0-9,]+\.\d{2}\s+([0-9,]+\.\d{2})$/.exec(
        line,
      );
    if (peroduaPart) {
      const desc = peroduaPart[1].trim();
      const qty = Math.max(1, Math.min(99, Math.round(Number(peroduaPart[2]))));
      const sen = parseAmountStrToSen(peroduaPart[3]);
      if (desc && sen && sen > 0) {
        items.push({ name: desc.slice(0, 120), qty, amountSen: sen, amountRm: (sen / 100).toFixed(2) });
        continue;
      }
    }

    // C) Generic / ServAuto row: "<Description> <Qty?> <Amount XX.XX>"
    const generic =
      /^(?:(?:Product|Service)\s+Price\s+)?([A-Za-z][A-Za-z0-9\s/()\-+&.]{2,75}?)\s+(?:(\d{1,2})\s+)?(?:RM|MYR)?\s*([0-9]{1,5}(?:,[0-9]{3})*\.[0-9]{2})$/.exec(
        line,
      );
    if (!generic) continue;
    const desc = generic[1].replace(/[-–:]+$/, "").trim();
    const qty = generic[2] ? Math.max(1, Math.min(99, Number(generic[2]))) : 1;
    const sen = parseAmountStrToSen(generic[3]);
    if (!desc || desc.length < 3 || sen === null) continue;
    if (totalSen && sen > totalSen * 1.5) continue;
    items.push({
      name: desc.slice(0, 120),
      qty,
      amountSen: sen,
      amountRm: (sen / 100).toFixed(2),
    });
  }

  // Deduplicate by lowercase name (record_uat_service enforces unique item names per invoice)
  const seen = new Set();
  const uniqueItems = [];
  for (const it of items) {
    const key = it.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueItems.push(it);
  }

  if (uniqueItems.length === 0 && totalSen !== null) {
    uniqueItems.push({
      name: "Servis Penyelenggaraan",
      qty: 1,
      amountSen: totalSen,
      amountRm: (totalSen / 100).toFixed(2),
    });
  }

  return uniqueItems;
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
