import { useTranslations } from 'next-intl';

export const RULE_KEYS = ['respect', 'safety', 'privacy', 'spam', 'reports'] as const;

/** The community rules, in the language of the page. Used by the rules page and the dialog. */
export function RulesContent({ summary = false }: { summary?: boolean }) {
  const t = useTranslations('community-safety');
  return (
    <div className="space-y-3">
      <p>{t('rules.intro')}</p>
      <ol className="list-decimal space-y-2 pl-6">
        {RULE_KEYS.map((key) => (
          <li key={key}>
            <strong>{t(`rules.items.${key}.title`)}</strong>
            {summary ? null : <span> {t(`rules.items.${key}.text`)}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
