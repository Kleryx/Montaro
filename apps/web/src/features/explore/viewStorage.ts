/** `localStorage` key of the layout chosen on /trails. */
export const TRAILS_VIEW_STORAGE_KEY = 'montaro.trails.view';

export type TrailsView = 'list' | 'grid';

/** Reads the saved layout; storage can be blocked, so any failure means the list. */
export function readTrailsView(): TrailsView {
  try {
    return window.localStorage.getItem(TRAILS_VIEW_STORAGE_KEY) === 'grid' ? 'grid' : 'list';
  } catch {
    return 'list';
  }
}

export function writeTrailsView(view: TrailsView): void {
  try {
    window.localStorage.setItem(TRAILS_VIEW_STORAGE_KEY, view);
  } catch {
    // The choice is only a convenience; the page keeps working without it.
  }
}
