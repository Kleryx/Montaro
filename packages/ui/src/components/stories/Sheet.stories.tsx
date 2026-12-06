import type { Meta, StoryObj } from '@storybook/react-vite';

import { Sheet } from '../Sheet';

const meta = {
  title: 'Componente/Sheet',
  component: Sheet,
  args: {
    title: 'Traseu',
    open: true,
    onOpenChange: () => undefined,
    snap: 50,
    onSnapChange: () => undefined,
    expandLabel: 'Mărește',
    collapseLabel: 'Micșorează',
    closeLabel: 'Închide',
    children: 'Detalii traseu',
  },
} satisfies Meta<typeof Sheet>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Half: Story = {};
