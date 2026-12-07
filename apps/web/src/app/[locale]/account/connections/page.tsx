import { Connections } from '@/features/account-connections/Connections';

function first(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ connected?: string | string[]; error?: string | string[] }>;
}) {
  const { connected, error } = await searchParams;
  return <Connections connected={first(connected)} error={first(error)} />;
}
