import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expectAccessible } from '@jabiz/ui/testing'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import TrialPage, { TRIAL_TEMPLATE, trialKeyOf } from './TrialPage'

const KEY = 'ab'.repeat(24)

const trial = {
  title: 'Know your sencha',
  intro: 'Five questions.',
  questions: [1, 2, 3, 4, 5].map((n) => ({ stem: `Question ${n}?`, options: [
    { text: `Right ${n}`, correct: true }, { text: `Wrong ${n}a`, correct: false },
    { text: `Wrong ${n}b`, correct: false }, { text: `Wrong ${n}c`, correct: false }] })),
}

function serve(items: unknown[]) {
  const asked: string[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    asked.push(String(input))
    return new Response(JSON.stringify({ items }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  })
  return asked
}

function renderTrial() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TrialPage trialKey={KEY} />
    </QueryClientProvider>,
  )
}

afterEach(() => vi.restoreAllMocks())

describe('the trial page', () => {
  it('knows its address by the 48-character key only', () => {
    expect(trialKeyOf(`/try/${KEY}`)).toBe(KEY)
    expect(trialKeyOf('/try/abc')).toBeNull()
    expect(trialKeyOf('/dashboard')).toBeNull()
  })

  it('reads the trial anonymously, asks one question at a time and invites to sign up with the key (board S4)',
    async () => {
      const asked = serve([{ trialKey: KEY, company: 'Green Leaf Tea', language: 'ja', trial: JSON.stringify(trial),
        domain: 'greenleaf.example', operatorName: 'Tokyo Tea Centre', operatorDefault: false, pushCode: 'K7Q2M9' }])
      const { container } = renderTrial()
      const question = await screen.findByTestId('trial-question')
      expect(asked[0]).toContain(`/api/public/queries/${TRIAL_TEMPLATE}?p.key=${KEY}`)
      expect(screen.getByTestId('trial-made-for')).toHaveTextContent('Green Leaf Tea')
      expect(screen.getByTestId('trial-made-for')).toHaveTextContent('greenleaf.example')
      expect(screen.getByTestId('trial-position')).toHaveTextContent('Question 1 of 5')
      expect(within(question).getByRole('heading', { level: 2 })).toHaveTextContent('Question 1?')
      expect(screen.getByTestId('trial-operator')).toHaveTextContent('Tokyo Tea Centre')
      await expectAccessible(container)
      const user = userEvent.setup()
      expect(screen.getByTestId('trial-next')).toBeDisabled()
      for (let i = 0; i < 5; i += 1) {
        await user.click(screen.getByLabelText(i === 0 ? 'Wrong 1a' : `Right ${i + 1}`))
        await user.click(screen.getByTestId(i === 4 ? 'trial-check' : 'trial-next'))
      }
      expect(screen.getByTestId('trial-score')).toHaveTextContent('4 of 5')
      const feedback = screen.getAllByTestId('trial-feedback')
      expect(feedback).toHaveLength(5)
      expect(feedback[0]).toHaveTextContent('Right 1')
      // Q124: the operator's push code with the trial's key, the operator decided on the server (never in the browser).
      expect(screen.getByTestId('trial-signup')).toHaveAttribute('href', `/r/K7Q2M9?src=${KEY}`)
      await user.click(screen.getByTestId('trial-again'))
      expect(screen.getByTestId('trial-position')).toHaveTextContent('Question 1 of 5')
    })

  it('names the platform when the operator is the default one', async () => {
    serve([{ trialKey: KEY, company: 'Green Leaf Tea', language: 'ja', trial: JSON.stringify(trial), domain: null,
      operatorName: 'QuizBuks', operatorDefault: true }])
    renderTrial()
    expect(await screen.findByTestId('trial-operator')).toHaveTextContent('QuizBuks prepared this trial for you.')
  })

  it('says when the trial is gone, then offers the board\'s way on (P28, S4-2)', async () => {
    serve([])
    const { container } = renderTrial()
    const missing = await screen.findByTestId('trial-missing')
    expect(within(missing).getByRole('heading', { level: 1 }))
      .toHaveTextContent('This trial has ended, or the link is incomplete')
    expect(missing).toHaveTextContent('A trial is kept for a while only.')
    // S4's own panel: 「想发布这样的知识问答？」 + 「注册成为发起方」, in general words and without the gone key.
    const cta = within(missing).getByTestId('trial-cta')
    expect(within(cta).getByRole('heading', { level: 2 })).toHaveTextContent('Want to publish a quiz like this one?')
    expect(cta).toHaveTextContent('write a few questions about your shop')
    expect(within(cta).getByTestId('trial-signup')).toHaveTextContent('Sign up as a Sponsor')
    expect(within(cta).getByTestId('trial-signup').getAttribute('href')).toMatch(/\/become-sponsor$/)
    await expectAccessible(container)
  })

  it('says when the trial could not be read, with a retry and the same way on (P28, ⑦d)', async () => {
    let calls = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      calls += 1
      return calls === 1 ? new Response('{}', { status: 500, headers: { 'Content-Type': 'application/json' } })
        : new Response(JSON.stringify({ items: [{ company: 'Sencha House', language: 'en', domain: null, operatorName: null,
          operatorDefault: false, trial: JSON.stringify(trial) }] }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    })
    renderTrial()
    const failed = await screen.findByTestId('trial-failed')
    expect(failed).toHaveTextContent('Couldn’t read this trial.')
    expect(within(failed).getByTestId('trial-cta')).toBeInTheDocument()
    await userEvent.click(within(failed).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByTestId('trial-page')).toBeInTheDocument()
  })
})
