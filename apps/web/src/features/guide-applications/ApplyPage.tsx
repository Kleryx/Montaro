'use client';

import { Badge, Button, Callout, Input } from '@montaro/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter } from 'next-intl';
import { type FormEvent, useId, useState } from 'react';

import { ApiError } from '@/lib/api';

import {
  ATTESTATION_TYPES,
  type AttestationType,
  completeApplication,
  createApplication,
  deleteApplication,
  fetchMassifs,
  fetchMine,
  LANGUAGES,
  massifsKey,
  MAX_ATTESTATION_BYTES,
  mineKey,
  type OwnApplication,
  putAttestation,
  setPublished,
  type Status,
} from './api';
import { type Copy, fill, useCopy, useLocaleCode } from './copy';

const TONES: Record<Status, 'warning' | 'brand' | 'critical' | 'neutral'> = {
  uploading: 'neutral',
  pending: 'warning',
  approved: 'brand',
  rejected: 'critical',
  revoked: 'critical',
};

const AREA_CAP = 20;

function errorText(c: Copy, error: unknown): string {
  const errors = c.apply.errors as Record<string, string>;
  if (error instanceof ApiError) {
    if (error.status === 401) return errors.unauthorized ?? errors.generic ?? '';
    return errors[error.code] ?? errors.generic ?? '';
  }
  return errors.generic ?? '';
}

function isAttestationType(value: string): value is AttestationType {
  return (ATTESTATION_TYPES as readonly string[]).includes(value);
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

type Field = 'name' | 'languages' | 'years' | 'certification' | 'contact' | 'file';

function ApplicationForm({ onSent }: { onSent: () => void }) {
  const c = useCopy();
  const locale = useLocaleCode();
  const queryClient = useQueryClient();
  const id = useId();
  const names = new Intl.DisplayNames([locale], { type: 'language' });
  const massifs = useQuery({ queryKey: massifsKey, queryFn: ({ signal }) => fetchMassifs(signal) });
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [languages, setLanguages] = useState<string[]>([]);
  const [areas, setAreas] = useState<string[]>([]);
  const [years, setYears] = useState('');
  const [certification, setCertification] = useState('');
  const [contact, setContact] = useState('');
  const [contactPublic, setContactPublic] = useState(false);
  const [published, setPublishedFlag] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Partial<Record<Field, true>>>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const toggle = (list: string[], set: (v: string[]) => void, value: string) =>
    set(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  const yearsNumber = Number(years);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found: Partial<Record<Field, true>> = {};
    if (name.trim().length < 2) found.name = true;
    if (languages.length === 0) found.languages = true;
    if (years.trim() === '' || !Number.isInteger(yearsNumber) || yearsNumber < 0 || yearsNumber > 60) {
      found.years = true;
    }
    if (!certification.trim()) found.certification = true;
    if (contact.trim() && !isHttpUrl(contact.trim())) found.contact = true;
    if (!file || !isAttestationType(file.type) || file.size < 1 || file.size > MAX_ATTESTATION_BYTES) {
      found.file = true;
    }
    setErrors(found);
    setAlert(null);
    if (Object.keys(found).length > 0 || !file || !isAttestationType(file.type)) return;
    setPending(true);
    try {
      const created = await createApplication({
        display_name: name.trim(),
        bio: bio.trim() || null,
        languages,
        area_ids: areas,
        years_experience: yearsNumber,
        certification_label: certification.trim(),
        contact_url: contact.trim() || null,
        contact_public: contactPublic,
        published,
        attestation: { content_type: file.type, size_bytes: file.size },
      });
      await putAttestation(created.upload.upload_url, file, file.type);
      await completeApplication(created.application.id);
      await queryClient.invalidateQueries({ queryKey: mineKey });
      onSent();
    } catch (failure) {
      setAlert(errorText(c, failure));
    } finally {
      setPending(false);
    }
  }

  const v = c.apply.validation;
  const f = c.apply.form;
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-4">
      <h2 id={`${id}-title`} className="text-xl font-semibold">
        {f.title}
      </h2>
      {alert ? <Callout variant="critical" title={alert} /> : null}
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label={f.name}
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          error={errors.name ? v.name : undefined}
          autoComplete="name"
        />
        <Input
          type="number"
          label={f.years}
          value={years}
          min={0}
          max={60}
          onChange={(e) => setYears(e.target.value)}
          error={errors.years ? v.years : undefined}
        />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-bio`} className="font-semibold">
            {f.bio}
          </label>
          <textarea
            id={`${id}-bio`}
            value={bio}
            maxLength={2000}
            rows={3}
            onChange={(e) => setBio(e.target.value)}
            className="w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-text"
          />
        </div>
        <fieldset className="flex flex-wrap gap-x-4">
          <legend className="mb-1 font-semibold">{f.languages}</legend>
          {LANGUAGES.map((code) => (
            <label key={code} className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={languages.includes(code)}
                onChange={() => toggle(languages, setLanguages, code)}
                className="size-5 accent-brand"
              />
              {names.of(code) ?? code}
            </label>
          ))}
          {errors.languages ? (
            <p role="alert" className="w-full text-sm text-critical-text">
              {v.languages}
            </p>
          ) : null}
        </fieldset>
        <fieldset className="flex flex-wrap gap-x-4">
          <legend className="mb-1 font-semibold">{f.areas}</legend>
          <p className="w-full text-sm text-text-muted">{f.areasHint}</p>
          {(massifs.data?.items ?? []).map((area) => (
            <label key={area.id} className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={areas.includes(area.id)}
                disabled={!areas.includes(area.id) && areas.length >= AREA_CAP}
                onChange={() => toggle(areas, setAreas, area.id)}
                className="size-5 accent-brand"
              />
              {area.name}
            </label>
          ))}
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label={f.certification}
          hint={f.certificationHint}
          value={certification}
          maxLength={200}
          onChange={(e) => setCertification(e.target.value)}
          error={errors.certification ? v.certification : undefined}
        />
        <Input
          type="url"
          label={f.contact}
          hint={f.contactHint}
          value={contact}
          maxLength={300}
          onChange={(e) => setContact(e.target.value)}
          error={errors.contact ? v.contact : undefined}
        />
        </div>
        <div className="flex flex-wrap gap-x-6">
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            checked={contactPublic}
            onChange={(e) => setContactPublic(e.target.checked)}
            className="size-5 accent-brand"
          />
          {f.contactPublic}
        </label>
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            checked={published}
            onChange={(e) => setPublishedFlag(e.target.checked)}
            className="size-5 accent-brand"
          />
          {f.published}
        </label>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-file`} className="font-semibold">
            {f.file}
          </label>
          <p className="text-sm text-text-muted">{f.fileHint}</p>
          <input
            id={`${id}-file`}
            type="file"
            accept={ATTESTATION_TYPES.join(',')}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            aria-invalid={errors.file ? true : undefined}
            className="min-h-11"
          />
          {errors.file ? (
            <p role="alert" className="text-sm text-critical-text">
              {v.file}
            </p>
          ) : null}
        </div>
        <Button type="submit" disabled={pending}>
          {pending ? f.sending : f.submit}
        </Button>
      </form>
    </section>
  );
}

function MyApplication({ item }: { item: OwnApplication }) {
  const c = useCopy();
  const m = c.apply.mine;
  const format = useFormatter();
  const queryClient = useQueryClient();
  const [alert, setAlert] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: 'long' });

  async function run(action: () => Promise<unknown>, failure: string) {
    setBusy(true);
    setAlert(null);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: mineKey });
    } catch {
      setAlert(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-col gap-2 rounded-md border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{item.display_name}</span>
        <Badge tone={TONES[item.status]}>{m.status[item.status]}</Badge>
      </div>
      <p className="text-sm text-text-muted">{fill(m.sentOn, { date: date(item.created_at) })}</p>
      {item.verified_at ? (
        <p className="text-sm">{fill(c.verifiedOn, { date: date(item.verified_at) })}</p>
      ) : null}
      {item.note ? <p className="text-sm">{fill(m.note, { note: item.note })}</p> : null}
      {alert ? <Callout variant="critical" title={alert} /> : null}
      <div className="flex flex-wrap gap-2">
        {item.status === 'approved' ? (
          <>
            <span role="status" className="self-center text-sm">
              {item.published ? m.published : m.hidden}
            </span>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void run(() => setPublished(item.id, !item.published), m.updateError)}
            >
              {item.published ? m.hide : m.show}
            </Button>
          </>
        ) : null}
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => {
            if (window.confirm(m.confirmRemove)) {
              void run(() => deleteApplication(item.id), m.removeError);
            }
          }}
        >
          {m.remove}
        </Button>
      </div>
    </li>
  );
}

/** `/guides/apply`: a guide applies, uploads the attestation and follows the check. */
export function ApplyPage() {
  const c = useCopy();
  const [sent, setSent] = useState(false);
  const mine = useQuery({ queryKey: mineKey, queryFn: ({ signal }) => fetchMine(signal), retry: false });
  const items = mine.data?.items ?? [];
  const open = items.some((i) => i.status === 'pending' || i.status === 'approved');
  const loggedOut = mine.error instanceof ApiError && mine.error.status === 401;
  return (
    <div className="mx-auto flex max-w-page-narrow flex-col gap-6 p-4">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">{c.apply.title}</h1>
        <p>{c.apply.intro}</p>
        <p>{c.apply.noCommission}</p>
        <Callout variant="info" title={c.disclaimer} />
      </header>
      <div aria-live="polite">
        {sent ? <Callout title={c.apply.form.sent} /> : null}
        {mine.isPending ? <p role="status">{c.loading}</p> : null}
        {loggedOut ? <Callout variant="warning" title={c.apply.loginRequired} /> : null}
        {mine.isError && !loggedOut ? (
          <Callout variant="critical" title={c.apply.mine.loadError}>
            <Button variant="secondary" onClick={() => void mine.refetch()}>
              {c.retry}
            </Button>
          </Callout>
        ) : null}
      </div>
      {mine.isSuccess && !open ? <ApplicationForm onSent={() => setSent(true)} /> : null}
      {mine.isSuccess ? (
        <section aria-labelledby="guide-mine-title" className="flex flex-col gap-3">
          <h2 id="guide-mine-title" className="text-xl font-semibold">
            {c.apply.mine.title}
          </h2>
          {items.length === 0 ? (
            <p>{c.apply.mine.empty}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {items.map((item) => (
                <MyApplication key={item.id} item={item} />
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
