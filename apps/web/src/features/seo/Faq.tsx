import type { FaqItem } from './text';

/** The visible questions; the `FAQPage` data repeats exactly these texts. */
export function Faq({ heading, items }: { heading: string; items: readonly FaqItem[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="faq-heading" className="flex flex-col gap-3">
      <h2 id="faq-heading" className="text-xl font-bold">
        {heading}
      </h2>
      <dl className="flex flex-col gap-3">
        {items.map((item) => (
          <div key={item.question} className="rounded-md border border-border bg-surface p-3">
            <dt className="font-bold">{item.question}</dt>
            <dd className="mt-1 text-text-muted">{item.answer}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
