import { EmptyState, ModuleHeader, SandboxEmpty, StatusLabel } from "../module-ui";
import { ModernSelect } from "../custom-select";
import { uatContext } from "../../../lib/uat-context";
import { sen } from "../../../lib/dashboard-present.mjs";
import {
  LEGACY_ARCHIVE_FORMATS,
  parseOpeningReadiness,
} from "../../../lib/opening-readiness.mjs";
import { registerLegacyArchive, toggleCompleteness } from "./actions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const INPUT_CLASS = "mt-1 block w-full rounded-xl border border-slate-300 bg-white p-2.5";

const STATUS_MESSAGES: Record<string, string> = {
  flagged: "Rekod ditandakan sebagai belum lengkap (incomplete) dengan nota audit.",
  cleared: "Bendera rekod belum lengkap telah dibersihkan dan direkodkan dalam log audit.",
  archived: "Arkib legasi pra-2027 berjaya didaftarkan (append-only).",
  invalid: "Input tidak sah. Semak nota (1–240 aksara), format, atau checksum SHA-256 (64 aksara hex huruf kecil).",
  denied: "Akses ditolak. Pendaftaran arkib legasi terhad kepada Admin isi rumah dalam sandbox UAT.",
  duplicate: "Checksum SHA-256 ini telah pun didaftarkan dalam arkib legasi isi rumah.",
  error: "Operasi tidak dapat diselesaikan. Muat semula halaman dan cuba lagi.",
};

type OpeningCommitmentRow = {
  id: string;
  name: string;
  frequency: string;
  amount_mode: string;
  expected_amount_sen: number | string;
  starts_on: string;
  incomplete_migration: boolean;
  incomplete_note: string | null;
};

type OpeningAssetRow = {
  id: string;
  name: string;
  asset_type: string;
  odometer_km: number | null;
  incomplete_migration: boolean;
  incomplete_note: string | null;
};

type OpeningDebtRow = {
  id: string;
  name: string;
  direction: string;
  opening_principal_sen: number | string;
  opening_on: string;
  incomplete_migration: boolean;
  incomplete_note: string | null;
};

type LegacyArchiveRow = {
  id: string;
  label: string;
  period_covered: string;
  source_format: string;
  checksum_sha256: string;
  record_count: number | null;
  storage_location: string;
  notes: string | null;
  archived_at: string;
};

function formatMoney(value: unknown): string {
  const amount = sen(value);
  return amount === null
    ? "—"
    : new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(amount / 100);
}

function formatArchivedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ms-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function CompletenessToggleForm({
  entityType,
  entityId,
  incomplete,
  note,
}: {
  entityType: "commitment" | "asset" | "debt";
  entityId: string;
  incomplete: boolean;
  note: string | null;
}) {
  if (incomplete) {
    return (
      <div className="mt-3 space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
        <p className="text-xs font-semibold text-amber-900">Nota belum lengkap (BR-039)</p>
        <p className="text-sm text-amber-950">{note ?? "—"}</p>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <form action={toggleCompleteness}>
            <input type="hidden" name="entity_type" value={entityType} />
            <input type="hidden" name="entity_id" value={entityId} />
            <input type="hidden" name="incomplete" value="false" />
            <button type="submit" className="zaimu-secondary">
              Tandakan lengkap / Clear flag
            </button>
          </form>
          <details className="w-full">
            <summary className="text-xs font-semibold text-blue-700">Kemas kini nota</summary>
            <form key={`${entityId}:${note ?? ""}`} action={toggleCompleteness} className="mt-2 space-y-2">
              <input type="hidden" name="entity_type" value={entityType} />
              <input type="hidden" name="entity_id" value={entityId} />
              <input type="hidden" name="incomplete" value="true" />
              <label className="block text-xs text-slate-700">
                Nota semakan (1–240 aksara)
                <input
                  name="note"
                  required
                  maxLength={240}
                  defaultValue={note ?? ""}
                  className={INPUT_CLASS}
                />
              </label>
              <button type="submit" className="zaimu-action">
                Simpan nota
              </button>
            </form>
          </details>
        </div>
      </div>
    );
  }

  return (
    <details className="mt-3">
      <summary className="text-xs font-semibold text-blue-700">
        Tanda belum lengkap / Flag incomplete
      </summary>
      <form action={toggleCompleteness} className="mt-2 max-w-xl space-y-2">
        <input type="hidden" name="entity_type" value={entityType} />
        <input type="hidden" name="entity_id" value={entityId} />
        <input type="hidden" name="incomplete" value="true" />
        <label className="block text-xs font-medium text-slate-700">
          Sebab rekod belum lengkap (wajib, maks 240 aksara)
          <input
            name="note"
            required
            maxLength={240}
            placeholder="Contoh: Sahkan baki pembukaan sebelum 1 Jan 2027"
            className={INPUT_CLASS}
          />
        </label>
        <button type="submit" className="zaimu-action">
          Tanda belum lengkap
        </button>
      </form>
    </details>
  );
}

export default async function OpeningDataPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { db, member, sandbox } = await uatContext();
  const params = await searchParams;

  const [summaryRes, commitmentsRes, assetsRes, debtsRes, archivesRes] = sandbox
    ? await Promise.all([
        db.rpc("uat_opening_readiness_summary", { p_household: sandbox.id }),
        db
          .from("commitments")
          .select(
            "id,name,frequency,amount_mode,expected_amount_sen,starts_on,incomplete_migration,incomplete_note",
            { count: "exact" },
          )
          .eq("household_id", sandbox.id)
          .is("archived_at", null)
          .order("incomplete_migration", { ascending: false })
          .order("name")
          .limit(1000),
        db
          .from("assets")
          .select("id,name,asset_type,odometer_km,incomplete_migration,incomplete_note", {
            count: "exact",
          })
          .eq("household_id", sandbox.id)
          .order("incomplete_migration", { ascending: false })
          .order("name")
          .limit(1000),
        db
          .from("debt_accounts")
          .select(
            "id,name,direction,opening_principal_sen,opening_on,incomplete_migration,incomplete_note",
            { count: "exact" },
          )
          .eq("household_id", sandbox.id)
          .order("incomplete_migration", { ascending: false })
          .order("name")
          .limit(1000),
        db
          .from("legacy_archives")
          .select(
            "id,label,period_covered,source_format,checksum_sha256,record_count,storage_location,notes,archived_at",
            { count: "exact" },
          )
          .eq("household_id", sandbox.id)
          .order("archived_at", { ascending: false })
          .limit(200),
      ])
    : [null, null, null, null, null];

  const readiness =
    summaryRes && !summaryRes.error ? parseOpeningReadiness(summaryRes.data) : null;

  const queryFailed = Boolean(
    sandbox &&
      (summaryRes?.error ||
        readiness === null ||
        commitmentsRes?.error ||
        assetsRes?.error ||
        debtsRes?.error ||
        archivesRes?.error ||
        commitmentsRes?.count !== commitmentsRes?.data?.length ||
        assetsRes?.count !== assetsRes?.data?.length ||
        debtsRes?.count !== debtsRes?.data?.length ||
        archivesRes?.count !== archivesRes?.data?.length),
  );

  const commitments = (commitmentsRes?.data ?? []) as OpeningCommitmentRow[];
  const assets = (assetsRes?.data ?? []) as OpeningAssetRow[];
  const debts = (debtsRes?.data ?? []) as OpeningDebtRow[];
  const archives = (archivesRes?.data ?? []) as LegacyArchiveRow[];

  return (
    <main className="zaimu-module">
      <ModuleHeader
        title="Data Pembukaan & Arkib Legasi"
        back="/dashboard/more"
        backLabel="Kembali ke Lagi"
        subtitle="Sasaran Permulaan Bersih · 1 Januari 2027"
      />

      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        <p className="font-bold">
          DASAR FRESH START 1 JAN 2027 &amp; SEKATAN DATA SEBENAR (BR-037, BR-038, BR-062, D-004, D-006)
        </p>
        <p className="mt-1">
          Sasaran permulaan bersih ialah <b>1 Januari 2027</b> (sasaran operasi, bukan jaminan
          tarikh pelancaran). Hanya komitmen aktif yang disahkan, aset, baki pembukaan hutang, dan
          ansuran masa hadapan dimigrasikan; rekod kewangan sejarah disimpan dalam Arkib Legasi
          baca-sahaja.
        </p>
        <p className="mt-2 font-semibold text-red-800">
          Import data kewangan sebenar DISEKAT SEPENUHNYA sehingga ujian sandaran &amp; pemulihan
          (backup/recovery verification), Final UAT bersepadu, dan kelulusan rasmi pemilik produk
          dilengkapkan (BR-062). Gunakan rekod ujian sandbox sahaja.
        </p>
      </section>

      {params.status && STATUS_MESSAGES[params.status] && (
        <p role="status" className="zaimu-card p-3 text-sm font-medium">
          {STATUS_MESSAGES[params.status]}
        </p>
      )}

      {!sandbox ? (
        <SandboxEmpty />
      ) : queryFailed || !readiness ? (
        <p role="alert">
          Ringkasan kesediaan pembukaan atau rekod sandbox tidak dapat disahkan. Fail-closed: tiada
          status kesediaan dipaparkan.
        </p>
      ) : (
        <>
          <section className="zaimu-card space-y-4">
            <div className="zaimu-row">
              <div>
                <h2>Ringkasan Kesediaan Pembukaan / Opening Readiness</h2>
                <p className="mt-1 text-xs text-slate-600">
                  Target fresh start: <b>{readiness.target_fresh_start}</b> · Semak semua bendera
                  belum lengkap (BR-039) sebelum semakan akhir.
                </p>
              </div>
              <StatusLabel kind={readiness.ready_for_opening_review ? "paid" : "partial"}>
                {readiness.ready_for_opening_review
                  ? "Sedia untuk semakan pembukaan"
                  : "Perlu tindakan sebelum semakan"}
              </StatusLabel>
            </div>

            <div className="zaimu-grid" data-columns="3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs text-slate-600">Komitmen aktif / Active commitments</p>
                <p className="mt-1 text-xl font-bold">{readiness.counts.active_commitments}</p>
                <p className="text-xs text-slate-600">
                  Belum lengkap: {readiness.counts.incomplete_commitments}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs text-slate-600">Aset / Assets</p>
                <p className="mt-1 text-xl font-bold">{readiness.counts.assets}</p>
                <p className="text-xs text-slate-600">
                  Belum lengkap: {readiness.counts.incomplete_assets}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs text-slate-600">Baki pembukaan hutang / Opening debts</p>
                <p className="mt-1 text-xl font-bold">{readiness.counts.opening_debts}</p>
                <p className="text-xs text-slate-600">
                  Belum lengkap: {readiness.counts.incomplete_debts}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs text-slate-600">Jumlah bendera incomplete (BR-039)</p>
                <p className="mt-1 text-xl font-bold">{readiness.counts.total_incomplete}</p>
                <p className="text-xs text-slate-600">Mesti 0 untuk semakan pembukaan</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs text-slate-600">Arkib legasi berdaftar (BR-043)</p>
                <p className="mt-1 text-xl font-bold">{readiness.counts.legacy_archives}</p>
                <p className="text-xs text-slate-600">Append-only · Tiada padam kekal</p>
              </div>
            </div>
          </section>

          <section className="zaimu-card space-y-4">
            <div>
              <h2>1. Komitmen Aktif / Active Commitments (BR-038, BR-039)</h2>
              <p className="mt-1 text-xs text-slate-600">
                Kedua-dua ahli aktif boleh menandakan atau membersihkan status belum lengkap.
              </p>
            </div>
            {commitments.length === 0 ? (
              <EmptyState>Tiada komitmen aktif dalam sandbox.</EmptyState>
            ) : (
              <div className="space-y-3">
                {commitments.map((c) => (
                  <article key={c.id} className="rounded-xl border border-slate-200 p-4">
                    <div className="zaimu-row">
                      <div>
                        <h3 className="font-semibold">{c.name}</h3>
                        <p className="text-xs text-slate-600">
                          {c.frequency} · {c.amount_mode} · Mula {c.starts_on}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="zaimu-money font-semibold">
                          {formatMoney(c.expected_amount_sen)}
                        </p>
                        <div className="mt-1">
                          <StatusLabel kind={c.incomplete_migration ? "partial" : "paid"}>
                            {c.incomplete_migration ? "Incomplete" : "Verified"}
                          </StatusLabel>
                        </div>
                      </div>
                    </div>
                    <CompletenessToggleForm
                      entityType="commitment"
                      entityId={c.id}
                      incomplete={c.incomplete_migration}
                      note={c.incomplete_note}
                    />
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="zaimu-card space-y-4">
            <div>
              <h2>2. Aset / Assets (BR-038, BR-039)</h2>
              <p className="mt-1 text-xs text-slate-600">
                Sahkan aset sedia ada yang perlu dibawa ke permulaan bersih.
              </p>
            </div>
            {assets.length === 0 ? (
              <EmptyState>Tiada aset berdaftar dalam sandbox.</EmptyState>
            ) : (
              <div className="space-y-3">
                {assets.map((a) => (
                  <article key={a.id} className="rounded-xl border border-slate-200 p-4">
                    <div className="zaimu-row">
                      <div>
                        <h3 className="font-semibold">{a.name}</h3>
                        <p className="text-xs text-slate-600">
                          {a.asset_type} · Odometer: {a.odometer_km ?? "—"} km
                        </p>
                      </div>
                      <StatusLabel kind={a.incomplete_migration ? "partial" : "paid"}>
                        {a.incomplete_migration ? "Incomplete" : "Verified"}
                      </StatusLabel>
                    </div>
                    <CompletenessToggleForm
                      entityType="asset"
                      entityId={a.id}
                      incomplete={a.incomplete_migration}
                      note={a.incomplete_note}
                    />
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="zaimu-card space-y-4">
            <div>
              <h2>3. Baki Pembukaan Hutang / Opening Debts (BR-038, BR-039)</h2>
              <p className="mt-1 text-xs text-slate-600">
                Sahkan baki prinsipal pembukaan sebelum semakan akhir; tiada aliran tunai dicipta.
              </p>
            </div>
            {debts.length === 0 ? (
              <EmptyState>Tiada akaun baki pembukaan hutang dalam sandbox.</EmptyState>
            ) : (
              <div className="space-y-3">
                {debts.map((d) => (
                  <article key={d.id} className="rounded-xl border border-slate-200 p-4">
                    <div className="zaimu-row">
                      <div>
                        <h3 className="font-semibold">{d.name}</h3>
                        <p className="text-xs text-slate-600">
                          {d.direction === "payable" ? "Payable" : "Receivable"} · Opening{" "}
                          {d.opening_on}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="zaimu-money font-semibold">
                          {formatMoney(d.opening_principal_sen)}
                        </p>
                        <div className="mt-1">
                          <StatusLabel kind={d.incomplete_migration ? "partial" : "paid"}>
                            {d.incomplete_migration ? "Incomplete" : "Verified"}
                          </StatusLabel>
                        </div>
                      </div>
                    </div>
                    <CompletenessToggleForm
                      entityType="debt"
                      entityId={d.id}
                      incomplete={d.incomplete_migration}
                      note={d.incomplete_note}
                    />
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="zaimu-card space-y-4">
            <div className="zaimu-row">
              <div>
                <h2>4. Arkib Kewangan Legasi / Legacy Financial Archive (BR-043)</h2>
                <p className="mt-1 text-xs text-slate-600">
                  Daftar metadata arkib kewangan pra-1 Jan 2027. Rekod adalah append-only dan tidak
                  boleh dipadam secara kekal (D-014).
                </p>
              </div>
              <StatusLabel kind="paid">Append-only</StatusLabel>
            </div>

            {member.role === "admin" ? (
              <details className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <summary className="font-semibold text-blue-700">
                  + Daftar arkib legasi baharu (Admin sahaja)
                </summary>
                <form action={registerLegacyArchive} className="mt-3 space-y-3">
                  <label className="block text-sm">
                    Label arkib (1–140 aksara)
                    <input
                      name="label"
                      required
                      maxLength={140}
                      placeholder="Contoh: Arkib Kewangan Isi Rumah 2022–2026"
                      className={INPUT_CLASS}
                    />
                  </label>
                  <div className="zaimu-grid">
                    <label className="block text-sm">
                      Tempoh diliputi / Period covered (1–80 aksara)
                      <input
                        name="period_covered"
                        required
                        maxLength={80}
                        placeholder="Contoh: 2022-01 hingga 2026-12"
                        className={INPUT_CLASS}
                      />
                    </label>
                    <div className="space-y-1 text-sm">
                      <span>Format sumber / Source format</span>
                      <ModernSelect
                        name="source_format"
                        defaultValue={LEGACY_ARCHIVE_FORMATS[0]}
                        ariaLabel="Format sumber arkib"
                        options={LEGACY_ARCHIVE_FORMATS.map((fmt) => ({
                          value: fmt,
                          label: fmt.toUpperCase(),
                        }))}
                      />
                    </div>
                  </div>
                  <label className="block text-sm">
                    Checksum SHA-256 (64 aksara hex huruf kecil)
                    <input
                      name="checksum_sha256"
                      required
                      minLength={64}
                      maxLength={64}
                      pattern="[0-9a-f]{64}"
                      placeholder="64 aksara 0-9 dan a-f sahaja"
                      className={`${INPUT_CLASS} font-mono text-sm`}
                    />
                  </label>
                  <div className="zaimu-grid">
                    <label className="block text-sm">
                      Bilangan rekod (pilihan)
                      <input
                        name="record_count"
                        type="number"
                        min={0}
                        max={2147483647}
                        step={1}
                        className={INPUT_CLASS}
                      />
                    </label>
                    <label className="block text-sm">
                      Lokasi storan arkib (1–200 aksara)
                      <input
                        name="storage_location"
                        required
                        maxLength={200}
                        placeholder="Contoh: Google Drive Sandaran Khas / Legacy / 2022-2026.zip.enc"
                        className={INPUT_CLASS}
                      />
                    </label>
                  </div>
                  <label className="block text-sm">
                    Nota tambahan (pilihan, maks 300 aksara)
                    <textarea name="notes" rows={2} maxLength={300} className={INPUT_CLASS} />
                  </label>
                  <button type="submit" className="zaimu-action">
                    Daftar arkib legasi
                  </button>
                </form>
              </details>
            ) : (
              <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                Mod baca-sahaja: Hanya Admin isi rumah boleh mendaftarkan arkib legasi baharu
                (BR-031).
              </p>
            )}

            {archives.length === 0 ? (
              <EmptyState>Belum ada arkib legasi didaftarkan dalam sandbox.</EmptyState>
            ) : (
              <div className="zaimu-table-scroll">
                <table>
                  <thead>
                    <tr className="text-xs text-slate-600">
                      <th>Label &amp; Tempoh</th>
                      <th>Format</th>
                      <th>SHA-256</th>
                      <th>Rekod</th>
                      <th>Lokasi &amp; Tarikh</th>
                    </tr>
                  </thead>
                  <tbody className="text-sm">
                    {archives.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <p className="font-semibold">{item.label}</p>
                          <p className="text-xs text-slate-600">{item.period_covered}</p>
                          {item.notes && <p className="mt-1 text-xs text-slate-700">{item.notes}</p>}
                        </td>
                        <td className="uppercase">{item.source_format}</td>
                        <td className="font-mono text-xs break-all">{item.checksum_sha256}</td>
                        <td>{item.record_count ?? "—"}</td>
                        <td>
                          <p className="text-xs">{item.storage_location}</p>
                          <p className="text-xs text-slate-500">
                            {formatArchivedAt(item.archived_at)}
                          </p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
