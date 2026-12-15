'use client';

import { Button, Callout, Input, SegmentedControl } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import { ApiError } from '@/lib/api';

import { hutClaimText } from './messages';
import { type HutProgram, type HutProgramState, hutProgramKey, saveHutProgram } from './api';

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

function monthName(month: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2024, month - 1, 15)),
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/**
 * The hut's schedule (#793): open all year, seasonal months or closed, phones, site and note. When it
 * comes from public sources, the sources, the date they were checked and a warning that it is not
 * guaranteed are always shown with it.
 */
export function HutProgramDetails({
  program,
  compact = false,
}: {
  program: HutProgram;
  /** On the map (hover and click cards): without the long warning and an unknown state, kept on the place page. */
  compact?: boolean;
}) {
  const t = useTranslations('hut-status');
  const locale = useLocale();
  const note =
    locale === 'en' ? (program.note_en ?? program.note_ro) : (program.note_ro ?? program.note_en);
  const prices =
    locale === 'en'
      ? (program.prices_en ?? program.prices_ro)
      : (program.prices_ro ?? program.prices_en);
  const months = program.months?.map((month) => monthName(month, locale)).join(', ');
  const checked = new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(
    new Date(program.checked_at),
  );
  return (
    <div className="flex flex-col gap-1 text-sm">
      {compact && program.state === 'unknown' ? null : (
        <p>
          <span className="font-medium">{t('program.label')}: </span>
          {program.state === 'seasonal' && months
            ? t('program.seasonal', { months })
            : t(`program.state.${program.state}`)}
        </p>
      )}
      {note ? <p>{note}</p> : null}
      {program.phones.length > 0 ? (
        <p>
          <span className="font-medium">{t('program.phone')}: </span>
          {program.phones.map((phone, index) => (
            <span key={phone}>
              {index > 0 ? ', ' : null}
              <a
                href={`tel:${phone.replace(/[^\d+]/g, '')}`}
                className="underline underline-offset-4"
              >
                {phone}
              </a>
            </span>
          ))}
        </p>
      ) : null}
      {prices ? (
        <p>
          <span className="font-medium">{hutClaimText(locale, 'prices')}: </span>
          {prices}
        </p>
      ) : null}
      {program.website ? (
        <p>
          <span className="font-medium">{t('program.website')}: </span>
          <a
            href={program.website}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="underline underline-offset-4"
          >
            {hostOf(program.website)}
          </a>
        </p>
      ) : null}
      {program.origin === 'public_source' ? (
        <>
          <p className="text-xs text-text-muted">
            {t('program.sources')}{' '}
            {program.sources.map((source, index) => (
              <span key={source}>
                {index > 0 ? ', ' : null}
                <a
                  href={source}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="underline underline-offset-4"
                >
                  {hostOf(source)}
                </a>
              </span>
            ))}
            . {t('program.checked', { date: checked })}
          </p>
          {compact ? null : (
            <p className="rounded-md bg-surface-muted px-2 py-1 text-xs">{t('program.disclaimer')}</p>
          )}
        </>
      ) : (
        <>
          <p className="text-xs font-medium">{hutClaimText(locale, 'keeperBadge')}</p>
          <p className="text-xs text-text-muted">{t('program.byKeeper', { date: checked })}</p>
          {prices ? (
            <p className="text-xs text-text-muted">{hutClaimText(locale, 'pricesByKeeper')}</p>
          ) : null}
        </>
      )}
    </div>
  );
}

/** The keeper (or an admin) sets the schedule; it then replaces the one from public sources. */
export function HutProgramForm({
  placeId,
  current,
}: {
  placeId: string;
  current: HutProgram | null;
}) {
  const t = useTranslations('hut-status');
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [state, setState] = useState<HutProgramState>(current?.state ?? 'unknown');
  const [months, setMonths] = useState<number[]>(current?.months ?? []);
  const [phones, setPhones] = useState((current?.phones ?? []).join(', '));
  const [website, setWebsite] = useState(current?.website ?? '');
  const [noteRo, setNoteRo] = useState(current?.note_ro ?? '');
  const [noteEn, setNoteEn] = useState(current?.note_en ?? '');
  const [pricesRo, setPricesRo] = useState(current?.prices_ro ?? '');
  const [pricesEn, setPricesEn] = useState(current?.prices_en ?? '');

  const save = useMutation({
    mutationFn: () =>
      saveHutProgram(placeId, {
        state,
        months: state === 'seasonal' ? months : null,
        phones: phones
          .split(',')
          .map((phone) => phone.trim())
          .filter(Boolean),
        website: website.trim() || null,
        note_ro: noteRo.trim() || null,
        note_en: noteEn.trim() || null,
        prices_ro: pricesRo.trim() || null,
        prices_en: pricesEn.trim() || null,
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(hutProgramKey(placeId), data);
      void queryClient.invalidateQueries({ queryKey: ['hut-status-map'] });
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  const missingMonths = state === 'seasonal' && months.length === 0;
  const forbidden = save.error instanceof ApiError && save.error.status === 403;
  return (
    <form
      onSubmit={submit}
      aria-labelledby="hut-program-form-title"
      className="flex flex-col gap-3 rounded-md border border-border p-3"
    >
      <h3 id="hut-program-form-title" className="font-semibold">
        {t('program.form.title')}
      </h3>
      <SegmentedControl
        label={t('program.label')}
        value={state}
        onValueChange={(value) => setState(value as HutProgramState)}
        options={(['all_year', 'seasonal', 'closed', 'unknown'] as const).map((value) => ({
          value,
          label: t(`program.state.${value}`),
        }))}
      />
      {state === 'seasonal' ? (
        <fieldset className="flex flex-col gap-1">
          <legend className="text-sm font-medium">{t('program.form.months')}</legend>
          <div className="grid grid-cols-3 gap-1 sm:grid-cols-4">
            {MONTHS.map((month) => (
              <label key={month} className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={months.includes(month)}
                  onChange={(event) =>
                    setMonths((current) =>
                      event.target.checked
                        ? [...current, month].sort((a, b) => a - b)
                        : current.filter((value) => value !== month),
                    )
                  }
                />
                {monthName(month, locale)}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <Input
        label={t('program.form.phones')}
        value={phones}
        onChange={(event) => setPhones(event.target.value)}
      />
      <Input
        label={t('program.website')}
        type="url"
        value={website}
        onChange={(event) => setWebsite(event.target.value)}
      />
      <Input
        label={t('program.form.noteRo')}
        value={noteRo}
        maxLength={500}
        onChange={(event) => setNoteRo(event.target.value)}
      />
      <Input
        label={t('program.form.noteEn')}
        value={noteEn}
        maxLength={500}
        onChange={(event) => setNoteEn(event.target.value)}
      />
      <Input
        label={hutClaimText(locale, 'formPricesRo')}
        value={pricesRo}
        maxLength={500}
        onChange={(event) => setPricesRo(event.target.value)}
      />
      <Input
        label={hutClaimText(locale, 'formPricesEn')}
        value={pricesEn}
        maxLength={500}
        onChange={(event) => setPricesEn(event.target.value)}
      />
      {missingMonths ? <p className="text-sm">{t('program.form.monthsRequired')}</p> : null}
      {save.isError ? (
        <Callout
          variant="warning"
          title={forbidden ? t('errors.forbidden') : t('program.form.saveFailed')}
        />
      ) : null}
      {save.isSuccess ? <p role="status">{t('program.form.saved')}</p> : null}
      <Button type="submit" className="self-start" disabled={save.isPending || missingMonths}>
        {save.isPending ? t('form.saving') : t('form.save')}
      </Button>
    </form>
  );
}
