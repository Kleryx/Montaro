/**
 * Layers of ridges and hills in the page colour: the hero photo ends in mountains that melt into
 * the next section. Purely decorative.
 */
export function MountainRidge({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 1440 140"
      preserveAspectRatio="none"
      className={`pointer-events-none block w-full text-bg ${className}`}
    >
      <path
        fill="currentColor"
        opacity="0.3"
        d="M0 140V88l40-8 38-18 26 8 46-32 26 12 34-6 52 32 38-10 52-36 28 12 24-6 66 38 50-14 36 8 54-34 30-12 28 12 32-4 60 36 52-12 38 8 54-22 36 8 50-22 30 10 40-4 60 38 50-12 40 6 52-28 38 10 50-6 50 24 40-8v84z"
      />
      <path
        fill="currentColor"
        opacity="0.6"
        d="M0 140v-36c60-6 100-20 150-22s90 14 140 8 90-24 150-22 100 28 160 26 100-20 170-16 110 22 170 20 100-22 170-18 110 20 170 16 100-14 160-10v54z"
      />
      <path
        fill="currentColor"
        d="M0 140v-26c110-18 210-26 330-12s230 22 370 4 260-30 390-12 250 22 350 6v40z"
      />
    </svg>
  );
}

/** A low range of hills and peaks between two sections, in place of a straight border. */
export function HillsDivider({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 1200 60"
      preserveAspectRatio="none"
      className={`pointer-events-none block h-10 w-full text-border-strong md:h-14 ${className}`}
    >
      <path
        fill="currentColor"
        opacity="0.18"
        d="M0 60V44l60-10 40 6 70-26 34 12 30-8 76 30 60-18 44 10 70-32 26-6 30 12 70 26 54-12 40 8 74-30 36 12 30-6 80 32 56-14 40 8 60-20 50 18v38z"
      />
      <path
        fill="currentColor"
        opacity="0.3"
        d="M0 60v-8c80-4 140-14 220-12s130 12 210 8 140-16 230-14 150 14 230 12 120-10 160-8 100 8 150 10v12z"
      />
    </svg>
  );
}
