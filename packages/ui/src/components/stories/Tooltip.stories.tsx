import type { Meta, StoryObj } from '@storybook/react-vite';

import { Button } from '../Button';
import { Tooltip, TooltipProvider } from '../Tooltip';

const meta = {
  title: 'Componente/Tooltip',
  component: Tooltip,
  args: {
    content: 'Durata estimată după DIN 33466',
    open: true,
    children: <Button variant="ghost">Durată</Button>,
  },
  decorators: [(Story) => <TooltipProvider>{Story()}</TooltipProvider>],
} satisfies Meta<typeof Tooltip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {};
