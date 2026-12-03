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
  onValueChange,
}: {
  name: string;
  options: readonly SelectOption[];
  defaultValue: string;
  ariaLabel?: string;
  ariaInvalid?: boolean;
  ariaDescribedby?: string;
  className?: string;
  onValueChange?: (val: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(defaultValue);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    setValue(defaultValue);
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

  const current = options.find((o) => o.value === value) ?? options[0];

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
        <ul
          id={listId}
          role="listbox"
          className="zaimu-select-menu"
        >
          {options.map((opt) => {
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
          })}
        </ul>
      )}
    </div>
  );
}
