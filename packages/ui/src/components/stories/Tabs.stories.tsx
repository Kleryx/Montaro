import type { Meta, StoryObj } from '@storybook/react-vite';

import { Tabs } from '../Tabs';

const meta = {
  title: 'Componente/Tabs',
  component: Tabs,
  args: {
    label: 'Detalii traseu',
    items: [
      { value: 'a', label: 'Prezentare', content: 'Rezumat' },
      { value: 'b', label: 'Vreme', content: 'Prognoză' },
    ],
  },
} satisfies Meta<typeof Tabs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
