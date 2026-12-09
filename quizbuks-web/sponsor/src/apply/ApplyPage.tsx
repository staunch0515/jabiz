import { ApiError, i18n, resendVerification, uploadFile, useAuth } from '@jabiz/client'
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Textarea,
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, CircleCheck } from 'lucide-react'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { neutralName } from '../content/api'
import { SPONSOR } from '../messages'
import { ACCOUNT_PATH } from '../pages/AccountPage'
import { SPONSOR_QUERY, useMySponsor } from '../profile/api'
import { takeApplyDraft } from '../profile/transfer'
import { APP_BASE } from '../publishing/paths'
import { applyAsSponsor, CONTENT_LANGUAGES, contentLanguageOf, type ContentLanguage, type Sponsor,
  type SponsorInput } from '../qb/api'
import { CONSENTS_QUERY, LegalLink, useMyConsents } from '../qb/ConsentGate'
import { FileImage } from '../qb/FileImage'
import { CODE, FILE_POLICY, LEGAL } from '../qb/ids'
import { QB } from '../qb/messages'
import { fieldProblem, generalProblem } from '../qb/problems'
import { Link, navigate } from '../qb/router'
import type { ConsentState } from '../qb/legal'
import { acceptedVersions } from '../qb/TermsAgreement'
import { shortDate } from '../rows/RowList'
import { initialOf } from '../shell/SponsorMenu'
import { claimSource, remembered } from '../trial/claim'
import { APPLY_QUERY, readApplied, readApplyGate, readDraft, saveDraft, type ApplicationDraft,
  type ApplyGate } from './api'
import './messages'

export { APPLY_PATH } from './paths'
const HELP_PATH = '/help'

/** `AccountLimits.INTRO_LENGTH`. */
const INTRO_LENGTH = 5_000
const AVATAR_TYPES = 'image/jpeg,image/png'
const AVATAR_BYTES = 2 * 1024 * 1024
const FIELDS = ['displayName', 'company', 'website', 'language', 'intro', 'avatar', 'acceptTerms'] as const

type Mark = 'done' | 'now' | 'next'
interface Step { key: 'verify' | 'gate' | 'company' | 'review'; mark: Mark; sub: string }

/**
 * Where an applicant stands (board S5): the address verified, the gate lit (or none named), the application
 * submitted, sent back. Pure, so the four steps' marks are tested apart from the page.
 */
export function applyStage(verified: boolean, gate: Pick<ApplyGate, 'gated' | 'open'> | undefined,
  status: Sponsor['reviewStatus'] | 'NONE'): 'verify' | 'gate' | 'company' | 'review' {
  if (status === 'PENDING') return 'review'
  if (!verified) return 'verify'
  if (status !== 'REJECTED' && gate && gate.gated && !gate.open) return 'gate'
  return 'company'
}

const ORDER = ['verify', 'gate', 'company', 'review'] as const

function markOf(step: (typeof ORDER)[number], stage: (typeof ORDER)[number]): Mark {
  const at = ORDER.indexOf(stage)
  const here = ORDER.indexOf(step)
  // A gate that names nothing, or one lit, is done once the address is.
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
    <header className="bg-background sticky top-0 z-30 border-b" data-testid="apply-header">
      <div className="mx-auto flex min-h-16 w-full max-w-[1360px] items-center gap-3 px-4 md:px-7">
        <span data-testid="wordmark" className="font-desk-serif truncate text-base font-bold md:text-[1.1875rem]">
          {t('brand')}
        </span>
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
                <span className="hidden items-center gap-1 text-[0.9375rem] font-semibold md:inline-flex">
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
 * The application to become a Sponsor (Q119h, board S5): the four steps (sign up and verify, light "成为发起方",
 * the company's details, the operator's review), the one that is now drawn as current, and the company's details as
 * a card under them. Before approval the root leads here; approved, the root leads home (`App.tsx`).
 */
export function ApplyPage({ onSignOut }: { onSignOut: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const { emailVerified, email } = useAuth()
  const sponsor = useMySponsor()
  const trialKey = remembered()
  const gate = useQuery({ queryKey: [...APPLY_QUERY, 'gate', trialKey], queryFn: () => readApplyGate(trialKey) })
  // The draft and the onboarding's own fields only once the address is verified (both need it).
  const draft = useQuery({ queryKey: [...APPLY_QUERY, 'draft'], queryFn: readDraft, enabled: !!emailVerified })
  const applied = useQuery({ queryKey: [...APPLY_QUERY, 'applied'], queryFn: readApplied,
    enabled: !!sponsor.data })

  const loading = sponsor.isPending || gate.isPending || (!!emailVerified && draft.isPending)
    || (!!sponsor.data && applied.isPending)
  const status = sponsor.data?.reviewStatus ?? 'NONE'
  const stage = applyStage(!!emailVerified, gate.data, status)
  // 已合格 only once ② is done: while it is still 之后 (the address not verified) it says what it asks.
  // Board S5 「答 5 题」: the number from the publication when there is one, else "a few".
  const questions = gate.data?.questions ?? null
  // S-5: with no gate (none configured, or it names nothing) step ② does not apply and is not shown (it said 「✓ 完成 ·
  // 点亮「成为发起方」 · 现在不用点亮」); the steps after it move up.
  const gated = !!gate.data?.gated
  const gateSub = !gated ? ''
    : gate.data?.open && markOf('gate', stage) === 'done'
      ? (questions ? t('apply.sub.gatePassedCount', { count: questions }) : t('apply.sub.gatePassed'))
      : (questions ? t('apply.sub.gateCount', { count: questions }) : t('apply.sub.gate'))
  const steps = ([
    { key: 'verify', mark: markOf('verify', stage), sub: emailVerified ? (email ?? '')
      : t('apply.sub.verifyNot', { email: email ?? '' }) },
    { key: 'gate', mark: markOf('gate', stage), sub: gateSub },
    { key: 'company', mark: markOf('company', stage),
      sub: status === 'REJECTED' ? t('apply.sub.companyRejected') : t('apply.sub.company') },
    { key: 'review', mark: markOf('review', stage), sub: status === 'PENDING' && sponsor.data?.submittedAt
      ? t('apply.sub.reviewSince', { time: shortDate(new Date(sponsor.data.submittedAt), i18n.language, true) }) : t('apply.sub.review') },
  ] satisfies Step[]).filter((step) => gated || step.key !== 'gate')

  return (
    <div className="bg-background min-h-svh" data-testid="apply-page" data-stage={loading ? 'loading' : stage}>
      <ApplyHeader onSignOut={onSignOut} />
      <main className="mx-auto flex w-full max-w-[960px] flex-col gap-6 px-4 py-6 md:px-7 md:py-10">
        <h1 data-slot="page-title" className="font-desk-serif text-2xl font-bold md:text-[1.75rem]">
          {t('apply.title')}
        </h1>
        {loading ? <ApplyLoading /> : sponsor.isError || gate.isError ? (
          <Alert variant="destructive" data-testid="apply-failed"><AlertDescription>{tQb('failed')}</AlertDescription></Alert>
        ) : (
          <>
            <StepList steps={steps} gated={gated} />
            {stage === 'verify' && <VerifyCard email={email ?? ''} />}
            {stage === 'gate' && <GateCard publicationId={gate.data?.publicationId ?? null} />}
            {stage !== 'verify' && (
              <CompanyForm key={status} sponsor={sponsor.data ?? null} draft={draft.data ?? null}
                applied={applied.data ?? null} operatorName={gate.data?.operatorName ?? null}
                canSubmit={stage !== 'gate'} gated={gated} />
            )}
          </>
        )}
      </main>
    </div>
  )
}

/** Grey placeholders in the shape of the steps and the form (no spinner). */
function ApplyLoading() {
  return (
    <div className="flex flex-col gap-6" data-testid="apply-loading" aria-busy="true">
      <div className="grid gap-3 md:grid-cols-4">
        {[0, 1, 2, 3].map((n) => <Skeleton key={n} className="h-20 rounded-xl" />)}
      </div>
      <Skeleton className="h-96 rounded-xl" />
    </div>
  )
}

function StepList({ steps, gated }: { steps: Step[]; gated: boolean }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <ol aria-label={t('apply.steps')} className={cn('grid gap-3', gated ? 'md:grid-cols-4' : 'md:grid-cols-3')}
      data-testid="apply-steps">
      {steps.map((step) => (
        <li key={step.key} data-testid={`apply-step-${step.key}`} data-mark={step.mark}
          aria-current={step.mark === 'now' ? 'step' : undefined}
          className={cn('flex flex-col gap-1 rounded-xl px-4 py-3',
            step.mark === 'done' && 'bg-card border',
            step.mark === 'now' && 'bg-card border-primary border-2',
            step.mark === 'next' && 'border border-dashed')}>
          <span className={cn('text-[13px] font-semibold', step.mark === 'done' ? 'text-primary'
            : step.mark === 'now' ? 'text-foreground' : 'text-muted-foreground')}>
            {t(`apply.mark.${step.mark}`)}
          </span>
          <span className={cn('text-[0.9375rem] font-bold', step.mark === 'next' && 'text-muted-foreground')}>
            {!gated && (step.key === 'company' || step.key === 'review')
              ? t(`apply.stepNoGate.${step.key}`) : t(`apply.step.${step.key}`)}
          </span>
          {/* The whole address, wrapped where it must (S5: 「还没验证：chen@yunling-te…」 was cut). */}
          <span className="text-muted-foreground text-[13px] [overflow-wrap:anywhere]" data-testid={`apply-step-${step.key}-sub`}>
            {step.sub}
          </span>
        </li>
      ))}
    </ol>
  )
}

function Panel({ testId, title, children }: { testId: string; title: string; children: ReactNode }) {
  return (
    <section data-testid={testId} className="bg-card flex flex-col gap-3 rounded-xl border p-5 md:p-6">
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </section>
  )
}

/** Step ① now (board S2 ①'s card): the mail went to the address; send it again. */
function VerifyCard({ email }: { email: string }) {
  const { t } = useTranslation(SPONSOR)
  const [sent, setSent] = useState(false)
  const resend = useMutation({ mutationFn: () => resendVerification(email), onSuccess: () => setSent(true) })
  return (
    <Panel testId="apply-verify" title={t('apply.verify.title')}>
      <p className="text-muted-foreground">{t('apply.verify.body', { email })}</p>
      {sent ? <p role="status" className="text-sm" data-testid="apply-verify-sent">{t('apply.verify.sent')}</p> : (
        <Button variant="outline" className="self-start rounded-full" disabled={resend.isPending || !email}
          data-testid="apply-verify-resend" onClick={() => resend.mutate()}>
          {t('apply.verify.resend')}
        </Button>
      )}
    </Panel>
  )
}

/**
 * S5: "I have read and agree to the Sponsor terms (version N) and the privacy policy", one line with both texts linked
 * inside it, the version being the one in effect (`qb.me.consents`) that the submission accepts.
 */
function ApplyTerms({ id, rows, checked, onChange, invalid, describedBy }: {
  id: string
  rows: readonly ConsentState[]
  checked: boolean
  onChange: (checked: boolean) => void
  invalid?: boolean
  describedBy?: string
}) {
  const { t } = useTranslation(SPONSOR)
  const terms = rows.find((row) => row.kind === 'TERMS_SPONSOR')
  const privacy = rows.find((row) => row.kind === 'PRIVACY')
  return (
    <div className="flex items-start gap-2" data-testid="apply-terms-block">
      <Checkbox id={id} checked={checked} data-testid="apply-terms" aria-invalid={invalid} aria-describedby={describedBy}
        onCheckedChange={(value) => onChange(value === true)} />
      <Label htmlFor={id} className="block leading-snug font-normal">
        {/* The sentence with its two places for the links, as each language orders them. */}
        {t('apply.terms.agree', { terms: '{{terms}}', privacy: '{{privacy}}' }).split(/(\{\{terms\}\}|\{\{privacy\}\})/)
          .map((part, index) => part === '{{terms}}' ? (
            <LegalLink key={index} kind="TERMS_SPONSOR" versionNo={terms?.versionNo} testId="apply-terms-sponsor">
              {terms ? t('apply.terms.sponsorVersion', { n: terms.versionNo }) : t('apply.terms.sponsor')}
            </LegalLink>
          ) : part === '{{privacy}}' ? (
            <LegalLink key={index} kind="PRIVACY" versionNo={privacy?.versionNo} testId="apply-terms-privacy">
              {t('apply.terms.privacy')}
            </LegalLink>
          ) : part)}
      </Label>
    </div>
  )
}

/** Step ② now: the App's publication bound to the gate's node, to answer and light it. */
function GateCard({ publicationId }: { publicationId: string | null }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <Panel testId="apply-gate" title={t('apply.gate.title')}>
      <p className="text-muted-foreground">{t('apply.gate.body')}</p>
      {publicationId ? (
        <Button asChild className="self-start rounded-full" data-testid="apply-gate-start">
          <a href={`${APP_BASE}p/${encodeURIComponent(publicationId)}`}>{t('apply.gate.start')}</a>
        </Button>
      ) : <p className="text-sm" data-testid="apply-gate-none">{t('apply.gate.none')}</p>}
    </Panel>
  )
}

/** The first value given (an empty text counts as none). */
const first = (...values: (string | null | undefined)[]) => values.find((value) => value != null && value !== '') ?? ''

function CompanyForm({ sponsor, draft, applied, operatorName, canSubmit, gated }: {
  sponsor: Sponsor | null
  draft: ApplicationDraft | null
  applied: { website: string | null; language: string | null } | null
  operatorName: string | null
  /** False while step ② is not done: the details can be saved, not submitted. */
  canSubmit: boolean
  /** Step ② is shown (S-5): the details are ③, else ②. */
  gated: boolean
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
  const [editing, setEditing] = useState(!pending)
  const [displayName, setDisplayName] = useState(() =>
    first(imported?.contactName, draft?.displayName, sponsor?.contactName, signedUpAs))
  const [company, setCompany] = useState(() => first(imported?.company, draft?.company, sponsor?.company))
  const [website, setWebsite] = useState(() => first(draft?.website, applied?.website))
  const [language, setLanguage] = useState<ContentLanguage>(() =>
    contentLanguageOf(first(draft?.language, applied?.language) || i18n.language))
  const [intro, setIntro] = useState(() => first(imported?.intro, draft?.intro, sponsor?.intro))
  const [avatar, setAvatar] = useState<string | null>(() => draft?.avatar ?? sponsor?.avatar ?? null)
  const [acceptTerms, setAcceptTerms] = useState(false)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const terms = useMyConsents(LEGAL.sponsorKinds, editing)

  const blank = (text: string) => (text.trim() === '' ? null : text.trim())
  const keep = useMutation({
    mutationFn: () => saveDraft({ displayName: blank(displayName), company: blank(company), website: blank(website),
      language, intro: blank(intro), avatar }),
    onSuccess: (output) => {
      setSavedAt(output.savedAt)
      void queryClient.invalidateQueries({ queryKey: [...APPLY_QUERY, 'draft'] })
    },
  })
  const submit = useMutation({
    mutationFn: () => {
      const input: SponsorInput & { website: string | null; language: string } = {
        displayName: displayName.trim(), company: company.trim(), intro: blank(intro), avatar,
        baseRevision: sponsor?.revision ?? null, acceptTerms, ...acceptedVersions(terms.data),
        trialKey: remembered(), website: blank(website), language,
      }
      return applyAsSponsor(input)
    },
    onSuccess: async () => {
      setSubmitted(true)
      setAcceptTerms(false)
      void claimSource()
      await queryClient.invalidateQueries({ queryKey: CONSENTS_QUERY })
      await queryClient.invalidateQueries({ queryKey: APPLY_QUERY })
      await queryClient.invalidateQueries({ queryKey: SPONSOR_QUERY })
    },
    onError: (error) => {
      if (error instanceof ApiError && error.violations.some((v) => v.ruleCode === CODE.termsOutdated)) {
        setAcceptTerms(false)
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
  const readOnly = !editing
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
        <h2 className="text-lg font-bold">{t(gated ? 'apply.form.title' : 'apply.form.titleNoGate')}</h2>
        <p className="text-muted-foreground text-sm" data-testid="apply-form-hint">
          {company.trim() ? t('apply.form.hint', { company: company.trim() }) : t('apply.form.hintNoName')}
        </p>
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
          {!readOnly && (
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
          <Label htmlFor={`${id}-company`}>{t('apply.form.company')}</Label>
          <Input id={`${id}-company`} value={company} maxLength={100} autoComplete="organization" readOnly={readOnly}
            aria-invalid={invalid('company')} aria-describedby={describedBy('company')} data-testid="apply-company"
            onChange={(event) => setCompany(event.target.value)} />
          {errorOf('company')}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-contact`}>{t('apply.form.contact')}</Label>
          <Input id={`${id}-contact`} value={displayName} maxLength={100} autoComplete="name" readOnly={readOnly}
            aria-invalid={invalid('displayName')} aria-describedby={describedBy('displayName')}
            data-testid="apply-contact" onChange={(event) => setDisplayName(event.target.value)} />
          {errorOf('displayName')}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-website`}>{t('apply.form.website')}</Label>
          <Input id={`${id}-website`} type="url" inputMode="url" value={website} maxLength={2000} readOnly={readOnly}
            placeholder={t('apply.form.websitePlaceholder')} autoComplete="url"
            aria-invalid={invalid('website')} aria-describedby={describedBy('website')} data-testid="apply-website"
            onChange={(event) => setWebsite(event.target.value)} />
          {errorOf('website')}
        </div>
        <div className="flex flex-col gap-2">
          <Label id={`${id}-language-label`}>{t('apply.form.language')}</Label>
          <Select value={language} disabled={readOnly} onValueChange={(value) => setLanguage(value as ContentLanguage)}>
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
        <Label htmlFor={`${id}-intro`}>{t('apply.form.intro')}</Label>
        <Textarea id={`${id}-intro`} value={intro} rows={5} maxLength={INTRO_LENGTH} readOnly={readOnly}
          aria-invalid={invalid('intro')} aria-describedby={describedBy('intro', `${id}-intro-hint`)}
          data-testid="apply-intro" onChange={(event) => setIntro(event.target.value)} />
        <p id={`${id}-intro-hint`} className="text-muted-foreground text-sm">{t('apply.form.introHint')}</p>
        {errorOf('intro')}
      </div>
      {/* Board S5: one grey row, the consent on the left and the operator that will review at its right end. */}
      {(editing || operatorName) && (
        <div className="bg-muted/60 flex flex-col gap-2 rounded-xl px-4 py-3" data-testid="apply-consent-row">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            {editing && (
              <ApplyTerms id={`${id}-terms`} rows={terms.data ?? []} checked={acceptTerms} onChange={setAcceptTerms}
                invalid={invalid('acceptTerms')} describedBy={describedBy('acceptTerms')} />
            )}
            {operatorName && (
              <p className="text-muted-foreground ms-auto text-sm" data-testid="apply-operator">
                {t('apply.form.operator', { name: operatorName })}
              </p>
            )}
          </div>
          {editing && errorOf('acceptTerms')}
        </div>
      )}
      {general && (
        <Alert variant="destructive" data-testid="apply-error"><AlertDescription>{general}</AlertDescription></Alert>
      )}
      {(submitted || savedAt) && !busy && (
        <p role="status" className="text-success flex items-center gap-2 text-sm" data-testid="apply-done">
          <CircleCheck aria-hidden className="size-4" />
          {submitted ? t('apply.form.submitted') : t('apply.form.saved', { time: shortDate(new Date(savedAt!), i18n.language, true) })}
        </p>
      )}
      {/* S5: the note on the left of the buttons, one row on a wide screen. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" data-testid="apply-foot">
      <p className="text-muted-foreground text-sm" data-testid="apply-note">{t('apply.form.note')}</p>
      <div className="flex shrink-0 flex-wrap justify-end gap-3">
        {readOnly ? (
          <Button type="button" variant="outline" className="rounded-full" data-testid="apply-change" onClick={() => setEditing(true)}>
            {t('apply.form.change')}
          </Button>
        ) : (
          <>
            {!pending && (
              <Button type="button" variant="outline" className="rounded-full" disabled={busy} aria-busy={keep.isPending || undefined}
                data-testid="apply-save" onClick={() => { setSubmitted(false); keep.mutate() }}>
                {t('apply.form.save')}
              </Button>
            )}
            <Button type="submit" className="rounded-full" disabled={busy || !canSubmit || terms.isPending}
              aria-busy={submit.isPending || undefined} data-testid="apply-submit">
              {t('apply.form.submit')}
            </Button>
          </>
        )}
      </div>
      </div>
    </form>
  )
}
