import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { SPONSOR } from '../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { bucketsOf, itemOf } from './api'
import { criteriaMessages } from './messages'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
  sessionPersistence: 'tab' }

const TEAS = { itemId: 'i1', criterionKey: 'c-teas', answerKind: 'MULTI', question: JSON.stringify({ en: 'Which teas?' }),
  unit: null, options: JSON.stringify([{ code: 'o1', name: { en: 'Green' } }, { code: 'o2', name: { en: 'Black' } }]),
  minValue: null, maxValue: null, breaks: null, status: 'ACTIVE', sortOrder: 10, revision: 3,
  figures: JSON.stringify({ '*': 12, o1: 9, o2: null }), countedAt: '2026-12-02T18:41:00Z', usedBy: 'p1,p2' }
const CUPS = { ...TEAS, itemId: 'i2', criterionKey: 'c-cups', answerKind: 'NUMBER',
  question: JSON.stringify({ en: 'Cups a week?' }), unit: JSON.stringify({ en: 'cups' }), options: '[]', minValue: 0,
  maxValue: 50, breaks: '[3,7]', sortOrder: 20, revision: 1, figures: null, countedAt: null, usedBy: null }

function server(items: Record<string, unknown>[] = [TEAS, CUPS]) {
  const calls: { path: string; body: Record<string, unknown> }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (path.startsWith('/api/processes/')) calls.push({ path, body })
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 's1', displayName: 'Sara', email: 'sara@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.publication.write'], emailVerified: true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return json(200, { items: [{ id: 's', version: 1, attributes: { reviewStatus: 'APPROVED', company: 'Acme',
          contactName: 'Sara' } }] })
      case '/api/queries/qb.sponsor.criteria':
        return json(200, { items, offset: 0, limit: 100 })
      case '/api/processes/QB_SPONSOR_CRITERION_SAVE/latest':
      case '/api/processes/QB_SPONSOR_CRITERION_DISABLE/latest':
        return json(200, { output: { itemId: 'i9', criterionKey: 'c-new', status: 'ACTIVE', revision: 1 } })
      default:
        if (path.startsWith('/api/datasets/')) return json(200, { items: [] })
        if (path.startsWith('/api/queries/')) return json(200, { items: [], offset: 0, limit: 10 })
        return json(404, {})
    }
  })
  return calls
}

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
  window.history.replaceState(null, '', '/scholars/custom-items')
})
afterEach(() => vi.restoreAllMocks())

describe('the custom items (Q119d)', () => {
  it('lists each item with how many answered, by option or range, and the publications using it', async () => {
    server()
    render(<App />)
    const rows = await screen.findAllByTestId('custom-item')
    expect(rows.map((row) => row.dataset.key)).toEqual(['c-teas', 'c-cups'])
    expect(within(rows[0]).getByTestId('custom-item-answered')).toHaveTextContent('12 answered')
    expect(within(rows[0]).getAllByTestId('custom-item-bucket').map((b) => b.textContent))
      .toEqual(['Green9', 'BlackFewer than 5'])
    expect(rows[0]).toHaveTextContent('Used in the conditions of 2 publications')
    expect(within(rows[1]).getByTestId('custom-item-answered')).toHaveTextContent('Not counted yet')
    expect(rows[1]).toHaveTextContent('Not used in any condition yet')
    await expectAccessible()
  })

  it('makes a new item from its question and options, and keeps an answered item\'s options', async () => {
    const calls = server()
    render(<App />)
    await userEvent.click(await screen.findByTestId('custom-item-new'))
    await userEvent.type(screen.getByTestId('custom-item-question'), 'Morning or evening?')
    const options = screen.getAllByTestId('custom-item-option')
    await userEvent.type(options[0], 'Morning')
    await userEvent.type(options[1], 'Evening')
    expect(within(screen.getByTestId('custom-item-preview')).getByText('Morning or evening?')).toBeInTheDocument()
    await expectAccessible()
    await userEvent.click(screen.getByTestId('custom-item-save'))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].body).toMatchObject({ itemId: null, answerKind: 'MULTI', question: { en: 'Morning or evening?' },
      options: [{ code: null, name: { en: 'Morning' } }, { code: null, name: { en: 'Evening' } }] })
    // An answered item: its options stay (no remove button), the rule is said; disabling asks the server.
    await userEvent.click((await screen.findAllByTestId('custom-item'))[0])
    const editor = screen.getByTestId('custom-item-editor')
    expect(within(editor).queryByRole('button', { name: /Remove option/ })).toBeNull()
    expect(editor).toHaveTextContent('Takers have answered')
    await userEvent.click(within(editor).getByTestId('custom-item-status'))
    await waitFor(() => expect(calls.at(-1)).toMatchObject({ path: '/api/processes/QB_SPONSOR_CRITERION_DISABLE/latest',
      body: { itemId: 'i1', baseRevision: 3 } }))
  })

  it('reads a number\'s ranges from its breaks', () => {
    expect(bucketsOf(itemOf(CUPS), 'en', 'cups').map((b) => b.label)).toEqual(['0–2 cups', '3–6 cups', '7–50 cups'])
  })

  it('names everything in every language', () => {
    const english = keyPaths(criteriaMessages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(criteriaMessages[lng]), lng).toEqual(english)
      expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(english))
      expect(emptyTexts(SPONSOR, lng), lng).toEqual([])
    }
  })
})
