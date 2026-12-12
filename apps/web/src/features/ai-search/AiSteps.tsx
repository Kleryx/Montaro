'use client';

import { useTranslations } from 'next-intl';

import '../search/search.css';
import type { AiStepEvent } from './api';

/** Folds the events of the stream into one row per step, in the order the API reported them. */
export function applyStep(steps: AiStepEvent[], event: AiStepEvent): AiStepEvent[] {
  const index = steps.findIndex((step) => step.step === event.step);
  if (index < 0) return [...steps, event];
  // A step keeps what it said while running (the area asked for) unless the new event overrides it.
  return steps.map((step, i) => (i === index ? { ...step, ...event } : step));
}

/** Contour lines of a mountain, drawn behind the steps; they pulse while the API works. */
function Contours({ working }: { working: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className="mt-contours"
      data-working={working ? 'true' : 'false'}
      viewBox="0 0 400 200"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
    >
      <path d="M0 170c60-10 90-60 150-60s70 40 130 20 80-70 120-60" />
      <path d="M0 150c60-10 90-52 150-52s70 34 130 15 80-62 120-52" />
      <path d="M0 130c60-10 90-44 150-44s70 28 130 10 80-54 120-44" />
      <path d="M0 110c60-10 90-36 150-36s70 22 130 5 80-46 120-36" />
      <path d="M0 90c60-10 90-28 150-28s70 16 130 0 80-38 120-28" />
      <path d="M0 190c60-10 90-68 150-68s70 46 130 25 80-78 120-68" />
    </svg>
  );
}

function StateIcon({ status }: { status: AiStepEvent['status'] }) {
  if (status === 'running') {
    return (
      <span
        aria-hidden="true"
        className="mt-step-spin size-5 shrink-0 rounded-full border-2 border-[color:var(--glow-b)] border-t-transparent"
      />
    );
  }
  if (status === 'error') {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="mt-step-check size-5 shrink-0 text-[#c0392b]"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      >
        <circle cx="12" cy="12" r="10" strokeWidth="2" />
        <path d="M8.5 8.5l7 7M15.5 8.5l-7 7" />
      </svg>
    );
  }
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="mt-step-check size-5 shrink-0 text-[#2f8a3c] in-data-[theme=dark]:text-[#94f477]"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="10" strokeWidth="2" />
      <path d="M7.5 12.5l3 3 6-6.5" />
    </svg>
  );
}

export interface AiStepsProps {
  steps: AiStepEvent[];
  /** The request is still open. */
  working: boolean;
  /** The text of a failed step, as the page words the error. */
  errorText: (step: AiStepEvent) => string;
  sortLabel: (sort: string) => string;
}

/**
 * The steps the API really took, one row each. A row appears when the API reports the step, shimmers
 * while it runs, gets a tick when it is done and turns red with the real error when it fails.
 * Nothing here is estimated: no percentage, no step the API did not report.
 */
export function AiSteps({ steps, working, errorText, sortLabel }: AiStepsProps) {
  const t = useTranslations('ai-search');

  function text(step: AiStepEvent): string {
    const name = step.name ?? '';
    switch (step.step) {
      case 'understand':
        if (step.status === 'running') return t('steps.understand.running');
        return step.cached ? t('steps.understand.cached') : t('steps.understand.done');
      case 'area':
        if (step.status === 'running') return t('steps.area.running', { name });
        return step.found === false
          ? t('steps.area.notFound', { name })
          : t('steps.area.found', { name });
      case 'filter':
        if (step.status === 'running') return t('steps.filter.running');
        return step.has_more
          ? t('steps.filter.doneMore', { count: step.count ?? 0 })
          : t('steps.filter.done', { count: step.count ?? 0 });
      case 'sort':
        return t('steps.sort.done', { sort: sortLabel(step.sort ?? '') });
    }
  }

  if (steps.length === 0 && !working) return null;
  return (
    <section
      aria-labelledby="ai-steps-title"
      aria-busy={working}
      className="mt-ai-glass relative isolate overflow-hidden rounded-2xl p-4"
    >
      <Contours working={working} />
      <h2 id="ai-steps-title" className="mb-2 text-sm font-semibold text-text-muted">
        {working ? <span className="mt-shimmer">{t('steps.working')}</span> : t('steps.title')}
      </h2>
      <ol aria-live="polite" className="m-0 flex list-none flex-col gap-2 p-0">
        {steps.map((step) => (
          <li
            key={step.step}
            data-status={step.status}
            className="mt-step flex min-h-7 items-start gap-3"
          >
            <span className="mt-0.5">
              <StateIcon status={step.status} />
            </span>
            {step.status === 'error' ? (
              <span className="font-medium text-[#c0392b] in-data-[theme=dark]:text-[#ff8a7a]">
                {t('steps.failed', { message: errorText(step) })}
              </span>
            ) : (
              <span className={step.status === 'running' ? 'mt-shimmer font-medium' : 'font-medium'}>
                {text(step)}
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
