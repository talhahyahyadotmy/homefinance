"use client";
import { useRef, useState } from "react";
import { encryptSnapshot } from "../../../lib/backup-crypto";
import {
  decryptBackupEnvelope,
  verifyBackupSnapshotIntegrity,
  type BackupSnapshotIntegrityResult,
} from "../../../lib/backup-retention.mjs";

type VerificationSummary = BackupSnapshotIntegrityResult & {
  createdAt: string | null;
};

export default function BackupClient() {
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [verification, setVerification] = useState<VerificationSummary | null>(null);
  const file = useRef<HTMLInputElement>(null);

  async function run(mode: "export" | "verify") {
    if (busy) return;
    setBusy(true);
    setStatus("");
    setVerification(null);
    try {
      if (pass.length < 16 || pass.length > 256) {
        throw new Error("Passphrase length");
      }
      if (mode === "export") {
        const r = await fetch("/dashboard/backup/snapshot?version=2", {
          cache: "no-store",
          credentials: "same-origin",
          redirect: "error",
        });
        if (!r.ok) throw new Error("Snapshot unavailable");
        const snapshotText = await r.text();
        const encrypted = await encryptSnapshot(snapshotText, pass);
        const url = URL.createObjectURL(
          new Blob([encrypted], { type: "application/json" })
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = `zaimu-uat-v2-${new Date().toISOString().slice(0, 10)}.zaimu-backup.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setStatus(
          "Encrypted v2 .zaimu-backup.json disediakan untuk dimuat turun (AES-256-GCM, PBKDF2 600k). Simpan passphrase secara berasingan."
        );
      } else {
        const f = file.current?.files?.[0];
        if (!f || f.size > 21000000) throw new Error("Invalid file");
        const snapshot = await decryptBackupEnvelope(await f.text(), pass);
        const integrity = verifyBackupSnapshotIntegrity(snapshot);
        const createdAt =
          typeof snapshot.created_at === "string" ? snapshot.created_at : null;
        setVerification({ ...integrity, createdAt });
        setStatus(
          integrity.ok
            ? "Read-only restore dry-run LULUS: dekripsi, semakan jadual, household_id, dan integriti rujukan (FK) berjaya. Tiada rekod database diubah."
            : "Read-only restore dry-run GAGAL: fail berjaya didekripsi tetapi semakan integriti menemui ralat. Tiada rekod database diubah."
        );
      }
    } catch {
      setStatus(
        "Operasi gagal. Semak passphrase (16–256 aksara), format fail, akses Admin dan sambungan."
      );
    } finally {
      setBusy(false);
      setPass("");
    }
  }

  const tableEntries = verification ? Object.entries(verification.tableCounts) : [];

  return (
    <section className="zaimu-card p-5 space-y-5">
      <div className="space-y-2">
        <label className="block text-sm font-semibold">
          Passphrase backup (16–256 aksara)
          <input
            type="password"
            autoComplete="new-password"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            maxLength={256}
            className="mt-1 block w-full rounded-xl border p-3"
          />
        </label>
        <p className="text-xs text-slate-600">
          Passphrase hanya digunakan secara lokal pada pelayar ini (PBKDF2-SHA256 600,000 lelaran +
          AES-256-GCM) dan tidak pernah dihantar ke server.
        </p>
        <button
          type="button"
          disabled={busy || pass.length < 16}
          onClick={() => run("export")}
          className="zaimu-action disabled:opacity-50"
        >
          Download encrypted v2 backup (.zaimu-backup.json)
        </button>
      </div>

      <hr className="border-slate-200" />

      <div className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold">
            Verify encrypted backup file (read-only restore dry-run)
          </h2>
          <p className="text-xs text-slate-600">
            Dekripsi secara lokal dalam pelayar dan semak struktur v1/v2, jumlah baris, konsistensi{" "}
            <code>household_id</code>, serta integriti rujukan (FK) tanpa mengubah database.
          </p>
        </div>
        <label className="block text-sm">
          Pilih fail encrypted (.zaimu-backup.json / .json)
          <input
            ref={file}
            type="file"
            accept=".zaimu-backup.json,.json,application/json"
            className="mt-2 block w-full text-xs"
          />
        </label>
        <button
          type="button"
          disabled={busy || pass.length < 16}
          onClick={() => run("verify")}
          className="zaimu-secondary disabled:opacity-50"
        >
          Verify encrypted backup (dry-run)
        </button>
      </div>

      <p role="status" className="text-sm font-medium">
        {busy ? "Processing locally…" : status}
      </p>

      {verification ? (
        <div className="space-y-3 rounded-xl border border-slate-200 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={
                verification.ok
                  ? "font-semibold text-emerald-700"
                  : "font-semibold text-rose-700"
              }
            >
              Integrity &amp; FK check: {verification.ok ? "PASS" : "FAIL"} (read-only)
            </span>
            <span className="text-slate-600">
              Format: {verification.format ?? "unknown"} · Total rows: {verification.totalRows}
            </span>
          </div>
          {verification.createdAt ? (
            <p className="text-slate-600">Snapshot created_at: {verification.createdAt}</p>
          ) : null}
          {verification.errors.length > 0 ? (
            <ul className="list-disc pl-4 space-y-1 text-rose-700">
              {verification.errors.map((err, idx) => (
                <li key={`${idx}-${err}`}>{err}</li>
              ))}
            </ul>
          ) : null}
          {tableEntries.length > 0 ? (
            <div className="space-y-1 pt-1">
              {tableEntries.map(([table, count]) => (
                <div key={table} className="zaimu-row text-xs">
                  <span>{table}</span>
                  <b>{count}</b>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
