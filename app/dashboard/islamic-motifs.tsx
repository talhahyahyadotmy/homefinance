/**
 * Original lightweight inline SVG Islamic geometric motifs (zero external image/CDN cost, RM0).
 * Inspired by 8-pointed Rub el Hizb monogram frames and soft gradient geometric lattice accents.
 */

export function IslamicMonogram({
  size = 40,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="zaimu-mono-bg" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#EFF6FF" />
          <stop offset="100%" stopColor="#DBEAFE" />
        </linearGradient>
        <linearGradient id="zaimu-mono-stroke" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1E3A8A" />
        </linearGradient>
      </defs>
      {/* 8-pointed Rub el Hizb outer geometric border (two rotated squares) */}
      <rect
        x="10.5"
        y="10.5"
        width="27"
        height="27"
        rx="4"
        fill="url(#zaimu-mono-bg)"
        stroke="url(#zaimu-mono-stroke)"
        strokeWidth="1.5"
      />
      <rect
        x="10.5"
        y="10.5"
        width="27"
        height="27"
        rx="4"
        transform="rotate(45 24 24)"
        fill="url(#zaimu-mono-bg)"
        fillOpacity="0.88"
        stroke="url(#zaimu-mono-stroke)"
        strokeWidth="1.5"
      />
      {/* Subtle inner octagonal accent */}
      <circle cx="24" cy="24" r="12.5" stroke="#2563EB" strokeOpacity="0.2" strokeWidth="1" />
      <text
        x="24"
        y="29.5"
        textAnchor="middle"
        fill="#1E3A8A"
        fontSize="17"
        fontWeight="800"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        z.
      </text>
    </svg>
  );
}

export function IslamicCornerOrnament({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 220 220"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="zaimu-orn-grad" x1="0" y1="0" x2="220" y2="220" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#93C5FD" stopOpacity="0.34" />
          <stop offset="55%" stopColor="#60A5FA" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <g transform="translate(110 110)" stroke="url(#zaimu-orn-grad)" strokeWidth="1.2">
        {/* Outer 8-pointed star */}
        <rect x="-66" y="-66" width="132" height="132" rx="8" fill="url(#zaimu-orn-grad)" fillOpacity="0.18" />
        <rect x="-66" y="-66" width="132" height="132" rx="8" transform="rotate(45)" fill="url(#zaimu-orn-grad)" fillOpacity="0.14" />
        {/* Middle rosette */}
        <rect x="-44" y="-44" width="88" height="88" rx="5" transform="rotate(22.5)" />
        <rect x="-44" y="-44" width="88" height="88" rx="5" transform="rotate(67.5)" />
        {/* Inner circle & 8-petal star */}
        <circle r="32" />
        <rect x="-18" y="-18" width="36" height="36" rx="3" />
        <rect x="-18" y="-18" width="36" height="36" rx="3" transform="rotate(45)" />
        <circle r="6" fill="#93C5FD" fillOpacity="0.35" stroke="none" />
      </g>
    </svg>
  );
}

export function IslamicStarWatermark({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 160 160"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <g transform="translate(80 80)" stroke="currentColor" strokeWidth="1.1">
        {/* 8-pointed Rub el Hizb geometric lattice */}
        <rect x="-48" y="-48" width="96" height="96" rx="6" fill="currentColor" fillOpacity="0.06" />
        <rect
          x="-48"
          y="-48"
          width="96"
          height="96"
          rx="6"
          transform="rotate(45)"
          fill="currentColor"
          fillOpacity="0.05"
        />
        <rect x="-32" y="-32" width="64" height="64" rx="4" transform="rotate(22.5)" />
        <rect x="-32" y="-32" width="64" height="64" rx="4" transform="rotate(67.5)" />
        <circle r="22" strokeOpacity="0.7" />
        <rect x="-12" y="-12" width="24" height="24" rx="2" />
        <rect x="-12" y="-12" width="24" height="24" rx="2" transform="rotate(45)" />
        <circle r="3.5" fill="currentColor" fillOpacity="0.45" stroke="none" />
      </g>
    </svg>
  );
}

