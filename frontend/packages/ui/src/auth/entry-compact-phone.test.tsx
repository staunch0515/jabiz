import { configureClient, i18n, session } from '@jabiz/client'
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectAccessible } from '@jabiz/ui/testing'
import { EntryLayout, EntryLayoutProvider } from './index'

/*
 * Phase 17zz58 (12 §14.5, QuizBuks board ㉞): the `open` look's narrow phone layout (`compactPhone`) — the column 24 px
 * in and the row of the mark and the name at the left. Off by default: the pages of before are unchanged.
 */

let entryNo = 0

beforeEach(async () => {
  entryNo += 1
  configureClient({ entry: `compact${entryNo}` })
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 360 })
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  session.clear()
  configureClient({ entry: 'admin' })
  vi.unstubAllGlobals()
})

function page(compactPhone?: boolean, own?: boolean) {
  return render(
    <EntryLayoutProvider look="open" brand="QuizBuks" mark={<svg />} compactPhone={own ? undefined : compactPhone}>
      <EntryLayout title="Sign in" compactPhone={own ? compactPhone : undefined}>
        <p>form</p>
      </EntryLayout>
    </EntryLayoutProvider>,
  )
}

const form = (c: HTMLElement) => c.querySelector('[data-slot="entry-form"]') as HTMLElement
const brandRow = (c: HTMLElement) => c.querySelector('[data-slot="entry-brand-row"]') as HTMLElement

describe('the narrow phone layout (`compactPhone`)', () => {
  it('is off by default: 38 px in, the brand row centred', () => {
    const { container } = page()
    expect(form(container)).not.toHaveAttribute('data-compact')
    expect(form(container).className).toContain('px-[38px]')
    expect(form(container).className).toContain('max-w-[24rem]')
    expect(brandRow(container).className).toContain('justify-center')
    expect(brandRow(container).className).not.toMatch(/(^|\s)justify-start/)
  })

  it('stands 24 px from each side, its content up to 24rem, the brand row at the left', () => {
    const { container } = page(true)
    expect(form(container)).toHaveAttribute('data-compact', '')
    expect(form(container).className).toContain('px-6')
    expect(form(container).className).toContain('max-w-[27rem]')
    expect(form(container).className).not.toContain('px-[38px]')
    expect(brandRow(container).className).toMatch(/(^|\s)justify-start/)
    expect(brandRow(container).className).not.toContain('justify-center')
    // The wide layout is unchanged.
    expect(form(container).className).toContain('lg:px-0')
    expect(form(container).className).toContain('lg:w-[24rem]')
  })

  it('puts the intro sentence at the left too, under the brand row', () => {
    const { container } = render(
      <EntryLayoutProvider look="open" brand="QuizBuks" intro={{ sentence: 'Learn' }} compactPhone>
        <EntryLayout title="Sign in"><p>form</p></EntryLayout>
      </EntryLayoutProvider>,
    )
    const sentence = container.querySelector('[data-slot="entry-intro-sentence"]') as HTMLElement
    expect(sentence.className).toMatch(/(^|\s)text-left/)
    expect(sentence.className).not.toContain('text-center')
  })

  it("a page's own setting wins over the provider's", () => {
    const { container } = render(
      <EntryLayoutProvider look="open" brand="QuizBuks" compactPhone>
        <EntryLayout title="Sign in" compactPhone={false}><p>form</p></EntryLayout>
      </EntryLayoutProvider>,
    )
    expect(form(container)).not.toHaveAttribute('data-compact')
    expect(page(true, true).container.querySelector('[data-compact]')).not.toBeNull()
  })

  it('passes axe in light and dark', async () => {
    const { container } = page(true)
    await expectAccessible(container)
  })
})
