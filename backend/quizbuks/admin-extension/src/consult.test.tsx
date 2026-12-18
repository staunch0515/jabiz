import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'
import { MemoryRouter } from 'react-router'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { EXTENSION_NAMESPACE } from '@jabiz/admin'
import { expectAccessible } from '@jabiz/admin/testing'
import AiConsultsPage from './AiConsultsPage'
import { dayInJapan, pickedOption, weekInJapan, whenInJapan } from './consult-api'
import { consultMessages } from './consult-messages'
import { AI_CONSULT } from './ids'
import { messages } from './messages'

type Row = Record<string, unknown>

const server = vi.hoisted(() => ({ rows: [] as Row[], runQuery: vi.fn(), runProcess: vi.fn() }))

vi.mock('@jabiz/admin', async (original) => {
  const actual = await original<typeof import('@jabiz/admin')>()
  return {
    ...actual,
    runQuery: server.runQuery,
    runProcess: server.runProcess,
    useAuth: () => ({ can: () => true }),
    UserName: ({ id }: { id: string | null }) => <span data-testid="user-name">{id}</span>,
  }
})

const PLAN = JSON.stringify({ kind: 'PLAN', text: 'Here is the plan:', options: [], cases: ['Tea and produce'],
  steps: [{ area: 'QUIZ', text: 'A two-minute video and 3 questions.' }] })

beforeAll(async () => {
  await i18next.use(initReactI18next).init({ lng: 'en', resources: { en: { [EXTENSION_NAMESPACE]: messages.en } } })
})

beforeEach(() => {
  server.rows = [
    { consultId: 'c1', channel: 'VISITOR', sponsorId: null, visitorTag: '7f3a', language: 'zh', answers: 5,
      status: 'PLANNED', industry: 'Retail (tea)', pain: 'Only compare prices', summary: 'Gave the tea plan.',
      becameSponsor: true, otherRounds: 1, createdAt: '2026-12-02T05:05:00Z', lastActivityAt: '2026-12-02T05:05:00Z' },
    { consultId: 'c2', channel: 'SPONSOR', sponsorId: 'u1', visitorTag: null, language: 'zh', answers: 3,
      status: 'OPEN', industry: 'Tea', pain: null, summary: 'Wants more visitors.', becameSponsor: false,
      otherRounds: 0, createdAt: '2026-12-02T04:40:00Z', lastActivityAt: '2026-12-02T04:40:00Z', company: 'Yunling Tea' },
    { consultId: 'c3', channel: 'SPONSOR', sponsorId: 'u2', visitorTag: null, language: 'en', answers: 1,
      status: 'OPEN', industry: null, pain: null, summary: null, becameSponsor: false,
      otherRounds: 0, createdAt: '2026-12-02T04:00:00Z', lastActivityAt: '2026-12-02T04:00:00Z', company: null },
  ]
  server.runQuery.mockReset().mockImplementation(async (id: string) => {
    if (id === AI_CONSULT.week) {
      return { items: [{ total: 128, visitors: 97, sponsors: 31, industry: 'Restaurants', industryCount: 31,
        pain: 'Know us, but do not buy', painCount: 42, becameSponsor: 9 }], offset: 0, limit: 1 }
    }
    return { items: server.rows, offset: 0, limit: 100 }
  })
  server.runProcess.mockReset().mockResolvedValue({
    consultId: 'c1', channel: 'VISITOR', sponsorId: null, language: 'zh', answers: 5, status: 'PLANNED',
    industry: 'Retail (tea)', becameSponsor: true, createdAt: '2026-12-02T05:00:00Z',
    messages: [
      { seq: 1, role: 'AI', body: JSON.stringify({ kind: 'QUESTION', text: 'What is your industry?',
        options: ['Restaurants', 'Retail'] }), jobStatus: null, createdAt: '2026-12-02T05:00:12Z' },
      { seq: 2, role: 'PERSON', body: 'Retail: tea from Yunnan', jobStatus: 'ANSWERED', createdAt: '2026-12-02T05:00:40Z' },
      { seq: 3, role: 'AI', body: PLAN, jobStatus: null, createdAt: '2026-12-02T05:05:03Z' },
    ],
  })
})

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/qb/ai-consults']}>
    <AiConsultsPage /></MemoryRouter></QueryClientProvider>)
}

describe('board B12: the AI consultations', () => {
  it('shows the week\'s figures, a row per consultation without its words, and the rules', async () => {
    const { container } = show()
    expect(await screen.findByTestId('consult-week-total')).toHaveTextContent('128')
    expect(screen.getByTestId('consult-week-total')).toHaveTextContent('Visitors 97 · Sponsors 31')
    expect(screen.getByTestId('consult-week-industry')).toHaveTextContent('Restaurants 31 times')
    expect(screen.getByTestId('consult-week-pain')).toHaveTextContent('Know us, but do not buy 42 times')
    expect(screen.getByTestId('consult-week-became')).toHaveTextContent('9')
    const rows = await screen.findAllByTestId('consult-row')
    expect(rows[0]).toHaveTextContent('Visitor 7f3a')
    expect(rows[0]).toHaveTextContent('Later became a Sponsor ✓')
    expect(rows[0]).toHaveTextContent('Industry: Retail (tea) · 5 answers · 1 more rounds by the same visitor')
    // A visitor's mark names no Sponsor and links to none.
    expect(within(rows[0]!).queryByRole('link')).toBeNull()
    // A Sponsor by their company name (board B12), their user name while they have none.
    expect(rows[1]).toHaveTextContent('Yunling Tea')
    // 「发起方」 green, 「招商网站访客」 beige; the summary keeps the conversation's language with a tag saying which.
    expect(within(rows[0]!).getByTestId('consult-channel')).not.toHaveClass('text-success')
    expect(within(rows[1]!).getByTestId('consult-channel')).toHaveClass('bg-success/15', 'text-success')
    // One tag for the row: the industry and the summary are both what the AI wrote, in the conversation's language.
    expect(within(rows[0]!).getAllByTestId('consult-row-language')).toHaveLength(1)
    expect(within(rows[0]!).getByTestId('consult-row-language')).toHaveTextContent('ZH')
    expect(within(rows[0]!).getByTestId('consult-industry')).toHaveAttribute('lang', 'zh')
    expect(within(rows[2]!).queryByTestId('consult-row-language')).toBeNull()
    expect(within(rows[0]!).getByTestId('consult-summary')).toHaveAttribute('lang', 'zh')
    expect(within(rows[2]!).getByTestId('user-name')).toHaveTextContent('u2')
    expect(screen.getByTestId('consult-rules')).toHaveTextContent('every conversation opened is recorded')
    // Reading the list opens nothing.
    expect(server.runProcess).not.toHaveBeenCalled()
    await expectAccessible(container)
  })

  it('opens one conversation through the recorded process', async () => {
    const user = userEvent.setup()
    show()
    const rows = await screen.findAllByTestId('consult-row')
    await user.click(within(rows[0]!).getByTestId('consult-open'))
    const conversation = await screen.findByTestId('consult-conversation')
    expect(server.runProcess).toHaveBeenCalledWith(AI_CONSULT.open, { consultId: 'c1' })
    expect(within(conversation).getByTestId('consult-opened-head')).toHaveTextContent('Visitor 7f3a · December 2 14:00–14:05')
    // Board B12: the sparkle on each AI turn, the options as radio rows with the one answered marked, the answer as a
    // bubble on the right, the times as small separators.
    expect(within(conversation).getAllByTestId('consult-ai-mark')).toHaveLength(2)
    expect(within(conversation).getByRole('radio', { name: 'Retail' })).toHaveAttribute('aria-checked', 'true')
    expect(within(conversation).getByRole('radio', { name: 'Restaurants' })).toHaveAttribute('aria-checked', 'false')
    expect(within(conversation).getAllByTestId('consult-time').map((e) => e.textContent)).toEqual(['14:00:12', '14:00:40'])
    expect(conversation).toHaveTextContent('Business site · Chinese · 5 answers · Plan given · Later became a Sponsor ✓ · 1 more rounds by the same visitor')
    expect(within(conversation).getByTestId('consult-person')).toHaveTextContent('Retail: tea from Yunnan')
    expect(conversation).toHaveTextContent('Tea and produce')
    expect(conversation).toHaveTextContent('Quiz A two-minute video and 3 questions.')
  })

  it('marks the option an answer picked, also with the person\'s own words after it', () => {
    expect(pickedOption('零售与自有品牌', '零售与自有品牌：云南的茶叶')).toBe(true)
    expect(pickedOption('Retail', 'Retail: tea from Yunnan')).toBe(true)
    expect(pickedOption('Retail', 'Retail')).toBe(true)
    expect(pickedOption('Retail', 'Retailer of tea')).toBe(false)
    expect(pickedOption('Retail', null)).toBe(false)
    expect(dayInJapan('2026-12-02T05:00:00Z', 'zh')).toBe('12月2日')
    expect(dayInJapan('2026-12-02T05:00:00Z', 'ja')).toBe('12月2日')
  })

  it('says when as the board does: today by the time, yesterday with the word, earlier by the date', () => {
    const now = new Date('2026-12-02T05:00:00Z')
    expect(whenInJapan('2026-12-02T04:40:00Z', now)).toMatchObject({ recent: true, yesterday: false, time: '13:40' })
    expect(whenInJapan('2026-12-01T09:20:00Z', now)).toMatchObject({ recent: true, yesterday: true, time: '18:20' })
    // 23:30 on 30 November in Tokyo is two days back.
    expect(whenInJapan('2026-11-30T14:30:00Z', now)).toMatchObject({ recent: false, date: '2026-11-30', time: '23:30' })
  })

  it('counts the week from Monday in Japan', () => {
    // Wednesday 2 December 2026, 14:00 in Tokyo.
    expect(weekInJapan(new Date('2026-12-02T05:00:00Z'))).toEqual(
      { from: '2026-11-29T15:00:00.000Z', to: '2026-12-06T15:00:00.000Z' })
    // Monday 00:30 in Tokyo is still that Monday's week.
    expect(weekInJapan(new Date('2026-11-29T15:30:00Z')).from).toBe('2026-11-29T15:00:00.000Z')
  })

  it('has its texts in the three languages', () => {
    const keys = (value: unknown, prefix = ''): string[] => typeof value === 'object' && value
      ? Object.entries(value).flatMap(([k, v]) => keys(v, `${prefix}${k}.`)) : [prefix]
    expect(keys(consultMessages.ja)).toEqual(keys(consultMessages.en))
    expect(keys(consultMessages.zh)).toEqual(keys(consultMessages.en))
  })
})
