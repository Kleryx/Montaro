'use client';

import { GroupForm } from './GroupForm';
import { GroupsGate } from './GroupsGate';

export function NewGroupPage({ planId }: { planId: string | null }) {
  const next = planId ? `/groups/new?plan=${encodeURIComponent(planId)}` : '/groups/new';
  return <GroupsGate next={next}>{() => <GroupForm planId={planId} />}</GroupsGate>;
}
