'use client';

import { Button, Callout, Dialog, Input, SegmentedControl } from '@montaro/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';

import { type PlannerState, usePlannerStore } from '@/features/planner/store';
import { EMPTY_TRIP, type PlanContent, planPoint } from '@/features/planner/types';
import { returnBeforeDeparture } from '@/features/planner-trip/times';
import { routing } from '@/i18n/routing';
import { ApiError } from '@/lib/api';

import {
  createPlan,
  fetchPlan,
  type Plan,
  type PlanInput,
  plansKey,
  tripOf,
  updatePlan,
} from './api';
import { PlanShare } from './PlanShare';
import {
  clearPendingRoute,
  navigate,
  readPendingRoute,
  signatureOf,
  storePendingRoute,
} from './pending';

const NAME_MAX = 120;
const DESCRIPTION_MAX = 2000;

const EMPTY_SIGNATURE = signatureOf({
  waypoints: [],
  profile: 'hiking',
  activity: 'hiking',
  trip: EMPTY_TRIP,
  camps: [],
});

/** What the planner holds now. */
function contentOf(state: PlannerState): PlanContent {
  return {
    waypoints: state.waypoints.map(planPoint),
    profile: state.profile,
    activity: state.activity,
    trip: state.trip,
    camps: state.camps.map(({ lon, lat, kind }) => ({ lon, lat, kind })),
  };
}

/** What a saved plan holds; a plan without an activity was made for its profile. */
function contentOfPlan(plan: Plan): PlanContent {
  return {
    waypoints: plan.waypoints,
    profile: plan.profile,
    activity: plan.activity ?? plan.profile,
    trip: plan.trip ? tripOf(plan.trip) : EMPTY_TRIP,
    camps: plan.camps,
  };
}

type Message =
  | { kind: 'saved' | 'updated' | 'loaded' }
  | {
      kind: 'error';
      key: 'notFound' | 'limit' | 'invalid' | 'offline' | 'failed' | 'unauthorized';
    };

function errorKey(error: unknown): Extract<Message, { kind: 'error' }>['key'] {
  if (error instanceof ApiError) {
    if (error.code === 'plan_limit_reached') return 'limit';
    if (error.code === 'not_found' || error.status === 404) return 'notFound';
    if (error.code === 'validation_error') return 'invalid';
    if (error.code === 'network_error') return 'offline';
    if (error.status === 401) return 'unauthorized';
  }
  return 'failed';
}

/**
 * Planner panel slot: saves the plan (new, changes, or a copy), reopens `/plan?plan=<id>`, warns
 * before leaving with unsaved changes and keeps an anonymous user's route across sign-in.
 */
export function PlannerSave() {
  const t = useTranslations('planner-save');
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [planParam, setPlanParam] = useState<string | null>(null);

  // The plan id of the URL (`/plan?plan=<id>`); read in the browser, after hydration.
  useEffect(() => {
    setPlanParam(new URLSearchParams(window.location.search).get('plan'));
  }, []);

  const waypoints = usePlannerStore((state) => state.waypoints);
  const signature = usePlannerStore((state) => signatureOf(contentOf(state)));
  // Nothing put in the planner yet: the activity alone is not worth a warning.
  const empty = usePlannerStore(
    (state) =>
      state.waypoints.length === 0 && state.camps.length === 0 && state.trip === EMPTY_TRIP,
  );
  const tripInvalid = usePlannerStore((state) => returnBeforeDeparture(state.trip));
  const status = usePlannerStore((state) => state.status);

  const [open, setOpen] = useState<Plan | null>(null);
  const openId = useRef<string | null>(null);
  const [baseline, setBaseline] = useState(EMPTY_SIGNATURE);
  const [dialog, setDialog] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [copied, setCopied] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'private' | 'link'>('private');
  const [nameError, setNameError] = useState<string | null>(null);

  const dirty = signature !== baseline && !empty;
  const canSave = waypoints.length >= 2 && status !== 'loading' && !busy && !tripInvalid;

  // Restores the route an anonymous user had before signing in.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || planParam) return;
    restored.current = true;
    const pending = readPendingRoute();
    if (!pending) return;
    clearPendingRoute();
    usePlannerStore.getState().loadPlan({
      name: '',
      geometry: null,
      ...pending,
    });
  }, [planParam]);

  // Loads the plan of `?plan=<id>`.
  useEffect(() => {
    if (!planParam || openId.current === planParam) return;
    const controller = new AbortController();
    setLoading(true);
    setMessage(null);
    fetchPlan(planParam, controller.signal)
      .then((plan) => {
        usePlannerStore.getState().loadPlan({
          name: plan.name,
          geometry: plan.geometry,
          ...contentOfPlan(plan),
        });
        openId.current = plan.id;
        setOpen(plan);
        setBaseline(signatureOf(contentOfPlan(plan)));
        setShareUrl(plan.share_url);
        setMessage({ kind: 'loaded' });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        openId.current = null;
        setOpen(null);
        setMessage({ kind: 'error', key: errorKey(error) });
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [planParam]);

  // Unsaved changes: the browser asks before the page is left.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const snapshot = useCallback((): PlanContent & Pick<PlanInput, 'geometry'> => {
    const state = usePlannerStore.getState();
    const geometry = state.loadedGeometry ?? state.route?.geometry ?? null;
    return {
      ...contentOf(state),
      geometry: geometry ? { type: 'LineString', coordinates: geometry.coordinates } : null,
    };
  }, []);

  function goToLogin() {
    storePendingRoute(contentOf(usePlannerStore.getState()));
    const prefix = locale === routing.defaultLocale ? '' : `/${locale}`;
    const path = window.location.pathname;
    const here = `${prefix && path.startsWith(prefix) ? path.slice(prefix.length) || '/' : path}${window.location.search}`;
    navigate(`${prefix}/login?next=${encodeURIComponent(here)}`);
  }

  function afterSave(plan: Plan, kind: 'saved' | 'updated') {
    openId.current = plan.id;
    setOpen(plan);
    setBaseline(signatureOf(contentOfPlan(plan)));
    setShareUrl(plan.share_url);
    setMessage({ kind });
    setCopied(false);
    void queryClient.invalidateQueries({ queryKey: plansKey });
  }

  function openDialog() {
    setName(open?.name ?? '');
    setDescription(open?.description ?? '');
    setVisibility('private');
    setNameError(null);
    setDialog(true);
  }

  async function submitNew(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > NAME_MAX) {
      setNameError(t('dialog.nameError', { max: NAME_MAX }));
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const plan = await createPlan({
        ...snapshot(),
        name: trimmed,
        description: description.trim() || null,
        visibility,
      });
      setDialog(false);
      afterSave(plan, 'saved');
      window.history.replaceState(null, '', `?plan=${encodeURIComponent(plan.id)}`);
      setPlanParam(plan.id);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setDialog(false);
        goToLogin();
        return;
      }
      setDialog(false);
      setMessage({ kind: 'error', key: errorKey(error) });
    } finally {
      setBusy(false);
    }
  }

  async function saveChanges() {
    if (!open) return;
    setBusy(true);
    setMessage(null);
    try {
      afterSave(await updatePlan(open.id, snapshot()), 'updated');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        goToLogin();
        return;
      }
      setMessage({ kind: 'error', key: errorKey(error) });
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section aria-labelledby="planner-save-heading" className="space-y-3">
      <h2 id="planner-save-heading" className="text-lg font-semibold">
        {open ? open.name : t('title')}
      </h2>
      {loading ? <p role="status">{t('loading')}</p> : null}
      {message?.kind === 'error' ? (
        <Callout variant="critical" title={t(`errors.${message.key}`)}>
          {message.key === 'unauthorized' ? (
            <Button type="button" variant="secondary" onClick={goToLogin}>
              {t('login')}
            </Button>
          ) : null}
        </Callout>
      ) : null}
      {message && message.kind !== 'error' && message.kind !== 'loaded' ? (
        <p role="status" className="font-medium">
          {t(`status.${message.kind}`)}
        </p>
      ) : null}
      {dirty ? (
        <p role="status" className="text-sm text-text-muted">
          {t('unsaved')}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {open ? (
          <>
            <Button type="button" disabled={!canSave || !dirty} onClick={() => void saveChanges()}>
              {t('saveChanges')}
            </Button>
            <Button type="button" variant="secondary" disabled={!canSave} onClick={openDialog}>
              {t('saveAsNew')}
            </Button>
          </>
        ) : (
          <Button type="button" disabled={!canSave} onClick={openDialog}>
            {t('save')}
          </Button>
        )}
      </div>
      {shareUrl && open?.visibility === 'link' ? (
        <div className="space-y-2">
          <p className="text-sm break-all">{shareUrl}</p>
          <Button type="button" variant="secondary" onClick={() => void copyLink()}>
            {copied ? t('copied') : t('copyLink')}
          </Button>
        </div>
      ) : null}
      {open ? <PlanShare planId={open.id} /> : null}
      <Dialog
        open={dialog}
        onOpenChange={setDialog}
        title={open ? t('saveAsNew') : t('dialog.title')}
        closeLabel={t('dialog.close')}
      >
        <form
          onSubmit={(event) => void submitNew(event)}
          noValidate
          className="flex flex-col gap-4"
        >
          <Input
            label={t('dialog.name')}
            value={name}
            maxLength={NAME_MAX}
            required
            error={nameError ?? undefined}
            onChange={(event) => setName(event.target.value)}
          />
          <div className="flex flex-col gap-1">
            <label htmlFor="planner-save-description" className="font-medium">
              {t('dialog.description')}
            </label>
            <textarea
              id="planner-save-description"
              value={description}
              maxLength={DESCRIPTION_MAX}
              rows={3}
              onChange={(event) => setDescription(event.target.value)}
              className="rounded-md border border-border-strong bg-surface p-3 text-base text-text"
            />
          </div>
          <div className="flex flex-col gap-2">
            <SegmentedControl
              label={t('dialog.visibility')}
              value={visibility}
              onValueChange={(value) => setVisibility(value === 'link' ? 'link' : 'private')}
              options={[
                { value: 'private', label: t('dialog.private') },
                { value: 'link', label: t('dialog.link') },
              ]}
            />
            {visibility === 'link' ? (
              <p className="text-sm text-text-muted">{t('dialog.linkExplanation')}</p>
            ) : (
              <p className="text-sm text-text-muted">{t('dialog.privateExplanation')}</p>
            )}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDialog(false)}>
              {t('dialog.cancel')}
            </Button>
            <Button type="submit" disabled={busy}>
              {t('dialog.submit')}
            </Button>
          </div>
        </form>
      </Dialog>
    </section>
  );
}
