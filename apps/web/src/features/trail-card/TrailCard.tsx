'use client';

import { formatDecimal, markingLabel, type MarkingLocale, toDMS } from '@montaro/geo';
import { MarkingBadge } from '@montaro/ui';
import { CONTACTS } from '@montaro/safety-data';
import { useFormatter, useLocale, useTranslations } from 'next-intl';

import type { TrailDetail } from '@/features/trail-page/api';
import { formatLength, splitDuration } from '@/features/trail-page/format';

import { CARD_POI_CATEGORIES, isCardCategory, MAX_CARD_POIS, startPoint } from './geo';
import { QrCode } from './QrCode';
import { TrailCardMap } from './TrailCardMap';

export interface TrailCardProps {
  trail: TrailDetail;
  /** Absolute URL of the trail page, encoded in the QR code. */
  trailUrl: string | null;
  generatedAt: Date;
}

/** The printable A6 landscape card. Missing values read "necunoscut" / "unknown". */
export function TrailCard({ trail, trailUrl, generatedAt }: TrailCardProps) {
  const t = useTranslations('trail-card');
  const format = useFormatter();
  const locale = useLocale() as MarkingLocale;
  const unknown = t('unknown');
  const number = (value: number, options?: Intl.NumberFormatOptions) =>
    format.number(value, options);
  const meters = (value: number | null) =>
    value === null ? unknown : `${number(Math.round(value))} m`;
  const duration = trail.duration_s === null ? null : splitDuration(trail.duration_s);
  const start = startPoint(trail);

  const places = trail.pois
    .filter((poi) => isCardCategory(poi.category))
    .sort((a, b) => a.distance_along_m - b.distance_along_m);
  const shown = places.slice(0, MAX_CARD_POIS);
  const hidden = places.length - shown.length;
  const date = format.dateTime(generatedAt, { dateStyle: 'long' });

  return (
    <article
      aria-labelledby="trail-card-title"
      className="trail-card box-border flex h-[105mm] w-[148mm] flex-col gap-[1.5mm] overflow-hidden border border-border bg-white p-[4mm] text-[8pt] leading-tight text-black"
    >
      <header className="flex items-start justify-between gap-[3mm]">
        {trail.cover ? (
          <figure className="m-0 flex w-[24mm] shrink-0 flex-col gap-[0.5mm]">
            {/* eslint-disable-next-line @next/next/no-img-element -- a photo from our own media storage */}
            <img
              src={trail.cover.urls.thumb_400}
              alt={trail.cover.alt_text ?? ''}
              className="h-[24mm] w-[24mm] object-cover"
            />
            {trail.cover.author.display_name ? (
              <figcaption className="truncate text-[6pt] leading-none">
                © {trail.cover.author.display_name}
              </figcaption>
            ) : null}
          </figure>
        ) : null}
        <div className="min-w-0 flex-1">
          <h1 id="trail-card-title" className="text-[13pt] leading-tight font-bold">
            {trail.name}
          </h1>
          <div className="mt-[1mm] flex items-center gap-[2mm]">
            <MarkingBadge marking={trail.marking} label={markingLabel(trail.marking, locale)} />
            {trail.ref ? <span>{trail.ref}</span> : null}
          </div>
        </div>
        {trailUrl ? (
          <figure className="m-0 flex w-[24mm] shrink-0 flex-col items-center gap-[0.5mm]">
            <div className="h-[24mm] w-[24mm]">
              <QrCode text={trailUrl} label={t('qr.label', { name: trail.name })} />
            </div>
            <figcaption className="text-center text-[6pt] leading-none">
              {t('qr.caption')}
            </figcaption>
          </figure>
        ) : null}
      </header>

      <dl className="grid grid-cols-4 gap-x-[2mm] border-y border-black py-[1mm]">
        <Stat
          label={t('stats.length')}
          value={trail.length_m === null ? unknown : formatLength(trail.length_m, number)}
        />
        <Stat label={t('stats.ascent')} value={meters(trail.ascent_m)} />
        <Stat label={t('stats.descent')} value={meters(trail.descent_m)} />
        <Stat
          label={t('stats.duration')}
          value={
            duration === null
              ? unknown
              : t('stats.durationValue', { hours: duration.hours, minutes: duration.minutes })
          }
        />
      </dl>

      <div className="grid min-h-0 flex-1 grid-cols-2 gap-x-[4mm]">
        <div className="min-h-0 min-w-0">
          <TrailCardMap trail={trail} />
        </div>

        <div className="flex min-h-0 min-w-0 flex-col gap-[1.5mm] overflow-hidden">
          <section aria-labelledby="trail-card-places" className="min-w-0">
            <h2 id="trail-card-places" className="font-bold">
              {t('places.title')}
            </h2>
            {shown.length === 0 ? (
              <p>{unknown}</p>
            ) : (
              <ul>
                {shown.map((poi) => (
                  <li key={poi.id}>
                    {t(`places.category.${poi.category as (typeof CARD_POI_CATEGORIES)[number]}`)}
                    {': '}
                    {poi.name ?? unknown}
                    {' · '}
                    {t('places.fromStart', {
                      distance: formatLength(poi.distance_along_m, number),
                    })}
                  </li>
                ))}
              </ul>
            )}
            {hidden > 0 ? <p>{t('places.more', { count: hidden })}</p> : null}
          </section>
          <section aria-labelledby="trail-card-emergency">
            <h2 id="trail-card-emergency" className="font-bold">
              {t('emergency.title')}
            </h2>
            <ul>
              {CONTACTS.map((contact) => (
                <li key={contact.id}>
                  {t(`emergency.contact.${contact.id}`)}:{' '}
                  <a href={contact.tel} className="font-bold">
                    {contact.phone}
                  </a>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="trail-card-start">
            <h2 id="trail-card-start" className="font-bold">
              {t('start.title')}
            </h2>
            {start ? (
              <ul>
                <li>
                  {t('start.decimal')}: {formatDecimal(start)}
                </li>
                <li>
                  {t('start.dms')}: {toDMS(start)}
                </li>
              </ul>
            ) : (
              <p>{unknown}</p>
            )}
          </section>
        </div>
      </div>

      <footer className="text-[6.5pt] leading-tight">
        <p className="font-bold">{t('disclaimer')}</p>
        <p>
          {t('generated', { date })} · {t('attribution')}
        </p>
      </footer>
    </article>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[6.5pt]">{label}</dt>
      <dd className="m-0 font-bold">{value}</dd>
    </div>
  );
}
