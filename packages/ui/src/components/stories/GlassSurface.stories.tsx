import type { Meta, StoryObj } from '@storybook/react-vite';

import { GlassSurface } from '../GlassSurface';
import { inThemes, onMap } from './map-backdrop';

const meta = {
  title: 'Componente/GlassSurface',
  component: GlassSurface,
  decorators: [onMap],
  args: { tone: 'onLight', variant: 'control', className: 'px-5 py-3', children: 'Bucegi' },
} satisfies Meta<typeof GlassSurface>;

export default meta;
type Story = StoryObj<typeof meta>;

const sheet = {
  variant: 'sheet',
  tone: 'auto',
  className: 'flex max-w-sm flex-col gap-2 p-5',
  children: (
    <>
      <span className="text-sm">Bucegi · date de exemplu</span>
      <h2 className="text-xl font-bold tracking-[-0.02em]">Bușteni – Vârful Omu</h2>
      <p className="mt-glass-tile rounded-2xl px-3 py-2 text-sm">
        Condiții pe traseu: <strong>necunoscut</strong>
      </p>
    </>
  ),
} as const;

export const ControlLight: Story = { ...inThemes.light };
export const ControlDark: Story = { ...inThemes.dark };
export const ControlSun: Story = { ...inThemes.sun };
export const OnDarkArea: Story = { args: { tone: 'onDark' }, ...inThemes.light };
export const SheetLight: Story = { args: sheet, ...inThemes.light };
export const SheetDark: Story = { args: sheet, ...inThemes.dark };
export const SheetSun: Story = { args: sheet, ...inThemes.sun };
