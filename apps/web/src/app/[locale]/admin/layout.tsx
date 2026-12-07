import { setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';

import { AdminGate } from '@/features/admin-shell/AdminGate';

export default async function AdminLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AdminGate>{children}</AdminGate>;
}
