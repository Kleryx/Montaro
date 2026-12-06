import type { Meta, StoryObj } from '@storybook/react-vite';

import { Callout } from '../Callout';

const meta = {
  title: 'Componente/Callout',
  component: Callout,
  args: { title: 'Atenție la vreme', children: 'Furtuni după-amiaza.' },
} satisfies Meta<typeof Callout>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Info: Story = { args: { variant: 'info' } };
export const Warning: Story = { args: { variant: 'warning' } };
export const Critical: Story = { args: { variant: 'critical', title: 'Traseu închis' } };
