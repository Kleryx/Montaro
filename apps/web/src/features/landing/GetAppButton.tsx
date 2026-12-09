import { getTranslations } from 'next-intl/server';

/**
 * "Get the app" (#680): a pill with a small phone drawn in CSS that rises and tilts on hover or
 * focus. The mobile app is not published, so the button only scrolls to the section that says it
 * is coming soon; there is no store link.
 */
export async function GetAppButton({ className }: { className: string }) {
  const t = await getTranslations('landing');
  return (
    <a href="#landing-app" className={`${className} group relative overflow-visible`}>
      <span
        aria-hidden="true"
        className="relative flex h-6 w-4 items-center justify-center rounded-[5px] border-2 border-current transition-transform duration-300 ease-out group-hover:-translate-y-1 group-hover:-rotate-12 group-hover:scale-125 group-focus-visible:-translate-y-1 group-focus-visible:-rotate-12 group-focus-visible:scale-125 motion-reduce:transition-none motion-reduce:group-hover:transform-none motion-reduce:group-focus-visible:transform-none"
      >
        <span className="absolute top-[2px] h-[2px] w-1.5 rounded-full bg-current opacity-70" />
        <span className="h-2 w-2 rounded-[2px] bg-[#E8B400] opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none" />
      </span>
      {t('app.button')}
    </a>
  );
}
