/** Accepts only a path inside this site; anything else (absolute URLs, `//host`) becomes `/`. */
export function safeNext(value: string | null | undefined): string {
  if (!value) return '/';
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/';
  // Control characters could smuggle a different target through the browser's URL parser.
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) return '/';
  }
  return value;
}
