import { setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';

import { AccountGate } from '@/features/account/AccountGate';

export default async function AccountLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AccountGate>{children}</AccountGate>;
}
