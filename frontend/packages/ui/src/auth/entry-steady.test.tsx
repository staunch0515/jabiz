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
    expect(panel).toHaveClass('lg:sticky', 'lg:top-0', 'lg:h-screen', 'lg:self-start')
    expect(panel).not.toHaveClass('lg:min-h-screen')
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
    expect(empty).toHaveClass('min-h-5')
    expect(empty).toBeEmptyDOMElement()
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
    expect(document.querySelector('[data-slot="entry-field-message"]')).toHaveClass('min-h-5')
  })
})
