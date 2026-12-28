// The owner, 2026-12-28 (「平台收的费用一律不写「¥」」): what the platform charges, and the platform fee account that
// pays it, are written in Kudos like every other amount, with `formatKudos` (qb/kudos.ts).

/**
 * Yen, for the one place left that writes it: the credit promised on the application page (`apply.waiting.grantTitle`),
 * whose note says it is not Kudos; whether that line changes too is the owner's to say. Not for fees or accounts.
 */
export const formatYen = (value: number, language: string) => `¥ ${Math.round(value).toLocaleString(language)}`

/** A signed number without its unit (the unit is in the column's head, board S24): `+10,000`, `−60`, `0`. */
export function formatSigned(value: number, language: string): string {
  const text = Math.abs(Math.round(value)).toLocaleString(language)
  if (value > 0) return `+${text}`
  if (value < 0) return `−${text}`
  return text
}

/**
 * The classes of a column of amounts or counts (需求方 2026-12-20): its head and cells right-aligned, the digits
 * tabular, so the figures of every row end on one edge and their digits stand under each other. A table column's
 * `meta.className` (the platform's DataTable gives it to the head and the cells alike).
 */
export const NUMERIC = 'text-right tabular-nums'
