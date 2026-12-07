import type { ReactNode } from 'react';

/** Centred column with the page heading shared by every auth screen. */
export function AuthShell({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-8">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">{title}</h1>
        {intro ? <p className="text-text-muted">{intro}</p> : null}
      </header>
      {children}
    </section>
  );
}
