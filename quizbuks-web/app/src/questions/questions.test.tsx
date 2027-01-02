import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { questionRows } from '../test/audienceQuestions'
import App from '../App'
import { APP } from '../messages'
import { questionsOf, questionsPath } from '../qb/customItems'
import { bundle, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { feedCard } from '../qb/play'
import { questionsMessages } from './messages'
import { opensOf, promptOf } from './prompts'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'device' }

const CARD = {
  publicationId: 'p-1', name: 'Tea of Uji', quizTitle: 'Tea', cover: null, video: null, kind: 'QUIZ',
  language: 'en', languages: 'en', maxReward: 100, rewardMethod: 'PLATFORM', digitalDelivery: null,
  digitalDescription: null, completions: 3, passes: 3, sponsorName: 'Ann', sponsorCompany: 'Cha Co', sponsorAvatar: null,
  sponsorCountry: 'JP', startAt: '2026-11-01T00:00:00Z', endAt: '2026-12-31T00:00:00Z', timeLimitSec: 300,
  questionCount: 2, pickCount: null, entryFee: 0, fullScore: 5, sponsorHandle: 'cha',
}

const TEAS = { sponsorCompany: 'Cha Co', sponsorAvatar: null, sponsorHandle: 'cha', criterionKey: 'c-teas',
  answerKind: 'SINGLE', question: JSON.stringify({ en: 'Your favourite tea?' }), unit: null,
  options: JSON.stringify([{ code: 'o1', name: { en: 'Green' } }, { code: 'o2', name: { en: 'Black' } }]),
  minValue: null, maxValue: null, sortOrder: 10, myOptions: null, myNumber: null }
const CUPS = { ...TEAS, criterionKey: 'c-cups', answerKind: 'NUMBER', question: JSON.stringify({ en: 'Cups a week?' }),
  unit: JSON.stringify({ en: 'cups' }), options: '[]', minValue: 0, maxValue: 50, sortOrder: 20 }

/** A verified taker; the home misses one quiz of Cha Co's for want of the answer to "c-cups". */
function server({ items = [TEAS, CUPS] as Record<string, unknown>[], prompted = true, shown = false } = {}) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  // Cha Co's quiz asking for both items is shown once they are answered (or from the start, `shown`).
  let saved = shown
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (path.startsWith('/api/processes/')) posted.push({ path, body })
    switch (path) {
      case '/api/auth/entries/app':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 'u1', displayName: 'Kai', email: 'kai@example.com', roles: ['QB_TAKER'],
          permissions: ['qb.me', 'qb.account.read', 'qb.play'], emailVerified: true, idleTimeoutSeconds: 0 })
      case '/api/datasets/urn:jabiz:dataset:me:QbProfile/query':
        return json(200, { items: [{ id: 'p1', version: 1, attributes: { displayName: 'Kai', countryCode: 'JP',
          city: null, preferredCurrency: 'JPY', revision: 1 } }], offset: 0, limit: 1 })
      // The rest of the profile page the answered Sponsors are on (Q121f).
      case '/api/queries/qb.app.audience-questions':
        return json(200, { items: questionRows, offset: 0, limit: 500 })
      case '/api/datasets/urn:jabiz:dataset:me:QbProfileAttribute/query':
        return json(200, { items: [], offset: 0, limit: 100 })
      case '/api/datasets/urn:jabiz:dataset:default:QbCountry/query':
        return json(200, { items: [{ id: 'c1', attributes: { code: 'JP', name: { en: 'Japan' } } }], offset: 0,
          limit: 500 })
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:currency':
        return json(200, [{ code: 'JPY', label: 'Japanese yen' }])
      case '/api/datasets/urn:jabiz:dataset:me:QbUserSettings/query':
        return json(200, { items: [{ id: 'u1', version: 1, attributes: { soundOff: false } }], offset: 0, limit: 1 })
      case '/api/queries/qb.app.inbox-unread':
        return json(200, { items: [{ messages: 0, broadcasts: 0 }], offset: 0, limit: 1 })
      case '/api/queries/qb.app.feed': {
        const params = (body as { params?: { prompts?: boolean; customKeys?: boolean } } | null)?.params
        if (params?.customKeys) {
          return json(200, { items: saved ? [{ ...CARD, customKeys: 'c-teas,c-cups' }] : [], offset: 0, limit: 100 })
        }
        if (params?.prompts !== true) return json(200, { items: [], offset: 0, limit: 10 })
        return json(200, { items: prompted ? [{ ...CARD, promptKeys: 'c-cups' }] : [], offset: 0, limit: 50 })
      }
      case '/api/queries/qb.app.sponsor-criteria':
        return json(200, { items, offset: 0, limit: 50 })
      case '/api/queries/qb.app.criterion-sponsors':
        return json(200, { items: [{ sponsorCompany: 'Cha Co', sponsorAvatar: null, sponsorHandle: 'cha',
          publicationId: 'p-1', answered: 1, active: 2 }, { sponsorCompany: 'Gone Ltd', sponsorAvatar: null,
          sponsorHandle: null, publicationId: null, answered: 1, active: 1 }, { sponsorCompany: 'Quiet Inc',
          sponsorAvatar: null, sponsorHandle: 'quiet', publicationId: null, answered: 0, active: 0 }], offset: 0,
          limit: 100 })
      case '/api/processes/QB_CRITERION_ANSWERS_SAVE/latest':
        saved = true
        return json(200, { output: { answered: 2 } })
      case '/api/processes/QB_CRITERION_ANSWERS_CLEAR/latest':
        return json(200, { output: { answered: 0 } })
      default:
        if (path.startsWith('/api/queries/')) return json(200, { items: [], offset: 0, limit: 10 })
        if (path.startsWith('/api/datasets/')) return json(200, { items: [], offset: 0, limit: 10 })
        return json(404, {})
    }
  })
  const calls = (name: string) => posted.filter((p) => p.path === `/api/processes/${name}/latest`).map((p) => p.body)
  return { calls }
}

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(async () => {
  session.clear()
  session.store('access', 'refresh')
  configureClient({ entry: 'app' })
  await i18next.changeLanguage('en')
})
afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

describe('a Sponsor\'s questions (Q119d)', () => {
  it('prompts on the home, then answers the questions on their page and saves every answer', async () => {
    const { calls } = server()
    const { container } = render(<App />)
    const prompt = await screen.findByTestId('home-prompt')
    // The number is the page's: Cha Co's two questions not answered yet (one of them needed now).
    expect(prompt).toHaveTextContent('Answer 2 questions from Cha Co')
    expect(prompt).toHaveTextContent('to see more of their quizzes')
    await userEvent.click(prompt)
    expect(window.location.pathname).toBe('/questions/s/cha')
    expect(await screen.findByRole('heading', { name: 'Cha Co' })).toBeInTheDocument()
    // The Sponsor's row is the head: how many things they ask, a link to their page, and no way back above it.
    expect(screen.getByTestId('questions-asking')).toHaveTextContent('Would like to know 2 things about you')
    expect(screen.getByTestId('questions-sponsor')).toHaveAttribute('href', '/s/cha')
    expect(screen.queryByTestId('header-back')).toBeNull()
    const [teas, cups] = await screen.findAllByTestId('custom-question')
    // The item the missed quiz needs says so; the other does not.
    expect(within(cups).getByTestId('questions-opens')).toHaveTextContent('Needed for 1 quiz you could take on now')
    expect(within(teas).queryByTestId('questions-opens')).toBeNull()
    expect(screen.getByTestId('questions-state')).toHaveTextContent(
      '2 questions not answered yet · you can save without them')
    await userEvent.click(within(teas).getByText('Black'))
    expect(within(teas).getAllByTestId('custom-question-option')[1]).toHaveAttribute('data-checked', 'true')
    await userEvent.click(within(cups).getByTestId('custom-question-more'))
    await userEvent.click(within(cups).getByTestId('custom-question-more'))
    expect(within(cups).getByTestId('custom-question-number')).toHaveValue('1')
    await expectAccessible(container.ownerDocument.body)
    await userEvent.click(screen.getByTestId('questions-save'))
    await waitFor(() => expect(calls('QB_CRITERION_ANSWERS_SAVE')).toEqual([{ handle: 'cha', customAnswers: [
      { key: 'c-teas', options: ['o2'], number: null }, { key: 'c-cups', options: null, number: 1 }] }]))
    // The quiz the answers open is one shown after the save and not before.
    expect(await screen.findByTestId('questions-state')).toHaveTextContent('Saved · 1 more quiz you can take on')
    // ㉑+b: the saved line in the brand's green.
    expect(screen.getByTestId('questions-saved')).toHaveClass('text-primary')
    expect(screen.getByTestId('questions-home')).toHaveAttribute('href', '/')
    expect(screen.queryByTestId('questions-save')).toBeNull()
  })

  it('shows an answered disabled item read-only, saves only the asked ones, and clears them all', async () => {
    const { calls } = server({ items: [{ ...TEAS, myOptions: 'o1' }, { ...CUPS, status: 'DISABLED', myNumber: 7 }],
      prompted: false, shown: true })
    window.history.replaceState(null, '', '/questions/s/cha')
    const { container } = render(<App />)
    expect(await screen.findAllByTestId('custom-question')).toHaveLength(1)
    const kept = screen.getByTestId('questions-kept')
    expect(within(kept).getByTestId('questions-kept-item')).toHaveTextContent('Cups a week?7 cups')
    // ㉑+b (T4c): coming back to saved answers shows them saved, as right after saving, until one changes.
    expect(screen.getByTestId('questions-state')).toHaveTextContent('Saved')
    expect(screen.getByTestId('questions-home')).toHaveAttribute('href', '/')
    expect(screen.queryByTestId('questions-save')).toBeNull()
    // A sub page with its buttons pinned at the bottom: no bottom menu over them.
    expect(screen.queryByTestId('bottom-menu')).toBeNull()
    await expectAccessible(container.ownerDocument.body)
    const [teas] = screen.getAllByTestId('custom-question')
    await userEvent.click(within(teas).getByText('Black'))
    await userEvent.click(within(teas).getByText('Green'))
    expect(screen.queryByTestId('questions-home')).toBeNull()
    // ㉑+: the main button is black (the board), not the brand's green.
    expect(screen.getByTestId('questions-save')).toHaveClass('bg-foreground')
    await userEvent.click(screen.getByTestId('questions-save'))
    await waitFor(() => expect(calls('QB_CRITERION_ANSWERS_SAVE')).toEqual([{ handle: 'cha', customAnswers: [
      { key: 'c-teas', options: ['o1'], number: null }] }]))
    await userEvent.click(screen.getByTestId('questions-clear'))
    // ㉑+c: a sheet from the bottom, saying how many quizzes shown now need the answers; 清掉 over 保留.
    const sheet = await screen.findByTestId('questions-clear-sheet')
    expect(sheet).toHaveTextContent('Clear your answers to Cha Co?')
    expect(sheet).toHaveTextContent('no longer be shown to you: 1 now')
    expect(within(sheet).getAllByRole('button').map((b) => b.textContent)).toEqual(['Clear', 'Keep'])
    await expectAccessible(container.ownerDocument.body)
    await userEvent.click(within(sheet).getByTestId('questions-clear-confirm'))
    await waitFor(() => expect(calls('QB_CRITERION_ANSWERS_CLEAR')).toEqual([{ handle: 'cha' }]))
  })

  it('keeps a number within the item\'s bounds and clears every answer after asking', async () => {
    const { calls } = server({ items: [{ ...TEAS, myOptions: 'o1' }, { ...CUPS, myNumber: 50 }], prompted: false })
    window.history.replaceState(null, '', '/questions/p/p-1')
    render(<App />)
    const [, cups] = await screen.findAllByTestId('custom-question')
    expect(within(cups).getByTestId('custom-question-number')).toHaveValue('50')
    expect(within(cups).getByTestId('custom-question-more')).toBeDisabled()
    expect(within(cups).getByText('Between 0 and 50')).toBeInTheDocument()
    // ㉑+: − and ＋ are 44 px circles, the field 44 px high with 「—」 while empty.
    expect(within(cups).getByTestId('custom-question-less')).toHaveClass('size-11', 'rounded-full')
    expect(within(cups).getByTestId('custom-question-number')).toHaveClass('h-11')
    expect(within(cups).getByTestId('custom-question-number')).toHaveAttribute('placeholder', '—')
    expect(screen.queryByTestId('questions-opens')).toBeNull()
    await userEvent.click(screen.getByTestId('questions-clear'))
    // ㉑+c with none of their quizzes shown needing the answers.
    expect(await screen.findByTestId('questions-clear-sheet')).toHaveTextContent(
      'No quiz uses these answers now. You can answer again any time.')
    await userEvent.click(await screen.findByTestId('questions-clear-confirm'))
    await waitFor(() => expect(calls('QB_CRITERION_ANSWERS_CLEAR')).toEqual([{ publicationId: 'p-1' }]))
  })

  it('lists the Sponsors answered in the profile, each a row to their questions', async () => {
    server()
    window.history.replaceState(null, '', '/account/profile')
    const { container } = render(<App />)
    const rows = await screen.findAllByTestId('answered-sponsor')
    expect(rows[0]).toHaveTextContent('Cha Co1 answered, 1 not yet')
    expect(within(rows[0]).getByTestId('answered-sponsor-state')).toHaveClass('text-warning')
    expect(rows[0]).toHaveAttribute('href', '/questions/s/cha')
    expect(rows[1]).toHaveTextContent('Their page is not available now.')
    expect(rows[2]).toHaveTextContent('Only answers to questions no longer asked')
    expect(rows[1].tagName).not.toBe('A')
    await expectAccessible(container.ownerDocument.body)
  })

  it('reads the paths and picks the Sponsor of the quiz ending first', () => {
    expect(questionsOf(questionsPath({ handle: 'Cha' }))).toEqual({ handle: 'cha' })
    expect(questionsOf('/questions/p/p-9')).toEqual({ publicationId: 'p-9' })
    expect(questionsOf('/questions/x/1')).toBeNull()
    const cards = [
      feedCard({ ...CARD, publicationId: 'a', endAt: '2026-12-20T00:00:00Z', promptKeys: 'c-1,c-2' }),
      feedCard({ ...CARD, publicationId: 'b', endAt: '2026-12-10T00:00:00Z', promptKeys: 'c-2' }),
      feedCard({ ...CARD, publicationId: 'c', sponsorHandle: null, sponsorCompany: 'Other', endAt: '2026-12-15T00:00:00Z',
        promptKeys: 'c-9' }),
    ]
    expect(promptOf(cards)).toEqual({ company: 'Cha Co', ref: { handle: 'cha' }, keys: ['c-1', 'c-2'],
      endAt: '2026-12-10T00:00:00Z' })
    expect(promptOf(cards.slice(2))?.ref).toEqual({ publicationId: 'c' })
    expect(opensOf(cards, 'c-2')).toBe(2)
  })

  it('names everything in every language', () => {
    const english = keyPaths(questionsMessages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(questionsMessages[lng]), lng).toEqual(english)
      expect(keyPaths(bundle(APP, lng)), lng).toEqual(expect.arrayContaining(english))
    }
  })
})
