import { API_URL, ApiError } from '@/lib/api';

/** Downloads the journal PDF of one's own activity; failures become `ApiError`. */
export async function downloadJournal(activityId: string): Promise<{ blob: Blob; name: string }> {
  let response: Response;
  try {
    response = await fetch(
      `${API_URL}/api/v1/activities/${encodeURIComponent(activityId)}/journal.pdf`,
      { credentials: 'include' },
    );
  } catch {
    throw new ApiError('network_error', 0, 'Network request failed.');
  }
  if (!response.ok) {
    let code = 'http_error';
    let message = `HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { error?: { code?: string; message?: string } };
      code = body.error?.code ?? code;
      message = body.error?.message ?? message;
    } catch {
      /* not JSON: keep the generic error */
    }
    throw new ApiError(code, response.status, message);
  }
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? 'montaro-jurnal.pdf';
  return { blob: await response.blob(), name };
}
