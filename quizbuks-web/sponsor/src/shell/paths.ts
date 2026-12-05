/**
 * The addresses of the Sponsor app's areas, their tabs and the tabs' views (F-F3; Q119a, docs/quizbuks/plans/
 * Q119-sponsor-pages.md section 2.1). The pages' modules re-export the ones they had; the old addresses lead here
 * through `legacy-paths.json`.
 */
export const HOME_PATH = '/home'

/** Skills & achievements: the knowledge (skill) maps, out of the publications (Q119a). */
export const SKILLS_PATH = '/skills'
export const MAP_PATH = SKILLS_PATH
/** Q119j (board S13b): the catalog of the Sponsor's achievements, the area's second tab. */
export const ACHIEVEMENTS_PATH = '/skills/achievements'

/** Takers: the prize claims (in store, cash, digital), the conversations and the notices (Q119a). */
export const SCHOLARS_PATH = '/scholars'
export const PRIZES_PATH = '/scholars/prizes'
/** Q119e (S15–17): the queue's filters are a query of the one page; the old views' addresses lead there. */
export type PrizesFilter = 'waiting' | 'cash' | 'digital' | 'disputes'
export const prizesPath = (filter?: PrizesFilter) =>
  (filter && filter !== 'waiting' ? `${PRIZES_PATH}?filter=${filter}` : PRIZES_PATH)
export const REDEEM_PATH = PRIZES_PATH
export const CASH_REWARDS_PATH = prizesPath('cash')
export const DIGITAL_PRIZES_PATH = prizesPath('digital')
/** Q119e: every prize handed over, paid or sent, one row each ("看全部已完成的"). */
export const PRIZES_DONE_PATH = '/scholars/prizes/done'
/** The prizes a staff member (their user id) or the Sponsor (SELF) handed over: the done lists' filter in the address. */
export const HANDLED_BY_PARAM = 'handledBy'
export const prizesDonePath = (handledBy?: string | null) =>
  (handledBy ? `${PRIZES_DONE_PATH}?${HANDLED_BY_PARAM}=${encodeURIComponent(handledBy)}` : PRIZES_DONE_PATH)
export const CONVERSATIONS_PATH = '/scholars/conversations'
export const NOTICES_PATH = '/scholars/notices'
/** Q119e (S19b): the invitation lists of the invited-only publications; `?publication=` picks one. */
export const INVITATIONS_PATH = '/scholars/invitations'
export const invitationsPath = (publicationId?: string) =>
  (publicationId ? `${INVITATIONS_PATH}?publication=${encodeURIComponent(publicationId)}` : INVITATIONS_PATH)
/** Q119d: the Sponsor's custom items (questions of their own for matching). */
export const CUSTOM_ITEMS_PATH = '/scholars/custom-items'

export const MONEY_PATH = '/money'
/** Q119f (board S25): the three accounts on one page; their detail pages stay at their own addresses under it. */
export const MONEY_ACCOUNTS_PATH = '/money/accounts'
export const TRANSACTIONS_PATH = '/money/transactions'
export const WALLET_PATH = '/money/wallet'
export const FEE_ACCOUNT_PATH = '/money/account'
export const AI_CREDIT_PATH = '/money/ai'
export const BILLS_PATH = '/money/bills'

/** The asset library, under the Sponsor's name (S1, board D0; was under the quizzes, Q119a). */
export const ASSETS_PATH = '/company/library'
/** The products, under the Sponsor's name (S1, board D0; were a tab of the quizzes, Q119a). */
export const PRODUCTS_PATH = '/company/products'
/** The platform's messages to the Sponsor, first under the Sponsor's name (S1, board D0). */
export const INBOX_PATH = '/company/inbox'

/** The Sponsor's own pages, under their name at the top right (Q119a: the hub of Q79). */
export const COMPANY_PATH = '/company'

/** The public page's statistics (the visits and the products' clicks), a view of the public page. */
export const STATS_PATH = '/company/page/stats'

/** Opens a page's "new" dialog (the global "+ New" leads there). */
export const NEW_PARAM = 'new'
