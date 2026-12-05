import { ModuleHeader } from "../module-ui";
import { ModernSelect } from "../custom-select";
import { uatContext } from "../../../lib/uat-context";
import {
  MONTHLY_RETENTION_COPIES,
  STORAGE_ALERT_PERCENT,
  evaluateStorageAlert,
} from "../../../lib/backup-retention.mjs";
import BackupClient from "./backup-client";
import { recordBackupRun } from "./actions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type BackupRunRow = {
  id: string;
  trigger_kind: "monthly" | "manual_pre_change" | "manual";
  status: "verified" | "failed";
  snapshot_format: string;
  artifact_sha256: string | null;
  envelope_bytes: number | null;
  storage_used_bytes: number | null;
  storage_quota_bytes: number | null;
  storage_alert_80: boolean;
  preserved_previous_backup: boolean;
  retention_target_months: number;
  notes: string | null;
  created_at: string;
};

function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isSafeInteger(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function triggerLabel(kind: BackupRunRow["trigger_kind"]): string {
  if (kind === "monthly") return "Bulanan";
  if (kind === "manual_pre_change") return "Manual (sebelum perubahan)";
  return "Manual";
}

export default async function Backup() {
  const { db, member, sandbox } = await uatContext();
  const isAdminWithSandbox = member.role==="admin" && Boolean(sandbox);

  let runs: BackupRunRow[] = [];
  let runsLoadError = false;
  if (isAdminWithSandbox && sandbox) {
    const { data, error } = await db
      .from("backup_runs")
      .select(
        "id,trigger_kind,status,snapshot_format,artifact_sha256,envelope_bytes,storage_used_bytes,storage_quota_bytes,storage_alert_80,preserved_previous_backup,retention_target_months,notes,created_at"
      )
      .eq("household_id", sandbox.id)
      .order("created_at", { ascending: false })
      .limit(20);
    if (error || !Array.isArray(data)) {
      runsLoadError = true;
    } else {
      runs = data as BackupRunRow[];
    }
  }

  const latestRun = runs[0] ?? null;
  let latestStoragePercent: number | null = null;
  let latestAlert80 = Boolean(latestRun?.storage_alert_80);
  if (
    latestRun &&
    typeof latestRun.storage_used_bytes === "number" &&
    typeof latestRun.storage_quota_bytes === "number" &&
    latestRun.storage_quota_bytes > 0
  ) {
    try {
      const evaluated = evaluateStorageAlert(
        latestRun.storage_used_bytes,
        latestRun.storage_quota_bytes
      );
      latestStoragePercent = evaluated.percent;
      latestAlert80 = latestAlert80 || evaluated.alert80;
    } catch {
      latestAlert80 = true;
    }
  }

  return (
    <main className="zaimu-module">
      <ModuleHeader title="Sandaran & Pemulihan" />

      <section className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        <p className="font-semibold">Simpan salinan data keluarga anda</p>
        <p>
          Muat turun salinan data kewangan yang disulitkan dengan kata laluan anda. Kata laluan, e-mel
          dan rahsia log masuk tidak dimasukkan. Fungsi pulihkan automatik ke pangkalan data belum
          tersedia; fail ini digunakan untuk simpanan dan semakan.
        </p>
        <ul className="grid list-disc gap-1 pl-4 text-xs sm:grid-cols-2">
          <li>Disyorkan simpan {MONTHLY_RETENTION_COPIES} salinan bulanan terkini</li>
          <li>Buat salinan sebelum perubahan besar (contohnya reset data)</li>
          <li>Salinan lama kekal jika satu larian gagal</li>
          <li>Amaran apabila storan mencapai {STORAGE_ALERT_PERCENT}%</li>
        </ul>
      </section>

      {isAdminWithSandbox && runsLoadError ? (
        <section
          role="alert"
          className="rounded-xl bg-rose-50 border border-rose-300 p-4 text-sm text-rose-950 space-y-1"
        >
          <p className="font-semibold">
            Sejarah sandaran tidak dapat dimuatkan — status storan tidak dapat disahkan
          </p>
          <p className="text-xs">
            Gagal memuatkan sejarah larian backup daripada database. Jangan anggap storan di bawah
            had {STORAGE_ALERT_PERCENT}%; muat semula halaman sebelum membuat perubahan besar.
          </p>
        </section>
      ) : isAdminWithSandbox && latestAlert80 ? (
        <section
          role="alert"
          className="rounded-xl bg-rose-50 border border-rose-300 p-4 text-sm text-rose-950 space-y-1"
        >
          <p className="font-semibold">
            Amaran Storan ({STORAGE_ALERT_PERCENT}%+): kuota sandaran hampir penuh
          </p>
          <p className="text-xs">
            Larian sandaran terkini melaporkan{" "}
            {latestStoragePercent !== null ? `${latestStoragePercent.toFixed(1)}%` : "≥ 80%"} penggunaan
            storan ({formatBytes(latestRun?.storage_used_bytes ?? null)} /{" "}
            {formatBytes(latestRun?.storage_quota_bytes ?? null)}). Semak kapasiti storan sebelum
            memadam sandaran lama.
          </p>
        </section>
      ) : null}

      {member.role==="admin" && sandbox ? (
        <>
          <BackupClient />

          <section className="zaimu-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Sejarah Sandaran (20 terkini)</h2>
              <span className="text-xs text-slate-600">
                {runsLoadError ? "Tiada data" : `${runs.length} rekod`}
              </span>
            </div>
            {runsLoadError ? (
              <p role="alert" className="text-xs text-rose-800">
                Sejarah larian backup tidak dapat dimuatkan. Sila muat semula.
              </p>
            ) : runs.length === 0 ? (
              <p className="text-xs text-slate-600">
                Belum ada sandaran direkodkan.
              </p>
            ) : (
              <div className="space-y-2">
                {runs.map((run) => {
                  let usageText = "—";
                  if (
                    typeof run.storage_used_bytes === "number" &&
                    typeof run.storage_quota_bytes === "number" &&
                    run.storage_quota_bytes > 0
                  ) {
                    try {
                      const st = evaluateStorageAlert(
                        run.storage_used_bytes,
                        run.storage_quota_bytes
                      );
                      usageText = `${st.percent.toFixed(1)}% (${formatBytes(run.storage_used_bytes)} / ${formatBytes(run.storage_quota_bytes)})`;
                    } catch {
                      usageText = "Kuota tidak sah";
                    }
                  }
                  return (
                    <div
                      key={run.id}
                      className="rounded-xl border border-slate-200 p-3 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">
                          {triggerLabel(run.trigger_kind)} ·{" "}
                          {run.status === "verified" ? "Catatan manual (Admin)" : "Gagal"}
                        </span>
                        <span className="text-slate-600">
                          {new Intl.DateTimeFormat("ms-MY", {
                            timeZone: "Asia/Kuala_Lumpur",
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          }).format(new Date(run.created_at))}{" "}
                          MYT
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-3 text-slate-700">
                        <span>Format: {run.snapshot_format}</span>
                        <span>Saiz: {formatBytes(run.envelope_bytes)}</span>
                        <span>Storan: {usageText}</span>
                        <span>
                          Sandaran lama dikekalkan: {run.preserved_previous_backup ? "Ya" : "Tidak"}
                        </span>
                        {run.storage_alert_80 ? (
                          <span className="font-semibold text-rose-700">Amaran 80%</span>
                        ) : null}
                      </div>
                      {run.notes ? <p className="text-slate-600">{run.notes}</p> : null}
                    </div>
                  );
                })}
              </div>
            )}

            <details className="border-t border-slate-100 pt-3">
              <summary className="text-xs font-semibold text-blue-700">
                + Catat larian sandaran manual (Admin)
              </summary>
              <form action={recordBackupRun} className="mt-3 max-w-xl space-y-2.5 text-xs">
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div className="space-y-1">
                    <span className="block font-medium text-slate-700">Jenis larian</span>
                    <ModernSelect
                      name="trigger_kind"
                      defaultValue="manual"
                      ariaLabel="Jenis larian sandaran"
                      options={[
                        { value: "manual", label: "Manual" },
                        { value: "manual_pre_change", label: "Manual (sebelum perubahan besar)" },
                        { value: "monthly", label: "Bulanan" },
                      ]}
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="block font-medium text-slate-700">Status catatan</span>
                    <ModernSelect
                      name="run_status"
                      defaultValue="verified"
                      ariaLabel="Status catatan sandaran"
                      options={[
                        { value: "verified", label: "Catatan manual — disimpan & disemak Admin" },
                        { value: "failed", label: "Gagal (sandaran lama dikekalkan)" },
                      ]}
                    />
                  </div>
                </div>
                <label className="block space-y-1">
                  Catatan (pilihan)
                  <input name="notes" maxLength={240} placeholder="Contoh: Sandaran sebelum semakan bulanan" className="w-full" />
                </label>
                <button type="submit" className="zaimu-action">
                  Simpan rekod sandaran
                </button>
              </form>
            </details>
          </section>
        </>
      ) : (
        <p className="zaimu-empty">Untuk Admin sahaja.</p>
      )}
    </main>
  );
}
