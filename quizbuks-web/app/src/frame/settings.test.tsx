import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { frameServer } from '../test/frameServer'

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => vi.restoreAllMocks())

const WALLET = { available: '1250', totalEarned: '1500', pendingCount: 0, pendingAmount: '0', inTransfer: '0',
  held: '0', heldOpen: '0', heldUntil: null, usable: false }

describe('the settings (Q113d-2)', () => {
  it('has every entry the menu of "Me" had, in parts split by bands, and signing out (board ㉖+, v262)', async () => {
    frameServer({ wallet: WALLET })
    window.history.replaceState(null, '', '/settings')
    render(<App />)
    const rows = await screen.findByTestId('me-settings')
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByTestId('account-menu-preferences')).toHaveAttribute('href', '/account/preferences')
    expect(screen.getByTestId('account-menu-id')).toHaveTextContent('Staff counter')
    expect(screen.getByTestId('account-menu-blocks')).toHaveTextContent('Blocks and topics')
    expect(screen.getByTestId('account-about')).toHaveAttribute('href', '/about')
    expect(screen.getByTestId('sign-out')).toBeInTheDocument()
    expect(screen.queryByTestId('account-menu-my-sponsor')).toBeNull()
    await expectAccessible()
    expect(within(rows).getAllByRole('group').map((group) => group.getAttribute('data-testid')))
      .toEqual(['settings-part-common', 'settings-part-account', 'settings-part-help', 'settings-part-more'])
    expect(screen.getByTestId('settings-account')).toHaveAttribute('href', '/account/profile')
    expect(screen.queryByTestId('account-menu-profile')).toBeNull()
    expect(within(screen.getByTestId('settings')).queryByRole('heading', { level: 2 })).toBeNull()
  })

  it('opens its parts with their title row and no bar back (Q120a: back is the system\'s gesture)', async () => {
    frameServer({ wallet: WALLET })
    window.history.replaceState(null, '', '/account/profile')
    render(<App />)
    expect(await screen.findByTestId('page-lead')).toHaveTextContent('Profile')
    expect(screen.queryByTestId('header-back')).toBeNull()
  })

  it('adds the way to the Sponsor\'s own page for a Learner who is a Sponsor too', async () => {
    frameServer({ wallet: WALLET, sponsor: true })
    window.history.replaceState(null, '', '/settings')
    render(<App />)
    expect(await screen.findByTestId('account-menu-my-sponsor')).toHaveAttribute('href', '/my-sponsor')
  })

  it('has a page of its own for blocks and topics, under "Me"', async () => {
    frameServer({ wallet: WALLET })
    window.history.replaceState(null, '', '/account/blocks')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Blocks and topics' })).toBeInTheDocument()
    expect(screen.getByTestId('account-blocks')).toBeInTheDocument()
    expect(screen.getByTestId('account-topics')).toBeInTheDocument()
    // T5: the left column of a wide screen carries ⑭'s rows and marks the one the page belongs to.
    expect(screen.getByTestId('side-rail-row-settings')).toHaveAttribute('aria-current', 'page')
    await expectAccessible()
  })
})
