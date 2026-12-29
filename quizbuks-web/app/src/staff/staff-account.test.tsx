import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { PLACE, staffServer, USER } from './staffServer'

vi.mock('qrcode', () => ({ default: { toString: vi.fn(async (text: string) => `<svg>${text}</svg>`) } }))

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(async () => {
  session.clear()
  session.store('access', 'refresh')
  await changeLanguage('zh')
})
afterEach(async () => {
  vi.restoreAllMocks()
  await changeLanguage('en')
})

describe('the staff part of the account page (board ㉝)', () => {
  it('shows the shop the Learner helps at, the way to its counter, then the staff code to copy', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const { processCalls } = staffServer({ staffOf: PLACE })
    window.history.replaceState(null, '', '/account/id')
    render(<App />)
    const shops = await screen.findByTestId('account-staff')
    expect(within(shops).getByRole('heading', { level: 2 })).toHaveTextContent('我在帮忙的店')
    expect(shops).toHaveTextContent('在这些店里，你可以扫学者的领奖码、交付奖品')
    const shop = within(shops).getByTestId('staff-shop')
    expect(within(shop).getByTestId('staff-shop-name')).toHaveTextContent('云岭茶舍（样板）')
    expect(await within(shop).findByTestId('staff-shop-today')).toHaveTextContent('今天交付 3 份')
    expect(within(shop).getByTestId('staff-desk-link')).toHaveTextContent('打开柜台')
    expect(within(shop).getByTestId('staff-desk-link')).toHaveAttribute('href', '/staff')
    // No button to the record here: it is on the counter's "今天".
    expect(screen.queryByTestId('staff-handled-link')).toBeNull()
    expect(within(shops).getByTestId('staff-leave')).toHaveTextContent('不再帮这家店')
    expect(screen.getByTestId('staff-divider')).toBeInTheDocument()

    const mine = screen.getByTestId('account-my-id')
    expect(within(mine).getByRole('heading', { level: 2 })).toHaveTextContent('让店主加你为店员')
    expect(mine).toHaveTextContent('给店主看这个码，或把编号发给店主')
    expect(await within(mine).findByTestId('staff-code-qr')).toHaveAttribute('width', '160')
    // ㉝: the code has no caption of its own under it.
    expect(mine).not.toHaveTextContent('店员码')
    expect(within(mine).getByTestId('my-id')).toHaveTextContent('ST-8K2F-4Q')
    expect(mine).not.toHaveTextContent(USER)
    expect(processCalls('QB_STAFF_CODE_GET')).toEqual([{}])
    // The sections in the board's order.
    expect(shops.compareDocumentPosition(mine) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await userEvent.click(within(mine).getByTestId('my-id-copy'))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('ST-8K2F-4Q'))
    expect(document.body.textContent).not.toMatch(/顾客/)
    await expectAccessible()
  })

  it('says a Learner on no staff helps at no shop yet, and shows the staff code below as usual (㉝, ⑦c)', async () => {
    staffServer()
    window.history.replaceState(null, '', '/account/id')
    render(<App />)
    expect(await screen.findByTestId('my-id')).toHaveTextContent('ST-8K2F-4Q')
    const shops = await screen.findByTestId('account-staff')
    expect(shops).toHaveTextContent('我在帮忙的店')
    expect(screen.getByTestId('staff-shop-none')).toHaveTextContent('你还不是任何店的店员')
    expect(screen.queryByTestId('staff-desk-link')).toBeNull()
    expect(screen.queryByTestId('staff-leave')).toBeNull()
    const divider = screen.getByTestId('staff-divider')
    expect(shops.compareDocumentPosition(divider) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(divider.compareDocumentPosition(screen.getByTestId('my-id')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await expectAccessible()
  })

  it('lets the Learner stop helping the shop, after a confirmation', async () => {
    const { processCalls } = staffServer({ staffOf: PLACE,
      processes: { QB_STAFF_LEAVE: { status: 200, body: { output: { userId: USER, changed: true } } } } })
    window.history.replaceState(null, '', '/account/id')
    render(<App />)
    await userEvent.click(await screen.findByTestId('staff-leave'))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('不再帮 云岭茶舍（样板）？')
    await userEvent.click(within(dialog).getByRole('button', { name: '不再帮忙' }))
    await waitFor(() => expect(processCalls('QB_STAFF_LEAVE')).toEqual([{}]))
    expect(await screen.findByTestId('staff-shop-none')).toBeInTheDocument()
  })
})
