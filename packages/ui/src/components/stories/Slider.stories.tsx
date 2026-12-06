import type { Meta, StoryObj } from '@storybook/react-vite';

import { Slider } from '../Slider';

const meta = {
  title: 'Componente/Slider',
  component: Slider,
  args: {
    label: 'Lungime maximă',
    defaultValue: [12],
    min: 0,
    max: 40,
    formatValue: (v: number) => `${v} km`,
  },
} satisfies Meta<typeof Slider>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
