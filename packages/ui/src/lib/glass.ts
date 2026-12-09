/** Where a glass surface sits: `onLight` over bright map areas, `onDark` over dark ones. */
export type GlassTone = 'auto' | 'onLight' | 'onDark';

const tones: Record<GlassTone, string> = {
  auto: '',
  onLight: 'mt-glass-on-light',
  onDark: 'mt-glass-on-dark',
};

/**
 * Classes for surfaces that float over the map (variables and utilities come from
 * @montaro/tokens/tokens.css). They were glass; since #604 they are opaque in every theme.
 */
export function glassClasses(tone: GlassTone = 'auto'): string {
  return `mt-glass ${tones[tone]}`.trim();
}
