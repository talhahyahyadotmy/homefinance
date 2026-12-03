"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type LiveNotif = {
  id: string;
  actor_name: string;
  title: string;
  amount_sen: string;
  event_type: string;
  created_at: string;
};

function money(senStr: string): string {
  const n = Number(senStr);
  if (!Number.isSafeInteger(n)) return "";
  return new Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" }).format(n / 100);
}

/**
 * Keeps the topbar bell badge, inbox view, and in-app popup alert synced live
 * whenever Partner B records a payment on another device (pauses when tab is hidden).
 */
export function NotificationLiveWatcher({
  initialUnread,
  onUnreadChange,
}: {
  initialUnread: number;
  onUnreadChange: (count: number) => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [popup, setPopup] = useState<LiveNotif | null>(null);
  const lastSeenIdRef = useRef<string | null>(null);
  const lastUnreadRef = useRef<number>(initialUnread);
  const initializedRef = useRef(false);

  useEffect(() => {
    lastUnreadRef.current = initialUnread;
    onUnreadChange(initialUnread);
  }, [initialUnread, onUnreadChange]);

  useEffect(() => {
    let active = true;

    async function poll() {
      if (!active || document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/notifications/live", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as {
          unreadCount?: number;
          latest?: LiveNotif | null;
        };
        if (!active) return;

        const nextUnread = typeof data.unreadCount === "number" ? data.unreadCount : 0;
        const latest = data.latest ?? null;

        onUnreadChange(nextUnread);

        if (!initializedRef.current) {
          initializedRef.current = true;
          lastSeenIdRef.current = latest?.id ?? null;
          lastUnreadRef.current = nextUnread;
          return;
        }

        const isNewEvent =
          Boolean(latest?.id) &&
          latest!.id !== lastSeenIdRef.current &&
          nextUnread > 0;

        if (isNewEvent && latest) {
          lastSeenIdRef.current = latest.id;
          setPopup(latest);
          if (pathname === "/dashboard/notifications" || pathname === "/dashboard/uat" || pathname === "/dashboard") {
            router.refresh();
          }
        } else if (nextUnread !== lastUnreadRef.current) {
          if (pathname === "/dashboard/notifications") {
            router.refresh();
          }
        }

        lastUnreadRef.current = nextUnread;
      } catch {
        // Silent retry on next interval
      }
    }

    // Immediate sync on mount & window focus/visibility return
    poll();
    const timer = window.setInterval(poll, 10000);
    const onVisible = () => {
      if (document.visibilityState === "visible") poll();
    };
    window.addEventListener("focus", poll);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", poll);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [onUnreadChange, pathname, router]);

  useEffect(() => {
    if (!popup) return;
    const hideTimer = window.setTimeout(() => setPopup(null), 8000);
    return () => window.clearTimeout(hideTimer);
  }, [popup]);

  if (!popup) return null;

  return (
    <aside
      role="status"
      aria-live="polite"
      className="zaimu-toast"
      style={{ borderColor: "#bfdbfe" }}
    >
      <span
        className="zaimu-toast-icon"
        style={{ background: "#eff6ff", color: "#2563eb" }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4" />
        </svg>
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-slate-900">
          {popup.actor_name} baru merekod bayaran
        </p>
        <p className="mt-0.5 truncate text-xs text-slate-600">
          {popup.title} · <strong className="zaimu-money text-slate-900">{money(popup.amount_sen)}</strong>
        </p>
        <Link
          href="/dashboard/notifications"
          prefetch={false}
          onClick={() => setPopup(null)}
          className="mt-1.5 inline-block text-[11px] font-semibold text-blue-700 hover:underline"
        >
          Lihat inboks notifikasi ›
        </Link>
      </div>
      <button
        type="button"
        onClick={() => setPopup(null)}
        aria-label="Tutup makluman"
        className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
      >
        <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M5 5l10 10M15 5L5 15" />
        </svg>
      </button>
    </aside>
  );
}
