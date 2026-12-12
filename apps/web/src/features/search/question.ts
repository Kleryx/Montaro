/** More than this many words reads as a question, not as the name of a place. */
const QUESTION_WORDS = 4;

// Words that join a wish to a place ("cu cabană", "fără expunere", "lângă Brașov", "de o zi",
// "pentru familii"), in Romanian and English, plus figures with a unit ("10 km", "6 ore").
const CUE =
  /(^|\s)(cu|fără|fara|lângă|langa|pentru|de o zi|de o oră|with|without|near|for|one[- ]day|day hike)(\s|$)/i;
const FIGURE = /\d\s?(km|m|h|ore|oră|ora|min|hours?|minutes?)(\s|$|[.,?!])/i;

/**
 * Whether the text looks like a request in natural language rather than a name to look up. Only
 * chooses the row that Enter activates in the search palette; the person can always pick the
 * other one (the AI with Tab or a click, a result with the arrows).
 */
export function looksLikeQuestion(text: string): boolean {
  const value = text.trim().replace(/\s+/g, ' ');
  if (value === '') return false;
  if (value.endsWith('?')) return true;
  if (value.split(' ').length > QUESTION_WORDS) return true;
  return CUE.test(value) || FIGURE.test(value);
}
