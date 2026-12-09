import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton, Notice } from '@/features/trail/ui';

import { submitReport, submitReview, type SubmitOutcome } from './api';
import {
  CONDITIONS,
  MAX_CONDITIONS,
  MAX_REPORT_PHOTOS,
  MAX_REPORT_TEXT,
  MAX_REVIEW_TEXT,
  type Condition,
} from './constants';
import { errorKey } from './errors';
import { Choice, Field, styles as fieldStyles } from './fields';
import { PhotoPicker, withLocationChoice } from './PhotoPicker';
import type { LocalPhoto } from './photos';
import { submitWithPhotos } from './submitPhotos';
import { isoDay, validateReport, validateReview } from './validate';

export interface FormProps {
  slug: string;
  trailId: string;
  onDone(outcome: SubmitOutcome, kind: 'review' | 'report' | 'photo'): void;
}

function useSubmit(): {
  busy: boolean;
  error: string | null;
  setError(message: string | null): void;
  run(action: () => Promise<void>): Promise<void>;
} {
  const t = useTranslations('mobile-contribute');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (caught) {
      setError(t(`errors.${errorKey(caught)}`));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

export function ReviewForm({ slug, onDone }: FormProps): ReactNode {
  const t = useTranslations('mobile-contribute');
  const [rating, setRating] = useState<number | null>(null);
  const [hikedOn, setHikedOn] = useState(isoDay(new Date()));
  const [text, setText] = useState('');
  const { busy, error, setError, run } = useSubmit();

  const submit = (): void => {
    const problem = validateReview({ rating, hikedOn, text }, new Date());
    if (problem) {
      setError(t(`validation.${problem}`, { max: MAX_REVIEW_TEXT }));
      return;
    }
    void run(async () => {
      const outcome = await submitReview(slug, { rating: rating ?? 1, text, hiked_on: hikedOn });
      onDone(outcome, 'review');
    });
  };

  return (
    <View style={localStyles.form}>
      <View accessibilityRole="radiogroup" accessibilityLabel={t('fields.rating')} style={fieldStyles.wrap}>
        {[1, 2, 3, 4, 5].map((value) => (
          <Choice
            key={value}
            role="radio"
            label={`${'★'.repeat(value)} ${t('fields.ratingOption', { value })}`}
            selected={rating === value}
            onPress={() => setRating(value)}
          />
        ))}
      </View>
      <Field label={t('fields.hikedOn')} value={hikedOn} onChange={setHikedOn} placeholder="2026-01-31" />
      <Field
        label={t('fields.textOptional')}
        value={text}
        onChange={setText}
        multiline
        max={MAX_REVIEW_TEXT}
        counter={t('fields.charCount', { count: text.length, max: MAX_REVIEW_TEXT })}
      />
      {error ? <Notice alert>{error}</Notice> : null}
      <ActionButton
        primary
        disabled={busy}
        label={busy ? t('actions.sending') : t('actions.submitReview')}
        onPress={submit}
      />
    </View>
  );
}

export function ReportForm({ slug, trailId, onDone }: FormProps): ReactNode {
  const t = useTranslations('mobile-contribute');
  const [hikedOn, setHikedOn] = useState(isoDay(new Date()));
  const [conditions, setConditions] = useState<Condition[]>([]);
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const { busy, error, setError, run } = useSubmit();

  const toggle = (condition: Condition): void =>
    setConditions((current) => {
      if (current.includes(condition)) return current.filter((item) => item !== condition);
      return current.length >= MAX_CONDITIONS ? current : [...current, condition];
    });

  const submit = (): void => {
    const problem = validateReport({ hikedOn, conditions, text }, new Date());
    if (problem) {
      setError(t(`validation.${problem}`, { max: MAX_REPORT_TEXT }));
      return;
    }
    const body = { hiked_on: hikedOn, conditions, text };
    void run(async () => {
      // A report has no „Attach location”: photos of a report never carry a position.
      const outcome =
        photos.length === 0
          ? await submitReport(slug, body)
          : await submitWithPhotos({
              slug,
              trailId,
              report: body,
              photos: withLocationChoice(photos, false),
            });
      onDone(outcome, 'report');
    });
  };

  return (
    <View style={localStyles.form}>
      <Field label={t('fields.hikedOn')} value={hikedOn} onChange={setHikedOn} placeholder="2026-01-31" />
      <View accessibilityLabel={t('fields.conditions')} style={fieldStyles.wrap}>
        {CONDITIONS.map((condition) => (
          <Choice
            key={condition}
            role="checkbox"
            label={t(`conditions.${condition}`)}
            selected={conditions.includes(condition)}
            onPress={() => toggle(condition)}
          />
        ))}
      </View>
      <Field
        label={t('fields.textOptional')}
        value={text}
        onChange={setText}
        multiline
        max={MAX_REPORT_TEXT}
        counter={t('fields.charCount', { count: text.length, max: MAX_REPORT_TEXT })}
      />
      <PhotoPicker
        photos={photos}
        onChange={setPhotos}
        max={MAX_REPORT_PHOTOS}
        withLocationChoice={false}
        attachLocation={false}
        onAttachLocation={() => undefined}
      />
      {error ? <Notice alert>{error}</Notice> : null}
      <ActionButton
        primary
        disabled={busy}
        label={busy ? t('actions.sending') : t('actions.submitReport')}
        onPress={submit}
      />
    </View>
  );
}

export function PhotoForm({ slug, trailId, onDone }: FormProps): ReactNode {
  const t = useTranslations('mobile-contribute');
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [attachLocation, setAttachLocation] = useState(false);
  const { busy, error, setError, run } = useSubmit();

  const submit = (): void => {
    if (photos.length === 0) {
      setError(t('validation.photoRequired'));
      return;
    }
    void run(async () => {
      const outcome = await submitWithPhotos({
        slug,
        trailId,
        report: null,
        photos: withLocationChoice(photos, attachLocation),
      });
      onDone(outcome, 'photo');
    });
  };

  return (
    <View style={localStyles.form}>
      <PhotoPicker
        photos={photos}
        onChange={setPhotos}
        max={MAX_REPORT_PHOTOS}
        withLocationChoice
        attachLocation={attachLocation}
        onAttachLocation={setAttachLocation}
        withDetails
      />
      {error ? <Notice alert>{error}</Notice> : null}
      <ActionButton
        primary
        disabled={busy}
        label={busy ? t('actions.sending') : t('actions.submitPhoto')}
        onPress={submit}
      />
    </View>
  );
}

const localStyles = StyleSheet.create({ form: { gap: 12 } });
