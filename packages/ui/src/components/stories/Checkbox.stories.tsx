import type { Meta, StoryObj } from '@storybook/react-vite';

import { Checkbox } from '../Checkbox';

const meta = {
  title: 'Componente/Checkbox',
  component: Checkbox,
  args: { label: 'Doar trasee marcate' },
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Checked: Story = { args: { defaultChecked: true } };
