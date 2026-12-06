import { markingLabel } from '@montaro/geo';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { MarkingBadge } from './MarkingBadge';

const meta = {
  title: 'Componente/MarkingBadge',
  component: MarkingBadge,
  args: {
    marking: { shape: 'stripe', color: 'red' },
    label: markingLabel({ shape: 'stripe', color: 'red' }, 'ro'),
  },
} satisfies Meta<typeof MarkingBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RedStripe: Story = {};
export const BlueCrossSymbolOnly: Story = {
  args: {
    marking: { shape: 'cross', color: 'blue' },
    label: markingLabel({ shape: 'cross', color: 'blue' }, 'ro'),
    showLabel: false,
  },
};
export const Unknown: Story = { args: { marking: null, label: markingLabel(null, 'ro') } };
