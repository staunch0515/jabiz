import { MAIL_LINK_PAGES } from '@jabiz/ui'
import {
  Award,
  CircleHelp,
  FileText,
  Gift,
  Globe,
  IdCard,
  Info,
  Mail,
  Network,
  ShieldCheck,
  SlidersHorizontal,
  Ban,
  SunMoon,
  UserRoundPlus,
  type LucideIcon,
} from 'lucide-react'
import { verifyKeyOf, takerHandleOf } from '../certificates/PublicCertificates'
import { conversationOf, CONVERSATIONS_PATH } from '../conversation/api'
import { faqOf, HELP_ASK_PATH } from '../help/pages'
import { OSS_LICENSES_PATH, ossLicenseOf } from '../pages/ossPaths'
import { inboxItemOf, INBOX_PATH } from '../inbox/api'
import { mapOf, MAPS_PATH } from '../maps/paths'
import { MY_SPONSOR_PATH } from '../mysponsor/api'
import { BECOME_SCHOLAR_PATH, BECOME_SPONSOR_PATH } from '../become/paths'
import {
  ACCOUNT_BLOCKS_PATH,
  ACCOUNT_DELETION_PATH,
  ACCOUNT_DETAILS_PATH,
  ACCOUNT_PARTS,
  ACCOUNT_PATH,
  SETTINGS_PATH,
  securityRowOf,
} from '../pages/accountPaths'
import { legalKindOf, legalPath } from '../qb/legal'
import { REFERRALS_PATH } from '../referral/api'
import { itemPage } from '../routes'
import { SCAN_PATH } from '../scan/path'
import { sponsorPageOf } from '../share/SponsorPage'
import { HANDLED_PATH, STAFF_PATH } from '../staff/api'
import { BANK_EDIT_PATH, BANK_PATH, OLD_WALLET_PARTS, PAYOUT_PATH, TRANSFER_PATH, WALLET_PATH } from '../wallet/api'
import { kudosMethodOf } from '../wallet/kudos'
import {
  BellIcon,
  CertificateIcon,
  GiftIcon,
  HistoryIcon,
  HomeIcon,
  KudosIcon,
  MapIcon,
  PersonIcon,
  ScanIcon,
  SearchIcon,
  SettingsIcon,
  ShareIcon,
  SolidBellIcon,
  SolidHomeIcon,
} from './icons'

/*
 * The taker app's frame (F-F4, docs/quizbuks/plans/impl/F-F4.md; Q113 §9.2 since Q113a-2): its areas, which area each page belongs to, and
 * the addresses that changed. The one place for all three: the bottom menu (the left column on a wide screen), the
 * areas' title icons and the redirects read it, and new pages are added here (backend/quizbuks/CLAUDE.md section 5).
 *
 * F-F4a recorded the areas and the addresses; F-F4b's frame reads them: the bottom menu (the left column on a wide
 * screen), the tabs of the areas, the rows of "Me" and the titles' icons. A new feature is a tab of an area or a row
 * of "Me", never a sixth area (backend/quizbuks/CLAUDE.md section 5). The "knowledge maps" row exists since F-S3c at
 * `/maps` (not `/account/map`, which the plan had reserved).
 */

/**
 * The areas (Q113 §9.2): the four of the bottom menu and the left column (home, search, answered, notifications, whose
 * key stays `messages`), and the two that are not in it: scanning (the floating button, the left column's main
 * button) and "Me" (the drawer the avatar opens). A page belongs to one of them.
 */
export type AreaKey = 'home' | 'search' | 'history' | 'messages' | 'scan' | 'me'

export interface Area {
  key: AreaKey
  /** The area's page. */
  path: string
  /** The area's icon in the bottom menu, the left column, the floating button and the drawer (the prototype's). */
  icon: LucideIcon
  /** The icon of the area shown, where the prototype marks it solid (home, notifications). */
  solidIcon?: LucideIcon
}

/**
 * The answer review of a finished attempt (Q120c, boards ③c ③d ③e): `/result/<attempt>/review`, with `?show=wrong`
 * for its second tab (only the questions answered wrong or not at all).
 */
const REVIEW_PAGE = /^\/result\/([^/]+)\/review$/

/** The address of an attempt's answer review; `wrong` opens it on the wrong and unanswered questions. */
export function reviewPath(attemptId: string, wrong = false): string {
  return `/result/${encodeURIComponent(attemptId)}/review${wrong ? '?show=wrong' : ''}`
}

/** The attempt whose answer review a path is, or null for any other path. */
export function reviewOf(path: string): string | null {
  const match = REVIEW_PAGE.exec(path)
  if (!match) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    // A malformed escape: no such page.
    return null
  }
}

/** The search's page (Q113 §9.2): the box, and the results under it (`/search?q=`). */
export const SEARCH_PATH = '/search'

/** The pages F-F4b added (F-F4 section 2): the prizes to collect, the passes to show, and blocks and topics. */
export const PRIZES_PATH = '/history/prizes'

/** The attempts not finished yet (Q113d-1: a tab of "Answered", the former filter). */
export const UNFINISHED_PATH = '/history/unfinished'

/** Q114 C15: the finished attempts, a tab of "Answered" (the switch under "All" before). */
export const FINISHED_PATH = '/history/finished'

/** The inbox's rewards (Q113d-1: a tab of "Notifications", the kind `REWARD`). */
export const INBOX_REWARDS_PATH = '/inbox/rewards'
export const MY_PASSES_PATH = '/scan/pass'

/** Q121e (board ㊶): a prize's pass shown at the counter, `/scan/pass/<redemptionId>`. */
export function passShowPath(redemptionId: string): string {
  return `${MY_PASSES_PATH}/${encodeURIComponent(redemptionId)}`
}

/** The prize whose pass an address shows (㊶), or null. */
export function passShowOf(path: string): string | null {
  const match = /^\/scan\/pass\/([^/]+)$/.exec(path)
  return match ? decodeURIComponent(match[1]) : null
}
export { ACCOUNT_BLOCKS_PATH }

/**
 * The bottom menu of a phone and the left column of a wide screen, in their order. New features become tabs, rows
 * of the drawer or of "Me", never a fifth entry.
 */
export const BOTTOM_AREAS: readonly Area[] = [
  { key: 'home', path: '/', icon: HomeIcon, solidIcon: SolidHomeIcon },
  { key: 'search', path: SEARCH_PATH, icon: SearchIcon },
  { key: 'history', path: '/history', icon: HistoryIcon },
  { key: 'messages', path: INBOX_PATH, icon: BellIcon, solidIcon: SolidBellIcon },
]

/** Every area: the bottom menu's, then scanning and "Me". */
export const AREAS: readonly Area[] = [
  ...BOTTOM_AREAS,
  { key: 'scan', path: SCAN_PATH, icon: ScanIcon },
  { key: 'me', path: ACCOUNT_PATH, icon: PersonIcon },
]

/**
 * The settings, as the drawer and the left column name them (the prototype's "设置"). Until Q113d gives them a page of
 * their own they are the lower half of "Me", where the link leads.
 */
export const SETTINGS_ROW = { key: 'settings', path: SETTINGS_PATH, icon: SettingsIcon, title: 'frame.drawer.rows.settings' }

/** The area of a key. */
export function areaOf(key: AreaKey): Area {
  return AREAS.find((area) => area.key === key)!
}

/** A tab of an area (a page of its own, with an address): the key names its text (`frame.tabs.<key>`). */
export interface AreaTab {
  key: string
  path: string
}

/** The areas that have tabs under their title (F-F4 section 2.2); the first tab is the area's own page. */
export const AREA_TABS: Readonly<Partial<Record<AreaKey, readonly AreaTab[]>>> = {
  history: [{ key: 'answered', path: '/history' }, { key: 'prizes', path: PRIZES_PATH },
    { key: 'finished', path: FINISHED_PATH }, { key: 'unfinished', path: UNFINISHED_PATH }],
  scan: [{ key: 'scan', path: SCAN_PATH }, { key: 'pass', path: MY_PASSES_PATH }],
  messages: [{ key: 'inbox', path: INBOX_PATH }, { key: 'rewards', path: INBOX_REWARDS_PATH },
    { key: 'conversations', path: CONVERSATIONS_PATH }],
}

/**
 * A row of "Me" (F-F4 section 2.4): where it leads, its icon, and its title and hint as message keys. `ns` is the
 * namespace of the title (`app` or the shared `qb`); a row without `hint` shows the title only.
 */
export interface MeRow {
  key: string
  path: string
  icon: LucideIcon
  ns?: 'app' | 'qb'
  title: string
  hint?: string
}

/** "What I have". "My Sponsor account" (only for a Sponsor) and "Become a Sponsor" are placed by the page. */
export const ME_OWNED: readonly MeRow[] = [
  { key: 'prizes', path: PRIZES_PATH, icon: Gift, title: 'me.rows.prizes', hint: 'me.rows.prizesHint' },
  { key: 'certificates', path: `${ACCOUNT_PATH}/certificates`, icon: Award, title: 'account.titles.certificates',
    hint: 'account.hints.certificates' },
  { key: 'maps', path: MAPS_PATH, icon: Network, title: 'maps.menu', hint: 'maps.menuHint' },
  { key: 'referrals', path: REFERRALS_PATH, icon: UserRoundPlus, title: 'referral.mine' },
  { key: 'kudos', path: WALLET_PATH, icon: KudosIcon, title: 'me.rows.kudos', hint: 'me.rows.kudosHint' },
]

/**
 * The drawer the avatar opens (Q113 §9.1 "侧边抽屉", §9.2; board ⑭ Drawer, Q122a): the taker's profile, what they have,
 * the settings, named as the glossary ⑦b's "我的" menu (no "my", 页名同菜单名); under a divider the short rows of
 * `DRAWER_MORE` and signing out. The titles are the drawer's own keys (`frame.drawer.items.*`): My page uses `me.*`.
 */
export const DRAWER_ROWS: readonly MeRow[] = [
  { key: 'me', path: ACCOUNT_PATH, icon: PersonIcon, title: 'frame.drawer.items.home' },
  { key: 'kudos', path: WALLET_PATH, icon: KudosIcon, title: 'frame.drawer.items.kudos' },
  { key: 'prizes', path: PRIZES_PATH, icon: GiftIcon, title: 'frame.drawer.items.prizes' },
  { key: 'skills', path: MAPS_PATH, icon: MapIcon, title: 'frame.drawer.items.skills' },
  { key: 'achievements', path: `${ACCOUNT_PATH}/certificates`, icon: CertificateIcon, title: 'frame.drawer.items.achievements' },
  { key: 'share', path: REFERRALS_PATH, icon: ShareIcon, title: 'frame.drawer.items.share' },
  { ...SETTINGS_ROW, title: 'frame.drawer.items.settings' },
]

/** Where the drawer's "Become a Sponsor" leads: its own page (Q123a, boards ㉕ ㉕d; before, a part of the settings). */
export { BECOME_SPONSOR_PATH }

/**
 * The drawer's short rows (15 px, no icon): the Sponsor account (a Sponsor's, with how many of their publications are
 * live), "Become a Sponsor" (everybody else's), the staff counter (a staff member's; kept by decision 10 though ⑭ does
 * not draw it) and help; the drawer adds signing out at its foot.
 */
export const DRAWER_MORE: readonly (Omit<MeRow, 'icon'> & { only?: 'sponsor' | 'notSponsor' | 'staff' })[] = [
  { key: 'my-sponsor', path: MY_SPONSOR_PATH, title: 'frame.drawer.more.sponsor', only: 'sponsor' },
  { key: 'become-sponsor', path: BECOME_SPONSOR_PATH, title: 'frame.drawer.more.becomeSponsor', only: 'notSponsor' },
  { key: 'staff', path: STAFF_PATH, title: 'frame.drawer.more.staff', only: 'staff' },
  { key: 'help', path: '/help', ns: 'qb', title: 'help.title' },
]

/**
 * A part of the settings (board ㉖+, v262): the parts are split by grey bands and have no names. `quiet`: the texts,
 * smaller and grey, no arrow.
 */
export interface SettingsSection {
  key: 'common' | 'account' | 'help' | 'legal'
  rows: readonly MeRow[]
  quiet?: boolean
}

/**
 * "Settings" as board ㉖+ (v262, the requester 2026-12-13) lays them out under the account's own block (to ㉗, the
 * profile): the common ones with their value at the right (the notifications, the language, the appearance), the
 * account's (signing in and security, blocks and topics, the app's settings), the rare ones (help, the staff counter
 * with the only hint) and the texts (public pages, readable without signing in too). The page adds the Sponsor
 * account, becoming a Sponsor, signing out and deleting the account (the requester's decision 10, 2026-12-03).
 */
export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { key: 'common', rows: [
    { key: 'mail', path: `${ACCOUNT_PATH}/mail`, icon: Mail, title: 'set.rows.mail' },
    { key: 'language', path: `${ACCOUNT_PATH}/language`, icon: Globe, title: 'set.rows.language' },
    { key: 'appearance', path: `${ACCOUNT_PATH}/appearance`, icon: SunMoon, title: 'set.rows.appearance' },
  ] },
  { key: 'account', rows: [
    { key: 'security', path: `${ACCOUNT_PATH}/security`, icon: ShieldCheck, title: 'set.rows.security' },
    { key: 'blocks', path: ACCOUNT_BLOCKS_PATH, icon: Ban, title: 'set.rows.blocks' },
    { key: 'preferences', path: `${ACCOUNT_PATH}/preferences`, icon: SlidersHorizontal, title: 'set.rows.preferences' },
  ] },
  { key: 'help', rows: [
    { key: 'help', path: '/help', icon: CircleHelp, title: 'set.rows.help' },
    { key: 'id', path: `${ACCOUNT_PATH}/id`, icon: IdCard, title: 'set.rows.id', hint: 'set.rows.idHint' },
  ] },
  { key: 'legal', quiet: true, rows: [
    { key: 'terms', path: legalPath('TERMS_APP'), icon: FileText, title: 'set.rows.terms' },
    { key: 'privacy', path: legalPath('PRIVACY'), icon: FileText, title: 'set.rows.privacy' },
    { key: 'contest', path: legalPath('CONTEST_RULES'), icon: FileText, title: 'set.rows.contest' },
    { key: 'about', path: '/about', icon: Info, title: 'set.rows.about' },
  ] },
]

/** Every row of the settings, in the order of their parts. */
export const ME_SETTINGS: readonly MeRow[] = SETTINGS_SECTIONS.flatMap((section) => section.rows)

/**
 * The pages of the app. `entry`: the platform's entry pages (17zk) and the mailed links; `public`: readable without
 * signing in, in their own frame; the rest are a signed-in taker's.
 */
export type PageName =
  // Home
  | 'home' | 'publication'
  // Search
  | 'search'
  // Answered
  | 'history' | 'finished' | 'unfinished' | 'prizes' | 'play' | 'result' | 'review'
  // Scan
  | 'scan' | 'myPasses' | 'passShow' | 'redeem' | 'pass'
  // Messages
  | 'inbox' | 'inboxRewards' | 'inboxItem' | 'conversations' | 'conversation'
  // Me
  | 'account' | 'settings' | 'accountPart' | 'accountBlocks' | 'accountDeletion' | 'wallet' | 'kudosMethod'
  | 'payout' | 'bank' | 'bankEdit' | 'transfer' | 'referrals' | 'referral' | 'mySponsor' | 'staffDesk' | 'staffHandled' | 'maps' | 'map'
  | 'becomeSponsor'
  // Outside the areas
  | 'welcome' | 'becomeScholar' | 'help' | 'helpAsk' | 'faq' | 'ossLicenses' | 'ossLicense' | 'legal' | 'about' | 'verify' | 'takerPage' | 'sponsorPage'
  | 'signIn' | 'signUp' | 'passwordReset' | 'mailLink' | 'oidcCallback' | 'unsubscribe'

export interface Route {
  page: PageName
  /** The area the page belongs to (the bottom menu marks it); null outside the areas. */
  area: AreaKey | null
  /** Whether the frame's navigation shows: not while answering, nor on the welcome step, nor outside the areas. */
  nav: boolean
}

const route = (page: PageName, area: AreaKey | null, nav = area !== null): Route => ({ page, area, nav })

/** The fixed addresses of the app (the ones with an id are matched in {@link routeOf}). */
const FIXED: Readonly<Record<string, Route>> = {
  '/': route('home', 'home'),
  [SEARCH_PATH]: route('search', 'search'),
  '/history': route('history', 'history'),
  [PRIZES_PATH]: route('prizes', 'history'),
  [FINISHED_PATH]: route('finished', 'history'),
  [UNFINISHED_PATH]: route('unfinished', 'history'),
  [SCAN_PATH]: route('scan', 'scan'),
  [MY_PASSES_PATH]: route('myPasses', 'scan'),
  [INBOX_PATH]: route('inbox', 'messages'),
  [INBOX_REWARDS_PATH]: route('inboxRewards', 'messages'),
  [CONVERSATIONS_PATH]: route('conversations', 'messages'),
  [ACCOUNT_PATH]: route('account', 'me'),
  [SETTINGS_PATH]: route('settings', 'me'),
  [ACCOUNT_BLOCKS_PATH]: route('accountBlocks', 'me'),
  [ACCOUNT_DELETION_PATH]: route('accountDeletion', 'me'),
  [WALLET_PATH]: route('wallet', 'me'),
  [PAYOUT_PATH]: route('payout', 'me'),
  [BANK_PATH]: route('bank', 'me'),
  // P1 (⑰c ⑰ ⑰e): the bank account typed in, and a payout to it.
  [BANK_EDIT_PATH]: route('bankEdit', 'me'),
  [TRANSFER_PATH]: route('transfer', 'me'),
  [REFERRALS_PATH]: route('referrals', 'me'),
  [MY_SPONSOR_PATH]: route('mySponsor', 'me'),
  [STAFF_PATH]: route('staffDesk', 'me'),
  [HANDLED_PATH]: route('staffHandled', 'me'),
  // F-S3c: the knowledge maps, a row of "Me".
  [MAPS_PATH]: route('maps', 'me'),
  // Q123a: becoming a Sponsor (㉕ ㉕d), a page of "Me"; becoming a scholar (㊹) right after the welcome step.
  [BECOME_SPONSOR_PATH]: route('becomeSponsor', 'me'),
  '/welcome': route('welcome', null),
  [BECOME_SCHOLAR_PATH]: route('becomeScholar', null),
  '/help': route('help', null),
  // Q122b: board ㊲'s "Ask the AI" row and a question's answer, pages of their own.
  [HELP_ASK_PATH]: route('helpAsk', null),
  '/about': route('about', null),
  // Q122b: boards ㊳b and ㊳c.
  [OSS_LICENSES_PATH]: route('ossLicenses', null),
  '/login': route('signIn', null),
  '/signup': route('signUp', null),
  '/password-reset': route('passwordReset', null),
  '/login/oidc': route('oidcCallback', null),
  '/mail/unsubscribe': route('unsubscribe', null),
}

const ITEM_ROUTES: Readonly<Record<NonNullable<ReturnType<typeof itemPage>>['page'], Route>> = {
  p: route('publication', 'home'),
  play: route('play', 'history', false),
  result: route('result', 'history'),
  redeem: route('redeem', 'scan'),
  pass: route('pass', 'scan'),
  referral: route('referral', 'me'),
}

/**
 * The page and area of an address (its path; `search` only for the old addresses that carry a query), or null for an
 * address the app has no page for. An old address of {@link LEGACY_APP_PATHS} is the page it leads to.
 */
export function routeOf(path: string, search = ''): Route | null {
  const legacy = legacyTarget(path, search)
  if (legacy) {
    const [to, query] = legacy.split('?')
    return routeOf(to, query ? `?${query}` : '')
  }
  const fixed = FIXED[path]
  if (fixed) return fixed
  const item = itemPage(path)
  if (item) return ITEM_ROUTES[item.page]
  if (reviewOf(path)) return route('review', 'history')
  if (passShowOf(path)) return route('passShow', 'scan')
  if (inboxItemOf(path)) return route('inboxItem', 'messages')
  if (conversationOf(path)) return route('conversation', 'messages')
  if (kudosMethodOf(path)) return route('kudosMethod', 'me')
  if (mapOf(path)) return route('map', 'me')
  if (path.startsWith(`${ACCOUNT_PATH}/`)
    && (ACCOUNT_PARTS as readonly string[]).includes(path.slice(ACCOUNT_PATH.length + 1))) {
    return route('accountPart', 'me')
  }
  if (securityRowOf(path)) return route('accountPart', 'me')
  if (path.startsWith('/auth/') && (MAIL_LINK_PAGES as readonly string[]).includes(path.slice('/auth/'.length))) {
    return route('mailLink', null)
  }
  if (faqOf(path)) return route('faq', null)
  if (ossLicenseOf(path)) return route('ossLicense', null)
  if (legalKindOf(path)) return route('legal', null)
  if (verifyKeyOf(path)) return route('verify', null)
  if (takerHandleOf(path)) return route('takerPage', null)
  if (sponsorPageOf(path)) return route('sponsorPage', null)
  return null
}

/**
 * Board ⑦e2 (v292, the requester 2026-12-21): the pages that keep the avatar at the top left, which opens the drawer:
 * only the four of the bottom menu (the home, the search, answered and notifications) with their tabs, but for the
 * prizes, reached from the drawer as well as from answered (decision 4: ← either way). Every other page has ← in the
 * same slot (`frame/BackButton.tsx`), on a phone and on a wide screen alike (decision 3).
 */
export const AVATAR_PAGES: ReadonlySet<PageName> = new Set<PageName>([
  'home', 'search', 'history', 'finished', 'unfinished', 'inbox', 'inboxRewards', 'conversations',
])

/** What the top left of a page holds (⑦e2): the avatar, or ← (an unknown address too: it is not a bottom page). */
export function topLeftOf(path: string, search = ''): 'avatar' | 'back' {
  const found = routeOf(path, search)
  return found && AVATAR_PAGES.has(found.page) ? 'avatar' : 'back'
}

/** An address that changed: `from` (a path, and the query it must carry, if any) leads to `to`. */
export interface LegacyPath {
  from: string
  to: string
  /** Why it moved, and since when. */
  reason: string
}

/**
 * Every address of the app that changed, with where it leads now (as Q79's `LEGACY_PROFILE_PATHS` in the Sponsor app):
 * bookmarks, old mails, the stores' listings and an installed app's start keep working. The only list of redirects;
 * a test checks each. F-F4 moved no page (its areas keep the addresses), so the list starts with the two redirects the
 * app had before.
 */
export const LEGACY_APP_PATHS: readonly LegacyPath[] = [
  { from: '/delete-account', to: '/auth/account-deletion',
    reason: 'Q71: the address given to the stores for a deletion without the app (Google Play\'s policy)' },
  { from: `${ACCOUNT_PATH}?section=details`, to: ACCOUNT_DETAILS_PATH,
    reason: 'Q56: the details were a section of the account page before each part had its own page' },
  { from: `${ACCOUNT_PATH}/details`, to: ACCOUNT_DETAILS_PATH,
    reason: 'Q121f (board ㉗): "About me" is part of the profile now, one page with one "Save"' },
  // T1 (board ⑮): My page's tabs are gone; each was a page of its own already.
  { from: `${ACCOUNT_PATH}?tab=answered`, to: '/history', reason: 'T1 (⑮): the tabs of My page became the profile' },
  { from: `${ACCOUNT_PATH}?tab=kudos`, to: WALLET_PATH, reason: 'T1 (⑮): the tabs of My page became the profile' },
  { from: `${ACCOUNT_PATH}?tab=certificates`, to: `${ACCOUNT_PATH}/certificates`,
    reason: 'T1 (⑮): the tabs of My page became the profile' },
  { from: `${ACCOUNT_PATH}?tab=maps`, to: '/maps', reason: 'T1 (⑮): the tabs of My page became the profile' },
  { from: `${ACCOUNT_PATH}?tab=referrals`, to: '/referrals', reason: 'T1 (⑮): the tabs of My page became the profile' },
  // T1 (board ⑯): the parts of My Kudos are one page.
  ...OLD_WALLET_PARTS.map((part) => ({ from: `${WALLET_PATH}/${part}`, to: WALLET_PATH,
    reason: 'T1 (⑯): the balance, the Kudos by reward and the transactions are one page' })),
]

/** Where an old address leads now, or null when it is not one. A `from` with a query matches when `search` has it. */
export function legacyTarget(path: string, search = ''): string | null {
  const query = new URLSearchParams(search)
  for (const legacy of LEGACY_APP_PATHS) {
    const [fromPath, fromQuery] = legacy.from.split('?')
    if (fromPath !== path) continue
    const wanted = new URLSearchParams(fromQuery ?? '')
    if ([...wanted].every(([key, value]) => query.get(key) === value)) return legacy.to
  }
  return null
}

/**
 * Every page the app had when F-F4 began (2026-11-09), one address each (an id is a sample: the end-to-end test opens
 * each with ids of its own). Only grows: an address in it that stops being a page must get a {@link LEGACY_APP_PATHS}
 * entry, and the test fails until it does.
 */
export const OLD_ROUTES: readonly string[] = [
  '/',
  '/?q=sample',
  '/?shorts=sample',
  '/p/sample',
  '/history',
  '/play/sample',
  '/result/sample',
  '/scan',
  '/redeem/sample',
  '/pass/sample',
  '/inbox',
  '/inbox/message/sample',
  '/inbox/broadcast/sample',
  '/conversations',
  '/conversations/sample',
  '/account',
  '/account?section=details',
  '/account?tab=answered',
  '/account?tab=kudos',
  '/account?tab=certificates',
  '/account?tab=maps',
  '/account?tab=referrals',
  '/account/profile',
  '/account/details',
  '/account/certificates',
  '/account/security',
  '/account/mail',
  '/account/preferences',
  '/account/id',
  '/account/delete',
  '/wallet',
  '/wallet/balance',
  '/wallet/rewards',
  '/wallet/history',
  '/wallet/kudos/PLATFORM',
  '/wallet/kudos/SPONSOR_CASH',
  '/wallet/kudos/OFFLINE_REDEEM',
  '/wallet/kudos/DIGITAL_PRIZE',
  '/wallet/payout',
  '/wallet/bank',
  '/referrals',
  '/referral/sample',
  '/my-sponsor',
  '/staff',
  '/staff/handled',
  '/welcome',
  '/help',
  '/about',
  '/legal/terms',
  '/legal/sponsor-terms',
  '/legal/privacy',
  '/legal/commerce',
  '/legal/ai',
  '/legal/contest-rules',
  '/verify/sample',
  '/u/sample',
  '/s/sample',
  '/login',
  '/signup',
  '/password-reset',
  '/login/oidc',
  '/mail/unsubscribe',
  '/delete-account',
  '/auth/verify-email',
  '/auth/join',
  '/auth/password-reset',
  '/auth/email-link',
  '/auth/account-deletion',
  '/auth/invitation',
  '/auth/passkey-confirm',
]
