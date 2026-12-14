import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import {
  Alert,
  AlertDescription,
  ApprovalPanel,
  Button,
  Checkbox,
  DescriptionList,
  Input,
  Label,
  notify,
  EXTENSION_NAMESPACE,
  FilePreview,
  MarkdownView,
  PageHeader,
  PageState,
  UserName,
  useAuth,
  type DescriptionItem,
} from '@jabiz/admin'
import { readSponsor, readUser, type CompanyNames, type Sponsor, type SponsorChange } from './api'
import { readSponsorAsOperator } from './operator-api'
import { readRewardDefaults, readSponsorMethods, REWARD_METHODS, setSponsorMethods, type RewardMethod } from './reward-api'
import { AVATAR_VARIANTS, DICTIONARY, isUserId, PATH, PERMISSION, SPONSOR_PENDING } from './ids'
import { AfterDecision, LoadFailed, Section, StatusBadge } from './components'
import { SponsorAssets } from './SponsorAssets'
import { SponsorClosure } from './SponsorClosure'
import { SponsorFeeAccount } from './SponsorFeeAccount'
import { SponsorVerificationLine } from './SponsorVerificationLine'
import { SponsorPackageImports } from './SponsorPackageImports'
import { QUEUE, useAfterDecision, useLabels, when } from './hooks'

const AVATAR = { image: true, variants: AVATAR_VARIANTS }
const linkClass = 'text-primary font-medium underline-offset-4 hover:underline'

/**
 * The reward methods the sponsor may publish with (Q22, `QB_SPONSOR_REWARD_METHODS_SET`): the platform's Kudos alone
 * until an administrator allows cash or prizes, which the sponsor hands over themselves. Shown to everyone who sees
 * the sponsor; changed only with the permission.
 */
function RewardMethods({ userId }: { userId: string }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const { can } = useAuth()
  const id = useId()
  const queryClient = useQueryClient()
  const methodLabel = useLabels(DICTIONARY.rewardMethod)
  const setting = useQuery({ queryKey: ['qb-ext', 'sponsor-methods', userId], queryFn: () => readSponsorMethods(userId) })
  // Q28: without a setting of their own, the sponsor has the parameter's methods.
  const defaults = useQuery({ queryKey: ['qb-ext', 'reward-defaults'], queryFn: readRewardDefaults, staleTime: 60_000 })
  const current = setting.data?.methods ?? defaults.data?.methods ?? ['PLATFORM']
  const [chosen, setChosen] = useState<RewardMethod[] | null>(null)
  const [note, setNote] = useState('')
  const methods = chosen ?? current
  const save = useMutation({
    mutationFn: () => setSponsorMethods(userId, methods, note),
    onSuccess: async () => {
      notify.success(t('reward.methods.saved'))
      setChosen(null)
      setNote('')
      await queryClient.invalidateQueries({ queryKey: ['qb-ext', 'sponsor-methods', userId] })
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (methods.length > 0 && !save.isPending) save.mutate()
  }
  const toggle = (method: RewardMethod, on: boolean) =>
    setChosen(REWARD_METHODS.filter((m) => (m === method ? on : methods.includes(m))))
  if (setting.isError) return <LoadFailed error={setting.error} onRetry={() => void setting.refetch()} />
  if (setting.isPending || defaults.isPending) {
    return <Section title={t('reward.methods.title')} testId="sponsor-methods" children={null} />
  }
  return (
    <Section title={t('reward.methods.title')} testId="sponsor-methods">
      <p className="text-muted-foreground text-sm">{t('reward.methods.hint')}</p>
      <p className="text-sm" data-testid="sponsor-methods-current">
        {t(setting.data ? 'reward.methods.current' : 'reward.methods.byDefault', { methods: current.map(methodLabel).join(', ') })}
        {setting.data?.setBy && (
          <span className="text-muted-foreground"> · {t('reward.methods.setBy')} <UserName id={setting.data.setBy} />
            {setting.data.setAt ? `, ${when(setting.data.setAt)}` : ''}</span>
        )}
      </p>
      {can(PERMISSION.rewardMethods) ? (
        <form noValidate className="flex flex-col gap-3" onSubmit={submit}>
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">{t('reward.methods.title')}</legend>
            {REWARD_METHODS.map((method) => (
              <div key={method} className="flex items-center gap-2">
                <Checkbox id={`${id}-${method}`} checked={methods.includes(method)}
                  data-testid={`sponsor-method-${method}`} onCheckedChange={(value) => toggle(method, value === true)} />
                <Label htmlFor={`${id}-${method}`} className="font-normal">{methodLabel(method)}</Label>
              </div>
            ))}
          </fieldset>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-note`}>{t('reward.methods.note')}</Label>
            <Input id={`${id}-note`} value={note} maxLength={500} aria-describedby={`${id}-note-hint`}
              data-testid="sponsor-methods-note" onChange={(event) => setNote(event.target.value)} />
            <p id={`${id}-note-hint`} className="text-muted-foreground text-sm">{t('reward.methods.noteHint')}</p>
          </div>
          {methods.length === 0 && <p className="text-destructive text-sm">{t('reward.methods.none')}</p>}
          {save.isError && (
            <Alert variant="destructive"><AlertDescription>{save.error instanceof Error ? save.error.message : String(save.error)}</AlertDescription></Alert>
          )}
          <div>
            <Button type="submit" size="sm" disabled={save.isPending || methods.length === 0}
              aria-busy={save.isPending || undefined} data-testid="sponsor-methods-save">
              {t('reward.methods.save')}
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-muted-foreground text-sm">{t('reward.methods.notAllowed')}</p>
      )}
    </Section>
  )
}

/**
 * Three languages, package 2 (boards S33i, S5bi): the company as written, then each other language's name, the AI's
 * marked 「AI」 (reviewed with the rest); or that it is the same in every language.
 */
function CompanyNamesView({ company, names, notSet }: {
  company: string | null
  names?: CompanyNames
  notSet: string
}) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const language = (code: string) => t(`preview.languages.${code}`, { defaultValue: code })
  return (
    <span className="flex flex-col gap-0.5" data-testid="sponsor-company-names">
      <span>{company ?? notSet}</span>
      {names?.untranslated && (
        <span className="text-muted-foreground text-xs" data-testid="sponsor-company-untranslated">
          {t('sponsor.companyUntranslated')}
        </span>
      )}
      {!names?.untranslated && names?.rows.map((row) => (
        <span key={row.language} className="text-sm" data-testid={`sponsor-company-${row.language}`}>
          <span className="text-muted-foreground">{language(row.language)}：</span>
          <span lang={row.language}>{row.text}</span>
          {row.ai && <span className="text-muted-foreground ml-1 rounded border px-1 text-xs"
            data-testid="sponsor-company-ai">{t('sponsor.companyAi')}</span>}
        </span>
      ))}
    </span>
  )
}

function sameNames(a?: CompanyNames, b?: CompanyNames): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
}

/**
 * Q119k (board S33): an approved sponsor's change of name, logo and introduction beside the approved values, and the
 * decision on it while it waits (the same subject and panel as the application's).
 */
function ChangeSection({ sponsor, change, onDecided }: {
  sponsor: Sponsor
  change: SponsorChange
  onDecided: (status: string) => void
}) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const { can } = useAuth()
  const notSet = t('common.notSet')
  const pending = change.status === SPONSOR_PENDING && !!change.requestId
  const languages = [...new Set([...Object.keys(sponsor.introTranslations), ...Object.keys(change.introTranslations)])]
  const row = (key: string, label: string, now: ReactNode, proposed: ReactNode, same: boolean) => (
    <div key={key} className="grid gap-2 border-t py-3 md:grid-cols-[10rem_1fr_1fr]" data-testid={`sponsor-change-${key}`}
      data-changed={same ? undefined : 'true'}>
      <h3 className="font-semibold">{label}</h3>
      <div><p className="text-muted-foreground text-xs">{t('sponsor.change.now')}</p>{now}</div>
      <div>
        <p className="text-muted-foreground text-xs">{t('sponsor.change.proposed')}</p>
        {same ? <p className="text-muted-foreground text-sm">{t('sponsor.change.unchanged')}</p> : proposed}
      </div>
    </div>
  )
  const text = (value: string | null) => value ? <MarkdownView text={value} /> : <p className="text-muted-foreground text-sm">{notSet}</p>
  const avatar = (id: string | null) => id ? <FilePreview fileId={id} field={AVATAR} width={96} />
    : <p className="text-muted-foreground text-sm">{t('sponsor.noAvatar')}</p>
  return (
    <Section title={t('sponsor.change.title')} testId="sponsor-change">
      <p className="text-sm" data-testid="sponsor-change-state">
        {pending ? t('sponsor.change.pending', { when: when(change.submittedAt) })
          : t('sponsor.change.rejected', { when: when(change.submittedAt), reason: change.rejectReason ?? '' })}
      </p>
      <div>
        {row('company', t('sponsor.company'),
          <CompanyNamesView company={sponsor.company} names={sponsor.companyNames} notSet={notSet} />,
          <CompanyNamesView company={change.company} names={change.companyNames} notSet={notSet} />,
          sponsor.company === change.company && sameNames(sponsor.companyNames, change.companyNames))}
        {row('avatar', t('sponsor.avatar'), avatar(sponsor.avatar), avatar(change.avatar), sponsor.avatar === change.avatar)}
        {row('intro', t('sponsor.intro'), text(sponsor.intro), text(change.intro), sponsor.intro === change.intro)}
        {languages.map((language) => {
          const now = sponsor.introTranslations[language]?.intro ?? null
          const proposed = change.introTranslations[language]?.intro ?? null
          return row(`intro-${language}`,
            t('sponsor.introIn', { language: t(`preview.languages.${language}`, { defaultValue: language }) }),
            <div lang={language}>{text(now)}</div>, <div lang={language}>{text(proposed)}</div>, now === proposed)
        })}
      </div>
      {pending && (can(PERMISSION.reviewSponsor)
        ? <ApprovalPanel requestId={change.requestId!} onDecided={onDecided} />
        : <p className="text-muted-foreground text-sm">{t('sponsor.notAllowed')}</p>)}
    </Section>
  )
}

/**
 * A sponsor's application as the reviewer decides it (P-09): the contact name, company, introduction and picture the
 * approval is bound to, when the terms were accepted, and the account's address and whether it is verified. The
 * decision is the platform's `ApprovalPanel`, offered while the application waits; afterwards the page reads again
 * until the state follows it. Below, the reward methods (Q22) and, for readers of publications, the Sponsor's asset
 * library (F-C1d), read only.
 */
export default function SponsorReviewPage() {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const { userId = '' } = useParams()
  const { can } = useAuth()
  const queryClient = useQueryClient()
  const after = useAfterDecision()
  const statusLabel = useLabels(DICTIONARY.sponsorReviewStatus)
  // Q48a: an operator reads the onboarding and the address through its own template (no user's profile).
  const operator = !can(PERMISSION.usersRead) && can(PERMISSION.operatorUse)
  const sponsor = useQuery({
    queryKey: ['qb-ext', 'sponsor', userId, operator],
    queryFn: async () => (operator ? (await readSponsorAsOperator(userId))?.sponsor ?? null : readSponsor(userId)),
    refetchInterval: (query) => after.interval(query.state.data?.reviewStatus === SPONSOR_PENDING
      || query.state.data?.change?.status === SPONSOR_PENDING),
    refetchOnWindowFocus: false,
  })
  const user = useQuery({
    queryKey: ['qb-ext', 'user', userId, operator],
    queryFn: async () => {
      if (!operator) return readUser(userId)
      const read = await readSponsorAsOperator(userId)
      return read ? { email: read.email, emailVerified: read.emailVerified } : null
    },
    enabled: isUserId(userId),
  })

  const back = (
    <Button variant="ghost" size="sm" asChild>
      <Link to={`${PATH.reviews}?tab=sponsors`}><ArrowLeft aria-hidden />{t('sponsor.back')}</Link>
    </Button>
  )
  if (sponsor.isPending) return <PageState kind="loading" />
  if (sponsor.isError) return <LoadFailed error={sponsor.error} onRetry={() => void sponsor.refetch()} />
  if (!sponsor.data) {
    return <div className="flex flex-col gap-4">{back}<PageState kind="notFound" description={t('sponsor.notFound')} /></div>
  }
  const s = sponsor.data
  const pending = s.reviewStatus === SPONSOR_PENDING && !!s.approvalRequestId
  const notSet = t('common.notSet')
  const email = user.data?.email
    ? `${user.data.email} (${user.data.emailVerified ? t('sponsor.verified') : t('sponsor.notVerified')})`
    : notSet
  const items: DescriptionItem[] = [
    { key: 'contactName', label: t('sponsor.contactName'), value: s.contactName ?? notSet },
    { key: 'company', label: t('sponsor.company'),
      value: <CompanyNamesView company={s.company} names={s.companyNames} notSet={notSet} /> },
    { key: 'email', label: t('sponsor.email'), value: <span data-testid="sponsor-email">{email}</span> },
    { key: 'terms', label: t('sponsor.termsAcceptedAt'), value: when(s.termsAcceptedAt) || notSet },
    { key: 'submittedAt', label: t('sponsor.submittedAt'), value: when(s.submittedAt) || notSet },
    ...(s.approvedAt ? [{ key: 'approvedAt', label: t('sponsor.approvedAt'), value: when(s.approvedAt) }] : []),
    ...(s.rejectReason ? [{ key: 'reason', label: t('sponsor.rejectReason'), value: s.rejectReason }] : []),
  ]

  const decided = (status: string) => {
    after.decide(status)
    void sponsor.refetch()
    void queryClient.invalidateQueries({ queryKey: QUEUE.sponsors })
  }
  let decision
  if (after.decided && (pending || after.levelOnly)) {
    decision = <AfterDecision after={after} onRetry={() => {
      after.retry()
      void sponsor.refetch()
    }} />
  } else if (!pending) {
    decision = <p data-testid="sponsor-not-pending">{t('sponsor.notPending', { status: statusLabel(s.reviewStatus) })}</p>
  } else if (!can(PERMISSION.reviewSponsor)) {
    decision = <p className="text-muted-foreground text-sm">{t('sponsor.notAllowed')}</p>
  } else {
    decision = <ApprovalPanel requestId={s.approvalRequestId!} onDecided={decided} />
  }

  return (
    <div className="flex flex-col gap-4" data-testid="sponsor-review" data-status={s.reviewStatus}>
      <div>{back}</div>
      <PageHeader
        title={s.company ?? s.contactName ?? <UserName id={userId} />}
        className="pb-0"
        description={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {!operator && (
              <Link to={PATH.user(userId)} className={linkClass} data-testid="sponsor-summary">{t('sponsor.summary')}</Link>
            )}
            <StatusBadge code={s.reviewStatus} label={statusLabel(s.reviewStatus)} testId="sponsor-status" />
          </span>
        }
      />
      <Section title={t('sponsor.application')} testId="sponsor-application">
        <DescriptionList items={items} columns={2} />
        <div className="flex flex-col gap-1">
          <h3 className="font-semibold">{t('sponsor.avatar')}</h3>
          {s.avatar ? <FilePreview fileId={s.avatar} field={AVATAR} width={128} />
            : <p className="text-muted-foreground text-sm">{t('sponsor.noAvatar')}</p>}
        </div>
        <div className="flex flex-col gap-1" data-testid="sponsor-intro">
          <h3 className="font-semibold">{t('sponsor.intro')}</h3>
          {s.intro ? <MarkdownView text={s.intro} /> : <p className="text-muted-foreground text-sm">{notSet}</p>}
        </div>
        {/* Q73c: the introduction in other languages, part of what is approved. */}
        {Object.entries(s.introTranslations).filter(([, texts]) => texts.intro).map(([language, texts]) => (
          <div key={language} className="flex flex-col gap-1" data-testid="sponsor-intro-translation">
            <h3 className="font-semibold">
              {t('sponsor.introIn', { language: t(`preview.languages.${language}`, { defaultValue: language }) })}
            </h3>
            <div lang={language}><MarkdownView text={texts.intro} /></div>
          </div>
        ))}
      </Section>
      {s.change && <ChangeSection sponsor={s} change={s.change} onDecided={decided} />}
      <Section title={t('publication.decision')} testId="sponsor-decision">{decision}</Section>
      {/* F-M3: the Sponsor's company verification now, with a link to its verifications. */}
      {can(PERMISSION.verificationRead) && <SponsorVerificationLine userId={userId} />}
      <RewardMethods userId={userId} />
      {/* F-C1d: the Sponsor's asset library, read only, for support (an operator's: its own Sponsors'). */}
      {can(PERMISSION.publicationRead) && <SponsorAssets userId={userId} />}
      {/* F-M1: the account that pays the platform's fees, read only: finance's, or an operator's own Sponsors'. */}
      {(operator || can(PERMISSION.financeRead)) && <SponsorFeeAccount userId={userId} operator={operator} />}
      {/* F-M15 b: the wind-up after the account was deleted (headquarters' finance; nothing without one). */}
      {!operator && can(PERMISSION.financeRead) && <SponsorClosure userId={userId} />}
      {/* F-C4: the Sponsor's imports of sponsor packages, read only (an operator's: its own Sponsors'). */}
      {can(PERMISSION.publicationRead) && <SponsorPackageImports userId={userId} />}
    </div>
  )
}
