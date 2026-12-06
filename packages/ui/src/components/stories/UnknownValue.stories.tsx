import type { Meta, StoryObj } from '@storybook/react-vite';

import { UnknownValue } from '../UnknownValue';

const meta = {
  title: 'Componente/UnknownValue',
  component: UnknownValue,
  args: { label: 'necunoscut' },
} satisfies Meta<typeof UnknownValue>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
