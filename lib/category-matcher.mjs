/**
 * Zero-cost client-side category default & smart auto-detection for Zaimu Perbelanjaan.
 *
 * 1) `pickDefaultCategoryId(categories)` always prefers `"Umum"` (case-insensitive),
 *    falling back to the first available category only if `"Umum"` does not exist.
 * 2) `suggestCategoryId({ description, categories, historyHints })` checks:
 *    - Layer 1: Household's own recent transaction history (ignoring "Umum").
 *    - Layer 2: Malaysian keyword dictionary mapped dynamically to the household's actual categories.
 */

const KEYWORD_RULES = [
  {
    categoryPattern: /(makan\s*luar|makan|restoran|f&b|dining|food)/i,
    keywords:
      /\b(ayam\s*gunting|nasi\s*lemak|nasi\s*kandar|nasi\s*ayam|nasi\s*goreng|mee\s*goreng|roti\s*canai|teh\s*tarik|kopi|zus|starbucks|tealive|chagee|mixue|kenangan|gigi\s*coffee|mcd|mcdonald|kfc|pizza|dominos|marrybrown|texas\s*chicken|burger|mamak|warung|gerai|kedai\s*makan|restoran|cafe|kafe|bistro|kopitiam|grabfood|foodpanda|shopeefood|lunch|dinner|breakfast|sarapan|minum\s*petang|tapau|bungkus|satay|sate|laksa|cendol|ais\s*krim|boba|bakery|kek|roti\s*bakar)\b/i,
  },
  {
    categoryPattern: /(dapur|runcit|grocer|pasar|barangan)/i,
    keywords:
      /\b(lotus|tesco|mydin|giant|aeon\s*big|jaya\s*grocer|village\s*grocer|econsave|speedmart|99\s*speedmart|kk\s*mart|familymart|7\s*eleven|7e|pasar\s*malam|pasar\s*pagi|pasar\s*raya|sayur|ikan|ayam\s*mentah|daging|beras|minyak\s*masak|telur|susu\s*pekat|gula|garam|bawang|cili|roti\s*gardenia|gardenia|sabun\s*basuh|barang\s*dapur|runcit)\b/i,
  },
  {
    categoryPattern: /(pengangkutan|transport|minyak|petrol|kenderaan|kereta|servis)/i,
    keywords:
      /\b(petronas|shell|petron|caltex|bhp|setel|minyak\s*kereta|minyak\s*motor|petrol|ron95|ron97|diesel|tol|plus|rfid|tng\s*tol|parking|parkir|grab\s*car|maxim|indrive|lrt|mrt|ktm|erl|rapidkl|bas|tiket\s*flight|airasia|batik\s*air|malaysia\s*airlines|bengkel|tayar|cuci\s*kereta|car\s*wash|roadtax|takaful\s*kereta)\b/i,
  },
  {
    categoryPattern: /(kucing|haiwan|pet)/i,
    keywords:
      /\b(kucing|makanan\s*kucing|pasir\s*kucing|cat\s*food|cat\s*litter|kibbles|wet\s*food|royal\s*canin|whiskas|vet|veterinar|klinik\s*haiwan|pet\s*shop|grooming\s*kucing)\b/i,
  },
  {
    categoryPattern: /(kesihatan|perubatan|klinik|farmasi|health|medical)/i,
    keywords:
      /\b(klinik|hospital|farmasi|pharmacy|watsons|guardian|caring|big\s*pharmacy|alpro|ubat|panadol|vitamin|supplement|suplemen|doktor|gigi|dental|pergigian|spek|cermin\s*mata|optometri|checkup|medical)\b/i,
  },
  {
    categoryPattern: /(pendidikan|anak|sekolah|taska|tadika|education|kids)/i,
    keywords:
      /\b(taska|tadika|sekolah|yuran|tuisyen|tuition|buku|alat\s*tulis|stationery|popular|pampers|diapers|lampin|susu\s*anak|susu\s*formula|baju\s*anak|mainan|toys|anak|baby)\b/i,
  },
  {
    categoryPattern: /(gajet|elektronik|gadget|tech|komputer)/i,
    keywords:
      /\b(iphone|ipad|macbook|laptop|komputer|pc|monitor|keyboard|mouse|charger|kabel|powerbank|earphone|airpods|headphone|casing|screen\s*protector|shopee\s*elektronik|machines|switch|senheng|harvey\s*norman|tmt|all\s*it)\b/i,
  },
  {
    categoryPattern: /(komitmen|bil|utiliti|utility|bill)/i,
    keywords:
      /\b(tnb|bil\s*elektrik|bil\s*air|ranhill|saj|air\s*selangor|indah\s*water|iwk|unifi|celcom|digi|celcomdigi|maxis|hotlink|u\s*mobile|yes\s*5g|time\s*fibre|astro|cukai\s*harta|cukai\s*pintu|cukai\s*tanah|mpk|mbjb|dbkl|sewa\s*rumah|maintenance\s*fee)\b/i,
  },
  {
    categoryPattern: /(pakaian|fesyen|beli-belah|shopping|fashion)/i,
    keywords:
      /\b(uniqlo|padini|h&m|zara|cotton\s*on|baju|seluar|kasut|tudung|telekung|beg|handbag|jam\s*tangan|nike|adidas|skechers|decathlon|jd\s*sports)\b/i,
  },
  {
    categoryPattern: /(rumah|perabot|home|hardware|diy)/i,
    keywords:
      /\b(mr\s*diy|mr\.diy|ikea|eco\s*shop|ecoshop|kaison|daiso|hardware|cat\s*rumah|lampu|mentol|perabot|katil|tilam|langsir|cadar|tuala|dobi|laundry)\b/i,
  },
  {
    categoryPattern: /(hiburan|langganan|entertainment|subscription|riadah|cuti|travel)/i,
    keywords:
      /\b(netflix|spotify|youtube\s*premium|icloud|google\s*one|disney|viu|wayang|gsc|tgv|tiket\s*wayang|hotel|homestay|agoda|booking\.com|resort|cuti|percution|bowling|karaoke)\b/i,
  },
  {
    categoryPattern: /(sedekah|zakat|infaq|derma|charity|ibu\s*bapa|keluarga)/i,
    keywords:
      /\b(sedekah|infaq|infak|zakat|derma|wakaf|masjid|surau|sumbangan|duit\s*mak|duit\s*ayah|ibu\s*bapa|mak\s*ayah)\b/i,
  },
];

function normalizeText(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function pickDefaultCategoryId(categories) {
  if (!Array.isArray(categories) || categories.length === 0) return "";
  const umum = categories.find((c) => /^umum$/i.test(String(c.name ?? "").trim()));
  return umum ? String(umum.id) : String(categories[0].id);
}

export function suggestCategoryId({ description, categories, historyHints = [] }) {
  const norm = normalizeText(description);
  if (norm.length < 2 || !Array.isArray(categories) || categories.length === 0) {
    return null;
  }

  const byId = new Map(categories.map((c) => [String(c.id), String(c.name)]));

  // Layer 1: Household's own recent history (skip "Umum" so we only auto-pick specific learned categories)
  if (Array.isArray(historyHints) && historyHints.length > 0) {
    for (const h of historyHints) {
      const catId = String(h.categoryId ?? "");
      const catName = byId.get(catId);
      if (!catName || /^umum$/i.test(catName.trim())) continue;
      const hNorm = normalizeText(h.description);
      if (hNorm.length < 3) continue;
      if (hNorm === norm || (norm.length >= 4 && (hNorm.includes(norm) || norm.includes(hNorm)))) {
        return { categoryId: catId, categoryName: catName, source: "history" };
      }
    }
  }

  // Layer 2: Malaysian keyword dictionary mapped to household's actual categories
  for (const rule of KEYWORD_RULES) {
    if (!rule.keywords.test(norm)) continue;
    const matchedCat = categories.find((c) => rule.categoryPattern.test(String(c.name ?? "")));
    if (matchedCat) {
      return {
        categoryId: String(matchedCat.id),
        categoryName: String(matchedCat.name),
        source: "keyword",
      };
    }
  }

  return null;
}
