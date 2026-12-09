import type { Meta, StoryObj } from '@storybook/react-vite';

import { FilterChip } from '../FilterChip';
import { inThemes, onMap } from './map-backdrop';

const meta = {
  title: 'Componente/FilterChip',
  component: FilterChip,
  args: { label: 'Cu copii', selected: false, onSelectedChange: () => undefined, count: 12 },
} satisfies Meta<typeof FilterChip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Selected: Story = { args: { selected: true } };
export const WithLevel: Story = { args: { label: 'Solicitant', level: 3 } };
export const WithLevelSelected: Story = { args: { label: 'Ușor', level: 1, selected: true } };

const glassArgs = { variant: 'glass', tone: 'onLight', label: 'Ușor', count: undefined } as const;
const glassSelectedArgs = { ...glassArgs, label: 'Toate', selected: true } as const;

export const GlassLight: Story = { args: glassArgs, decorators: [onMap], ...inThemes.light };
export const GlassDark: Story = { args: glassArgs, decorators: [onMap], ...inThemes.dark };
export const GlassSun: Story = { args: glassArgs, decorators: [onMap], ...inThemes.sun };
export const GlassSelectedLight: Story = {
  args: glassSelectedArgs,
  decorators: [onMap],
  ...inThemes.light,
};
export const GlassSelectedDark: Story = {
  args: glassSelectedArgs,
  decorators: [onMap],
  ...inThemes.dark,
};
export const GlassSelectedSun: Story = {
  args: glassSelectedArgs,
  decorators: [onMap],
  ...inThemes.sun,
};
