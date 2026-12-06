import type { Meta, StoryObj } from '@storybook/react-vite';

import { Input } from '../Input';

const meta = {
  title: 'Componente/Input',
  component: Input,
  args: { label: 'Nume afișat', hint: 'Între 2 și 50 de caractere' },
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithError: Story = { args: { error: 'Câmpul e obligatoriu' } };
