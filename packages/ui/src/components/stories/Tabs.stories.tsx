import type { Meta, StoryObj } from '@storybook/react-vite';

import { Tabs } from '../Tabs';
import { inThemes, onMap } from './map-backdrop';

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

const navArgs: Story['args'] = {
  variant: 'floating',
  label: 'Navigare principală',
  className: 'w-[346px]',
  items: [
    { value: 'map', label: 'Hartă', content: null },
    { value: 'trails', label: 'Trasee', content: null },
    { value: 'saved', label: 'Salvate', content: null },
    { value: 'profile', label: 'Profil', content: null },
  ],
};

export const FloatingNavLight: Story = { args: navArgs, decorators: [onMap], ...inThemes.light };
export const FloatingNavDark: Story = { args: navArgs, decorators: [onMap], ...inThemes.dark };
export const FloatingNavSun: Story = { args: navArgs, decorators: [onMap], ...inThemes.sun };
