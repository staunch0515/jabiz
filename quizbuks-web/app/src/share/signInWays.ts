import type { SignInMethod } from '@jabiz/ui'

/** A way of signing in named in the line under ②c's button: the e-mail address, a provider by name, the passkey. */
export type SignInWay = { kind: 'email' } | { kind: 'provider'; name: string } | { kind: 'passkey' }

/**
 * The ways of signing in the sign-in page (㉞b) offers, in its order (board ②c, v265: the line under the button names
 * only the ways that are on, in the order of the page's language — the address first in Chinese, the providers first
 * in Japanese and English, Q50). `order` is what the sign-in form is given (`signInOrder`); in the one "continue"
 * (`unified`) the address stands where the password was, so `password` is the address there and nothing else
 * (a password is said apart: after the address).
 */
export function signInWays(order: readonly SignInMethod[], offered: { unified: boolean; emailLink: boolean;
  providers: readonly string[]; passkey: boolean }): SignInWay[] {
  const ways: SignInWay[] = []
  let email = false
  const addEmail = () => {
    if (!email && offered.emailLink) ways.push({ kind: 'email' })
    email = true
  }
  for (const method of order) {
    if (method === 'providers') ways.push(...offered.providers.map((name) => ({ kind: 'provider' as const, name })))
    else if (method === 'passkey') { if (offered.passkey) ways.push({ kind: 'passkey' }) }
    else if (method === 'emailLink' || method === 'emailLinkButton') addEmail()
    else if (method === 'password' && offered.unified) addEmail()
  }
  return ways
}

/**
 * The ways as one phrase of the language: "e-mail address, Google or a passkey" (Intl's list of alternatives). In
 * Chinese a Latin name and 或 stand a space apart, as the board writes it ("LINE 或通行密钥").
 */
export function waysPhrase(names: readonly string[], language: string): string {
  const phrase = new Intl.ListFormat(language, { type: 'disjunction' }).format(names)
  if (!language.startsWith('zh')) return phrase
  return phrase.replace(/([A-Za-z0-9])\s*或/g, '$1 或').replace(/或\s*([A-Za-z0-9])/g, '或 $1')
}
