import type { ReactNode } from 'react'
import { AccountPage, ACCOUNT_PATH } from '../pages/AccountPage'
import { AccountsPage } from '../money/AccountsPage'
import { TodayPage } from '../today/TodayPage'
import { analyticsIdOf } from '../analytics/api'
import { PublicationAnalyticsPage } from '../analytics/PublicationAnalyticsPage'
import { AssetsPage, tabOf } from '../assets/AssetsPage'
import {
  BENEFIT_CONVERSATIONS_PATH,
  BENEFITS_PATH,
  idOf,
  NEW_PURCHASE,
  OFFERS_PATH,
  PURCHASES_PATH,
  sideOf,
} from '../benefits/api'
import {
  BenefitConversationPage,
  BenefitConversationsPage,
  CatalogPage,
  OffersPage,
  PurchasePage,
  PurchasesPage,
} from '../benefits/BenefitsPages'
import { QuizEditorPage } from '../content/QuizEditorPage'
import { QuizListPage } from '../content/QuizListPage'
import { quizIdOf, QUIZZES_PATH } from '../content/paths'
import { conversationOf } from '../conversations/api'
import { ConversationPage } from '../conversations/ConversationsPages'
import { InboxPage } from '../notices/InboxPage'
import { MessagesPage } from '../notices/MessagesPage'
import { SponsorPagePage } from '../page/SponsorPageEditor'
import { PreviewPage } from '../preview/PreviewPage'
import { CustomItemsPage } from '../criteria/CustomItemsPage'
import { previewOf } from '../preview/paths'
import { BasicsPage } from '../profile/BasicsPage'
import { CertificatesPage } from '../certificates/CertificatesPage'
import { challengeRouteOf } from '../challenges/api'
import { ChallengePlayPage } from '../challenges/ChallengePlayPage'
import { ChallengeResultPage } from '../challenges/ChallengeResultPage'
import { ChallengesPage } from '../challenges/ChallengesPage'
import { VerificationConfirmPage } from '../verification/VerificationConfirmPage'
import { VerificationPage } from '../verification/VerificationPage'
import { VERIFICATION_CONFIRM_PATH } from '../verification/api'
import { OverviewPage } from '../profile/OverviewPage'
import { profileSectionOf } from '../profile/paths'
import { ProfileLayout } from '../profile/ProfileLayout'
import { CashRewardsPage } from '../publishing/CashRewardsPage'
import { DigitalPrizesPage } from '../publishing/DigitalPrizesPage'
import { MailServerPage } from '../publishing/MailServerPage'
import { PublicationListPage } from '../publishing/PublicationListPage'
import { PublicationPage } from '../publishing/PublicationPage'
import { publicationIdOf, publicationTabOf, PUBLICATIONS_PATH } from '../publishing/paths'
import { RedeemPage } from '../publishing/RedeemPage'
import { StaffPage } from '../publishing/StaffPage'
import { StatsPage } from '../stats/StatsPage'
import { TransactionsPage } from '../money/TransactionsPage'
import { SkillsPage } from '../tree/SkillsPage'
import { AchievementsPage } from '../achievements/AchievementsPage'
import { Redirect } from '../qb/router'
import { BankTopUpPage } from '../wallet/BankTopUpPage'
import { bankTopUpIdOf, topUpIdOf } from '../wallet/api'
import { TopUpPage } from '../wallet/TopUpPage'
import { AiCreditPage } from '../aicredit/AiCreditPage'
import { BillsPage, FeeAccountPage, WalletPage } from '../wallet/WalletPage'
import { placeOf, rootOf, shownViews, tabRoot, AREAS, type ShellState } from './areas'
import {
  AI_CREDIT_PATH,
  BILLS_PATH,
  CASH_REWARDS_PATH,
  CONVERSATIONS_PATH,
  CUSTOM_ITEMS_PATH,
  DIGITAL_PRIZES_PATH,
  FEE_ACCOUNT_PATH,
  MONEY_ACCOUNTS_PATH,
  HOME_PATH,
  INBOX_PATH,
  ACHIEVEMENTS_PATH,
  MAP_PATH,
  NEW_PARAM,
  NOTICES_PATH,
  REDEEM_PATH,
  STATS_PATH,
  TRANSACTIONS_PATH,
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

  const assetTab = tabOf(path)
  // One page for all the tabs: what is chosen on it ("only the unused") stays when the tab changes.
  if (assetTab) return <AssetsPage key={adding ? 'new' : 'library'} tab={assetTab} adding={adding} />

  if (path === REDEEM_PATH) return <RedeemPage />
  if (path === CASH_REWARDS_PATH) return <CashRewardsPage />
  if (path === DIGITAL_PRIZES_PATH) return <DigitalPrizesPage />

  if (path === CONVERSATIONS_PATH) return <MessagesPage key="conversations" tab="conversations" />
  if (path === NOTICES_PATH) return <MessagesPage key={`notices${search}`} tab="notices" adding={adding} />
  if (path === CUSTOM_ITEMS_PATH) return <CustomItemsPage />
  if (path === INBOX_PATH) return <InboxPage />
  const conversationId = conversationOf(path)
  if (conversationId) return <ConversationPage key={path} conversationId={conversationId} />

  // Q89a: sponsored benefits between sponsors (the catalog, one's own, inquiries and purchases, by side).
  if (path === BENEFITS_PATH) return <CatalogPage />
  if (path === OFFERS_PATH) return <OffersPage />
  if (path === BENEFIT_CONVERSATIONS_PATH) return <BenefitConversationsPage key={search} side={sideOf(search)} />
  const benefitConversation = idOf(path, BENEFIT_CONVERSATIONS_PATH)
  if (benefitConversation) {
    return <BenefitConversationPage key={path + search} conversationId={benefitConversation} side={sideOf(search)} />
  }
  if (path === PURCHASES_PATH) return <PurchasesPage key={search} side={sideOf(search)} />
  const purchaseId = idOf(path, PURCHASES_PATH)
  if (purchaseId) {
    return purchaseId === NEW_PURCHASE
      ? <PurchasePage key={path + search} purchaseId={null} side="SPONSOR" offerId={params.get('offer')} />
      : <PurchasePage key={path + search} purchaseId={purchaseId} side={sideOf(search)} />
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
  if (path === BILLS_PATH) return <BillsPage />

  // Q79: the sponsor hub and its sections (Q119a: under the Sponsor's name); the public page's statistics a view of it.
  if (path === STATS_PATH) {
    return <ProfileLayout section="page"><StatsPage /></ProfileLayout>
  }
  // F-S4c: a challenge answered, and an answered one's result, under the hub's challenges.
  const challenge = challengeRouteOf(path)
  if (challenge) {
    return 'attemptId' in challenge
      ? <ProfileLayout section="challenges"><ChallengeResultPage key={challenge.attemptId}
        attemptId={challenge.attemptId} /></ProfileLayout>
      : <ProfileLayout section="challenges"><ChallengePlayPage key={challenge.publicationId}
        publicationId={challenge.publicationId} /></ProfileLayout>
  }
  // F-M3: the link mailed to the company's address lands under the hub's company verification.
  if (path === VERIFICATION_CONFIRM_PATH) {
    return <ProfileLayout section="verification"><VerificationConfirmPage search={search} /></ProfileLayout>
  }
  const section = profileSectionOf(path)
  if (section) {
    return (
      <ProfileLayout section={section}>
        {section === 'overview' ? <OverviewPage />
          : section === 'basics' ? <BasicsPage />
            : section === 'page' ? <SponsorPagePage />
              : section === 'staff' ? <StaffPage />
                : section === 'challenges' ? <ChallengesPage />
                  : section === 'certificates' ? <CertificatesPage />
                    : section === 'verification' ? <VerificationPage />
                      : <MailServerPage />}
      </ProfileLayout>
    )
  }
  if (path === ACCOUNT_PATH) return <AccountPage />
  return null
}
