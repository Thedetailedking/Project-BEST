/**
 * Geometric PB circuit-node brand mark anchored to official PROJECT B.E.S.T colors:
 * Royal Blue (#0033CC) + Golden-Orange (#FF9900), mounted on a crisp white emblem plate
 * so brand contrast remains true across both dark and light themes.
 */
export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="inline-flex items-center gap-3 select-none">
      <div
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-white p-1"
        aria-hidden="true"
      >
        <svg viewBox="0 0 40 32" className="h-full w-full" fill="none">
          {/* Circuit node traces matching PROJECT B.E.S.T monogram */}
          <path
            d="M3 9H9M2 16H8M4 23H9"
            stroke="#0033CC"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="2.5" cy="9" r="1.75" fill="#0033CC" />
          <circle cx="1.75" cy="16" r="1.75" fill="#0033CC" />
          <circle cx="3.5" cy="23" r="1.75" fill="#0033CC" />
          {/* Geometric P */}
          <path
            d="M11 6H20.5C23.8 6 26 8.1 26 11.2C26 14.3 23.8 16.4 20.5 16.4H15.2L13.6 26H9.2L12.6 6H11Z"
            fill="#0033CC"
          />
          {/* Interlocking B */}
          <path
            d="M23.5 6H30.5C34.2 6 36.5 8 36.5 10.9C36.5 13 35.1 14.6 33.1 15.2C35.6 15.8 37.2 17.7 37.2 20.4C37.2 23.9 34.4 26 29.8 26H16.5L17.4 21.4H29.1C31 21.4 32.1 20.6 32.1 19.3C32.1 18 31 17.2 29.1 17.2H24.2L24.9 13.4H29.4C31 13.4 32 12.7 32 11.6C32 10.5 31 9.8 29.4 9.8H24.3L23.5 6Z"
            fill="#FF9900"
          />
        </svg>
      </div>
      {!compact && (
        <div className="flex flex-col leading-none whitespace-nowrap">
          <div className="flex items-baseline gap-1.5 font-[family-name:var(--font-display)] text-base font-semibold tracking-tight whitespace-nowrap">
            <span className="text-[var(--ink)]">PROJECT</span>
            <span className="text-[var(--accent-warm-ink)]">B.E.S.T</span>
          </div>
          <span className="mt-0.5 font-mono text-[11px] text-[var(--muted)] whitespace-nowrap">
            Event Hub
          </span>
        </div>
      )}
    </div>
  );
}
