import type { Meta, StoryObj } from '@storybook/react-vite';

import { Button } from '../Button';
import { inThemes, onMap } from './map-backdrop';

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

const glassArgs = { variant: 'glass', size: 'xl', children: 'Offline' } as const;
const glassPrimaryArgs = { variant: 'glassPrimary', size: 'xl', children: 'Vezi traseul' } as const;

export const GlassLight: Story = { args: glassArgs, decorators: [onMap], ...inThemes.light };
export const GlassDark: Story = { args: glassArgs, decorators: [onMap], ...inThemes.dark };
export const GlassSun: Story = { args: glassArgs, decorators: [onMap], ...inThemes.sun };
export const GlassPrimaryLight: Story = {
  args: glassPrimaryArgs,
  decorators: [onMap],
  ...inThemes.light,
};
export const GlassPrimaryDark: Story = {
  args: glassPrimaryArgs,
  decorators: [onMap],
  ...inThemes.dark,
};
export const GlassPrimarySun: Story = {
  args: glassPrimaryArgs,
  decorators: [onMap],
  ...inThemes.sun,
};
