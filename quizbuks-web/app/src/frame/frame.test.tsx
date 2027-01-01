import { configureClient, i18n, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { frameServer, json, prize } from '../test/frameServer'

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => vi.restoreAllMocks())

describe('the frame of the signed-in pages (F-F4)', () => {
  it('moves the focus to the title of the page it goes to, from the bottom menu', async () => {
    frameServer()
    window.history.replaceState(null, '', '/')
    render(<App />)
    await screen.findByTestId('home')
    await userEvent.click(screen.getByTestId('bottom-bar-history'))
    const title = await screen.findByRole('heading', { level: 1, name: 'History' })
    await waitFor(() => expect(title).toHaveFocus())
  })

  it('keeps the focus on a tab when the tab is followed, and marks the page it leads to', async () => {
    frameServer()
    window.history.replaceState(null, '', '/history')
    render(<App />)
    const tab = await screen.findByTestId('page-tab-prizes')
    tab.focus()
    await userEvent.keyboard('{Enter}')
    await screen.findByTestId('prizes')
    expect(window.location.pathname).toBe('/history/prizes')
    expect(screen.getByTestId('page-tab-prizes')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveFocus()
  })

  it('moves between the tabs with the arrow keys', async () => {
    frameServer()
    window.history.replaceState(null, '', '/inbox')
    render(<App />)
    const first = await screen.findByTestId('page-tab-inbox')
    first.focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByTestId('page-tab-rewards')).toHaveFocus()
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByTestId('page-tab-conversations')).toHaveFocus()
    await expectAccessible()
  })

  it('keeps the page clear of the bottom menu on a phone and not on a wide screen', async () => {
    frameServer()
    window.history.replaceState(null, '', '/history')
    render(<App />)
    await screen.findByTestId('history')
    const main = screen.getByRole('main')
    expect(main.className).toContain('pb-[calc(var(--bottom-bar-offset)')
    expect(main.className).toContain('md:pb-4')
  })

  it('lets the last row of a page with the scan button scroll up clear of it, and no more elsewhere (Q114 M3)', async () => {
    frameServer()
    window.history.replaceState(null, '', '/history')
    render(<App />)
    await screen.findByTestId('history')
    expect(screen.getByTestId('page-fab')).toBeInTheDocument()
    expect(screen.getByRole('main').className).toContain('var(--x-fab-room)')
    cleanup()
    window.history.replaceState(null, '', '/settings')
    render(<App />)
    await screen.findByTestId('settings')
    expect(screen.queryByTestId('page-fab')).toBeNull()
    expect(screen.getByRole('main').className).not.toContain('var(--x-fab-room)')
  })

  it('writes a prize\'s date in the right column on a line of its own, whole (Q114 D3)', async () => {
    frameServer({ prizes: [prize({ sponsorCompany: '云岭茶舍（样板） with a long name' })] })
    window.history.replaceState(null, '', '/')
    render(<App />)
    const row = await screen.findByTestId('aside-prize')
    expect(within(row).getByTestId('aside-prize-from')).toHaveClass('truncate')
    expect(within(row).getByTestId('aside-prize-by')).toHaveTextContent('by Jan 1')
    expect(within(row).getByTestId('aside-prize-by')).not.toHaveClass('truncate')
  })

  it('puts the page in the middle column of a wide screen, 600 px between two dividers (Q113 §9.1 "宽屏")', async () => {
    frameServer()
    window.history.replaceState(null, '', '/')
    render(<App />)
    await screen.findByTestId('home')
    expect(screen.getByRole('main')).toHaveClass('pt-0')
    expect(screen.getByTestId('x-column')).toHaveClass('md:w-(--x-column)', 'md:border-x')
    // The left column (icons alone, names from xl) and the right one (from xl): drawn at once, shown by the width.
    expect(screen.getByTestId('side-rail')).toHaveClass('md:flex', 'w-(--x-rail-compact)', 'xl:w-(--x-rail)')
    expect(screen.getByTestId('side-aside')).toHaveClass('hidden', 'xl:flex', 'w-(--x-aside)', 'ml-(--x-aside-gap)')
    // The column ends with the prizes' card: no loose links under it (the help is a row of the left column, the terms
    // rows of 设置 › 关于本 App; requester 2026-12-09).
    const aside = screen.getByTestId('side-aside')
    expect(aside.lastElementChild).toHaveAttribute('data-testid', 'aside-prizes')
    expect(within(aside).queryByRole('navigation')).toBeNull()
    expect(within(aside).queryByRole('link', { name: /help|terms|privacy|rules/i })).toBeNull()
  })
})

describe('a Sponsor\'s page signed in (Q114 C14; T4)', () => {
  it('is a page of the frame: the bottom menu, the left column; no bar and no way back but the gesture', async () => {
    frameServer()
    window.history.replaceState(null, '', '/s/acme-bakery')
    render(<App />)
    expect(await screen.findByTestId('x-column')).toBeInTheDocument()
    expect(screen.getByTestId('side-rail')).toBeInTheDocument()
    expect(screen.queryByTestId('sponsor-site-controls')).toBeNull()
    expect(screen.queryByTestId('public-header')).toBeNull()
    // Boards ㉑ (the requester, 2026-12-01 and 12-03): the page's first row is its own; no ← anywhere.
    expect(screen.queryByTestId('header')).toBeNull()
    expect(screen.queryByTestId('header-back')).toBeNull()
    expect(screen.queryByRole('banner')).toBeNull()
  })
})

describe('the right column\'s prize (Q114 D2)', () => {
  it('says "Show pass" with the QR code\'s mark', async () => {
    frameServer({ prizes: [prize()] })
    window.history.replaceState(null, '', '/')
    render(<App />)
    const open = await screen.findByTestId('aside-prize-open')
    expect(open).toHaveTextContent('Show pass')
    expect(open.querySelector('svg')).not.toBeNull()
  })
})

describe('the navigation (Q113 §9.2)', () => {
  it('has a bottom menu of four icons, their names for screen readers, the current one marked', async () => {
    frameServer()
    window.history.replaceState(null, '', '/history')
    render(<App />)
    await screen.findByTestId('history')
    const bar = document.querySelector('[data-slot="bottom-bar"]')!
    expect(bar).toHaveAttribute('data-variant', 'icons')
    const entries = [...bar.querySelectorAll('a')]
    expect(entries.map((a) => a.textContent)).toEqual(['Home', 'Search', 'History', 'Notifications'])
    expect(screen.getByTestId('bottom-bar-history')).toHaveAttribute('aria-current', 'page')
    for (const gone of ['bottom-bar-scan', 'bottom-bar-me']) expect(screen.queryByTestId(gone)).toBeNull()
  })

  it('scans from the floating button of a first-level page, and from no page under another', async () => {
    frameServer()
    window.history.replaceState(null, '', '/history')
    const { unmount } = render(<App />)
    await screen.findByTestId('history')
    const fab = screen.getByTestId('page-fab')
    expect(fab).toHaveAttribute('href', '/scan')
    expect(fab).toHaveAccessibleName('Scan')
    expect(fab).toHaveAttribute('data-variant', 'timeline')
    expect(fab).toHaveClass('md:hidden')
    unmount()
    window.history.replaceState(null, '', '/account/id')
    render(<App />)
    await screen.findByTestId('page-lead')
    expect(screen.queryByTestId('page-fab')).toBeNull()
  })

  it('opens the drawer from the avatar (⑭): who is signed in, the rows, and a row followed closes it', async () => {
    frameServer({ createdAt: '2026-06-10T00:00:00Z', wallet: { available: '1440', pending: '0' },
      prizes: [prize(), prize({ prizeId: 'r2' }), prize({ prizeId: 'r3' })],
      certificates: [{ revokedAt: null }, { revokedAt: null }, { revokedAt: '2026-07-01T00:00:00Z' }] })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    await screen.findByTestId('history')
    const avatar = screen.getByTestId('head-avatar')
    expect(avatar).toHaveAttribute('aria-haspopup', 'dialog')
    await userEvent.click(avatar)
    const drawer = await screen.findByTestId('drawer')
    expect(drawer).toHaveClass('w-(--x-drawer)')
    expect(screen.getByTestId('drawer-avatar')).toHaveAttribute('href', '/account')
    expect(screen.getByTestId('drawer-name')).toHaveTextContent('Kai')
    // Which account this is: its address under the name (the requester, 2027-01-02); how it signs in is not needed.
    expect(screen.getByTestId('drawer-name').nextElementSibling).toBe(screen.getByTestId('drawer-email'))
    expect(screen.getByTestId('drawer-email')).toHaveTextContent('kai@example.com')
    expect(screen.queryByTestId('drawer-signs-in-with')).toBeNull()
    expect(screen.getByTestId('drawer-joined')).toHaveTextContent('Joined June 2026')
    // Board ⑭ (v289): two numbers, Kudos and achievements (a revoked certificate does not count); the prizes to collect
    // are a tag on their row.
    await waitFor(() => expect(screen.getByTestId('drawer-count-achievements')).toHaveTextContent('2 achievements'))
    await waitFor(() => expect(screen.getByTestId('drawer-counts')).toHaveTextContent('1,440 Kudos2 achievements'))
    // ⑭'s seven rows, in its order and words (the glossary ⑦b's "我的" menu).
    const rows = ['me', 'kudos', 'prizes', 'skills', 'achievements', 'share', 'settings']
    expect(rows.map((row) => screen.getByTestId(`drawer-${row}`).textContent))
      .toEqual(['Profile', 'Kudos', 'Prizes3 to claim', 'Skills', 'Achievements', 'Share', 'Settings'])
    expect(screen.getByTestId('drawer-prizes-tag')).toHaveTextContent('3 to claim')
    expect(screen.getByTestId('drawer-skills')).toHaveAttribute('href', '/maps')
    expect(screen.getByTestId('drawer-achievements')).toHaveAttribute('href', '/account/certificates')
    // Not a Sponsor: "Become a Sponsor" (to the settings' part); no staff counter; help.
    await screen.findByTestId('drawer-become-sponsor')
    expect(screen.getByTestId('drawer-become-sponsor')).toHaveAttribute('href', '/become-sponsor')
    expect(screen.queryByTestId('drawer-my-sponsor')).toBeNull()
    expect(screen.queryByTestId('drawer-staff')).toBeNull()
    expect(screen.getByTestId('drawer-help')).toBeInTheDocument()
    // Signing out at the foot, no divider before it.
    const signOut = screen.getByTestId('drawer-sign-out')
    expect(signOut).toHaveClass('mt-auto')
    expect(signOut.previousElementSibling).toBe(screen.getByTestId('drawer-help'))
    expect(screen.queryByTestId('drawer-sign-out-divider')).toBeNull()
    await expectAccessible()
    await userEvent.click(screen.getByTestId('drawer-me'))
    await screen.findByTestId(/^profile(-error|-loading)?$/)
    expect(window.location.pathname).toBe('/account')
    await waitFor(() => expect(screen.queryByTestId('drawer')).toBeNull())
  })

  it('carries the drawer ⑭ in the left column of a wide screen: its header, numbers, rows, short rows, signing out (T5)', async () => {
    // A wide screen: the column reads ⑭'s numbers only there.
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query.includes('min-width'), media: query, onchange: null, addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false }) as MediaQueryList)
    frameServer({ createdAt: '2026-06-10T00:00:00Z', wallet: { available: '1440', pending: '0' }, sponsor: true,
      sponsorLive: 2, staff: true, prizes: [prize(), prize({ prizeId: 'r2' }), prize({ prizeId: 'r3' })],
      certificates: [{ revokedAt: null }, { revokedAt: null }, { revokedAt: '2026-07-01T00:00:00Z' }] })
    window.history.replaceState(null, '', '/account/certificates')
    render(<App />)
    const rail = await screen.findByTestId('side-rail')
    // ⑭'s header, shown from xl on: the initial to the profile, the name, when, the three numbers as links.
    const head = within(rail).getByTestId('side-rail-head')
    expect(head).toHaveClass('hidden', 'xl:flex')
    expect(within(head).getByTestId('side-rail-avatar')).toHaveAttribute('href', '/account')
    expect(within(head).getByTestId('side-rail-name')).toHaveTextContent('Kai')
    expect(within(head).getByTestId('side-rail-email')).toHaveTextContent('kai@example.com')
    expect(within(head).getByTestId('side-rail-joined')).toHaveTextContent('Joined June 2026')
    await waitFor(() => expect(within(head).getByTestId('side-rail-counts'))
      .toHaveTextContent('1,440 Kudos2 achievements'))
    expect(within(head).getByTestId('side-rail-count-kudos')).toHaveAttribute('href', '/wallet')
    expect(within(head).queryByTestId('side-rail-count-prizes')).toBeNull()
    expect(within(head).getByTestId('side-rail-count-achievements')).toHaveAttribute('href', '/account/certificates')
    // ⑭'s seven rows, in its order and words, after the four areas and scanning; the page's row marked.
    const rows = within(rail).getByTestId('side-rail-rows')
    expect(within(rows).getAllByRole('link').map((link) => link.getAttribute('aria-label'))).toEqual([
      'Profile', 'Kudos', 'Prizes, 3 to claim', 'Skills', 'Achievements', 'Share', 'Settings'])
    expect(within(rows).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/account', '/wallet', '/history/prizes', '/maps', '/account/certificates', '/referrals', '/settings'])
    expect(within(rows).getByTestId('side-rail-row-achievements')).toHaveAttribute('aria-current', 'page')
    // 学分's icon is the boards' own (⑭ ⑯: a circle with a P-like mark), not a coin.
    expect(within(rows).getByTestId('side-rail-row-kudos').querySelector('svg')).toHaveClass('lucide-x-kudos')
    expect(within(rows).getByTestId('side-rail-row-me')).not.toHaveAttribute('aria-current')
    expect(within(rail).getByTestId('side-rail-scan').compareDocumentPosition(head) & Node.DOCUMENT_POSITION_FOLLOWING)
      .toBeTruthy()
    // Under a divider ⑭'s short rows (a Sponsor's account with "N live", the counter, help) and signing out at the foot.
    const more = within(rail).getByTestId('side-rail-more')
    expect(more).toHaveClass('hidden', 'xl:flex')
    await within(more).findByTestId('side-rail-my-sponsor')
    await within(more).findByTestId('side-rail-staff')
    expect(within(more).getAllByRole('link').map((link) => link.dataset.testid))
      .toEqual(['side-rail-my-sponsor', 'side-rail-staff', 'side-rail-help'])
    await waitFor(() => expect(within(more).getByTestId('side-rail-sponsor-live')).toHaveTextContent('2 live'))
    const signOut = within(more).getByTestId('side-rail-sign-out')
    expect(signOut).toHaveClass('mt-auto')
    expect(signOut.previousElementSibling).toBe(within(more).getByTestId('side-rail-help'))
    await expectAccessible()
    // A middle width: the initial at the foot opens the drawer, where the rest is.
    const opener = within(rail).getByTestId('side-rail-account')
    expect(opener.parentElement).toHaveClass('xl:hidden')
    await userEvent.click(opener)
    expect(await screen.findByTestId('drawer')).toBeInTheDocument()
  })

  it.each([
    ['Apple\'s hidden address', 'x7k2@privaterelay.appleid.com', { provider: 'apple', kind: 'apple' }, 'Signs in with Apple'],
    ['no address', null, { provider: 'line', kind: 'line' }, 'Signs in with LINE'],
  ])('says how the account signs in with %s', async (_, email, identity, words) => {
    frameServer({ extra: (path) => path === '/api/auth/account/identities' ? json(200, [{ id: 'i1', ...identity }])
      : path === '/api/auth/me' ? json(200, { userId: 'u1', displayName: 'Kai', email, roles: ['QB_TAKER'],
        permissions: ['qb.me', 'qb.account.read'], emailVerified: true, idleTimeoutSeconds: 0 }) : undefined })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    await userEvent.click(await screen.findByTestId('head-avatar'))
    expect(await screen.findByTestId('drawer-signs-in-with')).toHaveTextContent(words)
    if (email) expect(screen.getByTestId('drawer-email')).toHaveTextContent(email)
    else expect(screen.queryByTestId('drawer-email')).toBeNull()
  })

  it('writes a new taker\'s numbers as 0 (⑦c)', async () => {
    frameServer({ wallet: { available: '0', pending: '0' } })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    await userEvent.click(await screen.findByTestId('head-avatar'))
    await waitFor(() => expect(screen.getByTestId('drawer-counts')).toHaveTextContent('0 Kudos0 achievements'))
    // Without a join date its line stays, empty (2026-12-20: nothing under it moves when it comes).
    expect(screen.getByTestId('drawer-joined')).toBeEmptyDOMElement()
  })

  it('gives a Sponsor their account with how many publications are live, and a staff member the counter', async () => {
    frameServer({ sponsor: true, sponsorLive: 2, staff: true })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    await userEvent.click(await screen.findByTestId('head-avatar'))
    const account = await screen.findByTestId('drawer-my-sponsor')
    await waitFor(() => expect(screen.getByTestId('drawer-sponsor-live')).toHaveTextContent('2 live'))
    expect(account).toHaveTextContent('Sponsor account')
    expect(screen.queryByTestId('drawer-become-sponsor')).toBeNull()
    // Decision 10: the staff counter stays, after the Sponsor's row and before help.
    const staff = await screen.findByTestId('drawer-staff')
    expect(account.nextElementSibling).toBe(staff)
    expect(staff.nextElementSibling).toBe(screen.getByTestId('drawer-help'))
  })

  it('marks the avatar and the Sponsor row while a publication is short of funds (⑦e, ⑭b, v291)', async () => {
    await i18n.changeLanguage('zh')
    try {
      frameServer({ sponsor: true, sponsorLive: 2, sponsorFundsShort: 1 })
      window.history.replaceState(null, '', '/history')
      render(<App />)
      const avatar = await screen.findByTestId('head-avatar')
      await waitFor(() => expect(avatar).toHaveAccessibleName('我的（打开菜单），发起方资金不足'))
      expect(within(avatar).getByTestId('head-avatar-funds-short')).toHaveClass('bg-destructive', 'ring-background',
        'size-(--x-funds-dot)')
      await userEvent.click(avatar)
      const account = await screen.findByTestId('drawer-my-sponsor')
      await waitFor(() => expect(within(account).getByTestId('drawer-sponsor-funds-short')).toHaveTextContent('资金不足'))
      // After 「进行中 2」, in the same pill shape.
      expect(within(account).getByTestId('drawer-sponsor-live').nextElementSibling)
        .toBe(within(account).getByTestId('drawer-sponsor-funds-short'))
      expect(within(account).getByTestId('drawer-sponsor-funds-short')).toHaveClass('rounded-full', 'text-xs', 'font-bold',
        'text-destructive', 'bg-destructive/10')
      await expectAccessible()
    } finally {
      await i18n.changeLanguage('en')
    }
  })

  it('has no funds mark once funds suffice, and none for a taker who is no Sponsor', async () => {
    frameServer({ sponsor: true, sponsorLive: 2, sponsorFundsShort: 0 })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    await userEvent.click(await screen.findByTestId('head-avatar'))
    await waitFor(() => expect(screen.getByTestId('drawer-sponsor-live')).toBeInTheDocument())
    expect(screen.queryByTestId('drawer-sponsor-funds-short')).toBeNull()
    expect(screen.queryByTestId('head-avatar-funds-short')).toBeNull()
  })

  it('shows no "live" pill when none of the Sponsor\'s publications is live', async () => {
    frameServer({ sponsor: true, sponsorLive: 0 })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    await userEvent.click(await screen.findByTestId('head-avatar'))
    await screen.findByTestId('drawer-my-sponsor')
    expect(screen.queryByTestId('drawer-sponsor-live')).toBeNull()
  })

  it('searches on a page of its own: a hint first, the results under the box', async () => {
    frameServer()
    window.history.replaceState(null, '', '/history')
    render(<App />)
    await screen.findByTestId('history')
    await userEvent.click(screen.getByTestId('bottom-bar-search'))
    await screen.findByTestId('search-hint')
    expect(screen.getByTestId('bottom-bar-search')).toHaveAttribute('aria-current', 'page')
    await userEvent.type(screen.getByTestId('feed-search'), 'tea{Enter}')
    await screen.findByTestId('search-results')
    expect(window.location.pathname + window.location.search).toBe('/search?q=tea')
    expect(screen.getByTestId('search-tab-quizzes')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('page-fab')).toBeInTheDocument()
  })
})

describe('the heads of the pages (Q113 §9.1, P4)', () => {
  it('heads a first-level page with the one top bar: the avatar, the page\'s name in the middle, its tabs in the same sticky band (⑦e)', async () => {
    frameServer()
    window.history.replaceState(null, '', '/history')
    render(<App />)
    const title = await screen.findByRole('heading', { level: 1, name: 'History' })
    const head = title.closest('[data-slot="x-head"]') as HTMLElement
    expect(head.tagName).toBe('HEADER')
    expect(head).toHaveAttribute('data-testid', 'area-header')
    expect(head.querySelector('[data-head="top-home"]')).not.toBeNull()
    expect(within(head).getByTestId('head-avatar')).toHaveAccessibleName('Me (open the menu)')
    // ⑦e (v289): only the home has the mark and the product's name; here the page's name, 18 px bold, one line.
    expect(within(head).queryByTestId('head-mark')).toBeNull()
    expect(title).toHaveAttribute('data-testid', 'head-title')
    expect(title).toHaveClass('text-(length:--x-top-title)', 'font-bold', 'whitespace-nowrap', 'max-[22rem]:text-(length:--x-top-title-small)')
    expect(title).not.toHaveClass('sr-only')
    expect(title).toHaveAttribute('data-slot', 'page-title')
    expect(within(head).queryByTestId('header-back')).toBeNull()
    expect(head.querySelector('[data-slot="page-tabs"]')).toHaveAttribute('data-indicator', 'label')
    expect(head).toHaveClass('sticky', 'top-0')
    // The frame's own head stands back: one head on the page.
    expect(document.querySelectorAll('[data-slot="x-head"]')).toHaveLength(1)
    await expectAccessible()
  })

  it('heads the notifications with the one top bar, 全部已读 and ··· at the right (⑦e)', async () => {
    frameServer()
    window.history.replaceState(null, '', '/inbox')
    render(<App />)
    const title = await screen.findByRole('heading', { level: 1, name: 'Notifications' })
    const head = title.closest('[data-slot="x-head"]') as HTMLElement
    expect(head.querySelector('[data-head="top-home"]')).not.toBeNull()
    // Board ⑦e (v289): the page's name in the middle, no mark; at the right the text button and "···".
    expect(within(head).queryByTestId('head-mark')).toBeNull()
    expect(within(head).getByTestId('head-title')).toHaveClass('text-(length:--x-top-title)', 'font-bold')
    const tools = [...within(head).getByTestId('inbox-tools').querySelectorAll('button')].map((b) => b.dataset.testid)
    expect(tools).toEqual(['inbox-read-all', 'inbox-more'])
    expect(within(head).getByTestId('inbox-read-all')).toHaveTextContent('Mark all read')
    expect(within(head).getByTestId('inbox-more')).toHaveAccessibleName('More: notification settings, search notifications')
  })

  it('heads a page under another with the way back to the page above it', async () => {
    frameServer()
    // The Sponsor's page in the app still has the bar; the account's parts and the wallet's pages start with their
    // title row (Q121f, Q122e2, P1).
    window.history.replaceState(null, '', '/my-sponsor')
    render(<App />)
    const back = await screen.findByTestId('header-back')
    expect(back.closest('[data-head="sub"]')).not.toBeNull()
    expect(back).toHaveAccessibleName(/^Back/)
    expect(document.querySelectorAll('[data-slot="x-head"]')).toHaveLength(1)
  })

  it('starts the staff counter with its own title row, no way back (Q122e2, as ㊼; 成就 has the top bar since ⑦e)', async () => {
    frameServer()
    for (const [path, title] of [['/account/id', 'Staff counter']] as const) {
      window.history.replaceState(null, '', path)
      const { unmount } = render(<App />)
      const lead = await screen.findByTestId('page-lead')
      expect(within(lead).getByRole('heading', { level: 1 }), path).toHaveTextContent(title)
      expect(within(lead).getByTestId('lead-icon'), path).toBeInTheDocument()
      // ⑲ the drawer's medal; ㉝ a storefront.
      expect(within(lead).getByTestId('lead-icon').getAttribute('class'), path)
        .toContain(path === '/account/id' ? 'lucide-store' : 'lucide-x-certificate')
      expect(screen.queryByTestId('header-back'), path).toBeNull()
      unmount()
    }
  })

  it('heads the home with the avatar and the mark in the middle, the filters at the right (search is a page)', async () => {
    frameServer()
    window.history.replaceState(null, '', '/')
    render(<App />)
    await screen.findByTestId('home')
    const head = screen.getByRole('banner')
    expect(head.querySelector('[data-head="home"]')).not.toBeNull()
    expect(screen.getByTestId('head-avatar')).toHaveAccessibleName('Me (open the menu)')
    // 2026-11-29: the product's name beside the mark, on the screen, in the page's language.
    expect(screen.getByTestId('head-brand')).toHaveTextContent('QuizBuks')
    expect(screen.getByTestId('head-brand')).not.toHaveClass('sr-only')
    expect(screen.getByTestId('feed-filters-open')).toBeInTheDocument()
    expect(screen.queryByTestId('search-open')).toBeNull()
  })

  it('names the spec\'s lengths once, as the frame\'s variables, and fades the bottom menu with the scrolling', async () => {
    frameServer()
    window.history.replaceState(null, '', '/history')
    render(<App />)
    await screen.findByTestId('history')
    const frame = document.querySelector('[data-slot="x-frame"]') as HTMLElement
    expect(frame.style.getPropertyValue('--x-header')).toBe('53px')
    expect(frame.style.getPropertyValue('--x-back')).toBe('36px')
    expect(frame.style.getPropertyValue('--x-column')).toBe('600px')
    expect(frame.style.getPropertyValue('--x-drawer')).toBe('300px')
    // At the top, the bar is all there; it takes the platform's fading (0.17 s).
    const bar = document.querySelector('[data-slot="bottom-bar"]')!
    expect(bar).toHaveStyle({ opacity: '1' })
    expect(bar).toHaveClass('transition-opacity')
  })
})
