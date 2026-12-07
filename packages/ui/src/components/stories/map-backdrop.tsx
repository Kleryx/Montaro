import type { Decorator } from '@storybook/react-vite';

/** A test "map": a terrain gradient with bright and dark areas, as in the approved prototype. */
const MAP_GRADIENT =
  'linear-gradient(172deg, #E9EEF0 0%, #C4D8BB 30%, #7FA877 58%, #3E6B47 82%, #2C5236 100%)';

/** Puts the story on a map-like background so the glass has something to refract. */
export const onMap: Decorator = (Story) => (
  <div
    style={{
      background: MAP_GRADIENT,
      minHeight: 420,
      padding: 24,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center',
      alignItems: 'flex-start',
      gap: 12,
      fontFamily: 'var(--font-sans)',
    }}
  >
    <Story />
  </div>
);

/** The same story in the three themes. */
export const inThemes = {
  light: { globals: { theme: 'light' } },
  dark: { globals: { theme: 'dark' } },
  sun: { globals: { theme: 'sun' } },
} as const;
