'use client';

import { Button, Dialog, Input } from '@montaro/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { Locale } from '@/i18n/routing';

import { collectionUrl } from './collectionLink';

/** Shown after creating a link-shareable collection: the link, "Copy link" and "Close". */
export function ShareLinkDialog({
  collectionId,
  onClose,
}: {
  collectionId: string | null;
  onClose: () => void;
}) {
  const t = useTranslations('collections');
  const locale = useLocale() as Locale;
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const url = collectionId ? collectionUrl(collectionId, locale) : '';

  function close() {
    setState('idle');
    onClose();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setState('copied');
    } catch {
      setState('failed');
    }
  }

  return (
    <Dialog
      open={collectionId !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={t('share.title')}
      closeLabel={t('share.close')}
    >
      <div className="flex flex-col gap-4">
        <p>{t('share.text')}</p>
        <Input
          label={t('share.link')}
          readOnly
          value={url}
          onFocus={(event) => event.currentTarget.select()}
        />
        <p role="status" className="text-sm text-text-muted">
          {state === 'copied' ? t('list.copied') : null}
        </p>
        {state === 'failed' ? (
          <p role="alert" className="font-medium text-critical-text">
            {t('errors.copyFailed')} {t('share.selectManually')}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={close}>
            {t('share.close')}
          </Button>
          <Button type="button" onClick={() => void copy()}>
            {t('list.copyLink')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
