/*
 * The addresses of "Me" (Q56, F-F4). A module of its own with no imports, so that `frame/areas.ts` and the pages it
 * names can both read them without importing each other.
 */

/** "Me" (the account's menu, Q56); each part of the account is a page of its own under it. */
export const ACCOUNT_PATH = '/account'

/**
 * The parts of the account, each at `/account/<part>` (docs/quizbuks/plans/Q56-account-menu.md); F-F4 added `blocks`
 * ("Blocks and topics": the blocks of F-S8 and the liked topics of F-S9). Q121f (board ㉗) took "About me" (`details`)
 * into the profile: its old address leads there (`frame/areas.ts`, `LEGACY_APP_PATHS`).
 */
export const ACCOUNT_PARTS = [
  'profile', 'certificates', 'security', 'mail', 'preferences', 'blocks', 'id',
  // Board ㉖+b (v262): the language for the pages and the mail; the appearance, as its own page in the same shape.
  'language', 'appearance',
] as const
export type AccountPart = (typeof ACCOUNT_PARTS)[number]

/** The settings (Q113d-2): the rows "Me" listed before it became My page; the drawer's "Settings". */
export const SETTINGS_PATH = '/settings'

/** Deleting the account (Q71): its own page, in the menu only where the entry allows it. */
export const ACCOUNT_DELETION_PATH = `${ACCOUNT_PATH}/delete`

/** A part's page. */
export function accountPath(part: AccountPart): string {
  return `${ACCOUNT_PATH}/${part}`
}

/** The details for matching (Q47), from a quiz the caller's profile does not match: on the profile since Q121f. */
export const ACCOUNT_DETAILS_PATH = accountPath('profile')

/** Where a round trip through an identity provider to link an account comes back to, and the step-up's setup. */
export const ACCOUNT_SECURITY_PATH = accountPath('security')

/**
 * The rows of "Sign-in and security" (board ㉙), each a page of its own under it with the platform's block: the
 * address, the password, two-step verification, passkeys, linked accounts, the signed-in devices and every sign-in.
 */
export const SECURITY_ROWS = ['email', 'password', 'mfa', 'passkeys', 'identities', 'sessions', 'sign-ins'] as const
export type SecurityRow = (typeof SECURITY_ROWS)[number]

/** A row's page under "Sign-in and security". */
export function securityPath(row: SecurityRow): string {
  return `${ACCOUNT_SECURITY_PATH}/${row}`
}

/** The row a path under "Sign-in and security" names, or null. */
export function securityRowOf(path: string): SecurityRow | null {
  if (!path.startsWith(`${ACCOUNT_SECURITY_PATH}/`)) return null
  const row = path.slice(ACCOUNT_SECURITY_PATH.length + 1)
  return (SECURITY_ROWS as readonly string[]).includes(row) ? (row as SecurityRow) : null
}

/** Blocks and topics (F-F4; F-S8's blocks and F-S9's liked topics). */
export const ACCOUNT_BLOCKS_PATH = accountPath('blocks')

/** Whether a path is the account's menu or one of its parts. */
export function isAccountPath(path: string): boolean {
  return path === ACCOUNT_PATH || path.startsWith(`${ACCOUNT_PATH}/`)
}
