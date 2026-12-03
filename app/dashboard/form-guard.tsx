"use client";

import { useEffect, useState } from "react";

function translateValidity(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): string {
  const v = el.validity;
  if (v.valueMissing) return "Sila isi ruangan ini.";
  if (v.typeMismatch) return "Sila masukkan format yang betul.";
  if (v.patternMismatch) return "Format nilai tidak sah. Semak contoh yang diberikan.";
  if (v.rangeUnderflow) return `Nilai mestilah sekurang-kurangnya ${el.getAttribute("min") ?? "0"}.`;
  if (v.rangeOverflow) return `Nilai melebihi had maksimum (${el.getAttribute("max") ?? ""}).`;
  if (v.tooLong) return "Teks terlalu panjang. Sila ringkaskan.";
  if (v.tooShort) return "Teks terlalu pendek.";
  if (v.stepMismatch) return "Masukkan amaun dengan maksimum 2 tempat perpuluhan.";
  return "Sila semak nilai yang dimasukkan.";
}

function clearFieldError(el: HTMLElement) {
  el.removeAttribute("data-invalid");
  const parent = el.closest("label") ?? el.parentElement;
  const existing = parent?.querySelector(":scope > .zaimu-field-error");
  if (existing) existing.remove();
}

function showFieldError(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, message: string) {
  el.setAttribute("data-invalid", "true");
  const parent = el.closest("label") ?? el.parentElement;
  if (!parent) return;
  let note = parent.querySelector<HTMLParagraphElement>(":scope > .zaimu-field-error");
  if (!note) {
    note = document.createElement("p");
    note.className = "zaimu-field-error";
    note.setAttribute("role", "alert");
    parent.appendChild(note);
  }
  note.textContent = message;
}

/**
 * Global modern form validation guard across all dashboard modules.
 * Replaces classic browser orange tooltips ("Please fill out this field.") with
 * sleek inline Bahasa Malaysia field messages + a modern floating toast alert.
 */
export function FormValidationGuard() {
  const [toast, setToast] = useState<{ id: number; title: string; message: string } | null>(null);

  useEffect(() => {
    let lastBatchTime = 0;

    function onInvalid(e: Event) {
      const target = e.target;
      if (
        !(target instanceof HTMLInputElement) &&
        !(target instanceof HTMLSelectElement) &&
        !(target instanceof HTMLTextAreaElement)
      ) {
        return;
      }

      // Cancel ugly native browser tooltip bubble
      e.preventDefault();

      const msg = translateValidity(target);
      showFieldError(target, msg);

      const now = Date.now();
      // Only focus/scroll & show toast for the first invalid input in a submit burst
      if (now - lastBatchTime > 120) {
        lastBatchTime = now;
        target.focus({ preventScroll: false });
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        setToast({
          id: now,
          title: "Maklumat belum lengkap",
          message: msg,
        });
      }
    }

    function onInput(e: Event) {
      const target = e.target;
      if (target instanceof HTMLElement && target.hasAttribute("data-invalid")) {
        clearFieldError(target);
      }
    }

    document.addEventListener("invalid", onInvalid, true);
    document.addEventListener("input", onInput, true);
    document.addEventListener("change", onInput, true);

    return () => {
      document.removeEventListener("invalid", onInvalid, true);
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("change", onInput, true);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="zaimu-toast"
    >
      <span className="zaimu-toast-icon" aria-hidden="true">
        <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="10" cy="10" r="8" />
          <path d="M10 6.5v4M10 13.5h.01" />
        </svg>
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-slate-900">{toast.title}</p>
        <p className="mt-0.5 text-xs text-slate-600">{toast.message}</p>
      </div>
      <button
        type="button"
        onClick={() => setToast(null)}
        aria-label="Tutup notifikasi"
        className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
      >
        <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M5 5l10 10M15 5L5 15" />
        </svg>
      </button>
    </div>
  );
}
