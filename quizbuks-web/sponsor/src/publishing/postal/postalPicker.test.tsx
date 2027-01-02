import { AppearanceProvider } from '@jabiz/ui'
import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import '../messages'
import { PostalPicker } from './PostalPicker'

// The board 「发起方 1 · 选几个邮编，旁边的地图就亮哪几块」 (confirmed 2027-01-02).

let now: string[] = []

function Picker({ initial, regions }: { initial: string[]; regions: string[] }) {
  const [chosen, setChosen] = useState(initial)
  return <PostalPicker label="邮编" chosen={chosen} regions={regions} disabled={false}
    onPick={(keys) => { now = keys; setChosen(keys) }} />
}

const show = (initial: string[], regions: string[]) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <AppearanceProvider><Picker initial={initial} regions={regions} /></AppearanceProvider></QueryClientProvider>)

const codes = () => [...screen.getByTestId('audience-postal-codes').children].map((tile) => tile.textContent)
const lit = () => [...document.querySelectorAll('[data-lit="true"]')].map((area) => area.getAttribute('data-postal')).sort()

beforeEach(async () => {
  now = []
  await i18next.changeLanguage('zh')
})

describe('the postal codes of a condition', () => {
  it('lists the codes around the shop\'s, near to far, and lights the chosen ones on the map', async () => {
    const { container } = show([], ['US'])
    expect(screen.queryByTestId('audience-postal-country')).toBeNull()
    expect(container).toHaveTextContent('填好后，下面列出旁边的，由近到远')
    await userEvent.type(screen.getByLabelText('店的邮编'), '98122')
    await waitFor(() => expect(codes()).toHaveLength(8))
    expect(codes()[0]).toBe('98122店在这里')
    expect(codes()).toContainEqual(expect.stringMatching(/^98112约 1\.\d 英里$/))
    // The board's eight: a downtown tower's own code (98154, 98164, 98174) does not take a neighbourhood's place.
    expect(codes().map((text) => text!.slice(0, 5)).sort())
      .toEqual(['98101', '98102', '98104', '98109', '98112', '98121', '98122', '98144'])
    const far = codes().slice(1).map((text) => Number(/约 ([\d.]+)/.exec(text!)![1]))
    expect(far).toEqual([...far].sort((a, b) => a - b))
    expect(container).toHaveTextContent('想选更远的，把上面换成那里的邮编，已经选的会留着。')
    expect(screen.getByRole('img', { name: '地图：选中的邮编亮起来' })).toBeInTheDocument()
    expect(lit()).toEqual([])

    await userEvent.click(screen.getByTestId('audience-postal-US:98122'))
    await userEvent.click(screen.getByTestId('audience-postal-US:98112'))
    expect(now).toEqual(['US:98122', 'US:98112'])
    expect(lit()).toEqual(['US:98112', 'US:98122'])
    await expectAccessible(container)

    // Around another place the chosen ones stay, listed after the new place's and still to untick.
    await userEvent.clear(screen.getByLabelText('店的邮编'))
    await userEvent.type(screen.getByLabelText('店的邮编'), '10001')
    await waitFor(() => expect(codes()[0]).toBe('10001店在这里'))
    expect(screen.getByTestId('audience-postal-US:98112')).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByTestId('audience-postal-US:98112'))
    expect(now).toEqual(['US:98122'])
  })

  it('takes a code that is not on the map, and the codes of a country without one', async () => {
    const { unmount } = show([], ['US'])
    await userEvent.type(screen.getByLabelText('店的邮编'), '00000')
    expect(await screen.findByTestId('audience-postal-unknown')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('audience-postal-US:00000'))
    expect(now).toEqual(['US:00000'])
    unmount()

    const china = show([], ['CN'])
    expect(china.container).toHaveTextContent('这个国家或地区还没有地图：一个一个填，再勾上')
    await userEvent.type(screen.getByLabelText('店的邮编'), '200000')
    await userEvent.click(screen.getByTestId('audience-postal-CN:200000'))
    expect(now).toEqual(['CN:200000'])
    expect(codes()).toEqual(['200000店在这里'])
    expect(screen.queryByTestId('audience-postal-map')).toBeNull()
  })

  it('lists and lights Japan\'s codes too, in kilometres, and says where their areas come from', async () => {
    const { container } = show([], ['JP'])
    await userEvent.type(screen.getByLabelText('店的邮编'), '〒150-0001')
    await waitFor(() => expect(codes()).toHaveLength(8))
    expect(codes()[0]).toBe('150-0001店在这里')
    expect(codes()).toContainEqual(expect.stringMatching(/^150-0002约 1\.\d 公里$/))
    await userEvent.click(screen.getByTestId('audience-postal-JP:1500001'))
    expect(lit()).toEqual(['JP:1500001'])
    expect(screen.getByTestId('audience-postal-credit')).toHaveTextContent('jp-postal-polygons (Kuretan, CC BY 4.0)')
    await expectAccessible(container)

    // Kanda's blocks are small, and neighbourhoods all the same.
    await userEvent.clear(screen.getByLabelText('店的邮编'))
    await userEvent.type(screen.getByLabelText('店的邮编'), '101-0034')
    await waitFor(() => expect(codes()[0]).toBe('101-0034店在这里'))
    expect(codes()).toContainEqual(expect.stringMatching(/^101-003\d约 0\.\d 公里$/))
  })

  it('asks for the country unless the publication is for one alone, and opens at the codes chosen', async () => {
    show(['US:98122'], ['GLOBAL'])
    expect(screen.getByTestId('audience-postal-country')).toHaveTextContent('美国')
    expect(screen.getByLabelText('店的邮编')).toHaveValue('98122')
    await waitFor(() => expect(lit()).toEqual(['US:98122']))
  })
})
