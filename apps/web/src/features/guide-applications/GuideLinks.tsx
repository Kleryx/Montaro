'use client';

import { buttonVariants } from '@montaro/ui';

import { Link } from '@/i18n/navigation';

import { useCopy } from './copy';

const ICON = {
  viewBox: '0 0 24 24',
  width: 20,
  height: 20,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

/** A seal with a check mark: the guides an admin verified. */
function VerifiedIcon() {
  return (
    <svg {...ICON} aria-hidden="true" className="shrink-0">
      <path d="M12 2.8 14.6 4.7 17.8 4.6 18.7 7.7 21.3 9.6 20.2 12.6 21.3 15.6 18.7 17.5 17.8 20.6 14.6 20.5 12 22.4 9.4 20.5 6.2 20.6 5.3 17.5 2.7 15.6 3.8 12.6 2.7 9.6 5.3 7.7 6.2 4.6 9.4 4.7z" />
      <path d="m8.5 12.8 2.4 2.4 4.6-5" />
    </svg>
  );
}

/** On `/guides`: a button to the verified list (#1416) and a link to the application form. */
export function VerifiedGuideLinks() {
  const c = useCopy();
  return (
    <nav className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <Link href="/guides/verified" className={buttonVariants({ variant: 'primary' })}>
        <VerifiedIcon />
        {c.link.all}
      </Link>
      <Link href="/guides/apply" className="inline-flex min-h-11 items-center underline">
        {c.link.apply}
      </Link>
    </nav>
  );
}

/** A discreet link under a difficult trail: guides are an option, never a promise of safety. */
export function DifficultTrailGuideLink() {
  const c = useCopy();
  return (
    <p className="text-sm">
      <Link href="/guides/verified" className="inline-flex min-h-11 items-center underline">
        {c.trail}
      </Link>
    </p>
  );
}
