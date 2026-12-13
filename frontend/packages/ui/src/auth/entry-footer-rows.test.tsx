import { configureClient, i18n, session } from '@jabiz/client'
import { act, render, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectAccessible } from '@jabiz/ui/testing'
import { AppearanceProvider } from '../components/appearance'
import { EntryLayout, EntryLayoutProvider } from './index'

/*
 * Phase 17zz59 (12 §14.5, QuizBuks board ㉞g): with `compactPhone`, the footer on a phone is a row for each link across
 * the page (14 px, lines between, a band above) and the appearance a round button at the right of a row of its own.
 * Without it, and on a wide screen, the footer is the one line of before.
 */

let entryNo = 0

beforeEach(async () => {
  entryNo += 1
  configureClient({ entry: `footer${entryNo}` })
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  session.clear()
  configureClient({ entry: 'admin' })
  vi.unstubAllGlobals()
})

function page(compactPhone: boolean) {
  return render(
    <AppearanceProvider>
      <EntryLayoutProvider look="open" brand="QuizBuks" compactPhone={compactPhone}
        links={<><a href="/help">Help</a><a href="/legal/terms">Terms of use</a><a href="/legal/privacy">Privacy</a></>}>
        <EntryLayout title="Sign in"><p>form</p></EntryLayout>
      </EntryLayoutProvider>
    </AppearanceProvider>,
  )
}

const footer = (c: HTMLElement) => c.querySelector('[data-slot="entry-footer"]') as HTMLElement

describe('the footer of the narrow phone layout', () => {
  it('is one line of links as before without `compactPhone`', () => {
    const { container } = page(false)
    expect(footer(container)).not.toHaveAttribute('data-rows')
    expect(footer(container).className).not.toContain('max-lg:flex-col')
    expect(container.querySelector('[data-slot="entry-appearance-row"]')).toBeNull()
  })

  it('puts each link in a row across the page, lines between, under a band; the appearance at the right below', () => {
    const { container } = page(true)
    const f = footer(container)
    expect(f).toHaveAttribute('data-rows', '')
    expect(f.className).toContain('max-lg:border-t-8')
    expect(f.className).toContain('max-lg:text-sm')
    const nav = within(f).getByTestId('entry-links')
    expect(Array.from(nav.children).map((a) => a.textContent)).toEqual(['Help', 'Terms of use', 'Privacy'])
    expect(nav.className).toContain('max-lg:flex-col')
    expect(nav.className).toContain('max-lg:[&>*]:min-h-11')
    expect(nav.className).toContain('max-lg:[&>*+*]:border-t')
    const row = f.querySelector('[data-slot="entry-appearance-row"]') as HTMLElement
    expect(row.className).toContain('max-lg:justify-end')
    expect(within(row).getByTestId('appearance-switch').className).toContain('max-lg:rounded-full')
    // The appearance comes after the links, the last row.
    expect(nav.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // The wide screen keeps the one line.
    expect(f.className).toContain('justify-center')
  })

  it('passes axe', async () => {
    const { container } = page(true)
    await expectAccessible(container)
  })
})
