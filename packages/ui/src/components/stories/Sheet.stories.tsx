import type { Meta, StoryObj } from '@storybook/react-vite';

import { Sheet } from '../Sheet';
import { inThemes, onMap } from './map-backdrop';

const meta = {
  title: 'Componente/Sheet',
  component: Sheet,
  args: {
    title: 'Traseu',
    open: true,
    onOpenChange: () => undefined,
    snap: 50,
    onSnapChange: () => undefined,
    expandLabel: 'Mărește',
    collapseLabel: 'Micșorează',
    closeLabel: 'Închide',
    children: 'Detalii traseu',
  },
} satisfies Meta<typeof Sheet>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Half: Story = {};

const glassArgs = { variant: 'glass', title: 'Bușteni – Vârful Omu' } as const;

export const GlassLight: Story = { args: glassArgs, decorators: [onMap], ...inThemes.light };
export const GlassDark: Story = { args: glassArgs, decorators: [onMap], ...inThemes.dark };
export const GlassSun: Story = { args: glassArgs, decorators: [onMap], ...inThemes.sun };
