import { buildTokensCss, type ThemeName } from '@montaro/tokens';

/** The body of an at-rule block such as `@media (...)`. */
function atRuleBody(css: string, prelude: string): string {
  const start = css.indexOf(`${prelude} {`);
  if (start < 0) throw new Error(`Missing ${prelude}`);
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    if (css[i] === '}') depth -= 1;
    if (depth === 0) return css.slice(open + 1, i);
  }
  throw new Error(`Unclosed ${prelude}`);
}

/**
 * Loads the real tokens.css into jsdom under `theme`. jsdom does not evaluate the
 * `prefers-reduced-transparency` media feature, so `reducedTransparency` applies its rules directly.
 */
export function applyTokens(
  theme: ThemeName,
  { reducedTransparency = false }: { reducedTransparency?: boolean } = {},
): () => void {
  const css = buildTokensCss();
  const style = document.createElement('style');
  style.textContent = reducedTransparency
    ? `${css}\n${atRuleBody(css, '@media (prefers-reduced-transparency: reduce)')}`
    : css;
  document.head.append(style);
  document.documentElement.dataset.theme = theme;
  return () => {
    style.remove();
    delete document.documentElement.dataset.theme;
  };
}

export interface GlassLook {
  backdropFilter: string;
  backgroundColor: string;
  backgroundImage: string;
}

export function glassLook(element: Element): GlassLook {
  const style = getComputedStyle(element);
  return {
    backdropFilter: style.getPropertyValue('backdrop-filter'),
    backgroundColor: style.backgroundColor,
    backgroundImage: style.getPropertyValue('background-image'),
  };
}

/** True for a colour with no transparency (`rgb(...)`, or `rgba(...)` with alpha 1). */
export function isOpaqueColour(colour: string): boolean {
  const rgba = /^rgba\(\s*\d+,\s*\d+,\s*\d+,\s*([\d.]+)\s*\)$/.exec(colour);
  if (rgba) return Number(rgba[1]) === 1;
  return /^rgb\(\s*\d+,\s*\d+,\s*\d+\s*\)$/.test(colour);
}
