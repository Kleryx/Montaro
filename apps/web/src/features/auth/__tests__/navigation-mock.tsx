import type { ComponentProps } from 'react';
import { vi } from 'vitest';

export const replace = vi.fn();

export function Link({ href, children, ...props }: ComponentProps<'a'> & { href: string }) {
  return (
    <a href={href} {...props}>
      {children}
    </a>
  );
}

export function useRouter() {
  return { replace, push: vi.fn() };
}
