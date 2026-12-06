"use client";

type BillerStyle = {
  match: RegExp;
  code: string;
  bg: string;
  fg: string;
  ring: string;
  motif: "bolt" | "drop" | "wave" | "signal" | "city" | "bank" | "shield" | "home";
};

const MALAYSIA_BILLERS: readonly BillerStyle[] = [
  // Utiliti
  { match: /\b(tnb|tenaga\s+nasional|mytnb)\b/i, code: "TNB", bg: "bg-red-600", fg: "text-white", ring: "ring-red-200", motif: "bolt" },
  { match: /\b(sesb|sabah\s+electricity)\b/i, code: "SESB", bg: "bg-red-700", fg: "text-white", ring: "ring-red-200", motif: "bolt" },
  { match: /\b(sarawak\s+energy|seb)\b/i, code: "SEB", bg: "bg-orange-600", fg: "text-white", ring: "ring-orange-200", motif: "bolt" },
  { match: /\b(ranhill|saj|air\s+johor)\b/i, code: "SAJ", bg: "bg-sky-600", fg: "text-white", ring: "ring-sky-200", motif: "drop" },
  { match: /\b(air\s+selangor|syabas)\b/i, code: "AS", bg: "bg-blue-600", fg: "text-white", ring: "ring-blue-200", motif: "drop" },
  { match: /\b(pba|pbapp|air\s+pulau\s+pinang|sains|samb|satu|aksb|paip|air\s+perak|air\s+pahang|air\s+kedah|sada|bil\s+air)\b/i, code: "AIR", bg: "bg-cyan-600", fg: "text-white", ring: "ring-cyan-200", motif: "drop" },
  { match: /\b(iwk|indah\s+water|pembetungan)\b/i, code: "IWK", bg: "bg-teal-600", fg: "text-white", ring: "ring-teal-200", motif: "wave" },

  // Telco & Internet
  { match: /\b(celcomdigi|celcom)\b/i, code: "CD", bg: "bg-[#0047AB]", fg: "text-amber-300", ring: "ring-blue-200", motif: "signal" },
  { match: /\b(digi)\b/i, code: "DiGi", bg: "bg-amber-400", fg: "text-slate-950", ring: "ring-amber-200", motif: "signal" },
  { match: /\b(maxis|hotlink)\b/i, code: "MX", bg: "bg-emerald-600", fg: "text-white", ring: "ring-emerald-200", motif: "signal" },
  { match: /\b(unifi|telekom\s+malaysia|\btm\b)\b/i, code: "unifi", bg: "bg-orange-500", fg: "text-white", ring: "ring-orange-200", motif: "signal" },
  { match: /\b(onexox|xox)\b/i, code: "XOX", bg: "bg-indigo-700", fg: "text-white", ring: "ring-indigo-200", motif: "signal" },
  { match: /\b(u\s*mobile|umobile)\b/i, code: "UM", bg: "bg-orange-600", fg: "text-white", ring: "ring-orange-200", motif: "signal" },
  { match: /\b(time\s+dotcom|time\s+fibre|internet\s+time)\b/i, code: "TIME", bg: "bg-fuchsia-600", fg: "text-white", ring: "ring-fuchsia-200", motif: "signal" },
  { match: /\b(yes\s*5g|yes\s*4g)\b/i, code: "YES", bg: "bg-pink-600", fg: "text-white", ring: "ring-pink-200", motif: "signal" },
  { match: /\b(astro)\b/i, code: "AST", bg: "bg-rose-600", fg: "text-white", ring: "ring-rose-200", motif: "signal" },

  // Majlis Perbandaran / Bandaraya / PBT / Cukai Pintu & Tanah
  { match: /\b(mpkluang|mp\s*kluang|majlis\s+perbandaran\s+kluang)\b/i, code: "MPK", bg: "bg-emerald-800", fg: "text-amber-200", ring: "ring-emerald-200", motif: "city" },
  { match: /\b(mbjb|majlis\s+bandaraya\s+johor)\b/i, code: "MBJB", bg: "bg-blue-900", fg: "text-amber-300", ring: "ring-blue-200", motif: "city" },
  { match: /\b(mbip|iskandar\s+puteri)\b/i, code: "MBIP", bg: "bg-indigo-900", fg: "text-amber-200", ring: "ring-indigo-200", motif: "city" },
  { match: /\b(mbpj|petaling\s+jaya)\b/i, code: "MBPJ", bg: "bg-sky-800", fg: "text-white", ring: "ring-sky-200", motif: "city" },
  { match: /\b(dbkl|dewan\s+bandaraya\s+kuala\s+lumpur)\b/i, code: "DBKL", bg: "bg-red-800", fg: "text-amber-200", ring: "ring-red-200", motif: "city" },
  { match: /\b(mbsa|shah\s+alam)\b/i, code: "MBSA", bg: "bg-blue-800", fg: "text-amber-200", ring: "ring-blue-200", motif: "city" },
  { match: /\b(mbsj|mpsj|subang\s+jaya)\b/i, code: "MBSJ", bg: "bg-teal-800", fg: "text-white", ring: "ring-teal-200", motif: "city" },
  { match: /\b(mbpp|mbsp|mbi|mbs|mbmb|mpkj|mpaj|mpk|mppg|mps|majlis\s+perbandaran|majlis\s+bandaraya|majlis\s+daerah|cukai\s+pintu|cukai\s+taksiran|cukai\s+tanah|ptg|pbt)\b/i, code: "PBT", bg: "bg-emerald-800", fg: "text-amber-200", ring: "ring-emerald-200", motif: "city" },

  // Bank & Pembiayaan
  { match: /\b(maybank|mbb)\b/i, code: "MBB", bg: "bg-amber-400", fg: "text-slate-950", ring: "ring-amber-200", motif: "bank" },
  { match: /\b(cimb)\b/i, code: "CIMB", bg: "bg-red-700", fg: "text-white", ring: "ring-red-200", motif: "bank" },
  { match: /\b(bank\s+islam|bimb)\b/i, code: "BIMB", bg: "bg-rose-800", fg: "text-white", ring: "ring-rose-200", motif: "bank" },
  { match: /\b(public\s+bank|pbb)\b/i, code: "PBB", bg: "bg-red-600", fg: "text-white", ring: "ring-red-200", motif: "bank" },
  { match: /\b(rhb)\b/i, code: "RHB", bg: "bg-sky-700", fg: "text-white", ring: "ring-sky-200", motif: "bank" },
  { match: /\b(hong\s+leong|hlb)\b/i, code: "HLB", bg: "bg-blue-900", fg: "text-white", ring: "ring-blue-200", motif: "bank" },
  { match: /\b(affin)\b/i, code: "AFN", bg: "bg-blue-700", fg: "text-white", ring: "ring-blue-200", motif: "bank" },
  { match: /\b(ambank)\b/i, code: "AMB", bg: "bg-red-600", fg: "text-amber-200", ring: "ring-red-200", motif: "bank" },
  { match: /\b(bsn|bank\s+simpanan)\b/i, code: "BSN", bg: "bg-teal-700", fg: "text-white", ring: "ring-teal-200", motif: "bank" },
  { match: /\b(bank\s+rakyat)\b/i, code: "BR", bg: "bg-blue-800", fg: "text-orange-300", ring: "ring-blue-200", motif: "bank" },
  { match: /\b(ptptn|lppsa)\b/i, code: "GOV", bg: "bg-indigo-800", fg: "text-amber-200", ring: "ring-indigo-200", motif: "bank" },

  // Takaful, Sewaan & Kediaman
  { match: /\b(prudential|prubsn)\b/i, code: "PRU", bg: "bg-rose-600", fg: "text-white", ring: "ring-rose-200", motif: "shield" },
  { match: /\b(etiqa)\b/i, code: "ETQ", bg: "bg-amber-400", fg: "text-slate-950", ring: "ring-amber-200", motif: "shield" },
  { match: /\b(takaful|aia|zurich|great\s+eastern|allianz|insurans)\b/i, code: "TKL", bg: "bg-emerald-700", fg: "text-white", ring: "ring-emerald-200", motif: "shield" },
  { match: /\b(coway)\b/i, code: "CWY", bg: "bg-sky-500", fg: "text-white", ring: "ring-sky-200", motif: "drop" },
  { match: /\b(cuckoo)\b/i, code: "CKO", bg: "bg-red-600", fg: "text-white", ring: "ring-red-200", motif: "home" },
  { match: /\b(jmb|mc|penyelenggaraan|sewa\s+rumah|ansuran\s+rumah)\b/i, code: "RMH", bg: "bg-[#1e3a5f]", fg: "text-white", ring: "ring-blue-200", motif: "home" },
];

function motifPath(motif: BillerStyle["motif"]): string {
  switch (motif) {
    case "bolt":
      return "M13 2L4 14h6l-1 8 9-12h-6l1-8z";
    case "drop":
      return "M12 3s6 6.2 6 10.5a6 6 0 1 1-12 0C6 9.2 12 3 12 3z";
    case "wave":
      return "M3 10c2.5-2 5.5-2 8 0s5.5 2 8 0M3 15c2.5-2 5.5-2 8 0s5.5 2 8 0";
    case "signal":
      return "M5 12.5a9.9 9.9 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01";
    case "city":
      return "M3 21h18M5 21V8l7-4 7 4v13M9 12h2M13 12h2M9 16h2M13 16h2";
    case "bank":
      return "M3 10h18M5 10v8M9 10v8M15 10v8M19 10v8M2 18h20M12 3l9 5H3l9-5z";
    case "shield":
      return "M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z";
    case "home":
      return "M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5z";
  }
}

export function BillerBadge({
  name,
  provider,
  inverted = false,
  size = "md",
}: {
  name: string;
  provider?: string | null;
  inverted?: boolean;
  size?: "sm" | "md";
}) {
  const probe = `${provider ?? ""} ${name}`;
  const found = MALAYSIA_BILLERS.find((b) => b.match.test(probe)) ?? null;

  const fallbackCode = (provider || name)
    .replace(/[^A-Za-z0-9\s]/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "BL";

  const dims = size === "sm" ? "h-8 w-8 rounded-xl" : "h-10 w-10 rounded-xl";
  const boxClass = inverted
    ? "bg-white/15 text-white ring-1 ring-white/25"
    : found
      ? `${found.bg} ${found.fg} ring-1 ${found.ring}`
      : "bg-slate-100 text-[#1e3a5f] ring-1 ring-slate-200";

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 flex-col items-center justify-center shadow-2xs ${dims} ${boxClass}`}
    >
      <svg
        viewBox="0 0 24 24"
        width={size === "sm" ? 13 : 15}
        height={size === "sm" ? 13 : 15}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={motifPath(found?.motif ?? "home")} />
      </svg>
      <span className="mt-0.5 text-[8px] font-black leading-none tracking-tight">
        {found?.code ?? fallbackCode}
      </span>
    </span>
  );
}
