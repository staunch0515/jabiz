import { configureClient, i18n, session } from '@jabiz/client'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { navigate } from '../qb/router'
import { frameServer } from '../test/frameServer'
import { AVATAR_PAGES, topLeftOf } from './areas'
import { BackButton, historyBack } from './BackButton'

/*
 * Board ⑦e2 (v292, the requester 2026-12-21): only the four pages of the bottom menu keep the avatar at the top left;
 * every other page has ← in the same slot, which goes back in the history, or home when there is none.
 */

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('the top left of each page (⑦e2 BackRules)', () => {
  it('keeps the avatar on the four pages of the bottom menu and their tabs', () => {
    for (const path of ['/', '/search', '/history', '/history/finished', '/history/unfinished', '/inbox',
      '/inbox/rewards', '/conversations']) {
      expect(topLeftOf(path), path).toBe('avatar')
    }
    expect([...AVATAR_PAGES].sort()).toEqual(
      ['conversations', 'finished', 'history', 'home', 'inbox', 'inboxRewards', 'search', 'unfinished'])
  })

  it('has ← on every page of the menu, the settings\' pages and those one level deeper', () => {
    for (const path of [
      // The menu ⑭: profile, Kudos, prizes (from answered too, decision 4), skills, achievements, settings.
      '/account', '/wallet', '/history/prizes', '/maps', '/account/certificates', '/settings',
      // The settings' pages.
      '/account/mail', '/account/language', '/account/appearance', '/account/security', '/account/blocks',
      '/account/preferences', '/account/id', '/account/profile', '/help', '/about', '/legal/terms',
      // One level deeper: a kind of Kudos, the payout, a map.
      '/wallet/kudos/PLATFORM', '/wallet/payout', '/maps/sample',
      // Decisions 1 and 2: the result, a notification, a Sponsor's page, a quiz's start page.
      '/result/sample', '/inbox/message/sample', '/s/sample', '/p/sample',
    ]) {
      expect(topLeftOf(path), path).toBe('back')
    }
  })

  it('goes back in the history, and home when the page was opened first', async () => {
    window.history.replaceState(null, '', '/wallet')
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {})
    historyBack()
    expect(back).not.toHaveBeenCalled()
    expect(window.location.pathname).toBe('/')
    navigate('/wallet')
    historyBack()
    expect(back).toHaveBeenCalledTimes(1)
  })

  it('names ← in the three languages', async () => {
    const names: Record<string, string> = { zh: '返回', ja: '戻る', en: 'Back' }
    const before = i18n.language
    for (const [language, name] of Object.entries(names)) {
      await i18n.changeLanguage(language)
      render(<BackButton />)
      expect(screen.getByTestId('head-back')).toHaveAccessibleName(name)
      cleanup()
    }
    await i18n.changeLanguage(before)
  })

  it('draws ← where the avatar was on a page of the menu (Kudos ⑦e2c), the name still in the middle', async () => {
    frameServer()
    window.history.replaceState(null, '', '/wallet')
    render(<App />)
    const back = await screen.findByTestId('head-back')
    const bar = screen.getByTestId('area-header')
    expect(bar).toContainElement(back)
    expect(screen.queryByTestId('head-avatar')).toBeNull()
    // The same 36 px slot, the title centred over the bar, no row of its own.
    expect(back).toHaveClass('size-(--x-avatar)')
    expect(bar.querySelectorAll('[data-head]')).toHaveLength(1)
    expect(bar.querySelector('[data-head]')).toHaveClass('pl-(--x-side)')
    expect(screen.getByTestId('head-title')).toHaveClass('absolute', 'mx-auto', 'text-center')
  })

  it('draws ← on the prizes, a tab of answered, and the avatar on answered itself (decision 4)', async () => {
    frameServer()
    window.history.replaceState(null, '', '/history/prizes')
    render(<App />)
    await screen.findByTestId('prizes')
    expect(screen.getByTestId('head-back')).toBeInTheDocument()
    expect(screen.queryByTestId('head-avatar')).toBeNull()
    await userEvent.click(screen.getByTestId('page-tab-answered'))
    await screen.findByTestId('head-avatar')
    expect(screen.queryByTestId('head-back')).toBeNull()
  })

  it('leaves the settings with ← and the account\'s row without a picture (⑦e2b)', async () => {
    frameServer()
    window.history.replaceState(null, '', '/settings')
    render(<App />)
    const row = await screen.findByTestId('settings-account')
    expect(screen.getByTestId('head-back')).toBeInTheDocument()
    expect(screen.queryByTestId('head-avatar')).toBeNull()
    expect(row.querySelector('[data-slot="avatar"], img')).toBeNull()
    expect(row).toHaveClass('min-h-[68px]')
  })
})
