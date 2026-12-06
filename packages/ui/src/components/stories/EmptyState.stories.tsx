import type { Meta, StoryObj } from '@storybook/react-vite';

import { EmptyState } from '../EmptyState';

const meta = {
  title: 'Componente/EmptyState',
  component: EmptyState,
  args: { title: 'Niciun traseu salvat', description: 'Salvează trasee ca să le găsești aici.' },
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
