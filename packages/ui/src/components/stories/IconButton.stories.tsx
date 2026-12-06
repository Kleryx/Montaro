import type { Meta, StoryObj } from '@storybook/react-vite';

import { IconButton } from '../IconButton';

const meta = {
  title: 'Componente/IconButton',
  component: IconButton,
  args: { label: 'Închide', icon: '✕' },
} satisfies Meta<typeof IconButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
