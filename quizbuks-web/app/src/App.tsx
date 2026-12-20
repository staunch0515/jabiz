import { AuthProvider, useAuth, type SignInStep } from '@jabiz/client'
import {
  AppearanceProvider,
  Button,
  EntryLayoutProvider,
  EnvironmentBadge,
  MAIL_LINK_PAGES,
  MailLinkPage,
  OfflineBanner,
  OidcCallback,
  PageState,
  PasswordResetRequest,
  SignInForm,
  SignUpForm,
  StepUpProvider,
  ThemeToggle,
  Toaster,
  VerifyEmailBanner,
  cn,
  mailboxOrMailApp,
  type SignInFormStep,
  useEntryNotices,
} from '@jabiz/ui'
import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import { ArrowLeft, FileText, Store } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from './messages'
import { takerHandleOf, TakerPage, verifyKeyOf, VerifyPage } from './certificates/PublicCertificates'
import { ACCOUNT_SECURITY_PATH, AccountPage, isAccountPath, rememberLinked } from './pages/AccountPage'
import './pages/account/authTexts'
import { UnsubscribePage } from './pages/account/UnsubscribePage'
import { VideoStage } from './video/stage'
import { AppLoading } from './frame/Placeholder'
import { UpdatePill } from './frame/TopPill'
import { FeedControlsProvider, FeedFiltersButton, FeedPage } from './pages/FeedPage'
import { SearchPage } from './pages/SearchPage'
import { HistoryPage } from './pages/HistoryPage'
import { PlayPage } from './pages/PlayPage'
import { PublicationPage } from './pages/PublicationPage'
import { PROFILE_QUERY } from './pages/ProfileForm'
import { ResultPage } from './pages/ResultPage'
import { ReviewPage } from './pages/ReviewPage'
import { RedeemPage } from './pages/RedeemPage'
import { WelcomePage } from './pages/WelcomePage'
import { AboutPage } from './pages/AboutPage'
import { OssLicensePage, OssLicensesPage } from './pages/OssLicensesPage'
import { OSS_LICENSES_PATH, ossLicenseOf } from './pages/ossPaths'
import { BrandMark, Wordmark } from './qb/BrandMark'
import { HomeHead, SubHead, usePageHasOwnHead } from './frame/Header'
import { inboxItemOf, INBOX_PATH } from './inbox/api'
import { MY_SPONSOR_PATH, MY_SPONSOR_QUERY, readFigures, useMySponsor } from './mysponsor/api'
import { MySponsorPage } from './mysponsor/MySponsorPage'
import { afterSignUp, SignUpWelcome } from './pages/SignUpWelcome'
import { ReferralPage, ReferralsPage } from './referral/ReferralsPage'
import { ConversationPage, ConversationsPage } from './conversation/ConversationPages'
import { conversationOf, CONVERSATIONS_PATH } from './conversation/api'
import { REFERRALS_PATH } from './referral/api'
import { InboxItemPage } from './inbox/InboxItemPage'
import { InboxPage } from './inbox/InboxPage'
import { forgetAttempts } from './play/storage'
import { itemPage } from './routes'
import { AppFrame } from './frame/AppFrame'
import { InAppBrowser } from './links/InAppBrowser'
import { ACCOUNT_PATH } from './pages/accountPaths'
import { INBOX_REWARDS_PATH, legacyTarget, MY_PASSES_PATH, passShowOf, PRIZES_PATH, SEARCH_PATH, FINISHED_PATH, UNFINISHED_PATH, reviewOf } from './frame/areas'
import { PrizesPage } from './pages/PrizesPage'
import { MyPassesPage } from './pass/MyPassesPage'
import { pendingRedeem, redeemPath, rememberRedeem } from './redeemReturn'
import { signInOrder, useUnifiedSignIn } from './signin'
import { SignInAbove } from './signin/FromCard'
import { useSignInVideo } from './signin/SignInVideo'
import { PasskeySubLine } from './signin/wide'
import { InAppBrowserNotice, useInAppNotice } from './install'
import { readMyProfile } from './qb/api'
import { ConsentGate, LegalLink, newQbQueryClient } from './qb/ConsentGate'
import { HELP_THREAD_PARAM } from './qb/help'
import { FaqAnswerPage, HelpAskPage, TakerHelpPage } from './help/TakerHelpPage'
import { xspecVariables } from './frame/xspec'
import { isFirstLevel } from './frame/AreaHeader'
import { TitleLead } from './frame/PageLead'
import { faqOf, HELP_ASK_PATH, helpThreadPath, notePage } from './help/pages'
import { LEGAL } from './qb/ids'
import { legalKindOf } from './qb/legal'
import { EntryLegalLinks } from './qb/LegalLinks'
import { FooterRows, SIGN_IN_PILL } from './frame/FooterRows'
import { LegalPage } from './qb/LegalPage'
import { QB } from './qb/messages'
import { canGoBack, currentPath, Link, navigate, navigation, Redirect, useLocation } from './qb/router'
import { resultPublication } from './pages/resultPublication'
import { useSoundSetting } from './qb/SoundSettings'
import { useSessionLock } from './qb/session'
import { BANK_EDIT_PATH, BANK_PATH, isWalletPath, PAYOUT_PATH, TRANSFER_PATH, WALLET_PATH } from './wallet/api'
import { kudosMethodOf } from './wallet/kudos'
import { KudosMethodPage } from './wallet/KudosMethodPage'
import { BankEditPage } from './wallet/BankEditPage'
import { BankPage } from './wallet/BankPage'
import { rememberShareNext } from './share/share'
import { SharePage } from './share/SharePage'
import { SponsorPage, sponsorPageOf } from './share/SponsorPage'
import { HANDLED_PATH, STAFF_PATH } from './staff/api'
import { SCAN_PATH, ScanPage } from './scan/ScanPage'
import { StaffDeskPage } from './staff/StaffDeskPage'
import { PassPage } from './pass/PassPage'
import { PassShowPage } from './pass/PassShowPage'
import { StaffHandledPage } from './staff/StaffHandledPage'
import { PayoutPage } from './wallet/PayoutPage'
import { PayoutsGate } from './wallet/PayoutsGate'
import { TransferPage } from './wallet/TransferPage'
import { WalletPage } from './wallet/WalletPage'
import { MaintenanceRedirect } from './maintenance'
import { BecomeSponsorPage } from './become/BecomeSponsorPage'
import { BECOME_SCHOLAR_PATH, BECOME_SPONSOR_PATH } from './become/paths'
import { BecomeSponsorSignedOut, pushLinkOf, pushLinkTarget } from './become/SignedOut'
import { becomeSponsorHref, pushCodeOf, trialKeyOf } from './become/api'
import { ScholarIntro } from './become/ScholarIntro'
import { MapsPage } from './maps/MapsPage'
import { questionsOf } from './qb/customItems'
import { QuestionsPage } from './questions/QuestionsPage'
import { upOf } from './frame/up'
import './frame/messages'
import { SETTINGS_PATH } from './pages/accountPaths'
import { SettingsPage } from './frame/SettingsPage'
import { mapOf, MAPS_PATH } from './maps/paths'
import { NoPasswordHint, usePasswordRefusal } from './qb/passwordRefusal'

/** Where a signed-in taker starts. */
const HOME = '/'
const WELCOME = '/welcome'
const HISTORY = '/history'
const HELP = '/help'
const ABOUT = '/about'

/**
 * The second step of a sign-in through an identity provider, with the page to go to afterwards (gap 2), handed from
 * the callback to the sign-in page in memory; the sign-in page also resumes it from this tab's storage after a reload
 * (platform 17zk, `resumeStep`).
 */
let pendingStep: { step: SignInStep; to: string } | undefined

/** Every page of a mailed link the platform has (`MAIL_LINK_PAGES`, gap 3), each at `/auth/<page>`. */
const MAIL_PAGES = new Set(MAIL_LINK_PAGES.map((page) => `/auth/${page}`))

/**
 * The unsubscribe page of the app's notification mail (platform decision D52 item 3):
 * `jabiz.mail.unsubscribe-paths.app` is `mail/unsubscribe`, under the entry's app-path, so the links of the
 * mails declared for this entry lead here and takers never need the administration. Open without signing in:
 * the link's token is the credential.
 */
const UNSUBSCRIBE_PATH = '/mail/unsubscribe'

/** Back to the sign-in page, once signed out. */
function toSignIn() {
  navigate('/login', { replace: true })
}

/** The pages the header offers a way back from (Q64): a quiz's start page and a result. */
function backable(path: string): boolean {
  const item = itemPage(path)
  return item?.page === 'p' || item?.page === 'result' || sponsorPageOf(path) !== null
}

/** Back to the page before, within the app; home when the page was opened first (a shared link, a mail). */
function goBack() {
  if (canGoBack()) window.history.back()
  else navigate(backFallback(currentPath()))
}

/** Where back goes from a page opened first (Q65): a result to its quiz's page, a quiz's page home. */
function backFallback(path: string): string {
  const item = itemPage(path)
  if (item?.page === 'result') {
    const publicationId = resultPublication.get(item.id)
    if (publicationId) return `/p/${encodeURIComponent(publicationId)}`
  }
  return HOME
}

/**
 * The header's way to the sponsor's own page (Q68): only for a taker who is a sponsor too. A dot says that a
 * publication is short of funds; the figures come from the page's own (shared, five minutes) query.
 */
function SponsorEntry({ current }: { current: boolean }) {
  const { t } = useTranslation(APP)
  const sponsor = useMySponsor().data
  const approved = sponsor?.reviewStatus === 'APPROVED'
  const figures = useQuery({ queryKey: [...MY_SPONSOR_QUERY, 'attention'], enabled: approved, staleTime: 5 * 60_000,
    queryFn: () => readFigures(new Date().toISOString()) })
  if (!sponsor) return null
  const attention = (figures.data?.fundsShort ?? 0) > 0
  return (
    <Button asChild variant="ghost" size="icon-sm" className="relative">
      <Link to={MY_SPONSOR_PATH} current={current} data-testid="header-my-sponsor"
        aria-label={attention ? `${t('mySponsor.nav')}: ${t('mySponsor.attention')}` : t('mySponsor.nav')}>
        <Store aria-hidden />
        {attention && <span aria-hidden data-testid="header-my-sponsor-dot"
          className="bg-destructive absolute top-1 right-1 size-2 rounded-full" />}
      </Link>
    </Button>
  )
}

/**
 * The frame's head (Q62; Q113 §9.1, P4) for the pages that draw none of their own: the home's (the avatar, the mark in
 * the middle, the filters, a Sponsor's own page and the search at the right), a quiz's start page and a result (the
 * way back and the page's name), the welcome step (the mark alone, board ㉟b), and the other pages
 * (the way back). A page with an `AreaHeader` draws its own, and this one stands back. The menu that was at its right
 * end is gone (F-F4): scanning is in the bottom menu, the referrals, the appearance and signing out are in "Me".
 */
function Header({ search = false, welcome = false }: { search?: boolean; welcome?: boolean }) {
  const { t: tApp } = useTranslation(APP)
  const { path } = useLocation()
  const own = usePageHasOwnHead()
  if (own) return null
  if (path === HOME || welcome) {
    return (
      <HomeHead claim={false} avatar={search} markOnWide={!search} actions={<>
        {/* Q64: on the home, its filters (the way a reward is paid and the others) beside the search. */}
        {search && <FeedFiltersButton />}
        {/* Q68: a sponsor's own account, for a sponsor only; a dot when something needs them. */}
        {search && <SponsorEntry current={false} />}
        {/* Board ㉟b (T3): the welcome step has no 退出登录; signing up is finished there, not left. */}
      </>} />
    )
  }
  // T4 (boards ㉑): a Sponsor's site starts with its own first row (the picture, the name, ···), loading or not; no
  // bar and no way back but the gesture (the requester, 2026-12-01).
  if (sponsorPageOf(path)) return null
  // Q64: a page opened from another (a quiz's start page, a result) goes back in the history; a page under "Me" up to
  // the page above it (`upOf`): one back button, always in this place.
  const up = upOf(path)
  const back = backable(path) || !up
    ? { onClick: goBack, label: tApp('nav.back') }
    : { to: up.path, label: tApp('nav.backTo', { name: tApp(up.name) }) }
  // Neither the start page (`p`, board ②, Q121b) nor the result (boards ③ ③b, Q121c) takes a title from the frame:
  // each draws its own first row.
  // The answering page draws its own first row (board ⑧, Q120b; PlayPage claims the head) and asks before leaving.
  return (
    <SubHead claim={false} back={back} id="frame-head-title" />
  )
}

/**
 * The pages of a signed-in taker. A verified taker without a complete profile (no country yet) completes it first
 * (`/welcome`, registration's second step); the account page stays open meanwhile. A taker whose address is not
 * verified yet browses (the app's entry lets them sign in, D-Q2-1) with the banner offering the mail again: the
 * profile cannot be saved before verifying, so they are not held at the welcome page, which stays reachable.
 */
function SignedIn({ path }: { path: string }) {
  const { t } = useTranslation(QB)
  // The app's entry never locks for idleness (idle-timeout 0); the hook follows whatever the server says.
  useSessionLock()
  // Q57: the sound effects follow the taker's switch.
  useSoundSetting()
  const { userId, emailVerified, displayName } = useAuth()
  const profile = useQuery({ queryKey: PROFILE_QUERY, queryFn: readMyProfile })
  // The pages start from who is signed in (the sign-up name prefills the profile): wait until the server said so.
  if (profile.isPending || !userId) return <AppLoading />
  if (profile.isError) {
    return <PageState kind="error" description={t('failed')}
      action={<Button variant="outline" onClick={() => void profile.refetch()}>{t('retry')}</Button>} />
  }
  const complete = profile.data?.countryCode ? profile.data : null
  // The help, About and the texts are readable before the profile and before accepting a new version, as signed out.
  // Q114 C14: a Sponsor's page too, signed in, is a page of the frame, readable as before the profile and the consent.
  const publicPage = isPublic(path) || sponsorPageOf(path) !== null
  if (!complete && emailVerified && path !== WELCOME && !isAccountPath(path) && path !== SETTINGS_PATH && !publicPage) {
    // From a share link (Q15): the short welcome step, then back to the publication.
    if (itemPage(path)?.page === 'p') rememberShareNext(path)
    // Q124: and becoming a Sponsor, with the operator's code of the address.
    if (path === BECOME_SPONSOR_PATH) rememberShareNext(becomeSponsorHref(pushCodeOf(window.location.search).code,
      trialKeyOf(window.location.search)))
    return <Redirect to={WELCOME} />
  }
  if (complete && path === WELCOME) return <Redirect to={HOME} />
  // A redeem code scanned before signing in, whose page the sign-in did not return to: back to it (the page forgets it).
  const scanned = complete && !publicPage ? pendingRedeem() : null
  if (scanned && itemPage(path)?.page !== 'redeem') return <Redirect to={redeemPath(scanned)} />

  const country = complete?.countryCode ?? null
  const item = itemPage(path)
  let page: ReactNode
  const legalKind = legalKindOf(path)
  if (path === WELCOME) page = <WelcomePage profile={profile.data} />
  // Q113 (2026-11-29): the help, About and the texts in the three columns, under the head of a page under the settings.
  // Q122b ㊲: the help, its questions and "Ask the AI" start with their own first row (no bar with a way back).
  else if (path === HELP) page = <TakerHelpPage />
  else if (path === HELP_ASK_PATH) page = <HelpAskPage />
  else if (faqOf(path)) page = <FaqAnswerPage key={path} faqId={faqOf(path)!} />
  else if (path === ABOUT) page = <AboutPage />
  else if (path === OSS_LICENSES_PATH) page = <OssLicensesPage />
  else if (ossLicenseOf(path)) page = <OssLicensePage key={path} id={ossLicenseOf(path)!} />
  // Q122c (㊺): the first row in the page (no bar), the version line under the title.
  else if (legalKind) page = <LegalPage key={legalKind} kind={legalKind} boxRadius="rounded-[12px]"
    lead={({ title, note }) => <TitleLead icon={FileText} id="legal-title" title={title} note={note} />} />
  else if (sponsorPageOf(path)) page = <SponsorPage key={sponsorPageOf(path)} handle={sponsorPageOf(path)!} signedIn country={country} />
  else if (path === HOME) page = <FeedPage name={complete?.displayName || displayName || ''} country={country} />
  else if (path === SEARCH_PATH) page = <SearchPage name={complete?.displayName || displayName || ''} country={country} />
  else if (path === HISTORY) page = <HistoryPage tab="answered" />
  else if (path === FINISHED_PATH) page = <HistoryPage tab="finished" />
  else if (path === UNFINISHED_PATH) page = <HistoryPage tab="unfinished" />
  else if (path === PRIZES_PATH) page = <PrizesPage />
  else if (path === MY_PASSES_PATH) page = <MyPassesPage />
  // Q121e ㊶: a prize's pass, a page of its own.
  else if (passShowOf(path)) page = <PassShowPage key={path} redemptionId={passShowOf(path)!} />
  // E-2: while neither transfers nor bank withdrawals are on, these say "not open yet" and offer nothing.
  else if (path === PAYOUT_PATH) page = <PayoutsGate title="payout.title"><PayoutPage /></PayoutsGate>
  else if (path === BANK_PATH) page = <PayoutsGate title="bank.title"><BankPage /></PayoutsGate>
  else if (path === BANK_EDIT_PATH) page = <PayoutsGate title="bank.title"><BankEditPage /></PayoutsGate>
  else if (path === TRANSFER_PATH) page = <PayoutsGate title="transfer.title"><TransferPage /></PayoutsGate>
  else if (kudosMethodOf(path)) page = <KudosMethodPage key={path} method={kudosMethodOf(path)!} />
  else if (path === WALLET_PATH) page = <WalletPage />
  // No other page under the wallet: an address that is none of them goes to the wallet itself.
  else if (isWalletPath(path)) page = <Redirect to={WALLET_PATH} />
  else if (path === SETTINGS_PATH) page = <SettingsPage />
  else if (isAccountPath(path)) page = <AccountPage path={path} />
  else if (path === INBOX_PATH) page = <InboxPage tab="inbox" />
  else if (path === INBOX_REWARDS_PATH) page = <InboxPage tab="rewards" />
  else if (path === STAFF_PATH) page = <StaffDeskPage />
  else if (path === HANDLED_PATH) page = <StaffHandledPage />
  else if (path === MY_SPONSOR_PATH) page = <MySponsorPage />
  else if (path === BECOME_SPONSOR_PATH) page = <BecomeSponsorPage country={country} />
  else if (path === BECOME_SCHOLAR_PATH) page = <ScholarIntro country={country} />
  else if (path === MAPS_PATH) page = <MapsPage country={country} />
  else if (mapOf(path)) page = <MapsPage treeId={mapOf(path)!} country={country} />
  // Q119d ㉑+: a Sponsor's own questions.
  else if (questionsOf(path)) page = <QuestionsPage key={path} sponsor={questionsOf(path)!} country={country} />
  else if (path === REFERRALS_PATH) page = <ReferralsPage />
  else if (path === CONVERSATIONS_PATH) page = <ConversationsPage />
  else if (conversationOf(path)) page = <ConversationPage key={path} conversationId={conversationOf(path)!} />
  else if (path === SCAN_PATH) page = <ScanPage />
  else if (inboxItemOf(path)) {
    const message = inboxItemOf(path)!
    page = <InboxItemPage key={`${message.kind}:${message.id}`} kind={message.kind} id={message.id} />
  }
  else if (item?.page === 'p') page = <PublicationPage key={item.id} publicationId={item.id} country={country} />
  else if (item?.page === 'play') page = <PlayPage key={item.id} attemptId={item.id} />
  else if (item?.page === 'result') page = <ResultPage key={item.id} attemptId={item.id} country={country} />
  // Q120c ③c: a finished attempt's answers explained.
  else if (reviewOf(path)) page = <ReviewPage key={path} attemptId={reviewOf(path)!} />
  else if (item?.page === 'referral') page = <ReferralPage key={item.id} referralId={item.id} />
  else if (item?.page === 'redeem') page = <RedeemPage key={item.id} scannedKey={item.id} />
  else if (item?.page === 'pass') page = <PassPage key={item.id} passKey={item.id} />
  else page = <PageState kind="notFound" titleAs="h1" description={t('notFound')} />
  // The navigation is the app's; the welcome step stands alone, and answering keeps the screen to the question.
  // T2 (㊹ ㉕): becoming a scholar or a Sponsor stands alone too, as the boards draw them (no bottom menu), with the
  // page filling the screen so that their buttons sit at its foot.
  const becoming = path === BECOME_SCHOLAR_PATH || path === BECOME_SPONSOR_PATH
  const payoutForm = path === TRANSFER_PATH || path === BANK_EDIT_PATH
  const nav = path !== WELCOME && path !== SCAN_PATH && item?.page !== 'play' && !becoming
  const pages = (
    // ③ ③b ③c (board check 2026-12-08): the result's and the review's foot is the bottom; no menu under it.
    <AppFrame nav={nav} bottomMenu={item?.page !== 'result' && !reviewOf(path)}>
      <Header search={nav} welcome={path === WELCOME} />
      {/* Q65: the one video player, laid over the place that shows it. The home and a start page begin right under
          the header (Q66). */}
      <VideoStage />
      {/* Under the bottom menu of a phone the page keeps clear of it (F-F4); a wide screen has none. */}
      {/* Q114 D4: answering is as wide as the home's column (600 px), not the welcome step's narrow one. */}
      <main className={cn('flex w-full flex-col gap-4 px-4 py-4', !nav && 'mx-auto',
        !nav && (item?.page === 'play' ? 'max-w-(--x-column)' : 'max-w-md'),
        nav && 'pb-[calc(var(--bottom-bar-offset)+env(safe-area-inset-bottom)+1rem)] md:pb-4',
        // Q114 M3: where the floating scan button is, the last row scrolls up clear of it too (its share, its picture).
        nav && isFirstLevel(path) && 'pb-[calc(var(--bottom-bar-offset)+env(safe-area-inset-bottom)+var(--x-fab-room)+1rem)]',
        (path === HOME || item?.page === 'p') && 'pt-0', item?.page === 'play' && 'py-0',
        // Board ③b: a short result keeps its two buttons at the bottom of the screen, right on the menu (Q121c2): the
        // page fills the screen and leaves room for the menu only, not the 1rem under the last row (the buttons' own bar
        // has its padding).
        item?.page === 'result' && 'flex-1 pb-[calc(var(--bottom-bar-offset)+env(safe-area-inset-bottom))]',
        becoming && 'flex-1 pb-0',
        // Board ㉟b (signed in): the checkbox and 开始 in a bar at the bottom of the screen, with its top line.
        path === WELCOME && 'flex-1 pb-0',
        // T5 (②b ㊹b ㉕b): a start page fills the screen; its start sits in a bar at the foot, with the bar's own padding.
        item?.page === 'p' && 'flex-1 pb-0 md:pb-0',
        // P1 (⑰ ⑰c): the payout and the bank account fill the screen; their button bar sits right on the menu, as ③b.
        payoutForm && 'flex-1 pb-[calc(var(--bottom-bar-offset)+env(safe-area-inset-bottom))] md:pb-0',
        // ⑲c: a certificate fills the screen; its 证书号 line sits at the foot.
        path.startsWith(`${ACCOUNT_PATH}/certificates/`) && 'flex-1')}>
        <OfflineBanner />
        {/* 2026-11-28: a new version is a pill under the header (x.com's "Show new posts"), not a band. */}
        <UpdatePill />
        <VerifyEmailBanner />
        {page}
      </main>
    </AppFrame>
  )
  // Whoever completed the profile before the texts in effect accepts them first (D-Q7-5); registration's second
  // step accepts them with the profile.
  return <ConsentGate kinds={LEGAL.appKinds} enabled={!!complete && !publicPage} onSignOut={() => {
    forgetAttempts()
    toSignIn()
  }}><FeedControlsProvider>{pages}</FeedControlsProvider></ConsentGate>
}

/** A round see-through button floating over a Sponsor's cover (from the theme's tokens, readable on any cover). */
/**
 * The help centre, the legal texts and the About page (Q7b): readable without signing in, in a frame of their own
 * with the way back (to the app, or to signing in). A Sponsor's page (`sponsorSite`) has the whole top to itself (the
 * requester, 2026-11-21): no app bar and no appearance switch; signing in is a round button at the end of the page's
 * first row (T4: where the signed-in taker's ··· is; floating over the top left it covered the Sponsor's picture).
 */
function PublicPage({ path, signedIn, sponsorSite = false, children }: { path: string; signedIn: boolean;
  sponsorSite?: boolean; children?: ReactNode }) {
  const { t } = useTranslation(QB)
  const { t: tApp } = useTranslation(APP)
  const kind = legalKindOf(path)
  const faqId = faqOf(path)
  const page = children ? children : path === HELP ? <TakerHelpPage />
    : faqId ? <FaqAnswerPage key={faqId} faqId={faqId} />
    : path === ABOUT ? <AboutPage />
    : path === OSS_LICENSES_PATH ? <OssLicensesPage />
    : ossLicenseOf(path) ? <OssLicensePage key={path} id={ossLicenseOf(path)!} />
    : kind ? <LegalPage key={kind} kind={kind} boxRadius="rounded-[12px]" />
    : null
  const back = signedIn ? HOME : itemPage(path) || sponsorPageOf(path) ? `/login?next=${encodeURIComponent(path)}`
    : '/login'
  const backLabel = signedIn ? tApp('public.back') : tApp('public.signIn')
  // The frame's lengths (`--x-side`, `--x-lead-top`, `--x-empty-top` …) as the app's frame gives them: the pages' first
  // row and empty states are laid out by them, signed out as signed in (without them the title of ㊲ stood at the edge).
  return (
    <div style={xspecVariables()} data-slot="public-frame" className="flex min-h-full flex-col">
      {/* A test system's mark (platform 17zz27) is a corner badge, outside the header: no room of the page. */}
      <EnvironmentBadge />
      {!sponsorSite && (
        <header className="bg-background sticky top-0 z-10 border-b" data-testid="public-header">
          <div className={cn('mx-auto flex max-w-md items-center gap-2',
            signedIn ? 'h-[53px] px-2' : 'px-4 py-2')}>
            {/* Signed in, these pages are rows of the settings (Q113d-2): the same back button as the app's pages
                there (`upOf`), in the same place, in x.com's band of a page under another (53 px, a round 36 px
                back, no brand: X4, 2026-11-28). Signed out, the brand and the way to signing in. */}
            {signedIn && (
              <Button asChild variant="ghost" size="icon" className="size-9 rounded-full">
                <Link to={SETTINGS_PATH} aria-label={tApp('nav.backTo', { name: tApp('me.settings') })}
                  data-testid="public-back">
                  <ArrowLeft aria-hidden />
                </Link>
              </Button>
            )}
            {signedIn ? <span className="mr-auto" /> : <Wordmark name={t('brand')} compact className="text-primary mr-auto" />}
            <ThemeToggle />
            {/* ②c (v265): a small outlined pill, not underlined text. */}
            {!signedIn && (
              <Button asChild variant="outline" className={SIGN_IN_PILL}>
                <Link to={back} data-testid="public-back">{backLabel}</Link>
              </Button>
            )}
          </div>
        </header>
      )}
      {/* A bar fixed at the foot (⑮b's "我也来挑战") leaves the page's last rows above it. */}
      <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-4 has-[[data-slot=join-bar]]:pb-28">
        <OfflineBanner />
        {page}
        {/* Signed in, no page ends with them (Q122e): they are rows of Settings and About. Signed out, the help and the
            texts are rows of their own (②c ⑮b2 ㉑h, v265), no line of text links. */}
        {!signedIn && hasLegalLinks(path) && <FooterRows />}
      </main>
    </div>
  )
}

/**
 * Whether a public page read signed out ends with the row of text links to the help and the texts: the help and About
 * and the pages under them have none (boards ㊲ ㊳ ㊳b ㊳c, Q122b2: About has the texts as rows of its own, and loose
 * text links are not wanted); the texts themselves and a Sponsor's pages keep it. Signed in, no page has it (Q122e).
 */
function hasLegalLinks(path: string): boolean {
  return !(path === HELP || faqOf(path) !== null || path === ABOUT || path === OSS_LICENSES_PATH
    || ossLicenseOf(path) !== null)
}

/** Whether a path is one of the pages anybody may read. */
function isPublic(path: string): boolean {
  return path === HELP || path === ABOUT || path === OSS_LICENSES_PATH || ossLicenseOf(path) !== null
    || faqOf(path) !== null || legalKindOf(path) !== null
}

/**
 * The pages before a session in the platform's entry pages' template (phase 17zk; P4, docs/design/12-frontend.md
 * section 14), in its open look (17zz30, Q113 §9.4 as measured on x.com): no card; the brand's mark and name above the
 * column on a phone, the name large with the mark large beside the column on a wide screen; the notices over the page
 * (the way out of another app's browser first, then offline and a new version; the test system's banner is the
 * template's own), the help and the texts in the footer, and the way to the Sponsor app.
 */
function EntryPages({ children }: { children: ReactNode }) {
  const { t } = useTranslation(QB)
  const { t: tApp } = useTranslation(APP)
  const inApp = useInAppNotice()
  const notices = [
    // Q50: from the first visit, inside WeChat, QQ, LINE and the like; never in a store app. Closed, it gives the
    // expanded place on a phone to the next notice (the click that closes it is noticed here).
    { key: 'in-app', summary: tApp('entry.inAppSummary'), active: inApp.open,
      content: inApp.open ? <div onClickCapture={() => window.setTimeout(inApp.recheck)}><InAppBrowserNotice /></div>
        : null },
    ...useEntryNotices(),
  ]
  return (
    <EntryLayoutProvider
      look="open"
      // Board ㉞ (platform 17zz58): on a phone the column 24 px from the sides and the brand row at the left.
      compactPhone
      // Q122b (boards ㉞ ㉞c ㉞e): the fields' names above them, as on every entry page.
      fieldLabels="above"
      // 需求方 2026-12-19: a field's error comes into a line kept for it, so nothing under the field moves (17zz63).
      fieldMessages="reserved"
      mark={<BrandMark className="size-full" />}
      brand={t('brand')}
      notices={notices}
      links={<EntryLegalLinks kinds={LEGAL.appKinds} />}
    >
      {children}
    </EntryLayoutProvider>
  )
}

/** The app's pages by path: the sign-in pages for everyone, the rest for a signed-in taker only. */
function Routes() {
  const { t } = useTranslation(QB)
  const { t: tApp } = useTranslation(APP)
  const { ready, signedIn } = useAuth()
  const { path, search } = useLocation()
  // F-C10c: the AI help is told the page the Taker came from (a name of its list, never the path).
  useEffect(() => notePage(path, search), [path, search])
  // The name alone: the open look draws the mark itself, beside it on a phone and large on a wide screen.
  const brand = t('brand')
  // Q113f-2: one "continue" for signing in and signing up where the entry has it (QB_APP_UNIFIED_SIGN_IN).
  const unified = useUnifiedSignIn()
  const terms = <span data-testid="signup-terms">
    {tApp('public.signUpTerms')}{' '}
    <LegalLink kind="TERMS_APP" />{' · '}<LegalLink kind="PRIVACY" />
  </span>
  // Every entry page in the template, with the notices that were over the card before (offline, a new version, the
  // way out of another app's browser).
  const frame = (content: ReactNode) => <EntryPages>{content}</EntryPages>

  // The blocks of mailed links and of the identity provider's return read the address themselves, once: the token
  // and the code are removed from it right away.
  if (path === UNSUBSCRIBE_PATH) return frame(<UnsubscribePage search={search} />)
  // F-F4: an address that changed leads to its page now (the one list, `LEGACY_APP_PATHS`): the stores' address of a
  // deletion without the app (Q71), the account's old section of the details (Q56).
  const legacy = legacyTarget(path, search)
  if (legacy) return <Redirect to={legacy} />
  if (MAIL_PAGES.has(path)) {
    // A new address's link finishes signing up there (Q113f-2) on board ㉟b itself (T3, platform 17zz46 / D91): the
    // name asked once, with where one lives and the texts; then the welcome step's own next page.
    return frame(<div className={DELETION_REQUEST_LOOK}><MailLinkPage {...navigation} page={path.slice('/auth/'.length)} brand={brand}
      signInPath="/login" passwordResetPath="/password-reset"
      signUpTitle={tApp('set.welcome.title')} signUpForm={(step) => <SignUpWelcome step={step} />}
      onSignedIn={(to) => navigate(afterSignUp(to), { replace: true })}
      // ㉟j: where the passkeys are managed, the row under "Add a passkey".
      passkeysPath={ACCOUNT_SECURITY_PATH}
      // ㉟h: a confirmed address goes back to "Sign-in and security" (⑳), with the check sign and the address.
      verifiedPath={ACCOUNT_SECURITY_PATH} verifiedSign
      // ㉟e (v249, D54 kept): "not me" back to the sign-in (㉞) beside 登录. ㉟m (v249, D36-5 kept): set, then 去登录 to the
      // sign-in's password step (㉞c) with the address filled in; no session opens.
      notMe resetSignIn
      // ㉖d: the board's words, and no way back to signing in (whoever has no app has nothing to sign in to here).
      accountDeletionRequest={{
        title: tApp('set.deletionRequest.title'), hint: tApp('set.deletionRequest.hint'),
        submitLabel: tApp('set.deletionRequest.send'), below: tApp('set.deletionRequest.below'), back: false,
      }} /></div>)
  }
  if (path === '/login/oidc') {
    return frame(<OidcCallback brand={brand} fallbackPath={HOME}
      // The mailed link of ㉟k leads back under the entry's app-path (platform 17zz64).
      hrefOf={navigation.hrefOf}
      onSignedIn={(to) => navigate(to, { replace: true })}
      onLinked={(to, linked) => {
        rememberLinked(linked)
        navigate(to || ACCOUNT_SECURITY_PATH, { replace: true })
      }}
      // Handed over in memory with the page to go to; kept in this tab's storage too, for a reload (gap 2).
      onSecondStep={(step, to) => {
        pendingStep = { step, to }
        navigate('/login', { replace: true })
      }}
      onBack={() => navigate('/login', { replace: true })} />)
  }
  if (!ready) return <AppLoading />
  // Q124: an operator's QR code (`/r/<code>`) leads to becoming a Sponsor, the code in the address.
  const pushLink = pushLinkOf(path)
  if (pushLink) return <Redirect to={pushLinkTarget(pushLink, search)} />
  // ㉕+c before signing in, else the sign-in page with ㉕+b's card, back here with the code.
  if (path === BECOME_SPONSOR_PATH && !signedIn) return <BecomeSponsorSignedOut search={search} />
  // Q122b: the AI help moved to a page of its own; the inbox's older links (`/help?thread=`) open the conversation there.
  const helpThread = path === HELP ? new URLSearchParams(search).get(HELP_THREAD_PARAM) : null
  if (helpThread) return <Redirect to={helpThreadPath(helpThread)} />
  // Signed out, "Ask the AI" asks to sign in first and comes back.
  if (path === HELP_ASK_PATH && !signedIn) return <Redirect to={`/login?next=${encodeURIComponent(path + search)}`} />
  // Signed in, the help, About and the texts are pages of the app's frame (rows of the settings); signed out, their own.
  if (isPublic(path) && !signedIn) return <PublicPage path={path} signedIn={false} />
  // Q77: a certificate's verify page and a taker's public certification page, anybody's.
  const verifyKey = verifyKeyOf(path)
  // Q122c (㊻): a page of its own, signed in or not: the brand at the top, no bar, no way back but the gesture.
  if (verifyKey) return <VerifyPage key={verifyKey} verifyKey={verifyKey} />
  const takerHandle = takerHandleOf(path)
  if (takerHandle) {
    return <PublicPage path={path} signedIn={signedIn}><TakerPage key={takerHandle} handle={takerHandle} signedIn={signedIn} /></PublicPage>
  }
  // A sponsor's page (Q60a): anybody's, signed in or not, from the public templates.
  // Signed in, it is a page of the app's frame (Q114 C14, as x.com's profile): the menus, the bottom bar, the way back.
  const sponsorHandle = sponsorPageOf(path)
  if (sponsorHandle && !signedIn) {
    return <PublicPage path={path} signedIn={signedIn} sponsorSite>
      <SponsorPage key={sponsorHandle} handle={sponsorHandle} signedIn={signedIn} />
    </PublicPage>
  }
  // A publication's share link before signing in (Q15): its public page with the address to sign in by.
  const shared = itemPage(path)
  if (!signedIn && shared?.page === 'p') {
    return <PublicPage path={path} signedIn={false}><SharePage publicationId={shared.id} /></PublicPage>
  }
  // A sponsor's redeem code scanned before signing in (Q22b): sign in, then back to it. The code is also kept on the
  // device, for a sign-in that ends in another tab (a mailed link, an identity provider).
  if (!signedIn && shared?.page === 'redeem') {
    rememberRedeem(shared.id)
    return <Redirect to={`/login?next=${encodeURIComponent(path)}`} />
  }
  // Where signing in leads: a page of the app the person came from (a share link's), else home.
  const next = new URLSearchParams(search).get('next')
  const afterSignIn = next && next.startsWith('/') && !next.startsWith('//') ? next : HOME
  // Signed in, the page of signing up leads home. Asking for a password link stays open: an account that never set a
  // password sets its first one there (board ㉙b leads to ㉞e).
  if (signedIn && path === '/signup') return <Redirect to={HOME} />
  if (path === '/password-reset') {
    // ㉞f: 打开邮箱 for any address, as on ㉟ (a known web mail's inbox, else the phone's mail app); in words (index.css).
    return frame(<PasswordResetRequest {...navigation} brand={brand} signInPath="/login" mailbox={mailboxOrMailApp} />)
  }
  // The form, then "look in your mailbox" with a new mail on request; the profile follows the first sign-in.
  // The texts are accepted on the welcome step (Q7-3); signing up says where to read them.
  // Signing up and signing in are two tabs of one page (suggestion ④); each keeps its address and the query.
  // Q113f-2: with one "continue" signing up is the sign-in page's; the old address leads there, query and all.
  if (path === '/signup') {
    if (unified === null) return <AppLoading />
    if (unified) return <Redirect to={`/login${search}`} />
    return frame(<>
      <SignUpForm {...navigation} brand={brand} signInPath="/login" signUpPath="/signup" tabs
        oidc={{ returnTo: HOME, layout: 'buttons' }} note={terms} />
    </>)
  }
  if (path === '/login') {
    if (signedIn) return <Redirect to={afterSignIn} />
    return frame(<SignInPage brand={brand} afterSignIn={afterSignIn} next={next} unified={!!unified} />)
  }
  if (!signedIn) return <Redirect to="/login" />
  return (
    <StepUpProvider {...navigation} securityPath={ACCOUNT_SECURITY_PATH}>
      <SignedIn path={path} />
    </StepUpProvider>
  )
}

/**
 * The sign-in page (board ㉞). A refused password (2026-12-16) says, the same for everybody, that an account signed up
 * by a mailed link has no password: in place of ㉞c's sentence, between the refusal and the buttons "forgot password"
 * and "sign in with a mailed link" (index.css).
 */
function SignInPage({ brand, afterSignIn, next, unified }: { brand: string; afterSignIn: string; next: string | null;
  unified: boolean }) {
  const { t: tApp } = useTranslation(APP)
  const { refused, auth } = usePasswordRefusal()
  const pending = pendingStep
  // v285 (boards ㉞ ㉞b ㉞g ㉟): the row of the video "how to sign up and sign in" under the form, on the first step and
  // on "look in your mailbox"; the video plays over the page, which keeps its step and the address (signin/SignInVideo).
  const video = useSignInVideo()
  const hint = (step: SignInFormStep): ReactNode => (unified ? (step !== 'password' ? null : refused
    ? <NoPasswordHint forgotKey="continue.forgotPassword" />
    // ㉞c only: once the password is refused (㉞d) the sentence goes (index.css, Q122b2).
    : <span data-qb="password-hint" data-testid="signin-password-hint">{tApp('entry.passwordHint')}</span>)
    // Without one "continue", the mailed link's form or button is on the page already.
    : (step === 'start' && refused ? <NoPasswordHint forgotKey="login.forgotPassword" /> : null))
  const below = (step: SignInFormStep): ReactNode => {
    const own = hint(step)
    const row = step === 'password' ? null : video.row
    return own && row ? <>{own}{row}</> : own ?? row
  }
  return <>{video.player}<SignInForm {...navigation} brand={brand} returnTo={pending?.to ?? afterSignIn} auth={auth}
    initialStep={pending?.step} resumeStep
    onSignedIn={(to) => {
      pendingStep = undefined
      navigate(to, { replace: true })
    }} passwordResetPath="/password-reset" signInPath="/login" signUpPath="/signup" tabs
    // Q50 and gap 1: in Chinese the mailed link first (Google, Facebook and LINE do not open in mainland China); in
    // Japanese and English the providers first and the mailed link behind a button. The providers as full-width
    // pills at every width, as on x.com (Q113 §9.4). Q113f-2: one "continue" where the entry has it, the mailed
    // link being its button, the texts under it; the tabs, the link's own button and the password form give way.
    // 2026-11-29 (platform 17zz33): the title shows, "Sign in or sign up" and the line under it, so that the page says
    // it is both (the requester could not tell which it was).
    // Q122b (boards ㉞ ㉞b ㉞c, v144 and v197): no visible title, the slogan or the quiz the person came from above
    // the form, what "continue" does between the address and the button, and on the password step how to get an
    // account; the texts are accepted on the welcome step, linked in the footer (the sentence above them is gone).
    flow="continue" above={<SignInAbove next={next} />} fieldHint={unified ? tApp('entry.fieldHint') : undefined}
    below={below}
    order={(language) => signInOrder(language, !!unified)} oidcLayout="buttons" emailLink userNameLabel="email"
    // P12 (board ㉞, platform 17zz51): the passkey a pill among the providers' with the board's person-and-key sign,
    // and 或 between them and the address — after the address in Chinese (Q50), before it in Japanese and English.
    passkey passkeyIcon="person" orDivider="form"
    // ㉞w (v286): on a wide screen 「已设置过的账号」 under the passkey button's name (index.css; not on a phone).
    passkeyHint={<PasskeySubLine />}
    // P12 (board ㉟): the title alone at the top with ✉ in its line, and 打开邮箱 in words for any address — a
    // known web mail's inbox, else the phone's mail app (none on a computer, where there is no one mailbox).
    sentStep={{ brand: false, sign: true, mailboxIcon: false, spamAtFoot: true }} mailbox={mailboxOrMailApp} /></>
}

/** The takers' app (docs/quizbuks/plans/QP-pages.md): an application's own SPA and PWA on the platform's packages. */
/**
 * ㉖d (walk 12-08): the board's button that sends the deletion's mail is red, as the request's button on ㉖b (the
 * block's own is the page's main button, near black), and its title is the board's 26 px, also on the page of the
 * mailed link. Only on those pages.
 */
const DELETION_REQUEST_LOOK = 'contents [&_[data-testid=account-deletion-request]_button[type=submit]]:bg-destructive! '
  + '[&_[data-testid=account-deletion-request]_button[type=submit]]:text-destructive-foreground! '
  + '[&_[data-testid=account-deletion-request]_button[type=submit]]:hover:bg-destructive/90! '
  // The board's title, 26 px, on one line in Chinese; balanced when a language needs two.
  + '[&_[data-testid=account-deletion-request]_[data-slot=entry-title]]:text-[26px]! [&_[data-testid=account-deletion-request]_[data-slot=entry-title]]:leading-[1.3]! '
  + '[&_[data-testid=account-deletion-request]_[data-slot=entry-title]]:text-balance'
  // The same title on the page the mailed link opens (㉖e ㉖f lead there).
  + ' [&_[data-testid=account-deletion-confirm]_[data-slot=entry-title]]:text-[26px]! [&_[data-testid=account-deletion-confirm]_[data-slot=entry-title]]:leading-[1.3]! '
  + '[&_[data-testid=account-deletion-confirm]_[data-slot=entry-title]]:text-balance '
  // Its line under the title wraps without one character left alone on the last line.
  + '[&_[data-testid=account-deletion-link-hint]]:text-pretty'

export default function App() {
  const [queryClient] = useState(newQbQueryClient)
  return (
    <AppearanceProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <div className="bg-background text-foreground min-h-full">
            <Routes />
          </div>
          <MaintenanceRedirect />
          {/* Notices of the pages (saved, failed, …). */}
          <Toaster />
          {/* Board ④: links to other sites open inside the app, × at the bottom back (the requester, 2026-12-11). */}
          <InAppBrowser />
        </AuthProvider>
      </QueryClientProvider>
    </AppearanceProvider>
  )
}
