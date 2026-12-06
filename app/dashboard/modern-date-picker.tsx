"use client";

import { useEffect, useMemo, useRef, useState } from "react";

const WEEKDAYS = ["Isn", "Sel", "Rab", "Kha", "Jum", "Sab", "Aha"];
const MONTHS_MY = [
  "Januari", "Februari", "Mac", "April", "Mei", "Jun",
  "Julai", "Ogos", "September", "Oktober", "November", "Disember",
];
const SHORT_MONTHS = ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogo", "Sep", "Okt", "Nov", "Dis"];

function todayMytIso(): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function formatDisplayDate(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${SHORT_MONTHS[(m || 1) - 1] ?? m} ${y}`;
}

function buildGrid(year: number, monthIndex: number) {
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const total = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const cells: Array<{ iso: string | null; day: number | null }> = [];
  for (let i = 0; i < offset; i += 1) cells.push({ iso: null, day: null });
  for (let d = 1; d <= total; d += 1) {
    const mm = String(monthIndex + 1).padStart(2, "0");
    const dd = String(d).padStart(2, "0");
    cells.push({ iso: `${year}-${mm}-${dd}`, day: d });
  }
  while (cells.length % 7 !== 0) cells.push({ iso: null, day: null });
  return cells;
}

export function ModernDatePicker({
  name,
  defaultValue = "",
  min,
  max,
  required = false,
  placeholder = "Pilih tarikh",
  ariaLabel,
  className = "",
  onValueChange,
}: {
  name: string;
  defaultValue?: string;
  min?: string;
  max?: string;
  required?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  onValueChange?: (iso: string) => void;
}) {
  const today = useMemo(() => todayMytIso(), []);
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);

  const initialRef = defaultValue || today;
  const [initY, initM] = initialRef.split("-").map(Number);
  const [viewYear, setViewYear] = useState(initY || 2026);
  const [viewMonth, setViewMonth] = useState((initM || 12) - 1);

  const rootRef = useRef<HTMLDivElement>(null);
  const hiddenRef = useRef<HTMLInputElement>(null);

  function computeAlignRight(): boolean {
    const el = rootRef.current;
    if (!el || typeof window === "undefined") return false;
    const rect = el.getBoundingClientRect();
    const popoverWidth = 296;
    let rightBound = window.innerWidth - 12;
    let parent: HTMLElement | null = el.parentElement;
    while (parent && parent !== document.body) {
      const style = window.getComputedStyle(parent);
      if (/(auto|scroll|hidden|clip)/.test(`${style.overflowX} ${style.overflowY}`)) {
        rightBound = Math.min(rightBound, parent.getBoundingClientRect().right - 8);
      }
      parent = parent.parentElement;
    }
    return rect.left + popoverWidth > rightBound && rect.right - popoverWidth >= 8;
  }

  useEffect(() => {
    setValue(defaultValue);
    if (/^\d{4}-\d{2}-\d{2}$/.test(defaultValue)) {
      const [y, m] = defaultValue.split("-").map(Number);
      setViewYear(y);
      setViewMonth(m - 1);
    }
  }, [defaultValue]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const cells = useMemo(() => buildGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  function isDisabled(iso: string): boolean {
    if (min && iso < min) return true;
    if (max && iso > max) return true;
    return false;
  }

  function selectIso(iso: string) {
    setValue(iso);
    onValueChange?.(iso);
    setOpen(false);
    if (hiddenRef.current) {
      hiddenRef.current.removeAttribute("data-invalid");
      hiddenRef.current.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }

  function shiftMonth(delta: number) {
    const next = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(next.getUTCFullYear());
    setViewMonth(next.getUTCMonth());
  }

  return (
    <div ref={rootRef} className={`relative w-full ${className}`}>
      {/* Visually hidden native input participates in form submit + FormValidationGuard */}
      <input
        ref={hiddenRef}
        type="text"
        name={name}
        value={value}
        required={required}
        readOnly
        tabIndex={-1}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
      />

      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel ?? placeholder}
        onClick={() => {
          setOpen((prev) => {
            const next = !prev;
            if (next) setAlignRight(computeAlignRight());
            return next;
          });
        }}
        className="zaimu-select-trigger"
      >
        <span className={`truncate text-left ${value ? "font-medium text-slate-900" : "text-slate-400"}`}>
          {value ? formatDisplayDate(value) : placeholder}
        </span>
        <svg
          viewBox="0 0 24 24"
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`shrink-0 transition ${open ? "text-blue-600" : "text-slate-400"}`}
        >
          <rect x="3" y="4" width="18" height="18" rx="3" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Pilih tarikh"
          style={alignRight ? { right: 0, left: "auto" } : undefined}
          className="zaimu-date-popover"
        >
          {/* Header: Month + Year quick controls */}
          <div className="flex items-center justify-between gap-1.5 pb-2.5 border-b border-slate-100">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Bulan sebelumnya"
              className="zaimu-date-nav"
            >
              ‹
            </button>

            <div className="flex items-center gap-1">
              <span className="text-xs font-bold text-slate-900">{MONTHS_MY[viewMonth]}</span>
              <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-1 py-0.5 text-[11px] font-bold text-slate-700">
                <button
                  type="button"
                  onClick={() => setViewYear((y) => y - 1)}
                  aria-label="Tahun sebelumnya"
                  className="px-1 text-slate-400 hover:text-slate-800"
                >
                  −
                </button>
                <span className="px-1">{viewYear}</span>
                <button
                  type="button"
                  onClick={() => setViewYear((y) => y + 1)}
                  aria-label="Tahun seterusnya"
                  className="px-1 text-slate-400 hover:text-slate-800"
                >
                  +
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Bulan seterusnya"
              className="zaimu-date-nav"
            >
              ›
            </button>
          </div>

          {/* Weekday labels */}
          <div className="mt-2 grid grid-cols-7 gap-0.5 text-center text-[10px] font-bold uppercase tracking-wider text-slate-400">
            {WEEKDAYS.map((w) => (
              <span key={w} className="py-1">{w}</span>
            ))}
          </div>

          {/* Days grid */}
          <div className="mt-0.5 grid grid-cols-7 gap-0.5">
            {cells.map((cell, idx) => {
              if (!cell.iso || cell.day === null) {
                return <span key={`e-${idx}`} className="h-8 w-8" />;
              }
              const disabled = isDisabled(cell.iso);
              const selected = cell.iso === value;
              const isToday = cell.iso === today;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={disabled}
                  onClick={() => selectIso(cell.iso!)}
                  className={`zaimu-date-day ${
                    selected
                      ? "zaimu-date-day-selected"
                      : isToday
                        ? "zaimu-date-day-today"
                        : ""
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {/* Footer quick actions */}
          <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px]">
            {!required && value ? (
              <button
                type="button"
                onClick={() => selectIso("")}
                className="rounded-lg px-2 py-1 font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              >
                Kosongkan
              </button>
            ) : (
              <span className="text-[10px] text-slate-400">{value || "YYYY-MM-DD"}</span>
            )}
            <button
              type="button"
              disabled={isDisabled(today)}
              onClick={() => {
                const [ty, tm] = today.split("-").map(Number);
                setViewYear(ty);
                setViewMonth(tm - 1);
                selectIso(today);
              }}
              className="rounded-lg bg-blue-50 px-2.5 py-1 font-semibold text-blue-700 transition hover:bg-blue-100 disabled:opacity-40"
            >
              Hari ini
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
