/** Morse timings for the SOS signal, in milliseconds. */
export const DOT_MS = 250;
export const DASH_MS = 750;
export const SYMBOL_GAP_MS = 250;
export const LETTER_GAP_MS = 750;
export const REPEAT_GAP_MS = 1750;

export interface SosStep {
  /** True when the light is on during this step. */
  on: boolean;
  /** How long the step lasts. */
  ms: number;
}

const LETTERS: readonly (readonly number[])[] = [
  [DOT_MS, DOT_MS, DOT_MS], // S
  [DASH_MS, DASH_MS, DASH_MS], // O
  [DOT_MS, DOT_MS, DOT_MS], // S
];

/**
 * One full SOS cycle (··· −−− ···) as alternating on/off steps. It starts with "on" and ends with
 * the pause between repetitions, so playing it in a loop gives the continuous signal.
 */
export function sosSchedule(): SosStep[] {
  const steps: SosStep[] = [];
  LETTERS.forEach((letter, letterIndex) => {
    letter.forEach((duration, symbolIndex) => {
      steps.push({ on: true, ms: duration });
      const lastSymbol = symbolIndex === letter.length - 1;
      const lastLetter = letterIndex === LETTERS.length - 1;
      if (!lastSymbol) steps.push({ on: false, ms: SYMBOL_GAP_MS });
      else steps.push({ on: false, ms: lastLetter ? REPEAT_GAP_MS : LETTER_GAP_MS });
    });
  });
  return steps;
}
