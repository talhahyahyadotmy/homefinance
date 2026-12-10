"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import type { ActionState } from "../../../lib/action-state";
import { emitActionToast } from "../action-toast";
import {
  addCategoryManageState,
  deleteCategoryState,
  renameCategoryState,
} from "./actions";

export type ManagedCategory = {
  id: string;
  name: string;
  usageCount: number;
};

function CategoryRow({ item }: { item: ManagedCategory }) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [draftName, setDraftName] = useState(item.name);

  const [renameState, renameAction, isRenaming] = useActionState<ActionState | null, FormData>(
    renameCategoryState,
    null,
  );
  const [delState, delAction, isDeleting] = useActionState<ActionState | null, FormData>(
    deleteCategoryState,
    null,
  );
  const lastRenameRef = useRef<ActionState | null>(null);
  const lastDelRef = useRef<ActionState | null>(null);

  useEffect(() => {
    if (!renameState || renameState === lastRenameRef.current) return;
    lastRenameRef.current = renameState;
    emitActionToast(
      renameState.ok ? "success" : "error",
      renameState.ok ? "Kategori dikemaskini" : "Semak nama kategori",
      renameState.message,
    );
    if (renameState.ok) setEditing(false);
  }, [renameState]);

  useEffect(() => {
    if (!delState || delState === lastDelRef.current) return;
    lastDelRef.current = delState;
    emitActionToast(
      delState.ok ? "success" : "error",
      delState.ok ? "Kategori dipadam" : "Gagal memadam",
      delState.message,
    );
    if (delState.ok) setConfirmDelete(false);
  }, [delState]);

  return (
    <div className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 transition hover:border-slate-300">
      {editing ? (
        <form action={renameAction} className="flex flex-wrap items-center gap-2 text-xs">
          <input type="hidden" name="category_id" value={item.id} />
          <input
            name="name"
            required
            maxLength={60}
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            aria-label={`Nama baharu bagi ${item.name}`}
            className="min-w-[160px] flex-1 rounded-xl border border-blue-300 bg-white px-3 py-1.5 text-xs text-slate-900"
          />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setDraftName(item.name);
                setEditing(false);
              }}
              disabled={isRenaming}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isRenaming}
              className="rounded-lg bg-[#1e3a5f] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {isRenaming ? "Menyimpan..." : "Simpan"}
            </button>
          </div>
        </form>
      ) : confirmDelete ? (
        <form
          action={delAction}
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-rose-50/70 px-2.5 py-2 text-xs"
        >
          <input type="hidden" name="category_id" value={item.id} />
          <span className="text-[11px] font-medium text-rose-800">
            Padam <strong>{item.name}</strong>?{" "}
            {item.usageCount > 0
              ? `(${item.usageCount} rekod lama kekal selamat, cuma disembunyikan daripada pilihan baharu.)`
              : "(Akan dikeluarkan daripada senarai pilihan.)"}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              disabled={isDeleting}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isDeleting}
              className="rounded-lg bg-rose-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {isDeleting ? "Memadam..." : "Sah Padam"}
            </button>
          </div>
        </form>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-slate-900 sm:text-sm">{item.name}</p>
            <p className="text-[11px] text-slate-500">
              {item.usageCount > 0 ? `${item.usageCount} transaksi direkod` : "Belum digunakan"}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setDraftName(item.name);
                setEditing(true);
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/60"
            >
              Sunting
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-50"
            >
              Padam
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function CategoriesWorkspace({ categories }: { categories: ManagedCategory[] }) {
  const [newName, setNewName] = useState("");
  const [query, setQuery] = useState("");
  const [addState, addAction, isAdding] = useActionState<ActionState | null, FormData>(
    addCategoryManageState,
    null,
  );
  const lastAddRef = useRef<ActionState | null>(null);

  useEffect(() => {
    if (!addState || addState === lastAddRef.current) return;
    lastAddRef.current = addState;
    emitActionToast(
      addState.ok ? "success" : "error",
      addState.ok ? "Kategori ditambah" : "Semak nama kategori",
      addState.message,
    );
    if (addState.ok) setNewName("");
  }, [addState]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => c.name.toLowerCase().includes(q));
  }, [categories, query]);

  return (
    <div className="space-y-4">
      {/* Add Category Card */}
      <section className="zaimu-card p-4 sm:p-5">
        <h2 className="text-sm font-bold text-slate-900">Tambah Kategori Baharu</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Kategori baharu akan terus tersedia di halaman Perbelanjaan untuk kedua-dua ahli keluarga.
        </p>
        <form action={addAction} className="mt-3 flex items-center gap-2 text-xs">
          <input
            name="name"
            required
            maxLength={60}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="cth: Alat Elektrik, Modal Bisnes..."
            aria-label="Nama kategori baharu"
            className="h-10 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
          />
          <button
            type="submit"
            disabled={isAdding}
            title="Tambah kategori baharu"
            aria-label="Tambah kategori baharu"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1e3a5f] text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-50"
          >
            <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M10 4v12M4 10h12" />
            </svg>
          </button>
        </form>
      </section>

      {/* Managed List */}
      <section className="zaimu-card space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Senarai Kategori Aktif ({categories.length})
            </h2>
            <p className="text-[11px] text-slate-500">
              Sunting nama kategori atau padam kategori bertindih. Rekod transaksi lama kekal selamat.
            </p>
          </div>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari kategori..."
            aria-label="Cari kategori"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 sm:w-52"
          />
        </div>

        {filtered.length === 0 ? (
          <p className="rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500">
            Tiada kategori sepadan dengan carian anda.
          </p>
        ) : (
          <div className="max-h-[520px] space-y-2 overflow-y-auto pr-1">
            {filtered.map((item) => (
              <CategoryRow key={item.id} item={item} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
