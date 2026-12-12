import { cn } from '@montaro/ui';

const STAR = 'M12 2.5l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 17.5l-5.9 3.2 1.2-6.6L2.5 9.5l6.6-.9z';

/** Decorative stars: the rating is always also written as text next to them. */
export function Stars({ value, className }: { value: number; className?: string }) {
  const filled = Math.round(value);
  return (
    <span aria-hidden="true" className={cn('inline-flex gap-0.5', className)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <svg
          key={n}
          viewBox="0 0 24 24"
          width="18"
          height="18"
          strokeWidth="1.5"
          className={n <= filled ? 'text-star' : 'text-star-empty'}
        >
          <path
            d={STAR}
            stroke="currentColor"
            strokeLinejoin="round"
            fill={n <= filled ? 'currentColor' : 'none'}
          />
        </svg>
      ))}
    </span>
  );
}
