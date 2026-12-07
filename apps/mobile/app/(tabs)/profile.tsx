import type { ReactNode } from 'react';

import { Placeholder } from '@/components/Placeholder';
import { Settings } from '@/components/Settings';

export default function Profile(): ReactNode {
  return (
    <Placeholder screen="profile">
      <Settings />
    </Placeholder>
  );
}
