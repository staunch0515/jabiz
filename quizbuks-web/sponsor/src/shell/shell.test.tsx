import type { ReactElement } from 'react'
import { describe, expect, it } from 'vitest'
import { SPONSOR } from '../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { quizIdOf } from '../content/paths'
import { publicationIdOf } from '../publishing/paths'
import { areaOf, AREA_KEYS, AREAS, bottomBarAreas, COMPANY_AREA, companyRow, placeOf, rootOf, shownTabs, TOP_AREAS } from './areas'
import defaults from './bottom-bar.default.json'
import { legacyTarget, LEGACY_RULES } from './legacy'
import { shellMessages } from './messages'
import { pageOf } from './routes'

const ALL = { kudos: true, benefits: true }
const NONE = { kudos: false, benefits: false }

describe('the areas (F-F3, Q119a)', () => {
  it('are six areas in the top row and the pages under the name, each with an icon, its tabs and views unique and every one a page', () => {
    // Board S6a (需求方 2026-12-14): 首页, quizzes, publications, skills & achievements, Takers, money.
    expect(AREA_KEYS).toEqual(['home', 'quizzes', 'publications', 'skills', 'scholars', 'money', 'company'])
    expect(TOP_AREAS.map((area) => area.key)).toEqual(['home', 'quizzes', 'publications', 'skills', 'scholars', 'money'])
    expect(COMPANY_AREA.place).toBe('name')
    for (const area of AREAS) {
      expect(area.icon, area.key).toBeDefined()
      expect(new Set(area.tabs.map((tab) => tab.key)).size, area.key).toBe(area.tabs.length)
      for (const tab of area.tabs) {
        if (tab.views) {
          expect(tab.path, tab.key).toBe(tab.views[0].path)
          expect(new Set(tab.views.map((v) => v.key)).size, tab.key).toBe(tab.views.length)
          for (const v of tab.views) {
            expect(pageOf(v.path, '', ALL), v.path).not.toBeNull()
            expect(placeOf(v.path), v.path).toEqual({ area, tab, view: v })
          }
        } else {
          expect(pageOf(tab.path, '', ALL), tab.path).not.toBeNull()
          expect(placeOf(tab.path), tab.path).toEqual({ area, tab })
        }
      }
    }
  })

  it('say what board S6a says: 首页, and the profile with the opening of reward methods and features (需求方 2026-12-14)', () => {
    const zh = shellMessages.zh.shell
    expect(TOP_AREAS.map((area) => zh.areas[area.key])).toEqual(['首页', '知识问答', '发布', '技能与成就', '学者', '资金'])
    expect(zh.tabs.home.home).toBe('首页')
    expect(zh.avatar.hints.profile).toBe('基本信息、企业认证、奖励方式与功能的开通')
    expect(shellMessages.ja.shell.areas.home).toBe('ホーム')
    expect(shellMessages.en.shell.areas.home).toBe('Home')
    expect(shownTabs(COMPANY_AREA, ALL).map((tab) => tab.key)).not.toContain('inbox')
  })

  it('name every area, tab and view in every language', () => {
    const english = keyPaths(shellMessages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(shellMessages[lng]), lng).toEqual(english)
      expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(english))
      expect(emptyTexts(SPONSOR, lng), lng).toEqual([])
      // Never the retired names of the Sponsor's pages (F-F5b), nor "customer" (the Takers are Takers).
      expect(JSON.stringify(shellMessages[lng])).not.toMatch(/后台|管理画面|コンソール|console|back office|顾客|客户|お客様|customer/i)
    }
    const en = shellMessages.en.shell
    for (const area of AREAS) {
      expect(en.areas[area.key], area.key).toBeTruthy()
      if (area.place === 'top') expect(en.bottom[area.key as keyof typeof en.bottom], area.key).toBeTruthy()
      const tabs = en.tabs[area.key] as Record<string, string>
      for (const tab of area.tabs) {
        expect(tabs[tab.key], `${area.key}.${tab.key}`).toBeTruthy()
        const views = ((en.views as Record<string, Record<string, Record<string, string>>>)[area.key] ?? {})[tab.key]
        for (const v of tab.views ?? []) expect(views?.[v.key], `${area.key}.${tab.key}.${v.key}`).toBeTruthy()
      }
    }
  })

  it('place a page under the longest address it is under; nothing outside the areas', () => {
    // Q119g: the benefits' four lists are one tab (filters on the page), the statistics and the verification pages
    // under their tab.
    expect(placeOf('/benefits/offers')?.tab.key).toBe('benefits')
    expect(placeOf('/benefits/purchases/p1')?.tab.key).toBe('benefits')
    expect(placeOf('/publications/abc')?.tab.key).toBe('publications')
    expect(placeOf('/skills')?.area.key).toBe('skills')
    expect(placeOf('/money/wallet/topups/t1')?.tab.key).toBe('accounts')
    expect(placeOf('/money/account')?.tab.key).toBe('accounts')
    expect(placeOf('/money/ai')?.also?.path).toBe('/money/ai')
    expect(placeOf('/money/accounts')?.tab.key).toBe('accounts')
    expect(placeOf('/money/transactions')?.tab.key).toBe('transactions')
    expect(placeOf('/company/page/stats')?.tab.key).toBe('page')
    expect(placeOf('/company/staff')?.tab.key).toBe('staff')
    expect(placeOf('/company')?.tab.key).toBe('profile')
    expect(placeOf('/company/verification')?.tab.key).toBe('profile')
    // Q125c: the Sponsor's challenges are gone: their old addresses lead to the profile (legacy-paths.json), under
    // whose address they are.
    expect(placeOf('/company/challenges/p1')?.tab.key).toBe('profile')
    expect(placeOf('/company/library/media')?.tab.key).toBe('library')
    expect(placeOf('/company/products')?.tab.key).toBe('products')
    // Board S6a: the platform's messages are in no menu, but their page is still theirs, not the profile's.
    expect(placeOf('/company/inbox')?.tab.key).toBe('inbox')
    expect(placeOf('/quizzes/q1')?.tab.key).toBe('quizzes')
    expect(placeOf('/scholars/conversations/c1')?.tab.key).toBe('conversations')
    // Q119e: the prizes are one page (no views); the done list and the invitation lists are tabs' pages.
    expect(placeOf('/scholars/prizes/done')?.tab.key).toBe('prizes')
    expect(placeOf('/scholars/prizes/done')?.view).toBeUndefined()
    expect(placeOf('/scholars/invitations')?.tab.key).toBe('invitations')
    expect(placeOf('/account')).toBeNull()
    expect(placeOf('/help')).toBeNull()
  })

  it('hide the Kudos wallet without Kudos and the benefits without a benefit role', () => {
    // Q119f (board S25): the three accounts are one page; the money area opens there either way.
    const money = areaOf('money')!
    expect(money.tabs.map((tab) => tab.key)).toEqual(['accounts', 'transactions', 'bills'])
    expect(rootOf(money, ALL)).toBe('/money/accounts')
    expect(rootOf(money, NONE)).toBe('/money/accounts')
    // Board S6a's order (v1796630019-7cc7); the platform's messages are not listed (需求方 2026-12-14).
    expect(shownTabs(COMPANY_AREA, NONE).map((tab) => tab.key)).toEqual(['page', 'products', 'library',
      'profile', 'staff', 'mail-server'])
    expect(shownTabs(COMPANY_AREA, ALL).map((tab) => tab.key)).toEqual(['page', 'products', 'library',
      'profile', 'staff', 'benefits', 'mail-server'])
    // Q119g, boards S30–S37: the row of the Sponsor's own pages in the board's order (Q125c: 挑战与成就 gone), the
    // benefits only with a benefit role.
    expect(companyRow(ALL).map((tab) => tab.key)).toEqual(['page', 'profile', 'staff', 'benefits',
      'mail-server'])
    expect(companyRow(NONE).map((tab) => tab.key)).toEqual(['page', 'profile', 'staff', 'mail-server'])
    // A page under a hidden row tab keeps it in the row (合作权益 reached without a benefit role); a tab that is not
    // in the row (the platform's messages) never joins it.
    expect(companyRow(NONE, 'benefits').map((tab) => tab.key)).toEqual(['page', 'profile', 'staff',
      'benefits', 'mail-server'])
    expect(companyRow(NONE, 'inbox').map((tab) => tab.key)).toEqual(['page', 'profile', 'staff',
      'mail-server'])
  })

  it('lead a hidden view to its tab\'s first view, and keep a hidden tab\'s and a top-up\'s addresses', () => {
    const wallet = pageOf('/money/wallet', '', NONE) as ReactElement<{ to: string }>
    expect(wallet.props.to).toBe('/money/accounts')
    expect((pageOf('/money/wallet', '', ALL) as ReactElement).type).not.toBe((wallet as ReactElement).type)
    expect((pageOf('/benefits', '', NONE) as ReactElement).type).not.toBe((wallet as ReactElement).type)
    expect((pageOf('/scholars', '', ALL) as ReactElement<{ to: string }>).props.to).toBe('/scholars/prizes')
    // A top-up's own page stays without Kudos: Stripe returns a cash top-up there.
    expect((pageOf('/money/wallet/topups/t1', '?checkout=paid', NONE) as ReactElement).type)
      .not.toBe((wallet as ReactElement).type)
    expect((pageOf('/money/wallet/bank/t1', '', NONE) as ReactElement).type).not.toBe((wallet as ReactElement).type)
  })

  it('never take a tab of the publications or the quizzes for a key', () => {
    expect(publicationIdOf('/publications/map')).toBeNull()
    expect(publicationIdOf('/publications/new')).toBe('new')
    expect(publicationIdOf('/publications/0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b')).toBe(
      '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b')
    expect(quizIdOf('/quizzes/library')).toBeNull()
    expect(quizIdOf('/quizzes/products')).toBeNull()
    expect(quizIdOf('/quizzes/q1')).toBe('q1')
  })
})

describe('the bottom menu (F-F3, Q119a)', () => {
  it('starts from the parameter\'s declared value, the home, publications, Learners and money', () => {
    expect(bottomBarAreas(defaults.bottomBar)).toEqual(['home', 'publications', 'scholars', 'money'])
  })

  it('leaves out unknown keys, the name\'s pages and repeats, in the parameter\'s order', () => {
    expect(bottomBarAreas(' money, home,nothing,money ,company,skills')).toEqual(['money', 'home', 'skills'])
    expect(bottomBarAreas('')).toEqual([])
  })

  it('reads the keys before Q119a as today\'s, so a stored value needs no change', () => {
    expect(bottomBarAreas('home,publications,prizes,messages')).toEqual(['home', 'publications', 'scholars'])
    expect(bottomBarAreas('assets,hub,benefits')).toEqual(['quizzes'])
  })
})

describe('the old addresses (F-F3)', () => {
  it.each(LEGACY_RULES.map((rule) => [rule.example, rule.expect]))('lead %s to %s', (example, expected) => {
    const url = new URL(example, 'https://quizbuks.test')
    expect(legacyTarget(url.pathname, url.search)).toBe(expected)
  })

  it('lead to pages that exist, never to another old address, and never take an address in use', () => {
    for (const rule of LEGACY_RULES) {
      const url = new URL(rule.expect, 'https://quizbuks.test')
      expect(legacyTarget(url.pathname, url.search), rule.expect).toBeNull()
      expect(pageOf(url.pathname, url.search, ALL), rule.expect).not.toBeNull()
      expect(pageOf(rule.from.replace(/\/$/, ''), '', ALL), rule.from).toBeNull()
    }
  })

  it('leave the addresses of today alone', () => {
    for (const path of ['/home', '/quizzes', '/company/library', '/company/products', '/company/inbox', '/publications',
      '/skills',
      '/scholars/prizes', '/scholars/notices', '/company', '/company/page', '/benefits', '/money/wallet', '/account']) {
      expect(legacyTarget(path, ''), path).toBeNull()
    }
  })
})
