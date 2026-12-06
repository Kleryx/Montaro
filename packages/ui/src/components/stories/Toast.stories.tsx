import type { Meta, StoryObj } from '@storybook/react-vite';

import { Toast, ToastProvider } from '../Toast';

const meta = {
  title: 'Componente/Toast',
  component: Toast,
  args: {
    title: 'Traseu salvat',
    open: true,
    onOpenChange: () => undefined,
    closeLabel: 'Închide',
  },
  decorators: [(Story) => <ToastProvider label="Notificări">{Story()}</ToastProvider>],
} satisfies Meta<typeof Toast>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Info: Story = {};
export const Critical: Story = { args: { variant: 'critical', title: 'Nu s-a putut salva' } };
