import { Tooltip as RadixTooltip } from 'radix-ui';
import type { ReactNode } from 'react';

export function TooltipProvider({ children }: { children: ReactNode }) {
  return <RadixTooltip.Provider delayDuration={300}>{children}</RadixTooltip.Provider>;
}

export interface TooltipProps {
  content: string;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/** Extra hint only: never the only place for essential information. */
export function Tooltip({ content, children, ...props }: TooltipProps) {
  return (
    <RadixTooltip.Root {...props}>
      <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content
          sideOffset={6}
          className="z-50 max-w-60 rounded-[10px] bg-[#1b2818] px-2.5 py-1.5 text-[13px] leading-snug font-semibold text-white shadow-[0_8px_24px_rgb(16_24_14/0.25),0_0_0_1px_rgb(255_255_255/0.06)]"
        >
          {content}
          <RadixTooltip.Arrow className="fill-[#1b2818]" width={10} height={5} />
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  );
}
