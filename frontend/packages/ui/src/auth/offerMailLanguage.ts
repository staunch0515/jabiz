import type { Language } from '@jabiz/client'

/**
 * @deprecated Decision D99 made interface and mail language one setting: `changeLanguage` of `@jabiz/client` saves a
 * choice made while signed in to the account, so there is nothing left to offer. Does nothing; kept for line 1.3.
 */
export async function offerMailLanguage(lang: Language, set?: (locale: Language) => Promise<void>): Promise<void> {
  void lang
  void set
}
