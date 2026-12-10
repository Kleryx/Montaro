'use client';

import { Button, cn } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { GUIDE_STEP_COUNT, markGuideSeen, readGuideSeen } from './guideStorage';

const STEP_NUMBERS = Array.from({ length: GUIDE_STEP_COUNT }, (_, i) => i + 1);

/**
 * Step-by-step cards on how to build a tour (#684). They open on the first visit (the browser
 * remembers it was seen) and again from the „Cum funcționează” button; Escape or „Închide” closes.
 */
export function PlannerGuide() {
  const t = useTranslations('planner');
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const cardRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);

  // First visit: read the flag after mount (the server cannot know it), then remember it was shown.
  useEffect(() => {
    if (readGuideSeen()) return;
    markGuideSeen();
    setOpen(true);
  }, []);

  // Focus moves into the card when it opens, and back to the button when it closes.
  useEffect(() => {
    if (open) cardRef.current?.focus();
    else if (restoreFocus.current) {
      restoreFocus.current = false;
      triggerRef.current?.focus();
    }
  }, [open, step]);

  function show() {
    setStep(0);
    setOpen(true);
  }

  function close() {
    restoreFocus.current = true;
    setOpen(false);
  }

  const last = step === GUIDE_STEP_COUNT - 1;
  const n = step + 1;

  return (
    <>
      <Button
        ref={triggerRef}
        variant="secondary"
        aria-expanded={open}
        aria-controls="planner-guide"
        onClick={() => (open ? close() : show())}
      >
        {t('guide.open')}
      </Button>
      {open ? (
        <section
          id="planner-guide"
          ref={cardRef}
          tabIndex={-1}
          aria-labelledby="planner-guide-title"
          className="basis-full space-y-3 rounded-lg border border-border bg-surface p-4 shadow-raised"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              close();
            }
          }}
        >
          <p className="text-sm font-medium text-text-muted">
            {t('guide.progress', { n, total: GUIDE_STEP_COUNT })}
          </p>
          {/* Every step sits in the same grid cell; the hidden copies give the card the height of the
              longest step, so moving between steps never shifts the content around it. */}
          <div className="grid">
            <div className="space-y-3 [grid-area:1/1]">
              <h2 id="planner-guide-title" className="text-lg font-semibold">
                {t(`guide.steps.${n}.title`)}
              </h2>
              <p aria-live="polite">{t(`guide.steps.${n}.body`)}</p>
            </div>
            {STEP_NUMBERS.map((i) => (
              <div key={i} aria-hidden="true" className="invisible space-y-3 [grid-area:1/1]">
                <p className="text-lg font-semibold">{t(`guide.steps.${i}.title`)}</p>
                <p>{t(`guide.steps.${i}.body`)}</p>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={step === 0} onClick={() => setStep(step - 1)}>
              {t('guide.back')}
            </Button>
            {/* „Următorul” and „Închide ghidul” share one cell, sized for the wider of the two. */}
            <span className="inline-grid">
              <Button
                onClick={() => setStep(step + 1)}
                aria-hidden={last}
                tabIndex={last ? -1 : undefined}
                className={cn('[grid-area:1/1]', last && 'invisible')}
              >
                {t('guide.next')}
              </Button>
              <Button
                onClick={close}
                aria-hidden={!last}
                tabIndex={last ? undefined : -1}
                className={cn('[grid-area:1/1]', !last && 'invisible')}
              >
                {t('guide.done')}
              </Button>
            </span>
            {/* Kept in place on the last step, only hidden, so the row keeps its size. */}
            <Button
              variant="ghost"
              onClick={close}
              aria-hidden={last}
              tabIndex={last ? -1 : undefined}
              className={last ? 'invisible' : undefined}
            >
              {t('guide.close')}
            </Button>
          </div>
        </section>
      ) : null}
    </>
  );
}
