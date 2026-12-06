import type { Meta, StoryObj } from '@storybook/react-vite';

import { Skeleton } from '../Skeleton';

const meta = {
  title: 'Componente/Skeleton',
  component: Skeleton,
  args: { className: 'h-6 w-64', label: 'Se încarcă…' },
} satisfies Meta<typeof Skeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
