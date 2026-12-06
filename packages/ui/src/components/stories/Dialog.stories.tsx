import type { Meta, StoryObj } from '@storybook/react-vite';

import { Dialog } from '../Dialog';

const meta = {
  title: 'Componente/Dialog',
  component: Dialog,
  args: {
    title: 'Șterge traseul',
    description: 'Acțiunea nu poate fi anulată.',
    closeLabel: 'Închide',
    defaultOpen: true,
    children: 'Conținut',
  } as never,
} satisfies Meta<typeof Dialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {};
