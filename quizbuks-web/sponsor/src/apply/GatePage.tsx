import { Button, EntryLayout, EntryLayoutProvider, Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { Fragment, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { EntryPages } from '../entry/EntryFrame'
import { SPONSOR } from '../messages'
import { APP_BASE } from '../publishing/paths'
import { qrImageUrl } from '../publishing/qr'
import { brandNameIn } from '../qb/sponsorShown'
import './messages'
import { InfoTip } from '../infotip/InfoTip'

/** The public address of board S5g, for a link to the way of becoming a Sponsor before signing in. */
export const BECOME_SPONSOR_PATH = '/become-sponsor'

/**
 * The App's page of becoming a Sponsor with no push code (Q124 decision 2: the platform's own operators), the code
 * S5g shows: `/taker/become-sponsor` on this site. Someone an operator sent opens that operator's code instead.
 */
export function platformPageUrl(origin: string = window.location.origin, search = ''): string {
  const src = new URLSearchParams(search).get('src')
  // A prospecting trial's key (Q124 §1.6) goes on with the code, so that on applying its questions wait as a quiz.
  return `${origin}${APP_BASE}become-sponsor${src && /^[0-9a-f]{48}$/.test(src) ? `?src=${src}` : ''}`
}

/** The Sponsor pages' address in words (S5g step 3 「回到 quizbuks.com/sponsor」). */
function sponsorSite(): string {
  return `${window.location.host}${import.meta.env.BASE_URL.replace(/\/$/, '')}`
}

/** A sentence of the messages broken where it has a newline. */
function lines(text: string): ReactNode {
  return text.split('\n').map((part, index) => <Fragment key={index}>{index > 0 && <br />}{part}</Fragment>)
}

/** S5g's column: the three steps, numbered in white circles. */
function GateSteps({ questions }: { questions: number | null }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const app = brandNameIn(i18n.language)
  const steps = [t('apply.gatePage.step1', { app }), questions ? t('apply.gatePage.step2Count', { count: questions }) : t('apply.gatePage.step2'),
    t('apply.gatePage.step3', { site: sponsorSite() })]
  return (
    <ol aria-label={t('apply.gatePage.steps')} className="flex flex-col gap-4 text-[1.0625rem] leading-relaxed"
      data-testid="sponsor-gate-steps">
      {steps.map((step, index) => (
        <li key={index} className="flex gap-3">
          <span aria-hidden className="bg-[var(--entry-panel-foreground,var(--primary-foreground))] text-[var(--entry-panel,var(--primary))] flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-extrabold">
            {index + 1}
          </span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  )
}

/** The QR code of the App's page, drawn in the browser from the address alone (nothing is asked of the server). */
function GateQr() {
  const { t } = useTranslation(SPONSOR)
  const link = platformPageUrl(window.location.origin, window.location.search)
  const image = useQuery({ queryKey: ['qb', 'sponsor', 'gate-qr', link], queryFn: () => qrImageUrl(link),
    staleTime: Infinity })
  return image.data ? (
    <img src={image.data} alt={t('apply.gatePage.qr')} width={220} height={220} data-testid="sponsor-gate-qr"
      data-link={link} className="size-[220px] rounded-xl bg-white shadow-[0_0_0_1px_var(--border)]" />
  ) : <Skeleton className="size-[220px] rounded-xl" />
}

/**
 * Board S5g "还没答合格": someone who has not passed the gate quiz is told to scan the App's page with their phone and
 * answer it there (the platform's code: whoever comes by an operator's code opens that one instead; nobody picks an
 * operator here), and how to come back once they passed: sign in with the account they answered with (signed in with
 * another account, that signs out first), or the mailed link. In the entry pages' template, its column the three
 * steps. Signed out at {@link BECOME_SPONSOR_PATH}; signed in, the application page shows it until there is a pass.
 */
export function SponsorGatePage({ signedIn, questions, onSignIn }: {
  signedIn: boolean
  /** The quiz's questions (signed in, the gate's publication says); else "a few". */
  questions: number | null
  /** "用答题的账号登录": to the sign-in page (signed in, after signing out). */
  onSignIn: () => void
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const app = brandNameIn(i18n.language)
  return (
    <EntryPages>
      <EntryLayoutProvider intro={{ sentence: lines(t('apply.gatePage.sentence')), aside: <GateSteps questions={questions} /> }}>
        <EntryLayout title={t('apply.gatePage.title')} testId="sponsor-gate" ownHeading>
          {/* S0i: the card's own title, so that the note on other operators' codes waits behind an ⓘ after it. */}
          <h2 data-slot="entry-title" className="flex items-center text-xl font-extrabold">{t('apply.gatePage.title')}
            <InfoTip label={t('apply.gatePage.title')} testId="sponsor-gate-code-note">{t('apply.gatePage.codeNote')}</InfoTip>
          </h2>
          <div className="flex flex-col items-center gap-4 text-center" data-signed-in={signedIn || undefined}>
            <p className="text-[0.9375rem] leading-[1.7]" data-testid="sponsor-gate-body">
              {questions ? t('apply.gatePage.bodyCount', { app, count: questions }) : t('apply.gatePage.body', { app })}
            </p>
            <GateQr />
            <p className="text-muted-foreground text-[13px] leading-relaxed" data-testid="sponsor-gate-caption">
              {t('apply.gatePage.caption')}
            </p>
            <div aria-hidden className="bg-border h-px self-stretch" />
            <p className="text-[0.9375rem] font-bold">{t('apply.gatePage.passed')}</p>
            {/* S0i: the mail's other way in, behind an ⓘ after the button. */}
            <div className="flex items-center self-stretch">
              <Button variant="outline" className="h-11 flex-1 rounded-full text-[0.9375rem]"
                data-testid="sponsor-gate-sign-in" onClick={onSignIn}>
                {t('apply.gatePage.signIn')}
              </Button>
              <InfoTip label={t('apply.gatePage.signIn')} testId="sponsor-gate-mail" className="ms-2.5">
                {t('apply.gatePage.mail')}</InfoTip>
            </div>
          </div>
        </EntryLayout>
      </EntryLayoutProvider>
    </EntryPages>
  )
}
