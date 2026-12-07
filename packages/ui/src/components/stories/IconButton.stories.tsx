import type { Meta, StoryObj } from '@storybook/react-vite';

import { IconButton } from '../IconButton';
import { inThemes, onMap } from './map-backdrop';

const meta = {
  title: 'Componente/IconButton',
  component: IconButton,
  args: { label: 'Închide', icon: '✕' },
} satisfies Meta<typeof IconButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

const glassArgs = {
  variant: 'glass',
  tone: 'onLight',
  label: 'Straturi hartă',
  icon: '◇',
} as const;

export const GlassLight: Story = { args: glassArgs, decorators: [onMap], ...inThemes.light };
export const GlassDark: Story = { args: glassArgs, decorators: [onMap], ...inThemes.dark };
export const GlassSun: Story = { args: glassArgs, decorators: [onMap], ...inThemes.sun };
