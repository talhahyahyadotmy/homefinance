"use client";

import { useEffect, useState } from "react";

export function HeaderActionDrawer({
  eyebrow,
  title,
  subtitle,
  actionLabel,
  drawerTitle,
  drawerHint,
  children,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  actionLabel: string;
  drawerTitle: string;
  drawerHint?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onClose = () => setOpen(false);
    window.addEventListener("zaimu:close-header-drawer", onClose);
    return () => window.removeEventListener("zaimu:close-header-drawer", onClose);
  }, []);

  return (
    <>
      <header className="flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-blue-700">
            {eyebrow}
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            {title}
          </h1>
          <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#1e3a5f] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-600"
        >
          <svg
            viewBox="0 0 20 20"
            width="15"
            height="15"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            {open ? <path d="M5 10h10" /> : <path d="M10 4v12M4 10h12" />}
          </svg>
          <span>{open ? "Tutup Borang" : actionLabel}</span>
        </button>
      </header>

      {open && (
        <section className="zaimu-card border-blue-200 bg-blue-50/30 p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-blue-100 pb-2.5">
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-bold text-slate-900">{drawerTitle}</h2>
              {drawerHint && <p className="text-xs text-slate-500">{drawerHint}</p>}
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="shrink-0 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              Tutup
            </button>
          </div>
          {children}
        </section>
      )}
    </>
  );
}
