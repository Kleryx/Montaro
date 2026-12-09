/** `localStorage` key: the planner guide was shown once. */
export const GUIDE_STORAGE_KEY = 'montaro.planner.guide.seen';

/** Number of cards in the guide; the texts are `planner.guide.steps.1` … `.N`. */
export const GUIDE_STEP_COUNT = 6;

/** Storage can be blocked; then the guide counts as seen, so it never reopens on its own. */
export function readGuideSeen(): boolean {
  try {
    return window.localStorage.getItem(GUIDE_STORAGE_KEY) === '1';
  } catch {
    return true;
  }
}

export function markGuideSeen(): void {
  try {
    window.localStorage.setItem(GUIDE_STORAGE_KEY, '1');
  } catch {
    // Only a convenience; the guide stays reachable from its button.
  }
}
