import {
  FileQuestion,
  House,
  Megaphone,
  Network,
  Store,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { BENEFITS_PATH } from '../benefits/api'
import { QUIZZES_PATH } from '../content/paths'
import { PROFILE_PATH, profilePath } from '../profile/paths'
import { PUBLICATIONS_PATH } from '../publishing/paths'
import {
  ACHIEVEMENTS_PATH,
  AI_CREDIT_PATH,
  ASSETS_PATH,
  BILLS_PATH,
  CONVERSATIONS_PATH,
  FEE_ACCOUNT_PATH,
  HOME_PATH,
  MAP_PATH,
  MONEY_ACCOUNTS_PATH,
  NOTICES_PATH,
  CUSTOM_ITEMS_PATH,
  INBOX_PATH,
  PRODUCTS_PATH,
  PRIZES_PATH,
  INVITATIONS_PATH,
  TRANSACTIONS_PATH,
  WALLET_PATH,
} from './paths'

/**
 * The Sponsor app's places (F-F3; Q119a, docs/quizbuks/plans/Q119-sponsor-pages.md section 2.1): six areas in the
 * top row and the pages under the Sponsor's name at the top right (`company`), each a place with its pages as tabs
 * under the title, and a tab with a row of views when it holds several pages (the views of "Media & texts"; the pages
 * a later phase makes one). **New features add a tab, a view or an entry under the Sponsor's name, never an area of
 * the top row nor a bottom-menu entry** (backend/quizbuks/CLAUDE.md section 5). The top row, the name's menu, the
 * tabs, the views, the phone's bottom menu and drawer and the areas' root addresses all come from this one list.
 */
export type AreaKey = 'home' | 'quizzes' | 'publications' | 'skills' | 'scholars' | 'money' | 'company'

/** What decides whether an area, a tab or a view shows (the server decides what may be done; this only hides). */
export interface ShellState {
  /** The Sponsor may pay rewards in the platform's Kudos (Q28): the Kudos wallet and its top-ups. */
  kudos: boolean
  /** The Sponsor holds one of the benefit roles (BENEFIT_PROVIDER, BENEFIT_SPONSOR; `qb.sponsor.benefit-access`). */
  benefits: boolean
}

export interface AreaView {
  /** Unique within the tab: the view's text is `shell.views.<area>.<tab>.<key>`, its test id `page-view-<key>`. */
  key: string
  path: string
  when?: (state: ShellState) => boolean
}

export interface AreaTab {
  /** Unique within the area: the tab's text is `shell.tabs.<area>.<key>`, its test id `page-tab-<key>`. */
  key: string
  /** Where the tab opens (its first view that shows, when it has views). */
  path: string
  /** The pages of the tab, in a row under the tabs; the first is the tab's own address. */
  views?: readonly AreaView[]
  /**
   * Other addresses whose pages belong to the tab without a view row (Q119f: an account's detail page under the
   * accounts); with a condition, an address that does not show leads to the tab.
   */
  also?: readonly { path: string; when?: (state: ShellState) => boolean }[]
  when?: (state: ShellState) => boolean
  /**
   * Q119g (boards S30–S37): one of the tabs in the row of the Sponsor's own pages (`CompanyHeader`). The name's menu
   * lists every tab of `company`; the row only these.
   */
  row?: boolean
  /**
   * A page of the area that no menu lists (board S6a, 需求方 2026-12-14: 「平台的消息」 is not under the name; the same list
   * is under 学者 › 通知与公告, and "Home"'s to-do leads to its page). It still belongs to the area: no tab row over it.
   */
  unlisted?: boolean
}

export interface Area {
  /** The area's name is `shell.areas.<key>`, its short name in the bottom menu `shell.bottom.<key>`. */
  key: AreaKey
  icon: LucideIcon
  /** `top`: in the top row; `name`: under the Sponsor's name at the top right. */
  place: 'top' | 'name'
  tabs: readonly AreaTab[]
  when?: (state: ShellState) => boolean
}

export const AREAS: readonly Area[] = [
  { key: 'home', icon: House, place: 'top', tabs: [{ key: 'home', path: HOME_PATH }] },
  { key: 'quizzes', icon: FileQuestion, place: 'top', tabs: [{ key: 'quizzes', path: QUIZZES_PATH }] },
  { key: 'publications', icon: Megaphone, place: 'top', tabs: [{ key: 'publications', path: PUBLICATIONS_PATH }] },
  { key: 'skills', icon: Network, place: 'top', tabs: [{ key: 'maps', path: MAP_PATH },
    { key: 'achievements', path: ACHIEVEMENTS_PATH }] },
  { key: 'scholars', icon: Users, place: 'top', tabs: [
    // Q119e (S15–17): one page; what was three views (in store, cash, digital) is the queue's filter.
    { key: 'prizes', path: PRIZES_PATH },
    { key: 'conversations', path: CONVERSATIONS_PATH },
    { key: 'notices', path: NOTICES_PATH },
    { key: 'invitations', path: INVITATIONS_PATH },
    { key: 'custom-items', path: CUSTOM_ITEMS_PATH },
  ] },
  { key: 'money', icon: Wallet, place: 'top', tabs: [
    // Q119f (board S25): one page of the three accounts, each card leading to its detail page (no view row).
    { key: 'accounts', path: MONEY_ACCOUNTS_PATH, also: [
      { path: WALLET_PATH, when: (state) => state.kudos },
      { path: FEE_ACCOUNT_PATH },
      { path: AI_CREDIT_PATH },
    ] },
    { key: 'transactions', path: TRANSACTIONS_PATH },
    { key: 'bills', path: BILLS_PATH },
  ] },
  // S1 (board D0): the name's menu in the board's order; the products and the asset library moved here from the
  // quizzes. Board S6a has no 「平台的消息」 in the menu (需求方 2026-12-14): its page is unlisted. Q119g (S30–S37): six of them are the row of the Sponsor's own pages;
  // the public page's statistics and the company verification are pages under their tab (Q125c took 挑战与成就 away), the
  // benefits' four lists one page with filters.
  { key: 'company', icon: Store, place: 'name', tabs: [
    { key: 'page', path: profilePath('page'), row: true },
    { key: 'products', path: PRODUCTS_PATH },
    // Q119i (board S29): the library's kinds are a row of chips on its page, with their counts.
    { key: 'library', path: ASSETS_PATH },
    // Q119v (board S6a, v1796630019-7cc7): the Sponsor's details follow the library, the benefits come before the
    // mail server, as in the row of the Sponsor's own pages.
    { key: 'profile', path: PROFILE_PATH, row: true },
    { key: 'staff', path: profilePath('staff'), row: true },
    { key: 'benefits', path: BENEFITS_PATH, row: true, when: (state) => state.benefits },
    { key: 'mail-server', path: profilePath('mail-server'), row: true },
    { key: 'inbox', path: INBOX_PATH, unlisted: true },
  ] },
]

export const AREA_KEYS: readonly AreaKey[] = AREAS.map((area) => area.key)

/** Whether the area shows. */
export const areaShown = (area: Area, state: ShellState) => area.when?.(state) ?? true

/** The views of a tab that show (none for a tab without views). */
export function shownViews(tab: AreaTab, state: ShellState): AreaView[] {
  return (tab.views ?? []).filter((v) => v.when?.(state) ?? true)
}

/** Whether a tab shows: by its own condition and, with views, while one of them does. */
const tabShown = (tab: AreaTab, state: ShellState) =>
  (tab.when?.(state) ?? true) && (tab.views === undefined || shownViews(tab, state).length > 0)

/** The tabs of an area that show (in the menus; an unlisted one never). */
export function shownTabs(area: Area, state: ShellState): AreaTab[] {
  return area.tabs.filter((tab) => !tab.unlisted && tabShown(tab, state))
}

/** Where a tab opens: its first view that shows, or its own address. */
export function tabRoot(tab: AreaTab, state: ShellState): string {
  return shownViews(tab, state)[0]?.path ?? tab.path
}

/** Where an area opens: its first tab that shows. */
export function rootOf(area: Area, state: ShellState): string {
  return tabRoot(shownTabs(area, state)[0] ?? area.tabs[0], state)
}

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`)

export interface Place {
  area: Area
  tab: AreaTab
  /** The view the path is (or is under); absent for a tab without views. */
  view?: AreaView
  /** The tab's other address the path is (or is under), when it is one (`AreaTab.also`). */
  also?: { path: string; when?: (state: ShellState) => boolean }
}

/**
 * The area, tab and view of a path: the address that is the path or the longest one the path is under (a
 * publication's page is under the publications' tab, `/benefits/offers` is the offers' view, not the catalog's).
 * Null outside the areas (the account, the help).
 */
export function placeOf(path: string): Place | null {
  let best: { place: Place; length: number } | null = null
  const consider = (place: Place, address: string) => {
    if (under(path, address) && (!best || address.length > best.length)) best = { place, length: address.length }
  }
  for (const area of AREAS) {
    for (const tab of area.tabs) {
      if (tab.views) for (const v of tab.views) consider({ area, tab, view: v }, v.path)
      else consider({ area, tab }, tab.path)
      for (const other of tab.also ?? []) consider({ area, tab, also: other }, other.path)
    }
  }
  return (best as { place: Place } | null)?.place ?? null
}

/** The area by its key. */
export function areaOf(key: string): Area | undefined {
  return AREAS.find((area) => area.key === key)
}

/** The areas of the top row (`place: 'top'`). */
export const TOP_AREAS: readonly Area[] = AREAS.filter((area) => area.place === 'top')

/** The pages under the Sponsor's name. */
export const COMPANY_AREA: Area = AREAS.find((area) => area.key === 'company')!

/**
 * Q119g (S30–S37): the tabs in the row of the Sponsor's own pages, in the board's order (公开主页 · 发起方资料 · 店员 ·
 * 合作权益 · 邮件服务器; Q125c took 挑战与成就 away), those that show.
 */
export const COMPANY_ROW_ORDER: readonly string[] = ['page', 'profile', 'staff', 'benefits', 'mail-server']
export function companyRow(state: ShellState, current?: string): AreaTab[] {
  // A page under a row tab keeps that tab in the row, current, even where the tab is hidden (合作权益 without a
  // benefit role, reached from the overview's card): the row never loses the page the Sponsor is on.
  const shown = COMPANY_AREA.tabs.filter((tab) => tab.row && (tab.key === current || tabShown(tab, state)))
  return COMPANY_ROW_ORDER.flatMap((key) => shown.filter((tab) => tab.key === key))
}

/**
 * The area keys of the bottom menu before Q119a, read as today's (the parameter's stored value is not changed): the
 * prizes and the messages are the Takers' area now, the asset library the quizzes', the hub the name's menu (not in
 * the bottom menu).
 */
export const LEGACY_AREA_KEYS: Readonly<Record<string, AreaKey>> = {
  prizes: 'scholars', messages: 'scholars', assets: 'quizzes', benefits: 'company', hub: 'company',
}

/**
 * The bottom menu's areas from the parameter `qb.sponsor.bottom-bar` (comma-separated area keys of the top row, the
 * keys before Q119a read as today's): unknown keys, the name's pages and repeats are left out, in the parameter's
 * order.
 */
export function bottomBarAreas(value: string): AreaKey[] {
  const keys: AreaKey[] = []
  for (const part of value.split(',')) {
    const raw = part.trim()
    const key = (LEGACY_AREA_KEYS[raw] ?? raw) as AreaKey
    if (TOP_AREAS.some((area) => area.key === key) && !keys.includes(key)) keys.push(key)
  }
  return keys
}
