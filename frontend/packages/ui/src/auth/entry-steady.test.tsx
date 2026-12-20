import { configureClient, i18n, session } from '@jabiz/client'
import { act, render, screen } from '@testing-library/react'
import { Mail } from 'lucide-react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { expectAccessible } from '@jabiz/ui/testing'
import { AuthField, EntryLayout, EntryLayoutProvider } from './index'

/*
 * Phase 17zz63 (12 §14): the entry pages do not jump when their content changes. The form's card (`panel`) and column
 * (`open`) start from a fixed place instead of being centred, so a card that grows (the other tab, an error, the next
 * step) grows downwards; the `panel` look's brand column is one screen high and stays in view, so a tall card does not
 * stretch it; and with `fieldMessages="reserved"` each field keeps the line of its error while there is none.
 */

beforeEach(async () => {
  configureClient({ entry: 'steady' })
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 })
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  session.clear()
  configureClient({ entry: 'admin' })
})

const main = () => document.querySelector('[data-slot="entry-main"]')!

describe('the place of the form', () => {
  it('starts the panel look\'s card from a fixed place near the top, beside a column of one screen', () => {
    render(<EntryLayoutProvider look="panel" brand="Shop" intro={{ sentence: 'Hello' }}>
      <EntryLayout title="Sign in"><p>form</p></EntryLayout>
    </EntryLayoutProvider>)
    expect(main()).not.toHaveClass('lg:justify-center')
    expect(main()).toHaveClass('lg:pt-[max(0px,calc(50vh-24rem))]')
    const panel = document.querySelector('[data-slot="entry-panel"]')!
    expect(panel).toHaveClass('lg:sticky', 'lg:top-0', 'lg:min-h-screen', 'lg:self-start')
    // Never a scroll bar of its own between the two columns on a low window (17zz64): the column grows instead.
    expect(panel).not.toHaveClass('lg:h-screen', 'lg:overflow-y-auto')
  })

  it('keeps the panel look\'s sentence at a fixed place, the footer after the card at the foot of the right column', () => {
    render(<EntryLayoutProvider look="panel" brand="Shop" intro={{ sentence: 'Hello', aside: <p>Four steps</p> }}
      links={<a href="/help">Help</a>} otherEntry={{ text: 'A taker?', href: '/taker/' }}>
      <EntryLayout title="Sign in" showOtherEntry><p>form</p></EntryLayout>
    </EntryLayoutProvider>)
    const intro = screen.getByRole('heading', { name: 'Hello' }).parentElement!
    expect(intro).not.toHaveClass('lg:justify-center')
    expect(intro).toHaveClass('lg:pt-[max(0px,calc(50vh-13.5rem))]')
    expect(document.querySelector('[data-slot="entry-panel-other"]')).toHaveClass('lg:mt-auto')
    // The right column at least a screen high, the footer after the card at its foot: under a taller card, never over it.
    const side = document.querySelector('[data-slot="entry-side"]')!
    expect(side).toHaveClass('lg:min-h-screen')
    expect(side).not.toHaveClass('lg:h-screen', 'lg:sticky')
    expect(main()).toHaveClass('flex-1')
    expect(main()).not.toHaveClass('lg:overflow-y-auto')
    expect(main().querySelector('[data-slot="entry-footer"]')).toBeNull()
    expect(document.querySelector('[data-slot="entry-side"] > [data-slot="entry-footer"]')).toHaveClass('mt-auto')
  })

  it('puts the panel look\'s language beside the name in the strip on a phone, at the top right on a wide screen', () => {
    const page = () => (
      <EntryLayoutProvider look="panel" brand="Shop" intro={{ sentence: 'Hello' }} languageChoice="links">
        <EntryLayout title="Sign in"><p>form</p></EntryLayout>
      </EntryLayoutProvider>
    )
    const { unmount } = render(page())
    expect(document.querySelector('[data-slot="entry-top"] [data-testid="entry-language"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="entry-panel"] [data-testid="entry-language"]')).toBeNull()
    unmount()
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    render(page())
    expect(screen.getAllByTestId('entry-language')).toHaveLength(1)
    expect(document.querySelector('[data-slot="entry-strip-top"] [data-testid="entry-language"]')).not.toBeNull()
    // A size smaller and closer than at the top right, so the name beside it keeps one line.
    expect(document.querySelector('[data-slot="entry-strip-language"]')).toHaveClass(
      '[&_[data-slot=entry-language-links]]:text-xs', '[&_button]:px-0.5')
    // 16 px between the strip and the card.
    expect(main()).toHaveClass('pt-4')
    expect(document.querySelector('[data-slot="entry-top"]')).toBeNull()
  })

  it('starts the open look\'s column from a fixed place; the mark stays centred on the page', () => {
    render(<EntryLayoutProvider look="open" brand="Shop" mark={<svg />}>
      <EntryLayout title="Sign in"><p>form</p></EntryLayout>
    </EntryLayoutProvider>)
    expect(main()).not.toHaveClass('lg:items-center')
    expect(main()).toHaveClass('lg:items-start', 'lg:pt-[max(2rem,calc(50vh-18.75rem))]')
    expect(document.querySelector('[data-slot="entry-mark"]')).toHaveClass('lg:self-stretch', 'items-center')
  })
})

describe('the fields\' error line (`fieldMessages`)', () => {
  const field = (error?: string) => <AuthField icon={Mail} type="email" placeholder="Email" error={error} />
  const page = (error?: string) => (
    <EntryLayoutProvider look="panel" fieldLabels="above" brand="Shop" fieldMessages="reserved">
      <EntryLayout title="Sign in">{field(error)}</EntryLayout>
    </EntryLayoutProvider>
  )

  it('is there only with an error by default, as before', () => {
    render(<EntryLayoutProvider look="panel" fieldLabels="above" brand="Shop">
      <EntryLayout title="Sign in">{field()}</EntryLayout>
    </EntryLayoutProvider>)
    expect(document.querySelector('[data-slot="entry-field-message"]')).toBeNull()
  })

  it('keeps one empty line under the field with `reserved`, which the error fills', async () => {
    const { rerender, container } = render(page())
    const empty = document.querySelector('[data-slot="entry-field-message"]')!
    expect(empty.parentElement).toHaveClass('min-h-5')
    expect(empty).toBeEmptyDOMElement()
    // Without a hint the empty line is part of the gap to the next field, not added to it.
    expect(document.querySelector('[data-slot="entry-field"]')).toHaveClass('-mb-3')
    // The field is not described by the empty line.
    expect(screen.getByLabelText('Email')).not.toHaveAttribute('aria-describedby')
    rerender(page('Enter your email'))
    const line = document.querySelector('[data-slot="entry-field-message"]')!
    expect(line).toHaveTextContent('Enter your email')
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Email').getAttribute('aria-describedby')).toContain(line.id)
    await expectAccessible(container)
  })

  it('may be set by a page for itself', () => {
    render(<EntryLayoutProvider look="open" fieldLabels="above" brand="Shop">
      <EntryLayout title="Sign in" fieldMessages="reserved">{field()}</EntryLayout>
    </EntryLayoutProvider>)
    expect(document.querySelector('[data-slot="entry-field-slot"]')).toHaveClass('min-h-5')
  })

  it('puts the error in the hint\'s place, not under it', () => {
    const hinted = (error?: string) => (
      <EntryLayoutProvider look="panel" fieldLabels="above" brand="Shop" fieldMessages="reserved">
        <EntryLayout title="Sign up">
          <AuthField icon={Mail} type="password" placeholder="Password" hint="At least 10 characters" error={error} />
        </EntryLayout>
      </EntryLayoutProvider>
    )
    const { rerender } = render(hinted())
    const slot = document.querySelector('[data-slot="entry-field-slot"]')!
    const hint = slot.querySelector('[data-slot="entry-field-hint"]')!
    const message = slot.querySelector('[data-slot="entry-field-message"]')!
    expect(hint).toHaveClass('[grid-area:1/1]')
    expect(message).toHaveClass('[grid-area:1/1]')
    expect(hint).not.toHaveClass('invisible')
    expect(document.querySelector('[data-slot="entry-field"]')).not.toHaveClass('-mb-3')
    expect(screen.getByLabelText('Password').getAttribute('aria-describedby')).toBe(hint.id)
    rerender(hinted('Too short'))
    expect(hint).toHaveClass('invisible')
    expect(message).toHaveTextContent('Too short')
    expect(screen.getByLabelText('Password').getAttribute('aria-describedby')).toBe(message.id)
  })
})
