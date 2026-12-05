/**
 * Amounts of the platform fee account, in yen (S1 section 6 item 3; Q119f section 1.1): the Kudos wallet and the AI
 * credit are written with `formatKudos`, the fee account's cash and granted credit with this.
 */
export const formatYen = (value: number, language: string) => `¥ ${Math.round(value).toLocaleString(language)}`

/** A signed number without its unit (the unit is in the column's head, board S24): `+10,000`, `−60`, `0`. */
export function formatSigned(value: number, language: string): string {
  const text = Math.abs(Math.round(value)).toLocaleString(language)
  if (value > 0) return `+${text}`
  if (value < 0) return `−${text}`
  return text
}
