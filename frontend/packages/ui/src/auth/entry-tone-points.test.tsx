import { configureClient, i18n, session } from '@jabiz/client'
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectAccessible } from '@jabiz/ui/testing'
import { EntryLayout, EntryLayoutProvider, MailLinkPage, type EntryAlertTone } from './index'

/*
 * Phase 17zz43 (12 §14.3): the `alert` title icon in warning colours (`alertTone`) and the panel look's points on a
 * phone (`phonePoints`). Both are off by default: the pages of before are unchanged.
 */

let entryNo = 0

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(async () => {
  entryNo += 1
  configureClient({ entry: `tone${entryNo}` })
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), 'http://localhost'), init)
    const path = new URL(request.url, 'http://localhost').pathname
    if (path.startsWith('/api/auth/entries/')) return json(200, { name: path.split('/').pop(), appPath: '/' })
    return json(500, {})
  }))
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 })
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  session.clear()
  configureClient({ entry: 'admin' })
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
  document.documentElement.style.removeProperty('--entry-warn')
  document.documentElement.style.removeProperty('--entry-warn-foreground')
})

const icon = (container: HTMLElement) => container.querySelector('[data-slot="entry-title-icon"]') as HTMLElement

/** A mail link without its token: the card says the link is no good, under the `alert` icon. */
function invalidLink(tone?: EntryAlertTone) {
  window.history.replaceState(null, '', '/auth/verify-email?entry=x')
  return render(
    <EntryLayoutProvider look="panel" brand="Sponsors" titleIcons alertTone={tone}>
      <MailLinkPage page="verify-email" brand="Sponsors" signInPath="/login" invalidLink="signIn" />
    </EntryLayoutProvider>)
}

describe('the alert icon\'s colour (`alertTone`)', () => {
  it('stays red by default', async () => {
    const { container } = invalidLink()
    await screen.findByTestId('invalid-link-back')
    expect(icon(container)).toHaveAttribute('data-icon', 'alert')
    expect(icon(container)).toHaveAttribute('data-tone', 'destructive')
    expect(icon(container)).toHaveClass('bg-destructive/10', 'text-destructive')
  })

  it('takes the brand\'s warning pair, else the theme\'s warning', async () => {
    const { container } = invalidLink('warning')
    await screen.findByTestId('invalid-link-back')
    expect(icon(container)).toHaveAttribute('data-tone', 'warning')
    expect(icon(container)).toHaveClass(
      'bg-[var(--entry-warn,color-mix(in_oklab,var(--warning)_12%,transparent))]',
      'text-[var(--entry-warn-foreground,var(--warning))]')
    expect(icon(container)).not.toHaveClass('text-destructive')
  })

  it('leaves the other icons alone; a page\'s own tone wins', () => {
    const { container, rerender } = render(
      <EntryLayoutProvider look="panel" brand="Sponsors" titleIcons alertTone="warning">
        <EntryLayout title="Done" titleIcon="ok"><p>ok</p></EntryLayout>
      </EntryLayoutProvider>)
    expect(icon(container)).toHaveClass('text-primary')
    expect(icon(container)).not.toHaveAttribute('data-tone')
    rerender(
      <EntryLayoutProvider look="panel" brand="Sponsors" titleIcons alertTone="warning">
        <EntryLayout title="No good" titleIcon="alert" alertTone="destructive"><p>no</p></EntryLayout>
      </EntryLayoutProvider>)
    expect(icon(container)).toHaveAttribute('data-tone', 'destructive')
  })
})

const intro = { sentence: 'Make a quiz, meet your scholars', points: ['One', 'Two', 'Three'] }
const points = (container: HTMLElement) => container.querySelector('[data-slot="entry-intro-points"]') as HTMLElement

describe('the points on a phone (`phonePoints`)', () => {
  it('are wide screens\' only by default', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    const { container } = render(
      <EntryLayoutProvider look="panel" brand="Sponsors" intro={intro}>
        <EntryLayout title="Sign in"><p>form</p></EntryLayout>
      </EntryLayoutProvider>)
    expect(points(container)).toHaveClass('hidden', 'lg:flex')
  })

  it('show in the strip above the card when asked', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    const { container } = render(
      <EntryLayoutProvider look="panel" brand="Sponsors" intro={intro} phonePoints>
        <EntryLayout title="Sign in"><p>form</p></EntryLayout>
      </EntryLayoutProvider>)
    const list = points(container)
    expect(list).not.toHaveClass('hidden')
    expect(list).toHaveClass('flex', 'text-[0.9375rem]', 'lg:text-[1.0625rem]')
    expect(list.querySelectorAll('li')).toHaveLength(3)
    // Still inside the brand column, before the card in the document's order.
    expect(list.closest('[data-slot="entry-panel"]')).not.toBeNull()
  })

  it('change nothing in the card look', () => {
    const { container } = render(
      <EntryLayoutProvider look="card" brand="Sponsors" intro={intro} phonePoints>
        <EntryLayout title="Sign in"><p>form</p></EntryLayout>
      </EntryLayoutProvider>)
    expect(points(container)).toHaveClass('hidden', 'lg:flex')
  })
})

describe('axe with both on', () => {
  for (const dark of [false, true]) {
    for (const brandPair of [false, true]) {
      it(`passes in the ${dark ? 'dark' : 'light'} appearance${brandPair ? ' with a brand pair' : ''}`, async () => {
        if (dark) document.documentElement.classList.add('dark')
        if (brandPair) {
          document.documentElement.style.setProperty('--entry-warn', dark ? '#3a2412' : '#fbe9d6')
          document.documentElement.style.setProperty('--entry-warn-foreground', dark ? '#f8d3ad' : '#8a3b00')
        }
        try {
          Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
          const page = render(
            <EntryLayoutProvider look="panel" brand="Sponsors" intro={intro} phonePoints titleIcons alertTone="warning">
              <EntryLayout title="Sign in"><p>form</p></EntryLayout>
            </EntryLayoutProvider>)
          await expectAccessible(page.container)
          page.unmount()
          const mail = invalidLink('warning')
          await screen.findByTestId('invalid-link-back')
          await expectAccessible(mail.container)
        } finally {
          document.documentElement.classList.remove('dark')
        }
      })
    }
  }
})
