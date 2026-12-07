"use client";

import { useEffect, useId, useRef, useState } from "react";

export type SelectOption = {
  value: string;
  label: string;
  hint?: string;
};

export function ModernSelect({
  name,
  options,
  defaultValue,
  ariaLabel,
  ariaInvalid,
  ariaDescribedby,
  className = "",
  searchable = false,
  searchPlaceholder = "Cari...",
  onValueChange,
}: {
  name: string;
  options: readonly SelectOption[];
  defaultValue: string;
  ariaLabel?: string;
  ariaInvalid?: boolean;
  ariaDescribedby?: string;
  className?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  onValueChange?: (val: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(defaultValue);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => {
    setValue(defaultValue);
  }, [defaultValue]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    if (searchable) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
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
  }, [open, searchable]);

  const current = options.find((o) => o.value === value) ?? options[0];
  const trimmedQuery = query.trim().toLowerCase();
  const visibleOptions =
    searchable && trimmedQuery
      ? options.filter(
          (o) =>
            o.label.toLowerCase().includes(trimmedQuery) ||
            (o.hint && o.hint.toLowerCase().includes(trimmedQuery)),
        )
      : options;

  return (
    <div ref={rootRef} className={`relative w-full ${className}`}>
      <input type="hidden" name={name} value={value} />
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedby}
        onClick={() => setOpen((prev) => !prev)}
        className="zaimu-select-trigger"
      >
        <span className="truncate text-left font-medium text-slate-800">
          {current?.label ?? value}
        </span>
        <svg
          viewBox="0 0 20 20"
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`shrink-0 text-slate-400 transition-transform duration-150 ${open ? "rotate-180 text-blue-600" : ""}`}
        >
          <path d="M5.5 7.5L10 12l4.5-4.5" />
        </svg>
      </button>

      {open && (
        <div className="zaimu-select-menu">
          {searchable && (
            <div className="sticky top-0 z-10 border-b border-slate-100 bg-white p-1.5">
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && visibleOptions.length > 0) {
                    e.preventDefault();
                    const first = visibleOptions[0];
                    setValue(first.value);
                    onValueChange?.(first.value);
                    setOpen(false);
                  }
                }}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-blue-500 focus:bg-white"
              />
            </div>
          )}
          <ul id={listId} role="listbox">
            {visibleOptions.length === 0 ? (
              <li className="px-3 py-2.5 text-center text-xs text-slate-400">
                Tiada padanan untuk &ldquo;{query.trim()}&rdquo;
              </li>
            ) : (
              visibleOptions.map((opt) => {
                const active = opt.value === value;
                return (
                  <li key={opt.value} role="option" aria-selected={active}>
                    <button
                      type="button"
                      onClick={() => {
                        setValue(opt.value);
                        onValueChange?.(opt.value);
                        setOpen(false);
                      }}
                      className={`zaimu-select-option ${active ? "zaimu-select-option-active" : ""}`}
                    >
                      <span className="min-w-0 flex-1 text-left">
                        <span className="block truncate">{opt.label}</span>
                        {opt.hint && (
                          <span className="block truncate text-[11px] font-normal text-slate-400">
                            {opt.hint}
                          </span>
                        )}
                      </span>
                      {active && (
                        <svg
                          viewBox="0 0 20 20"
                          width="15"
                          height="15"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                          className="shrink-0 text-blue-600"
                        >
                          <path d="M4.5 10.5l3.5 3.5 7.5-8" />
                        </svg>
                      )}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
