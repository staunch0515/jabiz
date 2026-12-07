import type { ReactNode } from 'react'
import { AccountPage, ACCOUNT_PATH } from '../pages/AccountPage'
import { AccountsPage } from '../money/AccountsPage'
import { TodayPage } from '../today/TodayPage'
import { analyticsIdOf } from '../analytics/api'
import { PublicationAnalyticsPage } from '../analytics/PublicationAnalyticsPage'
import { AssetsPage, tabOf } from '../assets/AssetsPage'
import { ProductsPage } from '../products/ProductsPage'
import {
  BENEFIT_CONVERSATIONS_PATH,
  BENEFITS_PATH,
  idOf,
  NEW_PURCHASE,
  OFFERS_PATH,
  PURCHASES_PATH,
  sideOf,
} from '../benefits/api'
import { BenefitConversationPage, BenefitsListPage, PurchasePage } from '../benefits/BenefitsPages'
import { QuizEditorPage } from '../content/QuizEditorPage'
import { QuizListPage } from '../content/QuizListPage'
import { quizIdOf, QUIZZES_PATH } from '../content/paths'
import { conversationOf } from '../conversations/api'
import { InboxPage } from '../notices/InboxPage'
import { SponsorPagePage } from '../page/SponsorPageEditor'
import { PreviewPage } from '../preview/PreviewPage'
import { CustomItemsPage } from '../criteria/CustomItemsPage'
import { previewOf } from '../preview/paths'
import { BasicsRoute } from '../company/BasicsRoute'
import { CompanyLayout } from '../company/CompanyLayout'
import { CompanyProfilePage } from '../company/CompanyProfilePage'
import { challengeRouteOf } from '../challenges/api'
import { ChallengePlayPage } from '../challenges/ChallengePlayPage'
import { ChallengeResultPage } from '../challenges/ChallengeResultPage'
import { ChallengesPage } from '../challenges/ChallengesPage'
import { VerificationConfirmPage } from '../verification/VerificationConfirmPage'
import { VerificationPage } from '../verification/VerificationPage'
import { VERIFICATION_CONFIRM_PATH } from '../verification/api'
import { profileSectionOf } from '../profile/paths'
import { MailServerPage } from '../publishing/MailServerPage'
import { PublicationListPage } from '../publishing/PublicationListPage'
import { PublicationPage } from '../publishing/PublicationPage'
import { publicationIdOf, publicationTabOf, PUBLICATIONS_PATH } from '../publishing/paths'
import { StaffPage } from '../publishing/StaffPage'
import { StatsPage } from '../stats/StatsPage'
import { TransactionsPage } from '../money/TransactionsPage'
import { SkillsPage } from '../tree/SkillsPage'
import { AchievementsPage } from '../achievements/AchievementsPage'
import { Redirect } from '../qb/router'
import { ConversationsPage } from '../scholars/conversations/ConversationsPage'
import { InvitationsPage } from '../scholars/invitations/InvitationsPage'
import { NoticesPage } from '../scholars/notices/NoticesPage'
import { PrizesDonePage, PrizesPage } from '../scholars/prizes/PrizesPage'
import { BankTopUpPage } from '../wallet/BankTopUpPage'
import { bankTopUpIdOf, topUpIdOf } from '../wallet/api'
import { TopUpPage } from '../wallet/TopUpPage'
import { AiCreditPage } from '../aicredit/AiCreditPage'
import { FeeAccountPage, WalletPage } from '../wallet/WalletPage'
import { placeOf, rootOf, shownViews, tabRoot, AREAS, type ShellState } from './areas'
import {
  AI_CREDIT_PATH,
  BILLS_PATH,
  CONVERSATIONS_PATH,
  CUSTOM_ITEMS_PATH,
  FEE_ACCOUNT_PATH,
  MONEY_ACCOUNTS_PATH,
  HOME_PATH,
  INBOX_PATH,
  ACHIEVEMENTS_PATH,
  INVITATIONS_PATH,
  MAP_PATH,
  NEW_PARAM,
  NOTICES_PATH,
  PRIZES_DONE_PATH,
  HANDLED_BY_PARAM,
  PRIZES_PATH,
  type PrizesFilter,
  STATS_PATH,
  TRANSACTIONS_PATH,
  PRODUCTS_PATH,
  WALLET_PATH,
} from './paths'

/** The areas' own addresses that are no page (`/scholars`, `/money`): they open the area's first tab that shows. */
const ROOTS: Readonly<Record<string, string>> = { '/scholars': 'scholars', '/money': 'money' }

/**
 * The page of a signed-in Sponsor's path (F-F3: the one route table; a new page adds one line here and, when it is a
 * tab or a view, one in `areas.ts`). Old addresses are led on before this (`legacyTarget`). A view that does not show
 * (the Kudos wallet without Kudos) and the pages under it lead to the tab's first view that does; a tab that does not
 * show (the benefits without a benefit role) keeps its addresses: the server decides what may be done there.
 * Null: no such page.
 */
export function pageOf(path: string, search: string, state: ShellState): ReactNode | null {
  const params = new URLSearchParams(search)
  const adding = params.get(NEW_PARAM) === '1'
  const root = ROOTS[path.replace(/\/+$/, '')]
  if (root) {
    const area = AREAS.find((a) => a.key === root)!
    return <Redirect to={rootOf(area, state)} />
  }
  const place = placeOf(path)
  // A top-up's own page stays: Stripe returns a cash top-up there whether or not the Kudos wallet shows.
  const topUp = topUpIdOf(path) !== null || bankTopUpIdOf(path) !== null
  if (place?.view && !topUp && !shownViews(place.tab, state).includes(place.view)) {
    const to = tabRoot(place.tab, state)
    return <Redirect to={to === place.view.path ? rootOf(place.area, state) : to} />
  }
  if (place?.also && !topUp && !(place.also.when?.(state) ?? true)) return <Redirect to={tabRoot(place.tab, state)} />

  const preview = previewOf(path)
  if (preview) return <PreviewPage key={path} target={preview} />
  if (path === HOME_PATH) return <TodayPage />
  if (path === QUIZZES_PATH) return <QuizListPage key={search} adding={adding} />
  const quizId = quizIdOf(path)
  if (quizId) return <QuizEditorPage key={quizId} quizId={quizId} />
  if (path === PUBLICATIONS_PATH) return <PublicationListPage />
  if (path === MAP_PATH) return <SkillsPage />
  if (path === ACHIEVEMENTS_PATH) return <AchievementsPage />
  const analyticsId = analyticsIdOf(path)
  if (analyticsId) return <PublicationAnalyticsPage key={path} publicationId={analyticsId} />
  const publicationId = publicationIdOf(path)
  if (publicationId) return <PublicationPage key={publicationId} publicationId={publicationId} />
  const publicationTab = publicationTabOf(path)
  if (publicationTab) {
    // One page for the tabs: the head and the aside stay while the tab changes.
    return <PublicationPage key={publicationTab.id} publicationId={publicationTab.id} tab={publicationTab.tab} />
  }

  // Q119i (board S29b): the products are a page of their own.
  if (path === PRODUCTS_PATH) return <ProductsPage adding={adding} />
  const assetTab = tabOf(path)
  // One page for all the views: the search and the chosen asset stay when the view changes.
  if (assetTab) return <AssetsPage key={adding ? 'new' : 'library'} tab={assetTab} adding={adding} />

  // Q119e (S15–S19b): the Takers' area.
  if (path === PRIZES_PATH) {
    return <PrizesPage key={search} filter={prizesFilterOf(params.get('filter'))}
      handledBy={params.get(HANDLED_BY_PARAM) || undefined} />
  }
  if (path === PRIZES_DONE_PATH) return <PrizesDonePage key={search} handledBy={params.get(HANDLED_BY_PARAM) || undefined} />
  if (path === CONVERSATIONS_PATH) return <ConversationsPage />
  if (path === NOTICES_PATH) {
    return <NoticesPage key={search} adding={adding} noticeId={params.get('notice') ?? undefined} />
  }
  if (path === INVITATIONS_PATH) return <InvitationsPage publicationId={params.get('publication') ?? undefined} />
  if (path === CUSTOM_ITEMS_PATH) return <CustomItemsPage />
  if (path === INBOX_PATH) return <InboxPage />
  const conversationId = conversationOf(path)
  if (conversationId) return <ConversationsPage conversationId={conversationId} />

  // Q89a: sponsored benefits between sponsors (Q119g, boards S20–S23: the catalog, one's own, inquiries and purchases
  // are one page with filters, each filter its old address; a conversation's and a purchase's own pages under it).
  const benefitsFilter = path === BENEFITS_PATH ? 'catalog' : path === OFFERS_PATH ? 'offers'
    : path === BENEFIT_CONVERSATIONS_PATH ? 'conversations' : path === PURCHASES_PATH ? 'purchases' : null
  if (benefitsFilter) {
    return <CompanyLayout><BenefitsListPage key={path + search} filter={benefitsFilter} search={search} /></CompanyLayout>
  }
  const benefitConversation = idOf(path, BENEFIT_CONVERSATIONS_PATH)
  if (benefitConversation) {
    return <CompanyLayout><BenefitConversationPage key={path + search} conversationId={benefitConversation}
      side={sideOf(search)} /></CompanyLayout>
  }
  const purchaseId = idOf(path, PURCHASES_PATH)
  if (purchaseId) {
    return (
      <CompanyLayout>
        {purchaseId === NEW_PURCHASE
          ? <PurchasePage key={path + search} purchaseId={null} side="SPONSOR" offerId={params.get('offer')} />
          : <PurchasePage key={path + search} purchaseId={purchaseId} side={sideOf(search)} />}
      </CompanyLayout>
    )
  }

  if (path === MONEY_ACCOUNTS_PATH) return <AccountsPage />
  if (path === TRANSACTIONS_PATH) return <TransactionsPage key={search} />
  if (path === WALLET_PATH) return <WalletPage />
  const topUpId = topUpIdOf(path)
  if (topUpId) return <TopUpPage key={topUpId} topUpId={topUpId} />
  const bankTopUpId = bankTopUpIdOf(path)
  if (bankTopUpId) return <BankTopUpPage key={bankTopUpId} topUpId={bankTopUpId} />
  if (path === FEE_ACCOUNT_PATH) return <FeeAccountPage />
  if (path === AI_CREDIT_PATH) return <AiCreditPage />
  // S-3 (board S28): the bills are a section of the accounts page; the tab opens it there.
  if (path === BILLS_PATH) return <AccountsPage focusBills />

  // Q79: the sponsor hub and its sections (Q119g, boards S30–S37: the row of the Sponsor's own pages under one head);
  // the public page's statistics, a challenge answered and the company verification are pages under their tab.
  if (path === STATS_PATH) return <CompanyLayout><StatsPage /></CompanyLayout>
  // F-S4c: a challenge answered, and an answered one's result, under the challenges.
  const challenge = challengeRouteOf(path)
  if (challenge) {
    return (
      <CompanyLayout>
        {'attemptId' in challenge
          ? <ChallengeResultPage key={challenge.attemptId} attemptId={challenge.attemptId} />
          : <ChallengePlayPage key={challenge.publicationId} publicationId={challenge.publicationId} />}
      </CompanyLayout>
    )
  }
  // F-M3: the link mailed to the company's address lands under the company verification.
  if (path === VERIFICATION_CONFIRM_PATH) return <CompanyLayout><VerificationConfirmPage search={search} /></CompanyLayout>
  const section = profileSectionOf(path)
  if (section) {
    return (
      <CompanyLayout>
        {section === 'overview' ? <CompanyProfilePage />
          : section === 'basics' ? <BasicsRoute />
            : section === 'page' ? <SponsorPagePage />
              : section === 'staff' ? <StaffPage />
                : section === 'challenges' ? <ChallengesPage />
                  : section === 'verification' ? <VerificationPage />
                    : <MailServerPage />}
      </CompanyLayout>
    )
  }
  if (path === ACCOUNT_PATH) return <AccountPage />
  return null
}

const PRIZES_FILTERS: readonly PrizesFilter[] = ['waiting', 'cash', 'digital', 'disputes']

/** The queue's filter of `?filter=` (the first, "waiting on you", for none or an unknown one). */
function prizesFilterOf(value: string | null): PrizesFilter {
  return PRIZES_FILTERS.find((filter) => filter === value) ?? 'waiting'
}
