import { api, unwrap } from '../api/client'
import type { components } from '../api/schema'
import type { Language } from '../i18n/languages'

/**
 * The signed-in user's mail settings (docs/design/18-numbering-approvals-tasks.md section 5.6; phase 16s, decision
 * D49): which notifications they receive, and the language of their mail. What the `MailPreferences` block of
 * `@jabiz/ui` calls, for an application that draws its own page instead. Each throws an `ApiError` when refused.
 */

/**
 * One notification the user may turn off: the template's `name`, its `displayName` in the interface language and
 * whether it is received (`subscribed`). `otherEntry`: a notification of another sign-in entry, listed only because the
 * user turned it off (for example with the link in a mail), so they can turn it on again.
 */
export type MailPreference = components['schemas']['TemplatePreference']

/**
 * The language of the user's mail: `locale` as they chose it (null or absent: not chosen, mail goes in the application's
 * default), `effective` the one their mail goes in, `languages` those mail can be in, `defaultLocale` the
 * application's default.
 */
export type MailLanguage = components['schemas']['MailLanguage']

/**
 * The notifications of this frontend's sign-in entry and whether the user receives each (`GET
 * /api/auth/mail/preferences`), named in the interface language. Transactional mail (verification, password reset)
 * cannot be turned off and is not listed; nor are the notifications of other entries.
 */
export async function getMailPreferences(): Promise<MailPreference[]> {
  const answer = (await unwrap(api.GET('/api/auth/mail/preferences'))) as { templates?: MailPreference[] }
  return answer.templates ?? []
}

/** Turns one notification on or off for the signed-in user (`POST /api/auth/mail/preferences`). */
export async function setMailPreference(template: string, subscribed: boolean): Promise<void> {
  await unwrap(api.POST('/api/auth/mail/preferences', { body: { template, subscribed } }))
}

/**
 * The language of the signed-in user's account (`GET /api/auth/account/locale`): the one their mail goes in and,
 * since decision D99, the interface's too.
 */
export async function getMailLanguage(): Promise<MailLanguage> {
  return unwrap(api.GET('/api/auth/account/locale')) as Promise<MailLanguage>
}

/** Saves the account's language (`POST /api/auth/account/locale`) without telling anyone; the interface's own call. */
export async function saveAccountLanguage(locale: Language | null): Promise<void> {
  await unwrap(api.POST('/api/auth/account/locale', { body: { locale: locale ?? '' } }))
}

/**
 * Sets the signed-in user's language (`POST /api/auth/account/locale`); null: the application's default. Since
 * decision D99 interface and mail language are one setting: a language set here is shown at once too. A frontend's
 * language switch calls `changeLanguage`, which saves it this way while signed in.
 */
export async function setMailLanguage(locale: Language | null): Promise<void> {
  await saveAccountLanguage(locale)
  for (const listener of [...languageListeners]) listener(locale)
}

const languageListeners = new Set<(locale: Language | null) => void>()

/**
 * Calls `listener` whenever {@link setMailLanguage} has changed the account's language on this page, with the new
 * choice (null: the default). Returns the function that stops listening.
 */
export function onMailLanguageChange(listener: (locale: Language | null) => void): () => void {
  languageListeners.add(listener)
  return () => {
    languageListeners.delete(listener)
  }
}

/**
 * @deprecated Decision D99 made interface and mail language one setting: switching the interface language while
 * signed in changes the mail's too, so there is nothing left to offer. Always null; kept for line 1.3.
 */
export async function mailLanguageOffer(lang: Language): Promise<Language | null> {
  void lang
  return null
}
