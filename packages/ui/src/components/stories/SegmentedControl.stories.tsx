import type { Meta, StoryObj } from '@storybook/react-vite';

import { SegmentedControl } from '../SegmentedControl';

const meta = {
  title: 'Componente/SegmentedControl',
  component: SegmentedControl,
  args: {
    label: 'Stil hartă',
    value: 'topo',
    onValueChange: () => undefined,
    options: [
      { value: 'topo', label: 'Topo' },
      { value: 'satellite', label: 'Satelit' },
      { value: 'winter', label: 'Iarnă' },
    ],
  },
} satisfies Meta<typeof SegmentedControl>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
