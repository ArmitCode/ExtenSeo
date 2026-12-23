// lib/audit/htmlUtils.ts
// Small pure string helpers shared by the checks. No framework imports.

export function normalizeWhitespace(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export function truncateSnippet(s: string, max = 160): string {
  const n = normalizeWhitespace(s);
  return n.length > max ? n.slice(0, max - 1) + "…" : n;
}

export function countWords(text: string): number {
  const n = normalizeWhitespace(text);
  if (!n) return 0;
  return n.split(" ").filter(Boolean).length;
}
