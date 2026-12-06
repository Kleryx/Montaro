import type { Meta, StoryObj } from '@storybook/react-vite';

import { Select } from '../Select';

const meta = {
  title: 'Componente/Select',
  component: Select,
  args: {
    label: 'Activitate',
    defaultValue: 'hiking',
    options: [
      { value: 'hiking', label: 'Drumeție' },
      { value: 'running', label: 'Alergare' },
    ],
  },
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
