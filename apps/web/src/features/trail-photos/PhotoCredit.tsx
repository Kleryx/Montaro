'use client';

import { useTranslations } from 'next-intl';
import { type FocusEvent, useEffect, useId, useRef, useState } from 'react';

import type { Credit } from './api';
import { creditInfo, safeUrl } from './credit';

export interface PhotoCreditProps {
  credit: Credit | null | undefined;
  /** Display name of whoever uploaded the photo, for photos that are not imported. */
  uploaderName?: string | null;
  className?: string;
}

function ExternalLink({ href, children }: { href: string | null; children: string }) {
  if (!href) return <>{children}</>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="underline underline-offset-2"
    >
      {children}
    </a>
  );
}

/**
 * The small "i" in the corner of a photo (#749). Author, licence and the link to the source are
 * only shown behind it: on click or tap, with the keyboard (Enter, Space, or just focusing it) and
 * on hover. Escape or a click elsewhere closes it. CC0 and public domain photos have no "i".
 * Place it inside a `relative` box that is not clipped, next to the image and not inside a link.
 */
export function PhotoCredit({ credit, uploaderName, className }: PhotoCreditProps) {
  const t = useTranslations('photos');
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  const [peek, setPeek] = useState(false);
  const open = pinned || peek;
  const info = creditInfo(credit, uploaderName);

  useEffect(() => {
    if (!pinned) return;
    function onPointerDown(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setPinned(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [pinned]);

  if (!info) return null;

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    if (root.current?.contains(event.relatedTarget as Node | null)) return;
    setPeek(false);
    setPinned(false);
  }

  const unknown = t('credit.unknown');
  const provider = info.kind === 'imported' ? info.credit.provider : null;
  const providerLabel =
    provider === 'commons'
      ? t('credit.provider.commons')
      : provider === 'flickr'
        ? t('credit.provider.flickr')
        : provider === 'mapillary'
          ? t('credit.provider.mapillary')
          : provider === 'openverse'
            ? t('credit.provider.openverse')
            : (provider ?? unknown);

  return (
    <div
      ref={root}
      className={`absolute bottom-0 end-0 z-10 ${className ?? ''}`}
      onMouseEnter={() => setPeek(true)}
      onMouseLeave={() => setPeek(false)}
      onBlur={onBlur}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          setPeek(false);
          setPinned(false);
        }
      }}
    >
      <button
        type="button"
        aria-label={t('credit.label')}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setPinned((value) => !value)}
        onFocus={(event) => {
          if (event.currentTarget.matches(':focus-visible')) setPeek(true);
        }}
        className="flex size-11 items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus"
      >
        <span
          aria-hidden="true"
          className="flex size-6 items-center justify-center rounded-full border border-border-strong bg-surface/90 font-serif text-sm font-bold text-text italic"
        >
          i
        </span>
      </button>
      {open ? (
        <div
          id={id}
          role="group"
          aria-label={t('credit.title')}
          className="absolute end-1 bottom-11 w-[min(16rem,calc(100vw-3rem))] rounded-md border border-border-strong bg-surface p-3 text-start text-sm text-text shadow-lg"
        >
          {info.kind === 'user' ? (
            <p>{t('credit.uploadedBy', { name: info.name })}</p>
          ) : (
            <dl className="flex flex-col gap-1">
              <div>
                <dt className="font-semibold">{t('credit.author')}</dt>
                <dd>
                  {info.author ? (
                    <ExternalLink href={safeUrl(info.credit.author_url)}>{info.author}</ExternalLink>
                  ) : (
                    unknown
                  )}
                </dd>
              </div>
              <div>
                <dt className="font-semibold">{t('credit.license')}</dt>
                <dd>
                  <ExternalLink href={safeUrl(info.credit.license_url)}>
                    {info.credit.license}
                  </ExternalLink>
                </dd>
              </div>
              <div>
                <dt className="font-semibold">{t('credit.source')}</dt>
                <dd>
                  {providerLabel}
                  {' · '}
                  {safeUrl(info.credit.source_url) ? (
                    <ExternalLink href={safeUrl(info.credit.source_url)}>
                      {t('credit.sourceLink')}
                    </ExternalLink>
                  ) : (
                    unknown
                  )}
                </dd>
              </div>
            </dl>
          )}
        </div>
      ) : null}
    </div>
  );
}
