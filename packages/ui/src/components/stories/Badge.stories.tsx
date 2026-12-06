import type { Meta, StoryObj } from '@storybook/react-vite';

import { Badge } from '../Badge';

const meta = {
  title: 'Componente/Badge',
  component: Badge,
  args: { children: 'Închis sezonier', tone: 'warning' },
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Warning: Story = {};
export const Brand: Story = { args: { tone: 'brand', children: 'Verificat' } };
