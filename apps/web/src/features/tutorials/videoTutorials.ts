/**
 * Lista de tutoriale video despre echipament (#1031).
 *
 * Reguli:
 * - se adaugă doar videoclipuri verificate efectiv (titlu, canal, link, limbă) la data din `verifiedOn`;
 * - nu se pun videoclipuri din memorie și nu se inventează linkuri;
 * - nu se pun instrucțiuni tehnice de cățărare sau de salvare din avalanșă.
 * Cât timp lista unei categorii e goală, pagina arată „în curs de verificare".
 */

export const TUTORIAL_CATEGORIES = [
  'crampons',
  'boots',
  'layers',
  'backpack',
  'poles',
  'headlamp',
] as const;
export type TutorialCategory = (typeof TUTORIAL_CATEGORIES)[number];

export interface VideoTutorial {
  category: TutorialCategory;
  /** Titlul exact al videoclipului, cum apare pe YouTube. */
  title: string;
  /** Numele canalului. */
  channel: string;
  /** Linkul complet de vizionare (https://www.youtube.com/watch?v=ID). */
  url: string;
  /** Limba vorbită în videoclip. */
  language: 'ro' | 'en';
  /** Data verificării, format AAAA-LL-ZZ. */
  verifiedOn: string;
}

/** Gol până când un om verifică videoclipurile (vezi issue-ul Human-todo legat de #1031). */
export const VIDEO_TUTORIALS: readonly VideoTutorial[] = [];

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

/** Extrage ID-ul dintr-un link youtube.com/watch?v= sau youtu.be/; null dacă linkul nu e valid. */
export function youtubeId(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    const id =
      host === 'youtu.be'
        ? u.pathname.slice(1)
        : host === 'youtube.com'
          ? u.searchParams.get('v')
          : null;
    return id && YOUTUBE_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

export function embedUrl(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
}
