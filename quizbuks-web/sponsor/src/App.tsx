import { AuthProvider, useAuth, type SignInStep } from '@jabiz/client'
import {
  AppearanceProvider,
  EntryLayoutProvider,
  EnvironmentBadge,
  MAIL_LINK_PAGES,
  MailLinkPage,
  MailUnsubscribe,
  OfflineBanner,
  OidcCallback,
  PageState,
  PasswordResetRequest,
  SignInForm,
  SignUpForm,
  StepUpProvider,
  useOidcProviders,
  Toaster,
  VerifyEmailBanner,
} from '@jabiz/ui'
import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BENEFITS_QUERY, readAccess } from './benefits/api'
import { SPONSOR } from './messages'
import { ACCOUNT_PATH } from './pages/AccountPage'
import { useRewardSettings } from './publishing/useRewardSettings'
import TrialPage, { trialKeyOf } from './trial/TrialPage'
import { useMySponsor } from './profile/api'
import { APPLY_PATH, ApplyPage } from './apply/ApplyPage'
import { BECOME_SPONSOR_PATH, SponsorGatePage } from './apply/GatePage'
import { ConsentGate, LegalLink, newQbQueryClient } from './qb/ConsentGate'
import { BecomingSteps, EntryPages, EntryWordmark, useEntryIntro } from './entry/EntryFrame'
import { HelpCentre, PublicHeader } from './help/HelpCentre'
import { ConsultEntry } from './consult/ConsultDrawer'
import { HelpPanel } from './help/HelpPanel'
import { LEGAL } from './qb/ids'
import { legalKindOf, type LegalKind } from './qb/legal'
import { LegalLinks } from './qb/LegalLinks'
import { LegalPage } from './qb/LegalPage'
import { QB } from './qb/messages'
import { navigate, navigation, Redirect, useLocation } from './qb/router'
import { NoPasswordHint, usePasswordRefusal } from './qb/passwordRefusal'
import { useSessionLock } from './qb/session'
import { useSoundSetting } from './qb/SoundSettings'
import { GatePlaceholder } from './shell/GatePlaceholder'
import { legacyTarget } from './shell/legacy'
import { HOME_PATH } from './shell/paths'
import { pageOf } from './shell/routes'
import { PreviewPage } from './preview/PreviewPage'
import { previewOf } from './preview/paths'
import { SponsorShell } from './shell/SponsorShell'
import { AppErrorBoundary, PageErrorBoundary } from './shell/PageErrorBoundary'

const HELP = '/help'

/** The texts the console links to (the sponsors' terms, the privacy policy and the commerce notice). */
const LINKED: readonly LegalKind[] = [...LEGAL.sponsorKinds, 'COMMERCE_NOTICE']

/** The help centre and the legal texts (Q7b): anybody reads them, signed in or not. */
function publicPage(path: string): ReactNode | null {
  const kind = legalKindOf(path)
  if (path === HELP) return <HelpCentre />
  // Q48c: the trial quiz a prospecting mail links to.
  const trialKey = trialKeyOf(path)
  if (trialKey) return <TrialPage key={trialKey} trialKey={trialKey} />
  if (kind) return <LegalPage key={kind} kind={kind} />
  return null
}

/**
 * The second step of a sign-in through an identity provider, with the page to go to afterwards (gap 2), handed from
 * the callback to the sign-in page in memory; the sign-in page also resumes it from this tab's storage after a reload
 * (platform 17zk, `resumeStep`).
 */
let pendingStep: { step: SignInStep; to: string } | undefined
/** Set when the session was locked for idleness, for the sign-in page to say so once. */
let lockedIdle = false
/**
 * S2 ① after signing up: the form signed in (`signInAfter`), and the page stays on "look in your mailbox" instead of
 * leading home like a signed-in visit to the sign-up page. Until the sign-up page goes away.
 */
let justSignedUp = false

/**
 * Every page of a mailed link the platform has (`MAIL_LINK_PAGES`, gap 3), each at `/auth/<page>`: the account's
 * deletion among them, for a deployment that turns it on for sponsors (QB_SPONSOR_ACCOUNT_DELETION).
 */
const MAIL_PAGES = new Set(MAIL_LINK_PAGES.map((page) => `/auth/${page}`))

/**
 * The unsubscribe page of the console's notification mail (platform decision D52 item 3):
 * `jabiz.mail.unsubscribe-paths.sponsor` is `mail/unsubscribe`, under the entry's app-path, so the links of the
 * mails declared for this entry lead here and sponsors never need the administration. Open without signing in:
 * the link's token is the credential.
 */
const UNSUBSCRIBE_PATH = '/mail/unsubscribe'

/** Locked after the entry's idle time (24 hours, QB_SESSION_IDLE_TIMEOUT): about to be signed out; the sign-in page says why. */
function lockIdle() {
  lockedIdle = true
}

function toSignIn() {
  navigate('/login', { replace: true })
}

/**
 * The pages of a signed-in sponsor in the Sponsor app's frame (F-F3, Q119a: six areas and the name's menu, `shell/`): old
 * addresses lead to their new ones first (`shell/legacy-paths.json`), then the route table (`shell/routes.tsx`).
 * The home page leads to the onboarding until the sponsor is approved.
 */
function SignedIn({ path }: { path: string }) {
  const { t: tQb } = useTranslation(QB)
  const { displayName, signOut, userId } = useAuth()
  useSessionLock(lockIdle)
  const sponsor = useMySponsor()
  // Q28: a sponsor who may not pay in the platform's Kudos has no use for the Kudos wallet and its top-ups; the server
  // decides what they may publish, this only hides the tab. Until the answer is in (or without one) it shows.
  // Q57: the sound effects follow the sponsor's switch.
  useSoundSetting()
  const rewards = useRewardSettings()
  const kudos = rewards.data ? rewards.data.methods.includes('PLATFORM') : true
  // F-F3: the area of sponsored benefits only for a holder of one of the benefit roles (until the answer is in, none).
  const access = useQuery({ queryKey: [...BENEFITS_QUERY, 'access'], queryFn: readAccess, staleTime: 60_000,
    enabled: !!userId })
  const benefits = access.data?.some((row) => row.open) ?? false
  const { search } = useLocation()
  // S1: the platform's unread messages, on "Platform messages" under the name.
  // The pages start from who is signed in (the sign-up name prefills the onboarding): wait until the server said so.
  if (!userId) return <GatePlaceholder />

  const approved = sponsor.data?.reviewStatus === 'APPROVED'
  if (path === '/' || path === '') {
    if (sponsor.isPending) return <GatePlaceholder />
    // Q119h (board S5): a Sponsor not yet approved starts at the application; approved, at the home.
    return <Redirect to={approved ? HOME_PATH : APPLY_PATH} />
  }
  if (path === APPLY_PATH) {
    // While the onboarding is read, the page draws its own grey placeholders.
    if (approved) return <Redirect to={HOME_PATH} />
    // The narrow header of its own (help and the person's menu); the texts in effect first, as everywhere.
    return <ConsentGate kinds={LEGAL.sponsorKinds} enabled={!!sponsor.data} onSignOut={toSignIn}>
      <ApplyPage onSignOut={() => void signOut().then(toSignIn)} />
    </ConsentGate>
  }

  const open = publicPage(path)
  const legacy = open ? null : legacyTarget(path, search)
  if (legacy) return <Redirect to={legacy} />
  // Q119o (board S14): the preview is a page of its own, without the app's frame.
  const preview = open ? null : previewOf(path)
  if (preview) {
    return <ConsentGate kinds={LEGAL.sponsorKinds} enabled={!!sponsor.data} onSignOut={toSignIn}>
      <PreviewPage key={path} target={preview} />
    </ConsentGate>
  }
  const state = { kudos, benefits }
  const page = open ?? pageOf(path, search, state)
    ?? <PageState kind="notFound" titleAs="h1" description={tQb('notFound')} />

  const shell = (
    <SponsorShell path={path} state={state}
      sponsorName={sponsor.data?.company} displayName={displayName}
      onSignOut={() => void signOut().then(toSignIn)}
      tools={<>
        {/* Board SAI: "AI 咨询" between "＋ 新建" and "?". */}
        <ConsultEntry sponsorName={sponsor.data?.company} />
        <HelpPanel path={path} search={search} helpPath={HELP} legal={LINKED} />
      </>}>
      <div className="flex flex-col gap-4">
        <OfflineBanner />
        {/* Signed in unverified (Q40): every write waits for the address, so say so and offer the mail again. */}
        <VerifyEmailBanner />
        {/* Staging 12-12: an error while a page draws leaves the frame and says so, never a blank page. */}
        <PageErrorBoundary resetKey={`${path}?${search}`}>{page}</PageErrorBoundary>
        {/* S1, board D0: no footer; the help centre and the texts are rows under "?". */}
      </div>
    </SponsorShell>
  )
  // A sponsor who applied before the texts in effect accepts them first (D-Q7-5); applying accepts them with the
  // application. The texts and the help stay readable (the prompt links to them).
  return <ConsentGate kinds={LEGAL.sponsorKinds} enabled={!open && !!sponsor.data} onSignOut={toSignIn}>
    {shell}
  </ConsentGate>
}

/**
 * The help centre, the texts and the trial before signing in (Q119h, boards S3 S4): the header with the Sponsor app's
 * name, the languages and the ways in; the help lays itself out on the page's width, the rest in a column.
 */
function PublicPage({ page, path }: { page: ReactNode; path: string }) {
  const wide = path === HELP || trialKeyOf(path) !== null
  return (
    <div className="flex min-h-full flex-col">
      {/* A test system's mark (platform 17zz27) is a corner badge, before signing in too, as the app's public pages. */}
      <EnvironmentBadge />
      {/* S4: the trial's header has no sign-up button (its card has the way to sign up). */}
      <PublicHeader signUp={!trialKeyOf(path)} />
      <OfflineBanner />
      {wide ? <main className="flex w-full flex-col">{page}</main> : (
        <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-4">
          {page}
          <LegalLinks kinds={LINKED} className="border-t pt-4" />
        </main>
      )}
    </div>
  )
}

/**
 * S1b: signing up, with the four steps of becoming a Sponsor in the column (this page's own intro) and the line on the
 * terms at the card's foot. The form, then "look in your mailbox"; the console signs unverified sponsors in (Q40), but
 * applying waits for the verification. Google, Facebook and LINE open an account at their first sign-in, so they are
 * offered here too. The sponsors' terms are accepted with the application (Q7b).
 */
function SignUpPage() {
  const { t } = useTranslation(SPONSOR)
  const intro = useEntryIntro()
  useEffect(() => () => {
    justSignedUp = false
  }, [])
  return (
    <EntryLayoutProvider intro={{ ...intro, aside: <BecomingSteps /> }}>
      <SignUpForm {...navigation} brand={<EntryWordmark />} signInPath="/login" signUpPath="/signup" tabs
        oidc={{ returnTo: '/', layout: 'buttons' }}
        // S1b: the providers first, then the name, the address and one password with the entry's rule; the mails
        // are in the page's language, asked of nobody. S2 ①: the mailed card with its two buttons.
        // S-1 (platform D89): signed in right after the 202, so this tab has the session that the mailed link, opened
        // in a new tab, takes over: ② verified and signed in, without a password. The card stays (justSignedUp).
        signInAfter onSubmitted={() => {
          justSignedUp = true
        }}
        lead={t('public.signUpLead')} providersFirst nameFirst confirmPassword={false} mailLanguage={false}
        emailHint={t('public.signUpEmailHint')} passwordRule passwordLabel="password" sentActions="buttons"
        // S1b ③ (platform 17zz54): the name is needed, and an empty password asks for "密码", not a new one.
        nameRequired
        // S1b: the line under the button left-aligned at 13 px (the platform centres its note).
        note={<span className="block text-left text-[0.8125rem]" data-testid="signup-terms">
          {t('public.signUpTermsBefore')}<LegalLink kind="TERMS_SPONSOR" />{t('public.signUpTermsAnd')}
          <LegalLink kind="PRIVACY" />{t('public.signUpTermsAfter')}
        </span>} />
    </EntryLayoutProvider>
  )
}

/** The Sponsor app's pages by path: the sign-in pages for everyone, the rest for a signed-in sponsor only. */
function Routes() {
  const { t, i18n } = useTranslation(SPONSOR)
  // The tab says the Sponsor app's name in the page's language (index.html has the English one until then).
  useEffect(() => {
    document.title = t('brand')
  }, [t, i18n.language])
  const { ready, signedIn } = useAuth()
  const { path, search } = useLocation()
  const brand = <EntryWordmark />
  // Every entry page in the template, with the offline notice that was over the card before.
  const frame = (content: ReactNode) => <EntryPages>{content}</EntryPages>

  // The blocks of mailed links read the address themselves, once: the token is removed from it right away.
  if (path === UNSUBSCRIBE_PATH) return frame(<MailUnsubscribe brand={brand} search={search} />)
  if (MAIL_PAGES.has(path)) {
    // S2: one new password, no "use another address" when joining, a link that is no good leads back to signing
    // in (⑥), and "not me" beside signing in with a mailed link (⑤).
    return frame(<MailLinkPage {...navigation} page={path.slice('/auth/'.length)} brand={brand}
      signInPath="/login" passwordResetPath="/password-reset" confirmPassword={false} otherAddress={false}
      invalidLink="signIn" notMe
      // S2 (17zz42): no rule line on the new password, every sentence 15 px, the buttons side by side.
      passwordRule={false} text="even" actions="inline" />)
  }
  // No identity provider is offered to sponsors by default (Q-6); a deployment that configures one gets its return.
  if (path === '/login/oidc') {
    return frame(<OidcCallback brand={brand} fallbackPath="/"
      // The mailed link of ㉟k leads back under the entry's app-path (platform 17zz64).
      hrefOf={navigation.hrefOf}
      onSignedIn={(to) => navigate(to, { replace: true })}
      onLinked={(to) => navigate(to || ACCOUNT_PATH, { replace: true })}
      // Handed over in memory with the page to go to; kept in this tab's storage too, for a reload (gap 2).
      onSecondStep={(step, to) => {
        pendingStep = { step, to }
        navigate('/login', { replace: true })
      }}
      onBack={() => navigate('/login', { replace: true })} />)
  }
  if (!ready) return <GatePlaceholder />
  // Q124 (board S5g): the way of becoming a Sponsor, for a link before signing in; signed in, the application says it.
  if (path === BECOME_SPONSOR_PATH) {
    return signedIn ? <Redirect to="/" />
      : <SponsorGatePage signedIn={false} questions={null} onSignIn={() => navigate('/login')} />
  }
  const open = signedIn ? null : publicPage(path)
  if (open) return <PublicPage page={open} path={path} />
  // Signed in, the pages of signing up and asking for a new password lead home; not the card of a sign-up just sent.
  if (signedIn && ((path === '/signup' && !justSignedUp) || path === '/password-reset')) return <Redirect to="/" />
  if (path === '/password-reset') {
    return frame(<PasswordResetRequest {...navigation} brand={brand} signInPath="/login" />)
  }
  // The form, then "look in your mailbox"; the console signs unverified sponsors in (Q40), but applying waits for the
  // verification. Google, Facebook and LINE open an account at their first sign-in, so they are offered here too.
  // The sponsors' terms are accepted with the application (Q7b); signing up says where to read them.
  if (path === '/signup') return frame(<SignUpPage />)
  if (path === '/login') {
    if (signedIn) return <Redirect to="/" />
    return frame(<SignInPage brand={brand} />)
  }
  if (!signedIn) return <Redirect to="/login" />
  return (
    <StepUpProvider {...navigation} securityPath={ACCOUNT_PATH}>
      <SignedIn path={path} />
    </StepUpProvider>
  )
}

/**
 * The sign-in page (board S1a). A refused password (2026-12-16; the same for everybody, never by the account) says
 * right under the refusal that an account signed up by a mailed link has no password (index.css puts the form's
 * `above` there), and offers the mailed link the entry has as the platform's button after the form.
 */
function SignInPage({ brand }: { brand: ReactNode }) {
  const { t } = useTranslation(SPONSOR)
  const { refused, auth } = usePasswordRefusal()
  const notice = lockedIdle ? 'idle' : undefined
  const pending = pendingStep
  return (
    <SignInForm {...navigation} brand={brand} returnTo={pending?.to ?? '/'} initialStep={pending?.step}
      notice={notice} resumeStep auth={auth}
      onSignedIn={(to) => {
        pendingStep = undefined
        lockedIdle = false
        navigate(to, { replace: true })
      }} passwordResetPath="/password-reset" signInPath="/login" signUpPath="/signup" tabs
      // Suggestion ③ and S1a: passkeys first, then the providers, the address and password last.
      order={refused ? ['passkey', 'providers', 'password', 'emailLinkButton'] : ['passkey', 'providers', 'password']}
      emailLink={refused} oidcLayout="buttons" userNameLabel="email" passkey
      // S1a (17zz42): the passkey is the filled main button, "forgot your password" in the password's label row.
      primary="passkey" forgotPassword="field"
      passkeyHint={t('public.passkeyHint')}
      // A taker's account (with a password or Google alone) has no sponsor role yet: the Sponsor app refuses it
      // until the account joins by signing up with its address (Q37). S1a: the grey note at the card's foot.
      above={refused ? <NoPasswordHint forgotKey="login.forgotPassword" /> : undefined}
      below={<TakerAccountNote />} />
  )
}

/** The sponsor console (docs/quizbuks/plans/QP-pages.md): an application's own SPA on the platform's packages. */
/**
 * S1a's grey note for a Taker's account. S-5: it names Google only when the entry offers a Google provider (the list the
 * form's buttons come from), else only the password.
 */
function TakerAccountNote() {
  const { t } = useTranslation(SPONSOR)
  const google = useOidcProviders().some((provider) => provider.kind === 'google')
  return <span data-testid="signin-taker-account">{t(google ? 'public.takerAccount' : 'public.takerAccountNoGoogle')}</span>
}

export default function App() {
  const [queryClient] = useState(newQbQueryClient)
  return (
    <AppearanceProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <div className="bg-background text-foreground min-h-full">
            <AppErrorBoundary>
              <Routes />
            </AppErrorBoundary>
          </div>
          <Toaster />
        </AuthProvider>
      </QueryClientProvider>
    </AppearanceProvider>
  )
}
