import { useTranslations } from 'next-intl';
import type { CSSProperties } from 'react';

export const RULE_KEYS = ['respect', 'safety', 'privacy', 'spam', 'reports'] as const;

/** The community rules, in the language of the page. Used by the rules page and the dialog. */
export function RulesContent({ summary = false }: { summary?: boolean }) {
  const t = useTranslations('community-safety');
  return (
    <div className="space-y-3">
      <p>{t('rules.intro')}</p>
      <ol className="space-y-2">
        {RULE_KEYS.map((key, index) => (
          <li
            key={key}
            className="community-rise flex items-start gap-3 rounded-xl bg-surface-muted p-3"
            style={{ '--community-delay': `${index * 40}ms` } as CSSProperties}
          >
            <span
              aria-hidden="true"
              className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-bold text-on-brand"
            >
              {index + 1}
            </span>
            <span className="min-w-0">
              <strong>{t(`rules.items.${key}.title`)}</strong>
              {summary ? null : <span> {t(`rules.items.${key}.text`)}</span>}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
