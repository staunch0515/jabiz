/**
 * The tests read Chinese pages: Chinese is the browser's choice (decision D99), so the first visit asks for no country
 * (a local address has none, which would mean English) and every sign-in makes it the account's language too.
 */
export const chineseChosen = {
  cookies: [],
  origins: [{
    origin: new URL(process.env.E2E_BASE_URL ?? 'http://localhost:8080').origin,
    localStorage: [{ name: 'jabiz.language', value: 'zh' }, { name: 'jabiz.language.source', value: 'choice' }],
  }],
}
