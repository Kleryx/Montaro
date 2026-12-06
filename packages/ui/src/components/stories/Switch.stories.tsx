import type { Meta, StoryObj } from '@storybook/react-vite';

import { Switch } from '../Switch';

const meta = {
  title: 'Componente/Switch',
  component: Switch,
  args: { label: 'Relief 3D' },
} satisfies Meta<typeof Switch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
