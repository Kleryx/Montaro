import type { Meta, StoryObj } from '@storybook/react-vite';

import { Button } from '../Button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '../DropdownMenu';

const meta = {
  title: 'Componente/DropdownMenu',
  component: DropdownMenu,
  args: { defaultOpen: true },
  render: (args) => (
    <DropdownMenu {...args}>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary">Temă</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>Temă</DropdownMenuLabel>
        <DropdownMenuRadioGroup value="light">
          <DropdownMenuRadioItem value="light">Luminoasă</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">Întunecată</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="sun">Soare</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">Sistem</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
} satisfies Meta<typeof DropdownMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {};
