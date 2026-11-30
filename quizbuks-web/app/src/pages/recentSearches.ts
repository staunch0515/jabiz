/**
 * Q114 C10: the searches the taker made on this device, newest first, for the search page before a search (x.com's
 * recent searches). Kept on the device only, never sent; forgotten one by one, all at once, or on signing out.
 */
const KEY = 'qb.search.recent'

/** How many are kept. */
export const RECENT_SEARCHES = 8

function read(): string[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim() !== '') : []
  } catch {
    return []
  }
}

function write(searches: readonly string[]) {
  try {
    if (searches.length === 0) window.localStorage.removeItem(KEY)
    else window.localStorage.setItem(KEY, JSON.stringify(searches.slice(0, RECENT_SEARCHES)))
  } catch {
    // Blocked storage: nothing is remembered, which is harmless.
  }
}

/** The searches kept, newest first. */
export function recentSearches(): string[] {
  return read().slice(0, RECENT_SEARCHES)
}

/** Keeps a search first (once: the same words, whatever their case, move up). */
export function rememberSearch(q: string) {
  const words = q.trim()
  if (!words) return
  write([words, ...read().filter((item) => item.toLowerCase() !== words.toLowerCase())])
}

/** Forgets one search. */
export function forgetSearch(q: string) {
  write(read().filter((item) => item !== q))
}

/** Forgets them all (also on signing out: the next person on the device does not see them). */
export function forgetSearches() {
  write([])
}
