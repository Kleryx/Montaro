import type { Meta, StoryObj } from '@storybook/react-vite';

import { FilterChip } from '../FilterChip';

const meta = {
  title: 'Componente/FilterChip',
  component: FilterChip,
  args: { label: 'Cu copii', selected: false, onSelectedChange: () => undefined, count: 12 },
} satisfies Meta<typeof FilterChip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Selected: Story = { args: { selected: true } };
