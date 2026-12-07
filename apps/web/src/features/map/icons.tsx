const common = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

export function PlusIcon() {
  return (
    <svg {...common}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function MinusIcon() {
  return (
    <svg {...common}>
      <path d="M5 12h14" />
    </svg>
  );
}

export function LocateIcon() {
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
    </svg>
  );
}

/** A compass needle; the north half is filled so the direction does not depend on colour. */
export function CompassIcon({ bearing }: { bearing: number }) {
  return (
    <svg {...common} style={{ transform: `rotate(${-bearing}deg)` }}>
      <path d="M12 3l4 9h-8z" fill="currentColor" />
      <path d="M8 12h8l-4 9z" />
    </svg>
  );
}

export function InfoIcon() {
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </svg>
  );
}
