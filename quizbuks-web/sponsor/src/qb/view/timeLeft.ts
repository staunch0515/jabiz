// The open time is `openTime.ts` (board ⑦e); this module keeps the prize's name.

/**
 * Q121a (①, decision 1 of 2026-12-03): the prize's name on the card, the first sentence of what the sponsor wrote of
 * it (a line, or up to the first full stop), until the publication has a prize name of its own. Null for nothing.
 */
export function prizeName(description: string | null | undefined): string | null {
  const text = description?.trim()
  if (!text) return null
  const line = text.split(/\r?\n/, 1)[0].trim()
  // A Chinese or Japanese stop ends a sentence wherever it is; a Latin one only before a space or the end (not "1.5").
  const stop = line.search(/[。！？]|[.!?](?=\s|$)/)
  const first = (stop >= 0 ? line.slice(0, stop) : line).trim()
  return first || null
}
