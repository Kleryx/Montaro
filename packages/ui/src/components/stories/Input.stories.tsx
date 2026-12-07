import type { Meta, StoryObj } from '@storybook/react-vite';

import { Input } from '../Input';
import { inThemes, onMap } from './map-backdrop';

const meta = {
  title: 'Componente/Input',
  component: Input,
  args: { label: 'Nume afișat', hint: 'Între 2 și 50 de caractere' },
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithError: Story = { args: { error: 'Câmpul e obligatoriu' } };

const searchArgs = {
  variant: 'search',
  label: 'Caută',
  hint: undefined,
  placeholder: 'Caută trasee, vârfuri, cabane',
  className: 'w-80',
} as const;

export const SearchLight: Story = { args: searchArgs, decorators: [onMap], ...inThemes.light };
export const SearchDark: Story = { args: searchArgs, decorators: [onMap], ...inThemes.dark };
export const SearchSun: Story = { args: searchArgs, decorators: [onMap], ...inThemes.sun };
