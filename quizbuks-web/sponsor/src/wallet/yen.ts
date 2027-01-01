/**
 * What a top-up costs in money (the owner, 2027-01-02): the only place of the sponsor console's own amounts that names
 * currencies. The charge is always whole yen, 1 to a Kudos, which the payer's bank converts to the
 * card's currency; the dollars are an estimate at the platform's rate.
 */

const grouped = (value: number, digits: number, language: string) =>
  value.toLocaleString(language, { minimumFractionDigits: digits, maximumFractionDigits: digits })

/** Whole yen without the sign (the texts name the currency): `10,000`. */
export const yenFigure = (amount: number, language: string): string => grouped(amount, 0, language)

/** About how many US dollars: whole dollars, with cents only below 10 (more would look exact). */
export function dollarFigure(amount: number, usdJpy: number, language: string): string {
  const dollars = amount / usdJpy
  return grouped(dollars, dollars < 9.995 ? 2 : 0, language)
}
