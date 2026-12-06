import type { Meta, StoryObj } from '@storybook/react-vite';

import { Card } from '../Card';

const meta = {
  title: 'Componente/Card',
  component: Card,
  args: { title: 'Cabana Omu', children: 'Altitudine 2505 m' },
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
