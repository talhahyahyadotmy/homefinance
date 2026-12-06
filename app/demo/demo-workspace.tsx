"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

type TabId =
  | "utama"
  | "bil"
  | "belanja"
  | "hutang"
  | "laporan"
  | "rancangan"
  | "aset";

type DemoBill = {
  id: string;
  title: string;
  category: string;
  dueDate: string;
  amount: number;
  paid: boolean;
  owner: "Ahmad" | "Aisyah" | "Bersama";
  note: string;
};

type DemoTx = {
  id: string;
  date: string;
  title: string;
  category: string;
  kind: "expense" | "bill" | "income";
  actor: "Ahmad" | "Aisyah";
  funding: string;
  amount: number;
};

type DemoShopItem = {
  id: string;
  name: string;
  qty: string;
  price: number;
  refDelta: string | null;
  deltaKind: "lower" | "higher" | null;
  checked: boolean;
  actor: "Ahmad" | "Aisyah";
};

const INITIAL_BILLS: DemoBill[] = [
  {
    id: "b1",
    title: "Ansuran Rumah (Bank Islam)",
    category: "Kediaman",
    dueDate: "28 Dis 2026",
    amount: 1650,
    paid: true,
    owner: "Bersama",
    note: "Auto-debit Akaun Bersama setiap 28 haribulan.",
  },
  {
    id: "b2",
    title: "Bil Elektrik TNB",
    category: "Utiliti",
    dueDate: "15 Dis 2026",
    amount: 218.5,
    paid: false,
    owner: "Ahmad",
    note: "Anggaran bulanan — semak bil sebenar di aplikasi myTNB.",
  },
  {
    id: "b3",
    title: "Internet Unifi 300Mbps",
    category: "Utiliti",
    dueDate: "18 Dis 2026",
    amount: 139,
    paid: false,
    owner: "Aisyah",
    note: "Bil tetap bulanan termasuk SST.",
  },
  {
    id: "b4",
    title: "Takaful Keluarga",
    category: "Perlindungan",
    dueDate: "22 Dis 2026",
    amount: 320,
    paid: false,
    owner: "Bersama",
    note: "Polisi perlindungan asas suami isteri & anak.",
  },
];

const INITIAL_TXS: DemoTx[] = [
  {
    id: "t1",
    date: "05 Dis 2026",
    title: "Pasaraya Segar — Barang Dapur",
    category: "Dapur & Basah",
    kind: "expense",
    actor: "Aisyah",
    funding: "Akaun Bersama",
    amount: 142.8,
  },
  {
    id: "t2",
    date: "05 Dis 2026",
    title: "Minyak Petrol RON95",
    category: "Pengangkutan",
    kind: "expense",
    actor: "Ahmad",
    funding: "Duit Sendiri",
    amount: 65,
  },
  {
    id: "t3",
    date: "03 Dis 2026",
    title: "Ansuran Rumah (Bank Islam)",
    category: "Kediaman",
    kind: "bill",
    actor: "Ahmad",
    funding: "Akaun Bersama",
    amount: 1650,
  },
  {
    id: "t4",
    date: "01 Dis 2026",
    title: "Gaji Bulanan — Ahmad",
    category: "Pendapatan",
    kind: "income",
    actor: "Ahmad",
    funding: "Duit Masuk",
    amount: 5400,
  },
  {
    id: "t5",
    date: "01 Dis 2026",
    title: "Gaji Bulanan — Aisyah",
    category: "Pendapatan",
    kind: "income",
    actor: "Aisyah",
    funding: "Duit Masuk",
    amount: 4200,
  },
];

const INITIAL_SHOP: DemoShopItem[] = [
  {
    id: "s1",
    name: "Ayam Segar (1.8 kg)",
    qty: "1.8 kg · RM 8.50/kg",
    price: 15.3,
    refDelta: "-4% vs Rujukan",
    deltaKind: "lower",
    checked: true,
    actor: "Aisyah",
  },
  {
    id: "s2",
    name: "Beras Basmathi 5kg",
    qty: "5 kg · RM 8.20/kg",
    price: 41.0,
    refDelta: "-4% vs Rujukan",
    deltaKind: "lower",
    checked: false,
    actor: "Ahmad",
  },
  {
    id: "s3",
    name: "Susu Segar 2L",
    qty: "2 l · RM 8.10/l",
    price: 16.2,
    refDelta: "+3% vs Rujukan",
    deltaKind: "higher",
    checked: false,
    actor: "Aisyah",
  },
  {
    id: "s4",
    name: "Telur Ayam Gred A (30 biji)",
    qty: "1 papan",
    price: 13.5,
    refDelta: null,
    deltaKind: null,
    checked: false,
    actor: "Ahmad",
  },
];

const DEMO_DEBTS = [
  {
    id: "d1",
    name: "Pembiayaan Rumah Teres",
    lender: "Bank Islam",
    owner: "Bersama",
    remaining: 248000,
    original: 320000,
    monthly: 1650,
    dueDay: 28,
  },
  {
    id: "d2",
    name: "Pembiayaan Kereta Keluarga",
    lender: "Maybank Islamic",
    owner: "Ahmad",
    remaining: 31200,
    original: 68000,
    monthly: 720,
    dueDay: 10,
  },
];

const DEMO_ASSETS = [
  {
    id: "a1",
    name: "Perodua Alza 1.5 AV",
    kind: "Kenderaan",
    meta: "No. Plat: WXY 1234 · Odometer 34,200 km",
    alert: "Cukai jalan & insurans tamat dalam 26 hari",
    services: [
      { date: "12 Okt 2026", title: "Servis Berkala 30,000 km", cost: 345, actor: "Ahmad" },
      { date: "04 Apr 2026", title: "Tukar Bateri & Alignment", cost: 290, actor: "Ahmad" },
    ],
  },
  {
    id: "a2",
    name: "Peti Sejuk Inverter 2-Pintu",
    kind: "Peralatan Rumah",
    meta: "Siri: SN-884120 · Waranti aktif hingga Nov 2028",
    alert: null,
    services: [
      { date: "19 Nov 2025", title: "Pembelian & Pemasangan Rasmi", cost: 2199, actor: "Aisyah" },
    ],
  },
];

const NAV_ITEMS: { id: TabId; label: string; short: string; icon: string }[] = [
  { id: "utama", label: "Utama", short: "Utama", icon: "M3 10l9-7 9 7v10H3z M9 20v-7h6v7" },
  { id: "bil", label: "Bil & Komitmen", short: "Bil", icon: "M5 3h14v18l-3-2-4 2-4-2-3 2z M9 8h6 M9 12h6" },
  { id: "belanja", label: "Perbelanjaan", short: "Belanja", icon: "M4 7h16 M4 12h16 M4 17h10" },
  { id: "hutang", label: "Hutang & Pinjaman", short: "Hutang", icon: "M3 7h18v11H3z M3 11h18" },
  { id: "laporan", label: "Laporan", short: "Laporan", icon: "M4 19h16 M7 16v-5 M12 16V7 M17 16v-8" },
  { id: "rancangan", label: "Rancangan Belian", short: "Belian", icon: "M6 6h15l-1.5 9h-12z M6 6L5 3H2" },
  { id: "aset", label: "Aset & Servis", short: "Aset", icon: "M12 3l8 4v6c0 5-3.5 7.5-8 8-4.5-.5-8-3-8-8V7z" },
];

function rm(val: number): string {
  return `RM ${val.toLocaleString("ms-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function Icon({ path, size = 16 }: { path: string; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

export default function DemoWorkspace() {
  const [tab, setTab] = useState<TabId>("utama");
  const [bills, setBills] = useState<DemoBill[]>(INITIAL_BILLS);
  const [activeBillId, setActiveBillId] = useState<string>(INITIAL_BILLS[1].id);
  const [txs, setTxs] = useState<DemoTx[]>(INITIAL_TXS);
  const [txFilter, setTxFilter] = useState<"all" | "expense" | "bill" | "income">("all");
  const [txSearch, setTxSearch] = useState("");
  const [newTxTitle, setNewTxTitle] = useState("");
  const [newTxAmount, setNewTxAmount] = useState("");
  const [shopItems, setShopItems] = useState<DemoShopItem[]>(INITIAL_SHOP);
  const [activeAssetId, setActiveAssetId] = useState<string>(DEMO_ASSETS[0].id);

  const incomeTotal = useMemo(
    () => txs.filter((t) => t.kind === "income").reduce((s, t) => s + t.amount, 0),
    [txs],
  );
  const outTotal = useMemo(
    () => txs.filter((t) => t.kind !== "income").reduce((s, t) => s + t.amount, 0),
    [txs],
  );
  const unpaidBills = useMemo(() => bills.filter((b) => !b.paid), [bills]);
  const unpaidTotal = useMemo(
    () => unpaidBills.reduce((s, b) => s + b.amount, 0),
    [unpaidBills],
  );
  const netBalance = Math.max(0, incomeTotal - outTotal);
  const saveRate = incomeTotal > 0 ? Math.max(0, ((incomeTotal - outTotal) / incomeTotal) * 100) : 0;

  const activeBill = bills.find((b) => b.id === activeBillId) ?? bills[0];
  const activeAsset = DEMO_ASSETS.find((a) => a.id === activeAssetId) ?? DEMO_ASSETS[0];

  const filteredTxs = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return txs.filter((t) => {
      if (txFilter !== "all" && t.kind !== txFilter) return false;
      if (q && !t.title.toLowerCase().includes(q) && !t.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [txs, txFilter, txSearch]);

  function addDemoTx(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(newTxAmount);
    if (!newTxTitle.trim() || !Number.isFinite(amt) || amt <= 0) return;
    setTxs((prev) => [
      {
        id: `demo-${Date.now()}`,
        date: "Hari ini",
        title: newTxTitle.trim(),
        category: "Perbelanjaan Demo",
        kind: "expense",
        actor: "Ahmad",
        funding: "Akaun Bersama",
        amount: amt,
      },
      ...prev,
    ]);
    setNewTxTitle("");
    setNewTxAmount("");
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-white via-[#f8fbff] to-[#eef5ff] pb-24 text-slate-900 lg:pb-8">
      {/* Public Demo Notice Bar */}
      <div className="sticky top-0 z-30 border-b border-blue-200/80 bg-[#1e3a5f] text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-blue-500/30 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-blue-100">
              DEMO AWAM · BACA &amp; CUBA
            </span>
            <span className="text-blue-100/90">
              Data contoh palsu (Keluarga Harmoni). Tiada sambungan ke pangkalan data sebenar.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setBills(INITIAL_BILLS);
                setTxs(INITIAL_TXS);
                setShopItems(INITIAL_SHOP);
              }}
              className="rounded-lg border border-white/25 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-white/10"
            >
              Reset Demo
            </button>
            <Link
              href="/auth/login"
              className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-[#1e3a5f] transition hover:bg-blue-50"
            >
              Log Masuk Keluarga
            </Link>
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[230px_1fr]">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block">
          <div className="sticky top-16 rounded-2xl border border-slate-200/80 bg-white/95 p-4 shadow-sm">
            <div className="mb-4 border-b border-slate-100 pb-3">
              <p className="text-base font-extrabold tracking-tight text-[#1e3a5f]">Zaimu</p>
              <p className="text-[11px] text-slate-500">Keluarga Harmoni · Mod Demo</p>
            </div>
            <nav className="space-y-1">
              {NAV_ITEMS.map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold transition ${
                      active
                        ? "bg-[#1e3a5f] text-white shadow-sm"
                        : "text-slate-600 hover:bg-blue-50/70 hover:text-[#1e3a5f]"
                    }`}
                  >
                    <Icon path={item.icon} size={15} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </aside>

        {/* Main Content */}
        <main className="min-w-0 space-y-5">
          {/* Mobile Module Pill Strip for extra modules */}
          <div className="flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  tab === item.id
                    ? "bg-[#1e3a5f] text-white"
                    : "border border-slate-200 bg-white text-slate-600"
                }`}
              >
                {item.short}
              </button>
            ))}
          </div>

          {tab === "utama" && (
            <section className="space-y-5">
              <header className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h1 className="text-xl font-extrabold text-slate-900">Ringkasan Keluarga</h1>
                  <p className="text-xs text-slate-500">Disember 2026 · Ahmad &amp; Aisyah (Demo)</p>
                </div>
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  Kewangan Terkawal
                </span>
              </header>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
                  <p className="text-[11px] font-semibold text-slate-500">Lebihan Tunai</p>
                  <p className="mt-1 text-lg font-extrabold text-[#1e3a5f]">{rm(netBalance)}</p>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
                  <p className="text-[11px] font-semibold text-slate-500">Bil Belum Bayar</p>
                  <p className="mt-1 text-lg font-extrabold text-amber-700">{rm(unpaidTotal)}</p>
                  <p className="text-[11px] text-slate-500">{unpaidBills.length} bil aktif</p>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
                  <p className="text-[11px] font-semibold text-slate-500">Aliran Keluar</p>
                  <p className="mt-1 text-lg font-extrabold text-slate-900">{rm(outTotal)}</p>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
                  <p className="text-[11px] font-semibold text-slate-500">Kadar Simpanan</p>
                  <p className="mt-1 text-lg font-extrabold text-emerald-700">
                    {saveRate.toFixed(1)}%
                  </p>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-900">Perlu Perhatian</h2>
                    <button
                      type="button"
                      onClick={() => setTab("bil")}
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      Lihat Bil →
                    </button>
                  </div>
                  <div className="space-y-2">
                    {unpaidBills.length === 0 ? (
                      <p className="rounded-xl bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
                        Semua bil bulan ini telah diselesaikan!
                      </p>
                    ) : (
                      unpaidBills.map((b) => (
                        <div
                          key={b.id}
                          className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                        >
                          <div>
                            <p className="font-bold text-slate-900">{b.title}</p>
                            <p className="text-[11px] text-slate-500">Tamat {b.dueDate}</p>
                          </div>
                          <span className="font-extrabold text-slate-900">{rm(b.amount)}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-900">Aktiviti Terkini</h2>
                    <button
                      type="button"
                      onClick={() => setTab("belanja")}
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      Buka Lejar →
                    </button>
                  </div>
                  <div className="space-y-2">
                    {txs.slice(0, 4).map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-bold text-slate-900">{t.title}</p>
                          <p className="text-[11px] text-slate-500">
                            {t.actor} · {t.category}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 font-extrabold ${
                            t.kind === "income" ? "text-emerald-700" : "text-slate-900"
                          }`}
                        >
                          {t.kind === "income" ? "+" : "-"}
                          {rm(t.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}

          {tab === "bil" && (
            <section className="space-y-4">
              <header>
                <h1 className="text-xl font-extrabold text-slate-900">Bil &amp; Komitmen</h1>
                <p className="text-xs text-slate-500">
                  Klik fail bil untuk lihat perincian &amp; cuba tandakan bayaran (mod demo).
                </p>
              </header>
              <div className="grid gap-4 lg:grid-cols-12">
                <div className="space-y-2.5 lg:col-span-7">
                  {bills.map((b) => {
                    const selected = b.id === activeBill.id;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setActiveBillId(b.id)}
                        className={`flex w-full items-center justify-between rounded-2xl border p-4 text-left transition ${
                          selected
                            ? "border-[#1e3a5f] bg-[#1e3a5f] text-white shadow-md"
                            : "border-slate-200 bg-white text-slate-900 hover:border-blue-300"
                        }`}
                      >
                        <div>
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              b.paid
                                ? selected
                                  ? "bg-emerald-400/20 text-emerald-200"
                                  : "bg-emerald-50 text-emerald-700"
                                : selected
                                  ? "bg-amber-400/20 text-amber-200"
                                  : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {b.paid ? "Sudah Dibayar" : "Belum Dibayar"}
                          </span>
                          <p className="mt-1 text-sm font-extrabold">{b.title}</p>
                          <p className={`text-[11px] ${selected ? "text-blue-100" : "text-slate-500"}`}>
                            {b.category} · Tamat {b.dueDate} · {b.owner}
                          </p>
                        </div>
                        <span className="text-sm font-extrabold">{rm(b.amount)}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="lg:col-span-5">
                  <div className="sticky top-16 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                      Fail Dipilih
                    </p>
                    <h2 className="mt-1 text-base font-extrabold text-slate-900">
                      {activeBill.title}
                    </h2>
                    <p className="mt-2 text-2xl font-extrabold text-[#1e3a5f]">
                      {rm(activeBill.amount)}
                    </p>
                    <dl className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs">
                      <div className="flex justify-between">
                        <dt className="text-slate-500">Kategori</dt>
                        <dd className="font-semibold text-slate-900">{activeBill.category}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-slate-500">Tarikh Akhir</dt>
                        <dd className="font-semibold text-slate-900">{activeBill.dueDate}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-slate-500">Tanggungjawab</dt>
                        <dd className="font-semibold text-slate-900">{activeBill.owner}</dd>
                      </div>
                    </dl>
                    <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                      {activeBill.note}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setBills((prev) =>
                          prev.map((x) =>
                            x.id === activeBill.id ? { ...x, paid: !x.paid } : x,
                          ),
                        )
                      }
                      className="mt-4 w-full rounded-xl bg-[#1e3a5f] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-blue-700"
                    >
                      {activeBill.paid
                        ? "Tanda Belum Bayar (Demo)"
                        : "Rekod Bayaran Penuh (Demo)"}
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}

          {tab === "belanja" && (
            <section className="space-y-4">
              <header>
                <h1 className="text-xl font-extrabold text-slate-900">Buku Lejar Keluarga</h1>
                <p className="text-xs text-slate-500">
                  Cuba tapis, cari, atau tambah rekod contoh (kekal dalam pelayar sahaja).
                </p>
              </header>

              <form
                onSubmit={addDemoTx}
                className="grid gap-2 rounded-2xl border border-blue-200/80 bg-blue-50/40 p-3.5 sm:grid-cols-[1fr_140px_auto]"
              >
                <input
                  value={newTxTitle}
                  onChange={(e) => setNewTxTitle(e.target.value)}
                  placeholder="Tambah rekod demo (cth: Makan Tengah Hari)"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
                <input
                  value={newTxAmount}
                  onChange={(e) => setNewTxAmount(e.target.value)}
                  inputMode="decimal"
                  placeholder="Amaun (RM)"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-[#1e3a5f] px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
                >
                  + Rekod Demo
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["all", "Semua"],
                      ["expense", "Perbelanjaan"],
                      ["bill", "Bayaran Bil"],
                      ["income", "Pendapatan"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTxFilter(id)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        txFilter === id
                          ? "bg-[#1e3a5f] text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <input
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                  placeholder="Cari rekod..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs sm:w-52"
                />
              </div>

              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                {filteredTxs.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-900">{t.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {t.date} · {t.actor} · {t.category} · {t.funding}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-extrabold ${
                        t.kind === "income" ? "text-emerald-700" : "text-slate-900"
                      }`}
                    >
                      {t.kind === "income" ? "+" : "-"}
                      {rm(t.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {tab === "hutang" && (
            <section className="space-y-4">
              <header>
                <h1 className="text-xl font-extrabold text-slate-900">Hutang &amp; Pinjaman</h1>
                <p className="text-xs text-slate-500">
                  Jejak baki prinsipal, kemajuan bayaran &amp; komitmen bulanan keluarga.
                </p>
              </header>
              <div className="grid gap-4 md:grid-cols-2">
                {DEMO_DEBTS.map((d) => {
                  const paidPct = Math.round(((d.original - d.remaining) / d.original) * 100);
                  return (
                    <div
                      key={d.id}
                      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-sm font-extrabold text-slate-900">{d.name}</h2>
                        <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                          {d.owner}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {d.lender} · Due Date setiap {d.dueDay} haribulan
                      </p>
                      <p className="mt-3 text-xl font-extrabold text-[#1e3a5f]">
                        {rm(d.remaining)}
                      </p>
                      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-blue-600"
                          style={{ width: `${paidPct}%` }}
                        />
                      </div>
                      <div className="mt-2 flex justify-between text-[11px] text-slate-500">
                        <span>{paidPct}% selesai</span>
                        <span>Ansuran: {rm(d.monthly)}/bln</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {tab === "laporan" && (
            <section className="space-y-4">
              <header>
                <h1 className="text-xl font-extrabold text-slate-900">Laporan &amp; Sumbangan</h1>
                <p className="text-xs text-slate-500">Ringkasan visual kategori &amp; nisbah pasangan.</p>
              </header>
              <div className="grid gap-4 lg:grid-cols-12">
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-7">
                  <h2 className="text-sm font-bold text-slate-900">Pecahan Kategori (Dis 2026)</h2>
                  {[
                    { name: "Kediaman & Bil", amt: 1650, pct: 68 },
                    { name: "Dapur & Basah", amt: 420, pct: 18 },
                    { name: "Pengangkutan", amt: 210, pct: 9 },
                    { name: "Lain-lain", amt: 120, pct: 5 },
                  ].map((c) => (
                    <div key={c.name} className="space-y-1 text-xs">
                      <div className="flex justify-between font-semibold">
                        <span>{c.name}</span>
                        <span>
                          {rm(c.amt)} ({c.pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-[#1e3a5f]"
                          style={{ width: `${c.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5">
                  <h2 className="text-sm font-bold text-slate-900">Sumbangan Pasangan</h2>
                  <div className="space-y-3 text-xs">
                    <div>
                      <div className="flex justify-between font-semibold">
                        <span>Ahmad</span>
                        <span>56% · RM 1,344.00</span>
                      </div>
                      <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full w-[56%] rounded-full bg-[#1e3a5f]" />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between font-semibold">
                        <span>Aisyah</span>
                        <span>44% · RM 1,056.00</span>
                      </div>
                      <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full w-[44%] rounded-full bg-blue-500" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {tab === "rancangan" && (
            <section className="space-y-4">
              <header>
                <h1 className="text-xl font-extrabold text-slate-900">Rancangan Perbelanjaan</h1>
                <p className="text-xs text-slate-500">
                  Senarai Pasaraya Mingguan — tanda item atau tekan X untuk cuba buang (demo).
                </p>
              </header>
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white p-2">
                {shopItems.length === 0 ? (
                  <p className="p-4 text-center text-xs text-slate-500">
                    Senarai kosong. Tekan &ldquo;Reset Demo&rdquo; di bar atas untuk isi semula.
                  </p>
                ) : (
                  shopItems.map((it) => (
                    <div
                      key={it.id}
                      className="flex items-center justify-between gap-2 px-2 py-2.5 text-xs"
                    >
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={it.checked}
                          onChange={() =>
                            setShopItems((prev) =>
                              prev.map((x) =>
                                x.id === it.id ? { ...x, checked: !x.checked } : x,
                              ),
                            )
                          }
                          className="h-4 w-4 accent-[#1e3a5f]"
                        />
                        <div className="min-w-0">
                          <p
                            className={`truncate font-bold ${
                              it.checked ? "text-slate-400 line-through" : "text-slate-900"
                            }`}
                          >
                            {it.name}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            <span>{it.qty}</span>
                            {it.refDelta && (
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  it.deltaKind === "lower"
                                    ? "bg-emerald-50 text-emerald-700"
                                    : "bg-amber-50 text-amber-700"
                                }`}
                              >
                                {it.refDelta}
                              </span>
                            )}
                          </div>
                        </div>
                      </label>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-extrabold text-slate-900">{rm(it.price)}</span>
                        <button
                          type="button"
                          aria-label={`Buang ${it.name}`}
                          onClick={() =>
                            setShopItems((prev) => prev.filter((x) => x.id !== it.id))
                          }
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Icon path="M6 6l12 12M18 6l-12 12" size={13} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          {tab === "aset" && (
            <section className="space-y-4">
              <header>
                <h1 className="text-xl font-extrabold text-slate-900">Aset &amp; Servis</h1>
                <p className="text-xs text-slate-500">
                  Jejak kenderaan, peralatan rumah, waranti &amp; garis masa servis.
                </p>
              </header>
              <div className="grid gap-4 lg:grid-cols-12">
                <div className="space-y-2.5 lg:col-span-5">
                  {DEMO_ASSETS.map((a) => {
                    const selected = a.id === activeAsset.id;
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setActiveAssetId(a.id)}
                        className={`w-full rounded-2xl border p-4 text-left transition ${
                          selected
                            ? "border-[#1e3a5f] bg-gradient-to-br from-[#1e3a5f] to-[#254d80] text-white shadow-md"
                            : "border-slate-200 bg-white text-slate-900 hover:border-blue-300"
                        }`}
                      >
                        <p className="text-[11px] font-semibold opacity-80">{a.kind}</p>
                        <p className="mt-0.5 text-sm font-extrabold">{a.name}</p>
                        <p className={`mt-1 text-[11px] ${selected ? "text-blue-100" : "text-slate-500"}`}>
                          {a.meta}
                        </p>
                      </button>
                    );
                  })}
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-7">
                  <h2 className="text-base font-extrabold text-slate-900">{activeAsset.name}</h2>
                  <p className="text-xs text-slate-500">{activeAsset.meta}</p>
                  {activeAsset.alert && (
                    <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                      Perhatian: {activeAsset.alert}
                    </p>
                  )}
                  <h3 className="mt-4 text-xs font-bold uppercase tracking-wider text-slate-500">
                    Garis Masa Servis
                  </h3>
                  <div className="mt-2 space-y-2">
                    {activeAsset.services.map((s) => (
                      <div
                        key={s.date + s.title}
                        className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-bold text-slate-900">{s.title}</p>
                          <p className="text-[11px] text-slate-500">
                            {s.date} · {s.actor}
                          </p>
                        </div>
                        <span className="font-extrabold text-slate-900">{rm(s.cost)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Navigasi Demo"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 px-2 py-1.5">
          {(["utama", "bil", "belanja", "rancangan", "aset"] as TabId[]).map((id) => {
            const item = NAV_ITEMS.find((n) => n.id === id)!;
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`flex flex-col items-center gap-0.5 rounded-xl py-1 text-[10px] font-semibold ${
                  active ? "text-[#1e3a5f]" : "text-slate-500"
                }`}
              >
                <Icon path={item.icon} size={18} />
                <span>{item.short}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
