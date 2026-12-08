"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { IslamicStarWatermark } from "./islamic-motifs";

export type KpiTone = "blue" | "emerald" | "indigo" | "violet" | "rose" | "amber";

export type KpiCarouselItem = {
  id: string;
  tag: string;
  value: string;
  sub: string;
  badge: string;
  href: string;
  hrefLabel: string;
  tone: KpiTone;
  iconPath: string;
  progressPct?: number | null;
  extraLine?: string | null;
  hero?: boolean;
  heroActionLabel?: string;
  heroProgressLabel?: string;
  heroProgressRight?: string;
};

const toneStyles: Record<
  KpiTone,
  {
    iconBg: string;
    badgeBg: string;
    tintBg: string;
    activeBorder: string;
    watermark: string;
    progressBar: string;
  }
> = {
  blue: {
    iconBg: "bg-blue-50 text-blue-700",
    badgeBg: "bg-blue-50 text-blue-700",
    tintBg: "from-blue-50/70 via-white to-white",
    activeBorder: "border-blue-400/80 shadow-md ring-1 ring-blue-500/15",
    watermark: "text-blue-500/20",
    progressBar: "bg-blue-600",
  },
  emerald: {
    iconBg: "bg-emerald-50 text-emerald-700",
    badgeBg: "bg-emerald-50 text-emerald-700",
    tintBg: "from-emerald-50/65 via-white to-white",
    activeBorder: "border-emerald-400/80 shadow-md ring-1 ring-emerald-500/15",
    watermark: "text-emerald-600/20",
    progressBar: "bg-emerald-600",
  },
  indigo: {
    iconBg: "bg-indigo-50 text-indigo-700",
    badgeBg: "bg-indigo-50 text-indigo-700",
    tintBg: "from-indigo-50/75 via-blue-50/35 to-white",
    activeBorder: "border-indigo-400/80 shadow-md ring-1 ring-indigo-500/15",
    watermark: "text-indigo-500/20",
    progressBar: "bg-indigo-600",
  },
  violet: {
    iconBg: "bg-violet-50 text-violet-700",
    badgeBg: "bg-violet-50 text-violet-700",
    tintBg: "from-violet-50/70 via-white to-white",
    activeBorder: "border-violet-400/80 shadow-md ring-1 ring-violet-500/15",
    watermark: "text-violet-500/20",
    progressBar: "bg-violet-600",
  },
  rose: {
    iconBg: "bg-rose-50 text-rose-700",
    badgeBg: "bg-rose-50 text-rose-700",
    tintBg: "from-rose-50/70 via-white to-white",
    activeBorder: "border-rose-400/80 shadow-md ring-1 ring-rose-500/15",
    watermark: "text-rose-500/20",
    progressBar: "bg-rose-600",
  },
  amber: {
    iconBg: "bg-amber-50 text-amber-700",
    badgeBg: "bg-amber-50 text-amber-800",
    tintBg: "from-amber-50/65 via-white to-white",
    activeBorder: "border-amber-400/80 shadow-md ring-1 ring-amber-500/15",
    watermark: "text-amber-500/20",
    progressBar: "bg-amber-600",
  },
};

export function KpiCarousel({
  items,
  variant = "desktop",
}: {
  items: KpiCarouselItem[];
  variant?: "desktop" | "mobile-hero";
}) {
  const [active, setActive] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Array<HTMLElement | null>>([]);
  const rafRef = useRef<number | null>(null);

  const count = items.length;
  const safeActive = count > 0 ? Math.min(active, count - 1) : 0;
  const isMobileHero = variant === "mobile-hero";

  function scrollToCard(idx: number) {
    if (count === 0) return;
    const next = (idx + count) % count;
    setActive(next);
    const el = cardRefs.current[next];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
  }

  function handleTrackScroll() {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      const track = trackRef.current;
      if (!track) return;
      const center = track.scrollLeft + track.clientWidth / 2;
      let bestIdx = safeActive;
      let bestDist = Infinity;
      cardRefs.current.forEach((el, idx) => {
        if (!el) return;
        const cardCenter = el.offsetLeft + el.offsetWidth / 2;
        const dist = Math.abs(cardCenter - center);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = idx;
        }
      });
      if (bestIdx !== active) setActive(bestIdx);
    });
  }

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  if (count === 0) return null;

  return (
    <section aria-label="Ringkasan kewangan utama" className={isMobileHero ? "space-y-2" : "space-y-2.5"}>
      {/* Desktop Header + Controls */}
      {!isMobileHero && (
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Ringkasan Kewangan
            </h2>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 tabular-nums">
              {safeActive + 1} / {count}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollToCard(safeActive - 1)}
              aria-label="Kad sebelumnya"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-sm font-bold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-700"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => scrollToCard(safeActive + 1)}
              aria-label="Kad seterusnya"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-sm font-bold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-700"
            >
              ›
            </button>
          </div>
        </div>
      )}

      {/* Horizontal Clean Focus Track (60fps GPU CSS transforms) */}
      <div
        ref={trackRef}
        onScroll={handleTrackScroll}
        className={`flex snap-x snap-mandatory items-stretch overflow-x-auto scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          isMobileHero ? "gap-2.5 px-0.5 py-1" : "gap-3.5 px-1 py-2"
        }`}
      >
        {items.map((item, idx) => {
          const isFocused = idx === safeActive;
          const t = toneStyles[item.tone];
          const widthCls = isMobileHero ? "w-[85%] max-w-[320px]" : "w-[275px] sm:w-[290px]";

          if (item.hero) {
            return (
              <article
                key={item.id}
                ref={(el) => {
                  cardRefs.current[idx] = el;
                }}
                onClick={() => scrollToCard(idx)}
                className={`relative flex ${widthCls} shrink-0 snap-center cursor-pointer flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#1e3a5f] via-[#204473] to-[#1d4ed8] p-4 text-white shadow-md transition-[transform,opacity] duration-300 ease-out will-change-transform ${
                  isFocused ? "scale-100 opacity-100" : "scale-[0.97] opacity-85"
                }`}
              >
                <IslamicStarWatermark className="pointer-events-none absolute -top-7 -right-7 h-32 w-32 text-blue-200/30" />

                <div className="relative z-10 flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-blue-200">
                      {item.tag}
                    </p>
                    <p className="zaimu-money mt-1 whitespace-nowrap text-2xl font-extrabold tracking-tight text-white">
                      {item.value}
                    </p>
                  </div>
                  <Link
                    href={item.href}
                    prefetch={false}
                    aria-label={item.hrefLabel}
                    onClick={(e) => e.stopPropagation()}
                    className="shrink-0 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-white/25"
                  >
                    {item.heroActionLabel ?? "Urus ›"}
                  </Link>
                </div>

                <div className="relative z-10 mt-3.5 space-y-1.5">
                  {typeof item.progressPct === "number" && (
                    <>
                      <div className="flex items-center justify-between text-[11px] text-blue-100">
                        <span>{item.heroProgressLabel ?? "Kemajuan bulan ini"}</span>
                        {item.heroProgressRight && (
                          <span className="zaimu-money font-bold text-white">
                            {item.heroProgressRight}
                          </span>
                        )}
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-sky-300 to-emerald-300 transition-all duration-500"
                          style={{ width: `${Math.min(100, Math.max(0, item.progressPct))}%` }}
                        />
                      </div>
                    </>
                  )}
                  <p className="truncate text-[11px] text-blue-100/90">{item.sub}</p>
                </div>
              </article>
            );
          }

          return (
            <article
              key={item.id}
              ref={(el) => {
                cardRefs.current[idx] = el;
              }}
              onClick={() => scrollToCard(idx)}
              className={`relative flex ${widthCls} shrink-0 snap-center cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border bg-gradient-to-br p-4 sm:p-5 transition-[transform,opacity,box-shadow,border-color] duration-300 ease-out will-change-transform ${t.tintBg} ${
                isFocused
                  ? `${t.activeBorder} ${isMobileHero ? "scale-100" : "scale-[1.02]"} opacity-100`
                  : "border-slate-200/80 opacity-80 scale-[0.97] hover:opacity-100 hover:border-slate-300"
              }`}
            >
              {/* Subtle Islamic Geometric Star Watermark */}
              <IslamicStarWatermark
                className={`pointer-events-none absolute -top-7 -right-7 h-28 w-28 transition-opacity duration-300 ${t.watermark} ${
                  isFocused ? "opacity-100" : "opacity-45"
                }`}
              />

              {/* Top Row: Icon + Badge + Direct Link */}
              <div className="relative z-10 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${t.iconBg}`}
                    aria-hidden="true"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width={17}
                      height={17}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.9}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d={item.iconPath} />
                    </svg>
                  </span>
                  <span
                    className={`truncate rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${t.badgeBg}`}
                  >
                    {item.badge}
                  </span>
                </div>

                <Link
                  href={item.href}
                  prefetch={false}
                  aria-label={item.hrefLabel}
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/80 hover:text-blue-700"
                >
                  <svg
                    viewBox="0 0 20 20"
                    width={15}
                    height={15}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M6 14L14 6M7 6h7v7" />
                  </svg>
                </Link>
              </div>

              {/* Main Metric */}
              <div className="relative z-10 mt-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {item.tag}
                </p>
                <p className="zaimu-money mt-1 whitespace-nowrap text-2xl font-extrabold tracking-tight text-slate-900">
                  {item.value}
                </p>

                {typeof item.progressPct === "number" && (
                  <div className="mt-2.5">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${t.progressBar}`}
                        style={{ width: `${Math.min(100, Math.max(0, item.progressPct))}%` }}
                      />
                    </div>
                  </div>
                )}

                <p className="mt-2 truncate text-xs text-slate-600">{item.sub}</p>
                {item.extraLine && (
                  <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">
                    {item.extraLine}
                  </p>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Interactive Progress Dots */}
      <div className="flex items-center justify-center gap-1.5 pt-0.5">
        {items.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            onClick={() => scrollToCard(idx)}
            aria-label={`Pergi ke ${item.tag}`}
            className={`h-1.5 rounded-full transition-all duration-300 ${
              idx === safeActive
                ? "w-6 bg-[#1e3a5f]"
                : "w-1.5 bg-slate-300 hover:bg-slate-400"
            }`}
          />
        ))}
      </div>
    </section>
  );
}
