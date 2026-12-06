import type { Meta, StoryObj } from '@storybook/react-vite';

import { Button } from '../Button';

const meta = {
  title: 'Componente/Button',
  component: Button,
  args: { children: 'Salvează traseul' },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = {};
export const Secondary: Story = { args: { variant: 'secondary' } };
export const Danger: Story = { args: { variant: 'danger', children: 'Șterge' } };
