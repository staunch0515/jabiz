/*
 * Postal codes: one form of each, so that the code a taker gives in their profile and the one a Sponsor's condition
 * names are the same text (`AudienceCriteria.POSTAL` in backend/quizbuks, which checks it again). The criterion's value
 * is the country, then the code in capitals without spaces or hyphens: `US:98122`, `JP:1500001`.
 */

/** The countries whose codes have one form; elsewhere letters and digits. */
const FORMS: Record<string, RegExp> = { US: /^[0-9]{5}$/, JP: /^[0-9]{7}$/, CN: /^[0-9]{6}$/ }
const ANY = /^[A-Z0-9]{3,10}$/

/**
 * A code as typed (〒150-0001, 98122-4301, sw1a 1aa, full-width digits) in the form it is kept in. What has neither
 * letters nor digits stays as typed, for the server to refuse rather than to clear.
 */
export function postalCode(countryCode: string | null, typed: string): string {
  const code = typed.normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (code === '') return typed.trim()
  // The nine-digit form names a place within the five digits' area.
  return countryCode === 'US' && /^[0-9]{9}$/.test(code) ? code.slice(0, 5) : code
}

/** The criterion's value of a code as typed; null while it is none of the country's. */
export function postalKey(countryCode: string, typed: string): string | null {
  const code = postalCode(countryCode, typed)
  return (FORMS[countryCode] ?? ANY).test(code) ? `${countryCode}:${code}` : null
}

/** The country of a criterion's value. */
export const postalCountry = (key: string) => key.slice(0, key.indexOf(':'))

/** A criterion's value as people write it: `JP:1500001` is 150-0001. */
export function postalText(key: string): string {
  const code = key.slice(key.indexOf(':') + 1)
  return postalCountry(key) === 'JP' ? `${code.slice(0, 3)}-${code.slice(3)}` : code
}
