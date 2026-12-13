import { ApiError, configureClient, i18n, session, type MailPreference } from '@jabiz/client'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppearanceProvider } from '../components/appearance'
import { notify } from '../components/notify'
import { Toaster } from '../components/ui/sonner'
import { expectAccessible } from '@jabiz/ui/testing'
import { MailPreferences, offerMailLanguage } from './index'

const shipped: MailPreference = { template: 'shop.shipped', subscribed: true, displayName: 'Shipment notices' }
const offers: MailPreference = { template: 'shop.offers', subscribed: false, displayName: 'Offers' }

const user = () => userEvent.setup()

function refused(status: number, ruleCode: string) {
  return new ApiError(status, { status, violations: [{ field: 'template', ruleCode, message: `${ruleCode} message` }] })
}

beforeEach(async () => {
  configureClient({ entry: 'portal' })
  await act(() => i18n.changeLanguage('en'))
})

afterEach(async () => {
  session.clear()
  configureClient({ entry: 'admin' })
  act(() => notify.dismiss())
  // Sonner removes a dismissed toast 200 ms later on a timer; waiting for that here keeps it from firing after the
  // test file's environment is gone (an unhandled "window is not defined" that fails the run).
  await waitFor(() => expect(document.querySelector('[data-sonner-toast]')).toBeNull())
  vi.unstubAllGlobals()
})

describe('MailPreferences', () => {
  it('shows a switch per notification by its name, and that mail goes in the interface language', async () => {
    const load = vi.fn(async () => [shipped, offers])
    render(<MailPreferences load={load} />)

    const items = await screen.findAllByTestId('mail-preference')
    expect(items.map((item) => item.textContent)).toEqual(['Shipment notices', 'Offers'])
    expect(screen.getByRole('switch', { name: 'Shipment notices' })).toBeChecked()
    expect(screen.getByRole('switch', { name: 'Offers' })).not.toBeChecked()
    expect(screen.getByRole('list', { name: 'Notifications' })).toBeInTheDocument()
    // Decision D99: no choice of its own; the language switch sets both.
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.getByTestId('mail-language-follows')).toHaveTextContent(
      'Your e-mail is in the language you use here: English.')
    expect(screen.queryByTestId('mail-preferences-others')).toBeNull()
    await expectAccessible()
  })

  it('names the language shown, as it changes', async () => {
    render(<MailPreferences load={async () => [shipped]} />)
    await screen.findAllByTestId('mail-preference')
    await act(() => i18n.changeLanguage('ja'))
    expect(await screen.findByTestId('mail-language-follows')).toHaveTextContent('日本語')
  })

  it('saves a switch at once and says so; a refusal leaves it as it was', async () => {
    const save = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(refused(422, 'INVALID_VALUE'))
    render(<MailPreferences load={async () => [shipped, offers]} save={save} />)
    const switchOf = async (name: string) => screen.findByRole('switch', { name })

    await user().click(await switchOf('Shipment notices'))
    expect(save).toHaveBeenNthCalledWith(1, 'shop.shipped', false)
    expect(await screen.findByTestId('mail-preferences-state')).toHaveTextContent(
      'Shipment notices: off. You no longer receive it by e-mail.')
    expect(await switchOf('Shipment notices')).not.toBeChecked()

    await user().click(await switchOf('Offers'))
    expect(save).toHaveBeenNthCalledWith(2, 'shop.offers', true)
    expect(await screen.findByTestId('mail-preferences-error')).toHaveTextContent('INVALID_VALUE message')
    expect(await switchOf('Offers')).not.toBeChecked()
  })

  it('lists the notifications of other entries the user turned off, to turn them on again', async () => {
    const save = vi.fn(async () => undefined)
    const other: MailPreference = { template: 'app.offers', subscribed: false, displayName: 'Offers in the app',
      otherEntry: true }
    render(<MailPreferences load={async () => [shipped, other]} save={save} />)
    const others = await screen.findByTestId('mail-preferences-others')
    expect(others).toHaveTextContent('Other e-mail you turned off')
    expect(within(screen.getByRole('list', { name: 'Notifications' })).getAllByRole('switch')).toHaveLength(1)
    const offers = within(others).getByRole('switch', { name: 'Offers in the app' })
    expect(offers).not.toBeChecked()
    await user().click(offers)
    expect(save).toHaveBeenCalledWith('app.offers', true)
    expect(await screen.findByRole('switch', { name: 'Offers in the app' })).toBeChecked()
    await expectAccessible()
  })

  it('says when there is nothing to choose', async () => {
    render(<MailPreferences load={async () => []} />)
    expect(await screen.findByTestId('mail-preferences-none')).toHaveTextContent(
      'There are no notifications to choose here.')
    expect(screen.queryByRole('combobox')).toBeNull()
    await expectAccessible()
  })

  it('reads the names again in the new interface language', async () => {
    const load = vi.fn(async () => [shipped])
    render(<MailPreferences load={load} />)
    await screen.findAllByTestId('mail-preference')
    await act(() => i18n.changeLanguage('ja'))
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2))
    expect(await screen.findByRole('list', { name: 'お知らせ' })).toBeInTheDocument()
  })

  it('shows a failure to load, and loads again on request', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue([shipped])
    render(<MailPreferences load={load} />)
    expect(await screen.findByTestId('mail-preferences-error')).toHaveTextContent(
      'Your mail settings could not be loaded or saved.')
    await user().click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('switch', { name: 'Shipment notices' })).toBeChecked()
    expect(screen.queryByTestId('mail-preferences-error')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })
})

describe('offerMailLanguage (deprecated by decision D99)', () => {
  it('offers nothing and asks nothing', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    render(
      <AppearanceProvider>
        <Toaster />
      </AppearanceProvider>,
    )
    const set = vi.fn(async () => undefined)
    session.store('access', 'refresh')
    await act(() => offerMailLanguage('ja', set))
    expect(screen.queryByRole('button', { name: /メールにも使う|用于邮件/ })).toBeNull()
    expect(set).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })
})
