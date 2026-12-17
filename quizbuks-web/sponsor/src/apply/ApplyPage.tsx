import { ApiError, resendVerification, uploadFile, useAuth } from '@jabiz/client'
import { EntryWordmark } from '../entry/EntryFrame'
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Avatar,
  AvatarFallback,
  Badge,
  Button,
  Checkbox,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EnvironmentBadge,
  FileUpload,
  Input,
  Label,
  MarkdownView,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Textarea,
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ChevronDown, CircleCheck } from 'lucide-react'
import { Fragment, useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { neutralName } from '../content/api'
import { QUIZZES_PATH } from '../content/paths'
import { SPONSOR } from '../messages'
import { formatYen } from '../money/format'
import { ACCOUNT_PATH } from '../pages/AccountPage'
import { SPONSOR_QUERY, useMySponsor } from '../profile/api'
import { takeApplyDraft } from '../profile/transfer'
import { applyAsSponsor, CONTENT_LANGUAGES, contentLanguageOf, type ContentLanguage, type Sponsor,
  type SponsorInput } from '../qb/api'
import { CONSENTS_QUERY, LegalLink, useMyConsents } from '../qb/ConsentGate'
import { FileImage } from '../qb/FileImage'
import { CODE, FILE_POLICY, LEGAL } from '../qb/ids'
import { acceptConsents, formatDay, LEGAL_ORIGINAL, pickText, readLegalVersion, type ConsentState } from '../qb/legal'
import { PLATFORM_ORIGINAL } from '../qb/text'
import { QB } from '../qb/messages'
import { fieldProblem, generalProblem } from '../qb/problems'
import { Link, navigate } from '../qb/router'
import { acceptedVersions } from '../qb/TermsAgreement'
import { shortDate } from '../rows/RowList'
import { initialOf } from '../shell/SponsorMenu'
import { APPLY_QUERY, readApplied, readApplyGate, readDraft, readGrant, readTermsAccepted, saveDraft,
  type ApplicationDraft, type ApplyGate } from './api'
import { SponsorGatePage } from './GatePage'
import './messages'
import '../page/companyNamesMessages'
import { InfoTip, WithTip } from '../infotip/InfoTip'

export { APPLY_PATH } from './paths'
const HELP_PATH = '/help'

/** `AccountLimits.INTRO_LENGTH`. */
const INTRO_LENGTH = 5_000
const AVATAR_TYPES = 'image/jpeg,image/png'
const AVATAR_BYTES = 2 * 1024 * 1024
const FIELDS = ['displayName', 'company', 'website', 'language', 'intro', 'avatar', 'acceptTerms'] as const

type Mark = 'done' | 'now' | 'next'
type StepKey = 'passed' | 'terms' | 'company' | 'review'
interface Step { key: StepKey; mark: Mark; sub: string }
/** Where an applicant stands: the step that is now (② the terms, ③ the details, ④ the review). */
export type ApplyStage = 'terms' | 'company' | 'review'

/**
 * Where an applicant stands (Q124, boards S5a S5b S5c): the Sponsor terms in effect not accepted yet, the details to
 * fill in (or sent back, or being changed during the review), the review. Pure, so the four steps' marks are tested
 * apart from the page. Step ① (the gate quiz on the phone) is done by the time the page shows the steps.
 */
export function applyStage(termsAccepted: boolean, status: Sponsor['reviewStatus'] | 'NONE',
  changing = false): ApplyStage {
  if (status === 'PENDING' && !changing) return 'review'
  // Sent back, changed during the review or not yet sent: the details, once the terms in effect are accepted (submitting
  // accepts the same versions again, never ones not ticked at ②).
  return termsAccepted ? 'company' : 'terms'
}

const ORDER = ['passed', 'terms', 'company', 'review'] as const

function markOf(step: StepKey, stage: ApplyStage): Mark {
  const at = ORDER.indexOf(stage)
  const here = ORDER.indexOf(step)
  return here < at ? 'done' : here === at ? 'now' : 'next'
}

/**
 * The narrow header of the application (board S5): the Sponsor app's name, "还在申请", the help and the person's
 * menu (the account and signing out); none of the areas, which open once approved.
 */
function ApplyHeader({ onSignOut }: { onSignOut: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const { displayName, email } = useAuth()
  return (
    <header className="bg-card sticky top-0 z-30 border-b" data-testid="apply-header">
      <div className="mx-auto flex min-h-16 w-full max-w-[1360px] items-center gap-3 px-4 md:px-7">
        <EntryWordmark />
        <Badge variant="secondary" data-testid="apply-chip">{t('apply.chip')}</Badge>
        <EnvironmentBadge />
        <div className="ml-auto flex items-center gap-2 md:gap-5">
          {/* S5: the "?" in an outlined circle, as the console's header draws it (HelpPanel). */}
          <Button asChild variant="outline" size="icon" className="rounded-full" data-testid="apply-help">
            <Link to={HELP_PATH} aria-label={t('apply.help')}><span aria-hidden className="text-base">?</span></Link>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="h-10 gap-2.5 rounded-full p-0 pe-1 hover:bg-transparent"
                aria-label={t('apply.menu')} data-testid="apply-menu-open">
                <Avatar className="size-10">
                  <AvatarFallback aria-hidden className="bg-qb-desk-avatar text-qb-desk-avatar-foreground font-bold">
                    {initialOf(displayName)}
                  </AvatarFallback>
                </Avatar>
                <span className="hidden items-center gap-1 text-[0.9375rem] font-bold md:inline-flex">
                  {displayName}<ChevronDown aria-hidden className="text-muted-foreground size-4" data-testid="apply-menu-caret" />
                </span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel className="text-muted-foreground truncate font-normal">
                {[displayName, email].filter(Boolean).join(' · ')}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem data-testid="apply-menu-account" onSelect={() => navigate(ACCOUNT_PATH)}>
                {t('apply.account')}
              </DropdownMenuItem>
              <DropdownMenuItem data-testid="apply-menu-sign-out" onSelect={onSignOut}>
                {t('apply.signOut')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  )
}

/**
 * The application to become a Sponsor (Q119h, board S5; Q124, boards S5g S5a S5b S5c): someone who has not passed the
 * gate quiz on their phone sees the way there (S5g) instead; then the four steps (① answered on the phone, ② the
 * Sponsor terms, ③ the company's details under the operator that will review them, ④ waiting for the review), the one
 * that is now drawn as current and its card under them. Before approval the root leads here; approved, home.
 */
export function ApplyPage({ onSignOut }: { onSignOut: () => void }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const { email, emailVerified } = useAuth()
  const sponsor = useMySponsor()
  const gate = useQuery({ queryKey: [...APPLY_QUERY, 'gate'], queryFn: readApplyGate })
  const consents = useMyConsents(LEGAL.sponsorKinds)
  const accepted = useQuery({ queryKey: [...APPLY_QUERY, 'terms-accepted'], queryFn: readTermsAccepted })
  const draft = useQuery({ queryKey: [...APPLY_QUERY, 'draft'], queryFn: readDraft })
  const applied = useQuery({ queryKey: [...APPLY_QUERY, 'applied'], queryFn: readApplied, enabled: !!sponsor.data })
  // S5c 「改申请」: the details again during the review, submitted anew.
  const [changing, setChanging] = useState(false)

  const status = sponsor.data?.reviewStatus ?? 'NONE'
  const gated = !!gate.data?.gated
  // S5g: no pass and nothing applied yet (an application from before the gate keeps its steps).
  const notPassed = gated && !gate.data?.open && status === 'NONE'
  const loading = sponsor.isPending || gate.isPending
    || (!notPassed && (consents.isPending || accepted.isPending || draft.isPending
      || (!!sponsor.data && applied.isPending)))
  if (!loading && notPassed) {
    return <SponsorGatePage signedIn questions={gate.data?.questions ?? null} onSignIn={onSignOut} />
  }
  const sponsorTerms = consents.data?.find((row) => row.kind === 'TERMS_SPONSOR')
  // No version in effect: nothing to accept (the application then accepts none, as before).
  const termsAccepted = !sponsorTerms || (sponsorTerms.accepted != null && sponsorTerms.accepted >= sponsorTerms.toAccept)
  const stage = applyStage(termsAccepted, status, changing)
  // Unverified, nothing applied yet: the mail first (the old step ①), the steps stay as they are.
  const waitingMail = !emailVerified && status === 'NONE'
  const day = (value: string | null | undefined) => value ? shortDate(new Date(value), i18n.language) : ''
  const termsDate = accepted.data?.acceptedAt ?? null
  const steps = ([
    { key: 'passed', mark: 'done', sub: t('apply.sub.passed') },
    { key: 'terms', mark: markOf('terms', stage),
      sub: markOf('terms', stage) === 'done' && termsDate ? t('apply.sub.termsAgreed', { date: day(termsDate) })
        : t('apply.sub.terms') },
    { key: 'company', mark: markOf('company', stage),
      sub: status === 'REJECTED' ? t('apply.sub.companyRejected')
        : markOf('company', stage) === 'done' && sponsor.data?.submittedAt
          ? t('apply.sub.companySent', { date: day(sponsor.data.submittedAt) }) : t('apply.sub.company') },
    { key: 'review', mark: markOf('review', stage), sub: t('apply.sub.review') },
  ] satisfies Step[]).filter((step) => gated || step.key !== 'passed')

  return (
    <div className="bg-background min-h-svh" data-testid="apply-page" data-stage={loading ? 'loading' : stage}>
      <ApplyHeader onSignOut={onSignOut} />
      <main className="mx-auto flex w-full max-w-[1100px] flex-col gap-5 px-4 py-6 md:px-7 md:py-7">
        <div className="flex flex-col gap-1.5">
          {/* S0i (OnboardTerms): the page's introduction behind an ⓘ after the title. */}
          <h1 data-slot="page-title" className="text-2xl font-bold md:text-[2rem]">{t('apply.title')}
            {!loading && stage === 'terms' && (
              <InfoTip label={t('apply.title')} testId="apply-lead">{t(gated ? 'apply.lead' : 'apply.leadNoGate')}</InfoTip>
            )}
          </h1>
        </div>
        {loading ? <ApplyLoading /> : sponsor.isError || gate.isError || consents.isError ? (
          <Alert variant="destructive" data-testid="apply-failed"><AlertDescription>{tQb('failed')}</AlertDescription></Alert>
        ) : (
          <>
            <StepList steps={steps} gated={gated} />
            {waitingMail && <VerifyCard email={email ?? ''} />}
            {stage === 'terms' && !waitingMail && <TermsStep gated={gated} rows={consents.data ?? []} />}
            {stage === 'review' && gate.data && sponsor.data && (
              <Waiting gate={gate.data} sponsor={sponsor.data} applied={applied.data ?? null}
                accepted={accepted.data ?? null} onChange={() => setChanging(true)} />
            )}
            {stage === 'company' && !waitingMail && gate.data && (
              <>
                <OperatorCard gate={gate.data} />
                <CompanyForm key={`${status}-${changing}`} sponsor={sponsor.data ?? null} draft={draft.data ?? null}
                  applied={applied.data ?? null} gate={gate.data} gated={gated}
                  accepted={accepted.data ?? null} onSubmitted={() => setChanging(false)} />
              </>
            )}
          </>
        )}
      </main>
    </div>
  )
}

/** Grey placeholders in the shape of the steps and the card (no spinner). */
function ApplyLoading() {
  return (
    <div className="flex flex-col gap-5" data-testid="apply-loading" aria-busy="true">
      <div className="grid gap-2.5 md:grid-cols-4">
        {[0, 1, 2, 3].map((n) => <Skeleton key={n} className="h-20 rounded-xl" />)}
      </div>
      <Skeleton className="h-96 rounded-xl" />
    </div>
  )
}

function StepList({ steps, gated }: { steps: Step[]; gated: boolean }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <ol aria-label={t('apply.steps')} className={cn('grid gap-2.5', gated ? 'md:grid-cols-4' : 'md:grid-cols-3')}
      data-testid="apply-steps">
      {steps.map((step) => (
        <li key={step.key} data-testid={`apply-step-${step.key}`} data-mark={step.mark}
          aria-current={step.mark === 'now' ? 'step' : undefined}
          className={cn('flex flex-col gap-1 rounded-xl px-4 py-3.5',
            step.mark === 'done' && 'bg-card border',
            step.mark === 'now' && 'bg-card border-primary border-2',
            step.mark === 'next' && 'border border-dashed')}>
          <span className={cn('text-[13px] font-bold', step.mark === 'done' ? 'text-primary'
            : step.mark === 'now' ? 'text-foreground' : 'text-muted-foreground')}>
            {t(`apply.mark.${step.mark}`)}
          </span>
          <span className="text-[0.9375rem] font-bold">
            {!gated && step.key !== 'passed' ? t(`apply.stepNoGate.${step.key}`) : t(`apply.step.${step.key}`)}
          </span>
          <span className="text-muted-foreground text-[13px] [overflow-wrap:anywhere]" data-testid={`apply-step-${step.key}-sub`}>
            {step.sub}
          </span>
        </li>
      ))}
    </ol>
  )
}

/** An address not verified yet: applying waits for it (the processes require it), so the mail can be sent again. */
function VerifyCard({ email }: { email: string }) {
  const { t } = useTranslation(SPONSOR)
  const [sent, setSent] = useState(false)
  const resend = useMutation({ mutationFn: () => resendVerification(email), onSuccess: () => setSent(true) })
  return (
    <section data-testid="apply-verify" className="bg-card flex flex-col gap-3 rounded-2xl border p-5 md:p-6">
      <h2 className="text-lg font-extrabold">{t('apply.verify.title')}</h2>
      <p className="text-muted-foreground">{t('apply.verify.body', { email })}</p>
      {sent ? <p role="status" className="text-sm" data-testid="apply-verify-sent">{t('apply.verify.sent')}</p> : (
        <Button variant="outline" className="self-start rounded-full" disabled={resend.isPending || !email}
          data-testid="apply-verify-resend" onClick={() => resend.mutate()}>
          {t('apply.verify.resend')}
        </Button>
      )}
    </section>
  )
}

/**
 * Step ② now (board S5a): the Sponsor terms in effect in full (the same text as the help centre's), the person ticks
 * the box themselves, and the button records the versions in effect of the terms and the privacy policy
 * (`QB_CONSENT_ACCEPT`: the version and the time on the account). Not ticked, the button cannot be pressed.
 */
function TermsStep({ gated, rows }: { gated: boolean; rows: readonly ConsentState[] }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const queryClient = useQueryClient()
  const id = useId()
  const [checked, setChecked] = useState(false)
  const terms = rows.find((row) => row.kind === 'TERMS_SPONSOR')
  // The text of the very version being accepted, by its number: not "the one in effect this minute", which a version
  // that took effect seconds ago is not yet (public reads are to the minute), and which a newer one may replace.
  const legal = useQuery({
    queryKey: [...APPLY_QUERY, 'terms-text', terms?.toAccept ?? null],
    queryFn: () => readLegalVersion('TERMS_SPONSOR', terms!.toAccept),
    enabled: !!terms,
  })
  const privacy = rows.find((row) => row.kind === 'PRIVACY')
  const accept = useMutation({
    mutationFn: () => acceptConsents([terms, privacy].filter((row): row is ConsentState => !!row)
      .map((row) => ({ kind: row.kind, versionNo: row.toAccept }))),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: CONSENTS_QUERY })
      await queryClient.invalidateQueries({ queryKey: APPLY_QUERY })
    },
    onError: (error) => {
      if (error instanceof ApiError && error.violations.some((v) => v.ruleCode === CODE.termsOutdated)) {
        setChecked(false)
        void queryClient.invalidateQueries({ queryKey: CONSENTS_QUERY })
      }
    },
  })
  const body = pickText(legal.data?.body, i18n.language, LEGAL_ORIGINAL)
  const versionNo = terms?.toAccept ?? null
  return (
    <section aria-labelledby={`${id}-title`} data-testid="apply-terms-step"
      className="bg-card flex flex-col gap-4.5 rounded-2xl border p-5 md:p-6">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5">
        <h2 id={`${id}-title`} className="flex-1 text-xl font-extrabold">
          {versionNo == null ? t('apply.terms.sponsor')
            : t(gated ? 'apply.termsStep.title' : 'apply.termsStep.titleNoGate', { n: versionNo })}
        </h2>
        {terms?.effectiveAt && (
          <span className="text-muted-foreground text-[13px]" data-testid="apply-terms-effective">
            {t('apply.termsStep.effective', { date: formatDay(terms.effectiveAt, i18n.language) })}
          </span>
        )}
      </div>
      {terms && legal.isPending ? <Skeleton className="h-[420px] rounded-xl" /> : !terms || !body.text ? (
        <p className="text-muted-foreground" data-testid="apply-terms-none">{t('apply.termsStep.none')}</p>
      ) : (
        <div tabIndex={0} role="region" aria-label={t('apply.termsStep.text')} lang={body.lang}
          className="bg-background h-[420px] overflow-auto rounded-xl border px-5 py-4.5 text-[0.9375rem] leading-[1.8]"
          data-testid="apply-terms-text">
          <MarkdownView text={body.text} />
        </div>
      )}
      <label htmlFor={`${id}-agree`} className="flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3.5"
        data-testid="apply-terms-block">
        <Checkbox id={`${id}-agree`} checked={checked} disabled={!terms} data-testid="apply-terms"
          className="mt-0.5 size-5" onCheckedChange={(value) => setChecked(value === true)} />
        <span className="text-[0.9375rem] leading-relaxed">
          {t('apply.termsStep.agree', { n: versionNo ?? '', privacy: '{{privacy}}' }).split('{{privacy}}')
            .map((part, index) => (
              <Fragment key={index}>
                {index > 0 && (
                  <LegalLink kind="PRIVACY" versionNo={privacy?.toAccept} testId="apply-terms-privacy">
                    {t('apply.terms.privacy')}
                  </LegalLink>
                )}
                {part}
              </Fragment>
            ))}
        </span>
      </label>
      {accept.error && (
        <Alert variant="destructive" data-testid="apply-terms-error">
          <AlertDescription>{generalProblem(accept.error, []) ?? tQb('failed')}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <p className="text-muted-foreground flex-1 text-[13px] leading-relaxed" data-testid="apply-terms-note">
          {t('apply.termsStep.note')}
        </p>
        <Button className="h-11.5 shrink-0 self-end rounded-full px-5 sm:self-auto" data-testid="apply-terms-next"
          disabled={!checked || !terms || accept.isPending} aria-busy={accept.isPending || undefined}
          onClick={() => accept.mutate()}>
          {t('apply.termsStep.next')}
        </Button>
      </div>
    </section>
  )
}

/**
 * Board S5b's and S5c's "你的运营商": the operator that reviews, its introduction in the page's language and how to
 * reach it, and why it is this one (the push code the pass came by, or none). Read only: nobody chooses it.
 */
export function OperatorCard({ gate }: { gate: ApplyGate }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const id = useId()
  if (!gate.operatorName) return null
  // An operator's words, as the platform's: in the interface language, else in Chinese (QbTexts.PLATFORM_ORIGINAL).
  const intro = pickText(gate.operatorIntro, i18n.language, PLATFORM_ORIGINAL)
  const contact = gate.operatorContactEmail
    ? gate.operatorContactName
      ? t('apply.operator.contact', { name: gate.operatorContactName, email: gate.operatorContactEmail })
      : t('apply.operator.contactEmail', { email: gate.operatorContactEmail })
    : null
  return (
    <section aria-labelledby={`${id}-name`} data-testid="apply-operator-card"
      className="bg-card flex flex-wrap items-start gap-4 rounded-2xl border px-5 py-5 md:px-6">
      <span aria-hidden data-testid="apply-operator-mark"
        className={cn('flex size-12 shrink-0 items-center justify-center rounded-xl text-xl font-extrabold',
          gate.operatorPlatform ? 'bg-primary text-primary-foreground'
            : 'bg-qb-desk-avatar text-qb-desk-avatar-foreground')}>
        {gate.operatorPlatform ? <Check className="size-6" strokeWidth={3} /> : initialOf(gate.operatorName)}
      </span>
      <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-1.5">
        {/* S0i: why this operator (the beige box on the right before) behind an ⓘ after 「你的运营商」. */}
        {gate.operatorReason ? (
          <WithTip label={t('apply.operator.label')} tip={t(`apply.operator.why.${gate.operatorReason}`)}
            testId="apply-operator-why">
            <span className="text-muted-foreground text-[13px] font-bold">{t('apply.operator.label')}</span>
          </WithTip>
        ) : <span className="text-muted-foreground text-[13px] font-bold">{t('apply.operator.label')}</span>}
        <h2 id={`${id}-name`} className="text-lg font-extrabold" data-testid="apply-operator-name">{gate.operatorName}</h2>
        {intro.text && (
          <p className="text-[0.9375rem] leading-[1.7] whitespace-pre-wrap" lang={intro.lang}
            data-testid="apply-operator-intro">{intro.text}</p>
        )}
        {contact && <p className="text-muted-foreground text-sm" data-testid="apply-operator-contact">{contact}</p>}
      </div>
    </section>
  )
}

/** Who reviews, in a sentence: the operator by name (the platform's own by its name too, as the card says). */
function operatorShort(gate: ApplyGate, platform: string): string {
  return gate.operatorName || platform
}

/**
 * Step ④ now (board S5c): when it was submitted and who reviews, the platform fee credit the pass earned (the frozen
 * amount, credited once approved; not shown when the grants are off), writing quizzes meanwhile, changing the
 * application, the operator and what was submitted.
 */
function Waiting({ gate, sponsor, applied, accepted, onChange }: {
  gate: ApplyGate
  sponsor: Sponsor
  applied: { website: string | null; language: string | null } | null
  accepted: { versionNo: number; acceptedAt: string } | null
  onChange: () => void
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const { email } = useAuth()
  const id = useId()
  // The amount at the pass (frozen), or now before one; only for someone who passed (decision 4).
  const at = gate.passedAt
  const grant = useQuery({ queryKey: [...APPLY_QUERY, 'grant', at], queryFn: () => readGrant(at!),
    enabled: gate.gated && !!at })
  const when = (value: string | null | undefined) => value ? shortDate(new Date(value), i18n.language, true) : ''
  const operator = operatorShort(gate, t('apply.operator.platform'))
  const language = contentLanguageOf(applied?.language ?? '')
  const rows: { key: string; label: string; value: string }[] = [
    { key: 'company', label: t('apply.waiting.rows.company'), value: sponsor.company ?? '' },
    { key: 'contact', label: t('apply.waiting.rows.contact'), value: sponsor.contactName ?? '' },
    { key: 'website', label: t('apply.waiting.rows.website'), value: applied?.website ?? '' },
    { key: 'language', label: t('apply.waiting.rows.language'), value: applied?.language ? tQb(`languages.${language}`) : '' },
    { key: 'intro', label: t('apply.waiting.rows.intro'), value: sponsor.intro ?? '' },
    { key: 'terms', label: t('apply.waiting.rows.terms'), value: accepted
      ? t('apply.waiting.termsValue', { n: accepted.versionNo, time: when(accepted.acceptedAt) }) : '' },
  ].filter((row) => row.value)
  return (
    <>
      <section aria-labelledby={`${id}-title`} data-testid="apply-waiting"
        className="bg-card border-primary flex flex-col gap-4.5 rounded-2xl border-2 p-5 md:p-6">
        <div className="flex flex-col gap-1.5">
          {sponsor.submittedAt && (
            <span className="text-primary text-[13px] font-extrabold" data-testid="apply-waiting-submitted">
              {t('apply.waiting.submitted', { time: when(sponsor.submittedAt) })}
            </span>
          )}
          <h2 id={`${id}-title`} className="text-[1.375rem] font-extrabold" data-testid="apply-waiting-title">
            {t('apply.waiting.title', { operator })}
          </h2>
          <p className="text-[0.9375rem] leading-[1.7]" data-testid="apply-waiting-body">
            {email ? t('apply.waiting.body', { email }) : t('apply.waiting.bodyNoEmail')}
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {grant.data != null && grant.data > 0 && (
            <div className="bg-background flex flex-col gap-1 rounded-xl p-4" data-testid="apply-waiting-grant">
              <span className="text-muted-foreground text-[13px] font-bold">{t('apply.waiting.grantLabel')}</span>
              <span className="flex items-center text-xl font-extrabold">
                {t('apply.waiting.grantTitle', { amount: formatYen(grant.data, i18n.language) })}
                <InfoTip label={t('apply.waiting.grantTitle', { amount: formatYen(grant.data, i18n.language) })}
                  testId="apply-waiting-grant-tip">{t('apply.waiting.grantNote')}</InfoTip>
              </span>
            </div>
          )}
          <div className="bg-background flex flex-col gap-1 rounded-xl p-4" data-testid="apply-waiting-now">
            <span className="text-muted-foreground text-[13px] font-bold">{t('apply.waiting.nowLabel')}</span>
            <span className="flex items-center text-xl font-extrabold">{t('apply.waiting.nowTitle')}
              <InfoTip label={t('apply.waiting.nowTitle')} testId="apply-waiting-now-tip">{t('apply.waiting.nowNote')}</InfoTip>
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button asChild className="h-11.5 rounded-full px-5" data-testid="apply-waiting-write">
            <Link to={QUIZZES_PATH}>{t('apply.waiting.write')}</Link>
          </Button>
          <Button variant="outline" className="rounded-full" data-testid="apply-change" onClick={onChange}>
            {t('apply.waiting.change')}
          </Button>
        </div>
      </section>
      <OperatorCard gate={gate} />
      <section aria-labelledby={`${id}-sent`} data-testid="apply-sent"
        className="bg-card flex flex-col gap-4.5 rounded-2xl border p-5 md:p-6">
        <h2 id={`${id}-sent`} className="text-lg font-extrabold">{t('apply.waiting.sent')}</h2>
        <dl className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
          {rows.map((row) => (
            <Fragment key={row.key}>
              <dt className="text-muted-foreground border-t py-2.5 text-sm">{row.label}</dt>
              <dd className="border-t py-2.5 text-[0.9375rem] whitespace-pre-wrap [overflow-wrap:anywhere]"
                data-testid={`apply-sent-${row.key}`}>{row.value}</dd>
            </Fragment>
          ))}
        </dl>
      </section>
    </>
  )
}

/** The first value given (an empty text counts as none). */
const first = (...values: (string | null | undefined)[]) => values.find((value) => value != null && value !== '') ?? ''

/**
 * Step ③ now (board S5b): the company's details, under the operator's card; the terms accepted at step ② in a grey row
 * (submitting accepts the same versions again, as the application always did); "先保存" and "提交申请". Also the
 * details sent back, and changed during the review (S5c 「改申请」).
 */
function CompanyForm({ sponsor, draft, applied, gate, gated, accepted, onSubmitted }: {
  sponsor: Sponsor | null
  draft: ApplicationDraft | null
  applied: { website: string | null; language: string | null } | null
  gate: ApplyGate
  /** Step ① is shown: the details are ③, else ②. */
  gated: boolean
  accepted: { versionNo: number; acceptedAt: string } | null
  onSubmitted: () => void
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const { displayName: signedUpAs } = useAuth()
  const queryClient = useQueryClient()
  const id = useId()
  const pending = sponsor?.reviewStatus === 'PENDING'
  // Q100 (D-Q100-3): an imported profile package fills the application first; then the saved draft, then what was
  // submitted, then the sign-up name.
  const [imported] = useState(() => (pending ? null : takeApplyDraft()))
  const [displayName, setDisplayName] = useState(() =>
    first(imported?.contactName, draft?.displayName, sponsor?.contactName, signedUpAs))
  const [company, setCompany] = useState(() => first(imported?.company, draft?.company, sponsor?.company))
  // Three languages, package 2 (board S5bi): one name, in any language; the AI fills the others on submitting.
  const [untranslated, setUntranslated] = useState(() =>
    draft?.companyUntranslated ?? sponsor?.companyUntranslated ?? false)
  const [website, setWebsite] = useState(() => first(draft?.website, applied?.website))
  const [language, setLanguage] = useState<ContentLanguage>(() =>
    contentLanguageOf(first(draft?.language, applied?.language) || i18n.language))
  const [intro, setIntro] = useState(() => first(imported?.intro, draft?.intro, sponsor?.intro))
  const [avatar, setAvatar] = useState<string | null>(() => draft?.avatar ?? sponsor?.avatar ?? null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const terms = useMyConsents(LEGAL.sponsorKinds)

  const blank = (text: string) => (text.trim() === '' ? null : text.trim())
  const keep = useMutation({
    mutationFn: () => saveDraft({ displayName: blank(displayName), company: blank(company), website: blank(website),
      language, intro: blank(intro), avatar, companyUntranslated: untranslated }),
    onSuccess: (output) => {
      setSavedAt(output.savedAt)
      void queryClient.invalidateQueries({ queryKey: [...APPLY_QUERY, 'draft'] })
    },
  })
  const submit = useMutation({
    mutationFn: () => {
      const input: SponsorInput & { website: string | null; language: string } = {
        displayName: displayName.trim(), company: company.trim(), intro: blank(intro), avatar,
        baseRevision: sponsor?.revision ?? null, acceptTerms: true, ...acceptedVersions(terms.data),
        website: blank(website), language, companyUntranslated: untranslated,
      }
      return applyAsSponsor(input)
    },
    onSuccess: async () => {
      setSubmitted(true)
      onSubmitted()
      await queryClient.invalidateQueries({ queryKey: CONSENTS_QUERY })
      await queryClient.invalidateQueries({ queryKey: APPLY_QUERY })
      await queryClient.invalidateQueries({ queryKey: SPONSOR_QUERY })
    },
    onError: (error) => {
      // Newer terms took effect meanwhile: the page goes back to step ② with them.
      if (error instanceof ApiError && error.violations.some((v) => v.ruleCode === CODE.termsOutdated)) {
        void queryClient.invalidateQueries({ queryKey: CONSENTS_QUERY })
      }
    },
  })
  const error = submit.error ?? keep.error
  const problem = (field: string) => fieldProblem(error, field)
  const errorId = (field: string) => `${id}-${field}-error`
  const describedBy = (field: string, hint?: string) =>
    [hint, problem(field) ? errorId(field) : undefined].filter(Boolean).join(' ') || undefined
  const invalid = (field: string) => (problem(field) ? true : undefined)
  const errorOf = (field: string) => problem(field)
    && <p id={errorId(field)} className="text-destructive text-sm">{problem(field)}</p>
  const general = generalProblem(error, FIELDS)
  const busy = keep.isPending || submit.isPending

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    setSavedAt(null)
    submit.mutate()
  }

  return (
    <form noValidate onSubmit={onSubmit} data-testid="apply-form"
      className="bg-card flex flex-col gap-5 rounded-xl border p-5 md:p-6">
      <div className="flex flex-col gap-1">
        <h2 className="flex items-center text-lg font-bold">{t(gated ? 'apply.form.title' : 'apply.form.titleNoGate')}
          <InfoTip label={t(gated ? 'apply.form.title' : 'apply.form.titleNoGate')} testId="apply-form-hint">
            {company.trim() ? t('apply.form.hint', { company: company.trim() }) : t('apply.form.hintNoName')}
          </InfoTip>
        </h2>
      </div>
      {sponsor?.reviewStatus === 'REJECTED' && sponsor.rejectReason && (
        <Alert variant="destructive" data-testid="apply-reject-reason">
          <AlertTitle>{t('apply.form.rejectReason')}</AlertTitle>
          <AlertDescription className="whitespace-pre-wrap">{sponsor.rejectReason}</AlertDescription>
        </Alert>
      )}
      {/* Board S5: a square logo with 「换一张」 under it, left of the 2×2 grid (above it on a phone). */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start" data-testid="apply-company-block">
      <div className="flex shrink-0 flex-col gap-2">
        <Label htmlFor={`${id}-avatar`}>{t('apply.form.logo')}</Label>
        <div className="flex flex-col items-start gap-2">
          {avatar ? (
            <FileImage fileId={avatar} variant="w128" alt={t('apply.form.logoAlt')}
              className="size-24 rounded-xl border object-cover" data-testid="apply-logo-image" />
          ) : (
            <Avatar className="size-24 rounded-xl" data-testid="apply-logo-initial">
              <AvatarFallback aria-hidden className="bg-qb-desk-avatar text-qb-desk-avatar-foreground rounded-xl text-3xl font-bold">
                {initialOf(company || displayName)}
              </AvatarFallback>
            </Avatar>
          )}
          {(
            <FileUpload id={`${id}-avatar`} className="[&_label]:rounded-full" accept={AVATAR_TYPES} maxSize={AVATAR_BYTES} maxSizeText="2 MB"
              label={avatar ? t('apply.form.replaceLogo') : t('apply.form.uploadLogo')}
              aria-invalid={invalid('avatar')} aria-describedby={describedBy('avatar')} data-testid="apply-logo"
              onUpload={async (file) => {
                // A neutral name: Takers and other Sponsors read the logo (its metadata is private, Q10b).
                const uploaded = await uploadFile(FILE_POLICY.sponsorAvatar, file, neutralName('avatar', file.name))
                setAvatar(uploaded.fileId ?? null)
              }} />
          )}
        </div>
        {errorOf('avatar')}
      </div>
      <div className="grid min-w-0 flex-1 gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <WithTip label={t('apply.form.company')} testId="apply-company-hint"
            tip={company.trim() ? t('apply.form.companyHint', { company: company.trim() }) : t('apply.form.companyHintNoName')}>
            <Label htmlFor={`${id}-company`}>{t('apply.form.company')}</Label>
          </WithTip>
          <Input id={`${id}-company`} value={company} maxLength={100} autoComplete="organization"
            aria-invalid={invalid('company')} aria-describedby={describedBy('company')}
            data-testid="apply-company" onChange={(event) => setCompany(event.target.value)} />
          {errorOf('company')}
          <div className="flex items-center gap-2">
            <Checkbox id={`${id}-company-untranslated`} checked={untranslated} data-testid="apply-company-untranslated"
              onCheckedChange={(checked) => setUntranslated(checked === true)} />
            <Label htmlFor={`${id}-company-untranslated`} className="font-normal">{t('apply.form.untranslated')}</Label>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-contact`}>{t('apply.form.contact')}</Label>
          <Input id={`${id}-contact`} value={displayName} maxLength={100} autoComplete="name"
            aria-invalid={invalid('displayName')} aria-describedby={describedBy('displayName')}
            data-testid="apply-contact" onChange={(event) => setDisplayName(event.target.value)} />
          {errorOf('displayName')}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-website`}>{t('apply.form.website')}</Label>
          <Input id={`${id}-website`} type="url" inputMode="url" value={website} maxLength={2000}
            placeholder={t('apply.form.websitePlaceholder')} autoComplete="url"
            aria-invalid={invalid('website')} aria-describedby={describedBy('website')} data-testid="apply-website"
            onChange={(event) => setWebsite(event.target.value)} />
          {errorOf('website')}
        </div>
        <div className="flex flex-col gap-2">
          <Label id={`${id}-language-label`}>{t('apply.form.language')}</Label>
          <Select value={language} onValueChange={(value) => setLanguage(value as ContentLanguage)}>
            <SelectTrigger className="w-full" aria-labelledby={`${id}-language-label`} data-testid="apply-language"
              aria-invalid={invalid('language')} aria-describedby={describedBy('language')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CONTENT_LANGUAGES.map((code) => (
                <SelectItem key={code} value={code} data-testid={`apply-language-${code}`}>
                  {tQb(`languages.${code}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errorOf('language')}
        </div>
      </div>
      </div>
      <div className="flex flex-col gap-2">
        <WithTip label={t('apply.form.intro')} tip={t('apply.form.introHint')} testId="apply-intro-hint">
          <Label htmlFor={`${id}-intro`}>{t('apply.form.intro')}</Label>
        </WithTip>
        <Textarea id={`${id}-intro`} value={intro} rows={5} maxLength={INTRO_LENGTH}
          aria-invalid={invalid('intro')} aria-describedby={describedBy('intro')}
          data-testid="apply-intro" onChange={(event) => setIntro(event.target.value)} />
        {errorOf('intro')}
      </div>
      {/* Board S5b: the terms accepted at step ②, one grey row with a filled ✓. */}
      {accepted && (
        <div className="bg-background flex items-center gap-2.5 rounded-xl px-4 py-3.5" data-testid="apply-agreed">
          <span aria-hidden className="bg-primary text-primary-foreground flex size-5 shrink-0 items-center justify-center rounded-sm">
            <Check className="size-3.5" strokeWidth={3} />
          </span>
          <span className="text-[0.9375rem]">
            {t('apply.agreed', { n: accepted.versionNo,
              time: shortDate(new Date(accepted.acceptedAt), i18n.language, true) })}
          </span>
        </div>
      )}
      {errorOf('acceptTerms')}
      {general && (
        <Alert variant="destructive" data-testid="apply-error"><AlertDescription>{general}</AlertDescription></Alert>
      )}
      {(submitted || savedAt) && !busy && (
        <p role="status" className="text-success flex items-center gap-2 text-sm" data-testid="apply-done">
          <CircleCheck aria-hidden className="size-4" />
          {submitted ? t('apply.form.submitted') : t('apply.form.saved', { time: shortDate(new Date(savedAt!), i18n.language, true) })}
        </p>
      )}
      {/* S5, S0i: the buttons on the right; what happens after 「提交申请」 behind an ⓘ after it. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end" data-testid="apply-foot">
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-3">
        {!pending && (
          <Button type="button" variant="outline" className="rounded-full" disabled={busy} aria-busy={keep.isPending || undefined}
            data-testid="apply-save" onClick={() => { setSubmitted(false); keep.mutate() }}>
            {t('apply.form.save')}
          </Button>
        )}
        <Button type="submit" className="h-11.5 rounded-full px-5" disabled={busy || terms.isPending}
          aria-busy={submit.isPending || undefined} data-testid="apply-submit">
          {t('apply.form.submit')}
        </Button>
        <InfoTip label={t('apply.form.submit')} testId="apply-note">
          {gate.operatorName ? t('apply.form.noteOperator', { operator: operatorShort(gate, t('apply.operator.platform')) })
            : t('apply.form.note')}
        </InfoTip>
      </div>
      </div>
    </form>
  )
}
