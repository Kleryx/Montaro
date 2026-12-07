/** Where a glass surface sits: `onLight` over bright map areas, `onDark` over dark ones. */
export type GlassTone = 'auto' | 'onLight' | 'onDark';

const tones: Record<GlassTone, string> = {
  auto: '',
  onLight: 'mt-glass-on-light',
  onDark: 'mt-glass-on-dark',
};

/**
 * Classes for the glass material (variables and utilities come from @montaro/tokens/tokens.css).
 * The Sun theme and `prefers-reduced-transparency: reduce` turn them into opaque panels.
 */
export function glassClasses(tone: GlassTone = 'auto'): string {
  return `mt-glass ${tones[tone]}`.trim();
}
