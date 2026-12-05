import { configureClient, i18n, session } from '@jabiz/client'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectAccessible } from '@jabiz/ui/testing'
import { AppearanceProvider } from '../components/appearance'
import { EntryLayout, EntryLayoutProvider, EntryLink, EntryTabs, SignInForm } from './index'

/*
 * Phase 17zz38 (12 §14.1): the panel look of the entry pages (QuizBuks board S1) — a full-height column of the brand
 * with the sentence as the page's heading, the points, the application's block and the way to the other side; the
 * languages side by side; the form's card, its hint and the footer's links beside it. The card and open looks are
 * unchanged (entry.test.tsx, entry-open.test.tsx).
 */

let entryNo = 0

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(async () => {
  entryNo += 1
  configureClient({ entry: `panel${entryNo}` })
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const path = new URL(String(input instanceof Request ? input.url : input), 'http://localhost').pathname
    if (path.startsWith('/api/auth/entries/')) return json(200, { name: path.split('/').pop(), appPath: '/' })
    if (path === '/api/auth/oidc/providers') return json(200, [])
    return json(500, {})
  }))
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 })
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  session.clear()
  configureClient({ entry: 'admin' })
  vi.unstubAllGlobals()
})

function Page({ appearance }: { appearance?: boolean }) {
  return (
    <AppearanceProvider>
      <EntryLayoutProvider look="panel" languageChoice="links" appearance={appearance} brand="Study Well Sponsors"
        intro={{ sentence: 'Make a quiz, meet your learners', points: ['Quizzes in minutes', 'See who passed'],
          aside: <div data-testid="the-steps">Four steps</div> }}
        links={<EntryLink href="/help">Help</EntryLink>}
        otherEntry={{ text: 'Answering quizzes?', href: '/app/', link: 'Open the app' }}>
        <EntryLayout title="Sign in" testId="the-card" showOtherEntry below="Already in the app?"
          tabs={<EntryTabs current="signIn" signUpPath="/signup" />}>
          <p>The form</p>
        </EntryLayout>
      </EntryLayoutProvider>
    </AppearanceProvider>
  )
}

describe('the panel look of the entry pages', () => {
  it('puts the brand, the sentence as the heading, the points, the block and the other side in the column', async () => {
    const { container } = render(<Page appearance={false} />)
    expect(container.querySelector('[data-slot="entry-layout"]')).toHaveAttribute('data-look', 'panel')
    const panel = container.querySelector('[data-slot="entry-panel"]') as HTMLElement
    expect(panel).toHaveTextContent('Study Well Sponsors')
    expect(within(panel).getByRole('heading', { level: 1, name: 'Make a quiz, meet your learners' })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(within(panel).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Quizzes in minutes', 'See who passed'])
    expect(within(panel).getByTestId('the-steps')).toHaveTextContent('Four steps')
    expect(within(panel).getByRole('link', { name: 'Open the app' })).toHaveAttribute('href', '/app/')
    // The card beside it: the tabs in place of the title (for screen readers only), the form, the hint inside it.
    const card = screen.getByTestId('the-card')
    expect(card).not.toContainElement(panel)
    expect(within(card).getByRole('heading', { level: 2, name: 'Sign in' })).toHaveClass('sr-only')
    expect(within(card).getByTestId('sign-in-link')).toHaveClass('rounded-full')
    expect(within(card).getByText('Already in the app?')).toBeInTheDocument()
    expect(within(screen.getByTestId('entry-links')).getByRole('link', { name: 'Help' })).toBeInTheDocument()
    // Without the appearance: the footer has the links alone.
    expect(container.querySelector('[data-slot="entry-footer"] button')).toBeNull()
    await expectAccessible(container)
  })

  it('offers the languages side by side, the current one pressed', async () => {
    render(<Page />)
    const group = screen.getByRole('group', { name: 'Language' })
    expect(within(group).getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true')
    const japanese = within(group).getByRole('button', { name: '日本語' })
    expect(japanese).toHaveAttribute('lang', 'ja')
    expect(japanese).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(japanese)
    expect(i18n.language).toBe('ja')
    await act(() => i18n.changeLanguage('en'))
  })

  it('names the brand as the heading when there is no intro', () => {
    render(
      <EntryLayoutProvider look="panel" brand="Study Well">
        <EntryLayout title="Reset your password"><p>The form</p></EntryLayout>
      </EntryLayoutProvider>,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Study Well' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Reset your password' })).not.toHaveClass('sr-only')
  })

  it('keeps the sign-in form as on the card look: fields labelled above, no floating labels', async () => {
    const { container } = render(
      <EntryLayoutProvider look="panel" brand="Study Well">
        <SignInForm brand="Study Well" returnTo="/" auth={{ signIn: vi.fn(), verify: vi.fn() }} providers={[]} />
      </EntryLayoutProvider>,
    )
    await screen.findByRole('button', { name: /sign in/i })
    expect(container.querySelector('[data-slot="floating-input"]')).toBeNull()
    await expectAccessible(container)
  })

  it('passes axe in the dark appearance too', async () => {
    document.documentElement.classList.add('dark')
    try {
      const { container } = render(<Page />)
      await expectAccessible(container)
    } finally {
      document.documentElement.classList.remove('dark')
    }
  })
})
