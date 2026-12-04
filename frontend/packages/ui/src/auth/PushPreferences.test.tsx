import { configureClient, i18n, session, type PushSettings } from '@jabiz/client'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppearanceProvider } from '../components/appearance'
import { expectAccessible } from '@jabiz/ui/testing'
import { PushPreferences, pushAvailability, usePushAvailability } from './index'

const settings: PushSettings = {
  enabled: true,
  webPushKey: 'key',
  templates: [
    { template: 'shop.shipped', name: 'Shipment notices', subscribed: true, otherEntry: false },
    { template: 'shop.offers', name: 'Offers', subscribed: false, otherEntry: false },
  ],
  devices: [],
}

const user = () => userEvent.setup()

beforeEach(async () => {
  configureClient({ entry: 'portal' })
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  session.clear()
  configureClient({ entry: 'admin' })
})

function renderBlock(props: Parameters<typeof PushPreferences>[0]) {
  return render(<AppearanceProvider><PushPreferences supported={() => true} {...props} /></AppearanceProvider>)
}

describe('PushPreferences (decision D69)', () => {
  it('turns this device and each kind on and off', async () => {
    const enable = vi.fn(async () => 'enabled' as const)
    const disable = vi.fn(async () => undefined)
    const save = vi.fn(async () => undefined)
    renderBlock({ load: async () => settings, enabledHere: async () => false, enable, disable, save })
    const device = await screen.findByRole('switch', { name: 'Notifications on this device' })
    expect(device).not.toBeChecked()
    expect(screen.getByRole('switch', { name: 'Offers' })).not.toBeChecked()
    await expectAccessible()

    await user().click(device)
    expect(enable).toHaveBeenCalled()
    expect(await screen.findByTestId('push-preferences-state')).toHaveTextContent('This device now receives notifications.')
    expect(device).toBeChecked()

    await user().click(screen.getByRole('switch', { name: 'Shipment notices' }))
    expect(save).toHaveBeenCalledWith('shop.shipped', false)
    expect(await screen.findByText('Shipment notices: off. You no longer receive it as a notification.')).toBeInTheDocument()

    await user().click(device)
    expect(disable).toHaveBeenCalled()
    expect(device).not.toBeChecked()
  })

  it('says why the device cannot be turned on', async () => {
    renderBlock({ load: async () => settings, enabledHere: async () => false, enable: async () => 'denied' })
    await user().click(await screen.findByRole('switch', { name: 'Notifications on this device' }))
    expect(await screen.findByTestId('push-preferences-error')).toHaveTextContent('Notifications are blocked')
  })

  it('says so when the system has push off or the browser cannot receive it', async () => {
    const { unmount } = renderBlock({ load: async () => ({ ...settings, enabled: false }), enabledHere: async () => false })
    expect(await screen.findByTestId('push-preferences-unavailable')).toHaveTextContent("This app doesn't send notifications yet.")
    expect(screen.queryByRole('switch')).toBeNull()
    unmount()
    renderBlock({ load: async () => settings, enabledHere: async () => false, supported: () => false })
    expect(await screen.findByTestId('push-preferences-unavailable')).toHaveTextContent("can't receive notifications")
  })

  it('in a native shell, says so while the server takes no device tokens (17k-b)', async () => {
    renderBlock({ load: async () => ({ ...settings, apns: false }), enabledHere: async () => false,
      native: () => ({ kind: 'apns', register: async () => null, token: async () => null }) })
    expect(await screen.findByTestId('push-preferences-unavailable')).toHaveTextContent("doesn't send notifications yet")
    expect(screen.queryByRole('switch')).toBeNull()
  })

  it('says it in every platform language, without "您" (phase 17zz37, board ㉚)', async () => {
    await act(() => i18n.changeLanguage('zh'))
    const { unmount } = renderBlock({ load: async () => ({ ...settings, enabled: false }), enabledHere: async () => false })
    expect(await screen.findByTestId('push-preferences-unavailable')).toHaveTextContent('这个 App 暂时不发通知。')
    unmount()
    renderBlock({ load: async () => settings, enabledHere: async () => false, supported: () => false })
    expect(await screen.findByTestId('push-preferences-unavailable'))
      .toHaveTextContent('这个浏览器收不到通知。在 iPhone 或 iPad 上，先把网页添加到主屏幕。')
    await act(() => i18n.changeLanguage('ja'))
    expect(await screen.findByTestId('push-preferences-unavailable')).toHaveTextContent('通知を受け取れません')
  })

  it('shows nothing when push cannot be had and the application hides it (phase 17zz37)', async () => {
    const load = vi.fn(async () => ({ ...settings, enabled: false }))
    const { container } = render(<PushPreferences load={load} supported={() => true} enabledHere={async () => false}
      whenUnavailable="hide" />)
    await vi.waitFor(() => expect(load).toHaveBeenCalled())
    await act(async () => undefined)
    expect(screen.queryByTestId('push-preferences')).toBeNull()
    expect(screen.queryByTestId('push-preferences-unavailable')).toBeNull()
    expect(container).toBeEmptyDOMElement()
  })

  it('still shows the switches with whenUnavailable="hide" where push can be had', async () => {
    renderBlock({ load: async () => settings, enabledHere: async () => false, whenUnavailable: 'hide' })
    expect(await screen.findByRole('switch', { name: 'Notifications on this device' })).toBeInTheDocument()
  })
})

describe('pushAvailability and usePushAvailability (phase 17zz37)', () => {
  const shell = () => ({ kind: 'apns' as const, register: async () => null, token: async () => null })

  it('judges as the block does', () => {
    expect(pushAvailability(settings, () => true, () => null)).toBe('available')
    expect(pushAvailability({ ...settings, enabled: false }, () => true, () => null)).toBe('off')
    expect(pushAvailability({ ...settings, apns: false }, () => true, shell)).toBe('off')
    expect(pushAvailability({ ...settings, apns: true }, () => true, shell)).toBe('available')
    expect(pushAvailability(settings, () => false, () => null)).toBe('unsupported')
  })

  function Probe(props: Parameters<typeof usePushAvailability>[0]) {
    return <p data-testid="availability">{usePushAvailability(props)}</p>
  }

  it('is loading, then the answer, or unknown when the settings cannot be read', async () => {
    let answer: (s: PushSettings) => void = () => undefined
    const load = () => new Promise<PushSettings>((resolve) => { answer = resolve })
    const { unmount } = render(<Probe load={load} supported={() => true} native={() => null} />)
    expect(screen.getByTestId('availability')).toHaveTextContent('loading')
    await act(async () => answer({ ...settings, enabled: false }))
    expect(screen.getByTestId('availability')).toHaveTextContent('off')
    unmount()
    render(<Probe load={async () => { throw new Error('no') }} />)
    expect(await screen.findByText('unknown')).toBeInTheDocument()
  })
})
