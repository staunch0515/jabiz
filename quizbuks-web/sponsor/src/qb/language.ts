import { changeLanguage, mailLanguageOffer, setMailLanguage, type Language } from '@jabiz/client'

/**
 * The user's one language (the requester, 2026-12-13): the interface's and the mail's are a single setting. Choosing
 * a language changes the interface (remembered in this browser) and, for a signed-in user whose mail could go in it,
 * the account's mail language too, without asking, so that mail and the pages its links open speak the same language.
 * Every language switch of both SPAs goes through here; none offers a separate mail language.
 */
export async function chooseLanguage(lang: Language): Promise<void> {
  await changeLanguage(lang)
  // Signed in, the mail can be in `lang` and is not yet: else nothing to do (and nothing asked when it cannot be told).
  const mail = await mailLanguageOffer(lang)
  if (!mail) return
  try {
    await setMailLanguage(mail)
  } catch {
    // The interface changed; the mail follows the next time a language is chosen.
  }
}
