import { configureClient, i18n, session } from '@jabiz/client'
import { act, render, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectAccessible } from '@jabiz/ui/testing'
import { AppearanceProvider } from '../components/appearance'
import { EntryLayout, EntryLayoutProvider, type EntryPhoneControls, type EntryPhoneFooter } from './index'

/*
 * Phase 17zz67 (12 §14.5, QuizBuks board ㉞2): with `compactPhone`, a phone's page that fits one screen —
 * `phoneControls="brandRow"` puts the appearance and the language at the right of the brand row (no row of their own,
 * no appearance row in the footer), `phoneFooter="row"` makes the footer's links one row of cells. Both off by default;
 * the language chip is one size (96 × 34) in every language and everywhere.
 */

let entryNo = 0

beforeEach(async () => {
  entryNo += 1
  configureClient({ entry: `fit${entryNo}` })
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  session.clear()
  configureClient({ entry: 'admin' })
  vi.unstubAllGlobals()
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 })
})

const LINKS = <><a href="/biz/en/">About QuizBuks</a><a href="/help">Help</a><a href="/legal/terms">Terms of use</a>
  <a href="/legal/privacy">{'Privacy\nPolicy'}</a></>

function page(options: { compactPhone?: boolean; phoneControls?: EntryPhoneControls; phoneFooter?: EntryPhoneFooter;
  brandOnPhone?: boolean } = {}) {
  const { brandOnPhone, ...shared } = options
  return render(
    <AppearanceProvider>
      <EntryLayoutProvider look="open" brand="QuizBuks" mark={<svg />} links={LINKS} compactPhone {...shared}>
        <EntryLayout title="Sign in" brandOnPhone={brandOnPhone}><p>form</p></EntryLayout>
      </EntryLayoutProvider>
    </AppearanceProvider>,
  )
}

const q = (c: HTMLElement, slot: string) => c.querySelector(`[data-slot="${slot}"]`) as HTMLElement | null

describe('the controls in the brand row (`phoneControls`)', () => {
  it('are apart by default: the language above the column, the appearance in a row of the footer', () => {
    const { container } = page()
    expect(within(q(container, 'entry-top')!).getByTestId('entry-language')).toBeTruthy()
    expect(q(container, 'entry-brand-row')).not.toHaveAttribute('data-controls')
    expect(q(container, 'entry-controls')).toBeNull()
    expect(within(q(container, 'entry-appearance-row')!).getByTestId('appearance-switch')).toBeTruthy()
  })

  it('go to the right of the brand row: appearance, then language; no top row, no appearance row', () => {
    const { container, getAllByTestId } = page({ phoneControls: 'brandRow' })
    const row = q(container, 'entry-brand-row')!
    expect(row).toHaveAttribute('data-controls', '')
    expect(row.className).toContain('h-11')
    expect(row.className).toMatch(/(^|\s)gap-2(\s|$)/)
    const controls = within(row).getByTestId('appearance-switch').parentElement!
    expect(controls).toHaveAttribute('data-slot', 'entry-controls')
    expect(Array.from(controls.children).map((e) => e.getAttribute('data-testid')))
      .toEqual(['appearance-switch', 'entry-language'])
    expect(within(row).getByTestId('appearance-switch').className).toContain('size-[34px]')
    // The name takes the rest of the row on one line.
    expect(q(container, 'entry-brand')!.className).toContain('truncate')
    expect(q(container, 'entry-top')).toBeNull()
    expect(q(container, 'entry-appearance-row')).toBeNull()
    // One of each on the page.
    expect(getAllByTestId('entry-language')).toHaveLength(1)
    expect(getAllByTestId('appearance-switch')).toHaveLength(1)
  })

  it('stay apart on a wide screen', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 })
    const { container } = page({ phoneControls: 'brandRow' })
    expect(q(container, 'entry-controls')).toBeNull()
    expect(within(q(container, 'entry-top')!).getByTestId('entry-language')).toBeTruthy()
  })

  it('need `compactPhone`', () => {
    const { container } = page({ compactPhone: false, phoneControls: 'brandRow' })
    expect(q(container, 'entry-controls')).toBeNull()
    expect(q(container, 'entry-top')).not.toBeNull()
  })

  it('stay visible when the mark and the name keep their place unseen', () => {
    const { container } = page({ phoneControls: 'brandRow', brandOnPhone: false })
    const row = q(container, 'entry-brand-row')!
    expect(row.className).not.toContain('max-lg:invisible')
    expect(q(container, 'entry-brand')!.className).toMatch(/(^|\s)invisible/)
    expect(q(container, 'entry-controls')!.className).not.toContain('invisible')
  })
})

describe('the footer as one row (`phoneFooter`)', () => {
  it('is rows by default', () => {
    const { container } = page()
    expect(q(container, 'entry-footer')).toHaveAttribute('data-rows', '')
    expect(q(container, 'entry-footer')).not.toHaveAttribute('data-row')
  })

  it('is one row of cells within the column, the gaps equal, a label broken only where it says', () => {
    const { container } = page({ phoneControls: 'brandRow', phoneFooter: 'row' })
    const footer = q(container, 'entry-footer')!
    expect(footer).toHaveAttribute('data-row', '')
    expect(footer).not.toHaveAttribute('data-rows')
    expect(footer.className).toContain('max-lg:px-6')
    expect(footer.className).toContain('max-lg:max-w-[27rem]')
    expect(footer.className).not.toContain('max-lg:border-t-8')
    const nav = within(footer).getByTestId('entry-links')
    expect(nav.className).toContain('max-lg:justify-between')
    expect(nav.className).toContain('max-lg:h-13')
    expect(nav.className).toContain('max-lg:flex-nowrap')
    expect(nav.className).toContain('max-lg:[&>*]:whitespace-pre')
    expect(nav.className).toContain('max-lg:[&>*]:px-2')
    expect(nav.className).not.toContain('max-lg:[&>*]:min-h-11')
    expect(Array.from(nav.children).map((a) => a.textContent))
      .toEqual(['About QuizBuks', 'Help', 'Terms of use', 'Privacy\nPolicy'])
  })

  it('needs `compactPhone`', () => {
    const { container } = page({ compactPhone: false, phoneFooter: 'row' })
    expect(q(container, 'entry-footer')).not.toHaveAttribute('data-row')
    expect(within(q(container, 'entry-footer')!).getByTestId('entry-links').className).not.toContain('justify-between')
  })

  it('passes axe', async () => {
    const { container } = page({ phoneControls: 'brandRow', phoneFooter: 'row' })
    await expectAccessible(container)
  })
})

describe('the language chip', () => {
  it('is 96 × 34 with the name centred, whatever the options', () => {
    for (const options of [{}, { phoneControls: 'brandRow' as const }]) {
      const { getByTestId, unmount } = page(options)
      const chip = getByTestId('entry-language')
      expect(chip.className).toContain('w-24')
      expect(chip.className).toContain('h-[34px]!')
      expect(chip.className).toContain('*:data-[slot=select-value]:flex-1')
      expect(chip.className).toContain('*:data-[slot=select-value]:justify-center')
      unmount()
    }
  })
})
