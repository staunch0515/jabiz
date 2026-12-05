import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { bundle, keyPaths } from '../qb/messageKeys'
import { SubmitAllDraftsButton } from './SubmitAllDrafts'
import { SPONSOR } from '../messages'
import { submitAllMessages } from './submitAllMessages'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => vi.restoreAllMocks())

describe('submitting all drafts', () => {
  it('has every text in every language', () => {
    const english = keyPaths(submitAllMessages.en)
    expect(keyPaths(submitAllMessages.zh)).toEqual(english)
    expect(keyPaths(submitAllMessages.ja)).toEqual(english)
    expect(keyPaths(bundle(SPONSOR, 'en'))).toEqual(expect.arrayContaining(['submitAll.button', 'submitAll.cancel']))
  })

  it('submits the maps never in effect and the draft publications, listing those skipped with why', async () => {
    const posted: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin),
        init)
      const path = decodeURIComponent(new URL(request.url).pathname)
      const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
      if (path.startsWith('/api/processes/')) posted.push(`${path.split('/')[3]} ${body?.publicationId ?? body?.treeId}`)
      switch (path) {
        case '/api/queries/qb.sponsor.package-trees':
          return json(200, { items: [{ treeId: 'T1', currentVersionId: null, versionId: 'TV1', status: 'DRAFT',
            name: '{"en":"Coffee map"}', submitted: false }, { treeId: 'T2', currentVersionId: 'TV0',
            versionId: 'TV0', status: 'ACTIVE', name: '{"en":"In effect"}', submitted: true }] })
        case '/api/queries/qb.sponsor.publications':
          return json(200, { items: [{ publicationId: 'P1', name: 'Spring', status: 'DRAFT' },
            { publicationId: 'P2', name: 'Summer', status: 'DRAFT' }], total: 2 })
        case '/api/processes/QB_TREE_SUBMIT/latest':
          return json(200, { output: { treeId: 'T1', status: 'REVIEW' } })
        case '/api/processes/QB_PUBLICATION_SUBMIT/latest':
          return body?.publicationId === 'P1'
            ? json(200, { output: { publicationId: 'P1', status: 'PENDING_REVIEW', revision: 2 } })
            : json(422, { title: 'Refused', violations: [{ field: null, ruleCode: 'QB_FUNDS_SHORT',
              message: 'Not enough Kudos in your wallet' }] })
        default:
          return json(404, {})
      }
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><SubmitAllDraftsButton /></QueryClientProvider>)
    await userEvent.click(screen.getByTestId('submit-all-drafts'))
    await userEvent.click(await screen.findByRole('button', { name: 'Submit all' }))
    const results = await screen.findByTestId('submit-all-results')
    expect(posted).toEqual(['QB_TREE_SUBMIT T1', 'QB_PUBLICATION_SUBMIT P1', 'QB_PUBLICATION_SUBMIT P2'])
    expect(results).toHaveTextContent('2 submitted, 1 skipped')
    const rows = within(results).getAllByTestId('submit-all-result')
    expect(rows.map((row) => row.getAttribute('data-ok'))).toEqual(['true', 'true', 'false'])
    expect(rows[2]).toHaveTextContent('Skipped: Not enough Kudos in your wallet')
    await expectAccessible()
  })
})
