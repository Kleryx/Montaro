import { apiFetch } from '@/lib/api';

import {
  type FeedbackNoteInput,
  type NoteStatus,
  feedbackNotePageSchema,
  feedbackNoteSchema,
} from './schemas';

export const feedbackNotesKey = (status: NoteStatus | 'all') =>
  ['admin', 'feedback-notes', status] as const;

export function createNote(input: FeedbackNoteInput) {
  return apiFetch('/api/v1/feedback-notes', {
    method: 'POST',
    body: input,
    schema: feedbackNoteSchema,
  });
}

export function listNotes(status: NoteStatus | 'all', cursor: string | null, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (status !== 'all') params.set('status', status);
  if (cursor) params.set('cursor', cursor);
  const query = params.toString();
  return apiFetch(`/api/v1/feedback-notes${query ? `?${query}` : ''}`, {
    schema: feedbackNotePageSchema,
    signal,
  });
}

export function updateNote(id: string, changes: { status?: NoteStatus; issue_url?: string | null }) {
  return apiFetch(`/api/v1/feedback-notes/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: changes,
    schema: feedbackNoteSchema,
  });
}

/** What is saved with a note besides its text: the page and the state of the interface. */
export function pageContext(locale: string): Pick<FeedbackNoteInput, 'url' | 'page_title' | 'context'> {
  const { location, documentElement } = window.document;
  return {
    url: location.href.slice(0, 2000),
    page_title: window.document.title.slice(0, 300) || null,
    context: {
      locale,
      theme: documentElement.dataset.theme ?? null,
      viewport: `${window.innerWidth}×${window.innerHeight}`,
      user_agent: navigator.userAgent.slice(0, 500),
    },
  };
}
