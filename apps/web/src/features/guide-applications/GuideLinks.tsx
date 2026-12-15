'use client';

import { Link } from '@/i18n/navigation';

import { useCopy } from './copy';

/** Links on `/guides` to the verified list and to the application form. */
export function VerifiedGuideLinks() {
  const c = useCopy();
  return (
    <nav className="flex flex-wrap gap-4">
      <Link href="/guides/verified" className="inline-flex min-h-11 items-center underline">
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
