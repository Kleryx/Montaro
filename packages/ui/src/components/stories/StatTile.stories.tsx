import type { Meta, StoryObj } from '@storybook/react-vite';

import { StatTile } from '../StatTile';

const meta = {
  title: 'Componente/StatTile',
  component: StatTile,
  args: { label: 'Urcare', value: 850, unit: 'm', unknownLabel: 'necunoscut' },
} satisfies Meta<typeof StatTile>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Known: Story = {};
export const Unknown: Story = { args: { value: null } };
