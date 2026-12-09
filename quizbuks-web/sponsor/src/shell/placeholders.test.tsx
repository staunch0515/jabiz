import { i18n, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PublicationAnalyticsPage } from '../analytics/PublicationAnalyticsPage'
import { CollectDialog } from '../assets/AssetsPage'
import { BenefitConversationPage, PurchasePage } from '../benefits/BenefitsPages'
import { ChallengePlayPage } from '../challenges/ChallengePlayPage'
import { ChallengeResultPage } from '../challenges/ChallengeResultPage'
import { ContentImage } from '../content/ContentImage'
import { QuizEditorPage } from '../content/QuizEditorPage'
import { VersionView } from '../content/VersionsPanel'
import '../messages'
import { QB } from '../qb/messages'
import { Announcements } from '../notices/Announcements'
import { PreviewPage } from '../preview/PreviewPage'
import { QuizProductsPanel } from '../products/QuizProductsPanel'
import { BasicsPage } from '../profile/BasicsPage'
import { HelpChat } from '../qb/HelpChat'
import { PublicationPage } from '../publishing/PublicationPage'
import { ReferralsSection } from '../publishing/ReferralsSection'
import { StatsPage } from '../stats/StatsPage'
import { VerificationConfirmPage } from '../verification/VerificationConfirmPage'
import { VerificationPage } from '../verification/VerificationPage'
import { BankTopUpPage } from '../wallet/BankTopUpPage'
import { TopUpPage } from '../wallet/TopUpPage'
import { WalletPage } from '../wallet/WalletPage'

/*
 * P20: every page of the Sponsor app that waited on a spinner in the middle now waits on grey placeholders in its own
 * shape (the decided loading rule, board D1c): nothing for the first 0.3 s, then the shapes; no spinner anywhere;
 * one status named "Loading"; accessible in the light and the dark appearance.
 */

type Case = { name: string; page: () => ReactElement; testId: string; parts?: string[]; note?: string }

const CASES: Case[] = [
  { name: 'a publication (S11, S12)', page: () => <PublicationPage publicationId="p1" />,
    testId: 'publication-placeholder', parts: ['placeholder-head', 'placeholder-editor'] },
  { name: 'the quiz editor (S9)', page: () => <QuizEditorPage quizId="q1" />, testId: 'quiz-editor-placeholder',
    parts: ['placeholder-head', 'placeholder-editor'] },
  { name: 'a version of the quiz (D3d)', page: () => <VersionView versionId="v1" />, testId: 'version-placeholder',
    parts: ['placeholder-rows'] },
  { name: 'the quiz\'s products (S29b)', page: () => <QuizProductsPanel quizId="q1" />,
    testId: 'quiz-products-placeholder', parts: ['placeholder-fields'] },
  { name: 'a challenge\'s result (S36–37)', page: () => <ChallengeResultPage attemptId="a1" />,
    testId: 'challenge-result-placeholder', parts: ['placeholder-rows'] },
  { name: 'a challenge being answered (S36–37)', page: () => <ChallengePlayPage publicationId="p1" />,
    testId: 'challenge-loading' },
  { name: 'the platform\'s messages (D0, S19)', page: () => <Announcements />, testId: 'announcements-placeholder',
    parts: ['placeholder-rows'] },
  { name: 'the company verification (S30–32)', page: () => <VerificationPage />, testId: 'verification-placeholder',
    parts: ['placeholder-fields'] },
  { name: 'the verification link (S30–32)', page: () => <VerificationConfirmPage search="?token=t1" />,
    testId: 'verification-confirm-placeholder', note: 'verification-confirm-placeholder-note' },
  { name: 'the basic profile (S30–32)', page: () => <BasicsPage />, testId: 'basics-placeholder',
    parts: ['placeholder-fields'] },
  { name: 'a publication\'s referrals (S12)', page: () => <ReferralsSection publication={{ publicationId: 'p1',
    prizeName: null, referral: null } as never} />, testId: 'publication-referrals-placeholder',
  parts: ['placeholder-rows'] },
  { name: 'a bank top-up (S25–28)', page: () => <BankTopUpPage topUpId="t1" />, testId: 'topup-placeholder',
    parts: ['placeholder-detail'] },
  { name: 'a card top-up (S25–28)', page: () => <TopUpPage topUpId="t1" />, testId: 'topup-placeholder',
    parts: ['placeholder-detail'] },
  { name: 'the Kudos wallet (S25–28)', page: () => <WalletPage />, testId: 'wallet-placeholder',
    parts: ['placeholder-figure', 'placeholder-figures'] },
  { name: 'the preview (S14)', page: () => <PreviewPage target={{ kind: 'quiz', id: 'q1' }} />,
    testId: 'preview-placeholder', parts: ['preview-placeholder-head', 'preview-placeholder-phone'] },
  { name: 'a benefit conversation (S20–23)', page: () => <BenefitConversationPage conversationId="c1" side="SPONSOR" />,
    testId: 'benefit-conversation-placeholder', parts: ['placeholder-messages'] },
  { name: 'a benefit purchase (S20–23)', page: () => <PurchasePage purchaseId="u1" side="SPONSOR" />,
    testId: 'benefit-purchase-placeholder', parts: ['placeholder-detail'] },
  { name: 'collecting assets (S29)', page: () => <CollectDialog onClose={() => {}} onCollected={async () => {}} />,
    testId: 'asset-collect-placeholder', parts: ['placeholder-rows'] },
  { name: 'the public page\'s statistics (S33)', page: () => <StatsPage />, testId: 'stats-placeholder',
    parts: ['placeholder-chart'] },
  { name: 'a publication\'s analytics (S12)', page: () => <PublicationAnalyticsPage publicationId="p1" />,
    testId: 'publication-analytics-placeholder', parts: ['placeholder-head', 'placeholder-chart'] },
  { name: 'a help conversation (S3)', page: () => <HelpChat entry="sponsor" page="/" threadId="h1"
    onThreadChange={() => {}} />, testId: 'help-ai-messages-placeholder' },
]

function client() {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
}

describe('loading in the Sponsor app: grey placeholders in the page\'s shape, never a spinner (P20)', () => {
  beforeEach(() => {
    session.store('access', 'refresh')
    // The help's first notice was read before (the conversation shows instead).
    window.localStorage.setItem('qb.help.notice.sponsor', '1')
    // The server never answers: every page stays loading.
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => {}))
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    session.clear()
    document.documentElement.classList.remove('dark')
  })

  it.each(CASES)('$name', async ({ page, testId, parts = [], note }) => {
    const { container } = render(<QueryClientProvider client={client()}>{page()}</QueryClientProvider>)
    const placeholder = await screen.findByTestId(testId)
    // Nothing for the first 0.3 s, then the shapes.
    await waitFor(() => expect(placeholder.querySelector('[data-slot="skeleton"]')).not.toBeNull())
    const status = placeholder.closest('[role="status"]') ?? placeholder
    expect(status).toHaveAttribute('aria-busy', 'true')
    expect(status).toHaveAccessibleName(i18n.t('loading', { ns: QB }))
    for (const part of parts) expect(within(placeholder).getAllByTestId(part).length).toBeGreaterThan(0)
    if (note) expect(screen.getByTestId(note)).not.toBeEmptyDOMElement()
    expect(container.querySelector('.animate-spin')).toBeNull()
    expect(container.querySelector('[data-slot="spinner"]')).toBeNull()
    await expectAccessible(container)
    document.documentElement.classList.add('dark')
    await expectAccessible(container)
  })

  it('draws nothing for the first 0.3 s', () => {
    vi.useFakeTimers()
    try {
      render(<QueryClientProvider client={client()}><Announcements /></QueryClientProvider>)
      const placeholder = screen.getByTestId('announcements-placeholder')
      expect(placeholder).toHaveAttribute('data-shown', 'false')
      expect(placeholder.querySelector('[data-slot="skeleton"]')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('an image of the quiz keeps its place in grey while it is read, not a spinner', () => {
    render(<QueryClientProvider client={client()}><ContentImage fileId="f1" width={160} /></QueryClientProvider>)
    const image = screen.getByTestId('content-image-placeholder')
    expect(image).toHaveStyle({ width: '160px' })
    expect(image).toHaveAttribute('role', 'img')
    expect(document.querySelector('[data-slot="spinner"]')).toBeNull()
  })
})
