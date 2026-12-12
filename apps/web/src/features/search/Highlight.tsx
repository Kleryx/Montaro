/** One character without its accent, so "brasov" finds "Brașov"; one character in, one out. */
function fold(char: string): string {
  const base = char.normalize('NFD').replace(/[̀-ͯ]/g, '');
  return (base[0] ?? char).toLowerCase();
}

/** The text with the part that matches `query` (ignoring case and accents) in `<mark>`. */
export function Highlight({ text, query }: { text: string; query: string }) {
  const chars = Array.from(text);
  const needle = Array.from(query.trim()).map(fold).join('');
  if (needle === '') return <>{text}</>;
  const hay = chars.map(fold).join('');
  const start = hay.indexOf(needle);
  if (start < 0) return <>{text}</>;
  const end = start + Array.from(needle).length;
  return (
    <>
      {chars.slice(0, start).join('')}
      <mark className="mt-hit rounded-sm bg-transparent font-bold text-inherit">
        {chars.slice(start, end).join('')}
      </mark>
      {chars.slice(end).join('')}
    </>
  );
}
