import { useAuth } from '@jabiz/client'
import { Badge, Button, Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { Check, Circle } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { useMySponsor, readYourOperator, YOUR_OPERATOR_QUERY } from '../profile/api'
import { TransferTools, useTransferTools } from '../profile/TransferTools'
import { Link } from '../qb/router'
import { readVerification, VERIFICATION_PATH, VERIFICATION_QUERY } from '../verification/api'
import { FeaturesSection } from './FeaturesSection'
import './messages'
import { setupSeenKey, type SetupItem } from './setup'
import { useSetup } from './useSetup'
import { InfoTip } from '../infotip/InfoTip'

/** A day as the boards write it ("9月3日", "9月3日", "September 3"). */
export const monthDay = (iso: string, language: string) =>
  new Date(iso).toLocaleDateString(language, { month: 'long', day: 'numeric' })

/**
 * "Sponsor profile" (Q119g, boards S30–S32): four cards two by two (the Sponsor review, the company verification, the
 * operator, the setup progress), the reward methods and features one applies for (Q125, {@link FeaturesSection}) and the
 * profile package as a line.
 */
export function CompanyProfilePage() {
  return (
    <TransferTools>
      <ProfileContent />
    </TransferTools>
  )
}

function ProfileContent() {
  return (
    <div className="flex flex-col gap-4" data-testid="company-profile">
      <div className="grid gap-4 lg:grid-cols-2">
        <ReviewCard />
        <VerificationCard />
        <OperatorCard />
        <SetupCard />
      </div>
      <FeaturesSection />
      <PackLine />
    </div>
  )
}

/** A card of the two by two: title, chip at the right, the line of what it is, rows and buttons. */
function InfoCard({ title, chip, what, status, testId, children, actions }: {
  title: string
  chip?: ReactNode
  /** What the card is for: behind an ⓘ after its title (board S0i). */
  what?: string
  /** How things stand, shown under the title (the setup card's 「还差 N 项。」). */
  status?: string
  testId: string
  children?: ReactNode
  actions?: ReactNode
}) {
  return (
    <section aria-labelledby={`${testId}-title`} data-testid={testId}
      className="bg-card flex min-w-0 flex-col gap-3 rounded-xl border px-5 py-5">
      {/* The chip drops under the title when the two do not fit (a phone: 「Operator ⓘ」 and 「Looks after your
          account」 were 9 px wider than 360 px), rather than pushing the page sideways. */}
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <h2 id={`${testId}-title`} className="flex min-w-0 items-center text-lg leading-7 font-bold">{title}
          {what && <InfoTip label={title} testId={`${testId}-what`}>{what}</InfoTip>}
        </h2>
        {chip}
      </div>
      {status && <p className="text-muted-foreground text-sm" data-testid={`${testId}-status`}>{status}</p>}
      {children}
      {actions && <div className="mt-auto flex flex-wrap gap-2 pt-2">{actions}</div>}
    </section>
  )
}

function Chip({ children, testId }: { children: ReactNode; testId: string }) {
  return <Badge variant="secondary" className="shrink-0 text-xs font-bold" data-testid={testId}>{children}</Badge>
}

/** Name / value rows under a thin line each. */
function Rows({ rows, testId }: { rows: readonly { key: string; label: ReactNode; value: ReactNode }[]; testId: string }) {
  return (
    <dl className="flex flex-col divide-y border-t text-sm" data-testid={testId}>
      {rows.map((row) => (
        <div key={row.key} className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3 py-2.5" data-testid={`${testId}-${row.key}`}>
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd className="font-medium break-words">{row.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * The card's rows in grey: as many as it will have (their `labels`), each a row's own height under the same thin lines, so
 * the cards come in their places (2026-12-20: three grey lines gave way to six rows and the cards under them moved);
 * `status` keeps the line under the title too.
 */
function Loading({ testId, labels, status = false }: { testId: string; labels: readonly ReactNode[]; status?: boolean }) {
  const line = <span className="flex h-[1lh] items-center"><Skeleton className="h-3.5 w-3/4" /></span>
  return (
    <>
      {status && <p className="text-sm" aria-hidden data-testid={`${testId}-status`}>{line}</p>}
      {labels.length > 0 ? (
        // The rows' names are known before their values: drawn as they will be, so a name that wraps (English in the
        // 7.5 rem column) makes the row as tall now as later.
        <div className="flex flex-col divide-y border-t text-sm" data-testid={`${testId}-loading`} aria-busy="true">
          {labels.map((label, i) => (
            <div key={i} className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3 py-2.5">
              <span className="text-muted-foreground">{label}</span>{line}
            </div>
          ))}
        </div>
      ) : <span className="sr-only" data-testid={`${testId}-loading`} aria-busy="true" />}
    </>
  )
}

/** A card's button in grey while what it acts on is read (a small pill, 34 px as `Button size="sm"` in desk.css). */
const PENDING_ACTION = <Skeleton aria-hidden className="h-[34px] w-24 rounded-full" />

function Failed({ onRetry, testId }: { onRetry: () => void; testId: string }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <div role="status" className="flex items-center gap-3 text-sm" data-testid={`${testId}-error`}>
      <span className="text-muted-foreground flex-1">{t('company.profile.failed')}</span>
      <Button variant="outline" size="sm" onClick={onRetry}>{t('company.profile.retry')}</Button>
    </div>
  )
}

function ReviewCard() {
  const { t, i18n } = useTranslation(SPONSOR)
  const sponsor = useMySponsor()
  const status = sponsor.data?.reviewStatus ?? 'NONE'
  const rows = [
    status === 'APPROVED' && sponsor.data?.approvedAt
      ? { key: 'at', label: t('company.profile.review.approvedAt'), value: monthDay(sponsor.data.approvedAt, i18n.language) }
      : status === 'PENDING' && sponsor.data?.submittedAt
        ? { key: 'at', label: t('company.profile.review.submittedAt'),
          value: monthDay(sponsor.data.submittedAt, i18n.language) }
        : null,
    status === 'REJECTED' && sponsor.data?.rejectReason
      ? { key: 'reason', label: t('company.profile.review.rejectReason'),
        value: <span className="whitespace-pre-wrap">{sponsor.data.rejectReason}</span> }
      : null,
    { key: 'what', label: t('company.profile.review.reviewed'), value: t('company.profile.review.reviewedValue') },
  ].filter((row) => row !== null)
  return (
    <InfoCard title={t('company.profile.review.title')} what={t('company.profile.review.what')} testId="company-review"
      chip={sponsor.isSuccess && <Chip testId="company-review-status">{t(`company.profile.review.status.${status}`)}</Chip>}>
      {sponsor.isPending ? <Loading testId="company-review"
        labels={[t('company.profile.review.submittedAt'), t('company.profile.review.reviewed')]} />
        : sponsor.isError ? <Failed testId="company-review" onRetry={() => void sponsor.refetch()} />
          : <Rows rows={rows} testId="company-review-rows" />}
    </InfoCard>
  )
}

function VerificationCard() {
  const { t, i18n } = useTranslation(SPONSOR)
  const verification = useQuery({ queryKey: VERIFICATION_QUERY, queryFn: readVerification })
  const v = verification.data
  const state = v?.verified ? 'verified' : v?.status && ['LINK_SENT', 'REVIEW'].includes(v.status) ? 'pending' : 'none'
  return (
    <InfoCard title={t('company.profile.verification.title')} what={t('company.profile.verification.what')}
      testId="company-verification"
      chip={verification.isSuccess && (
        <Chip testId="company-verification-status">{t(`company.profile.verification.status.${state}`)}</Chip>)}
      actions={verification.isPending ? PENDING_ACTION : verification.isSuccess && (
        <Button asChild variant="outline" size="sm" className="rounded-full">
          <Link to={VERIFICATION_PATH} data-testid="company-verification-change">
            {state === 'none' ? t('company.profile.verification.start') : t('company.profile.verification.change')}
          </Link>
        </Button>
      )}>
      {/* No rows until it is verified (the common start), the button under the title (2026-12-20). */}
      {verification.isPending ? <Loading testId="company-verification" labels={[]} />
        : verification.isError ? <Failed testId="company-verification" onRetry={() => void verification.refetch()} />
          : state !== 'none' && (
            <Rows testId="company-verification-rows" rows={[
              { key: 'company', label: t('company.profile.verification.company'), value: v?.companyName ?? '' },
              { key: 'domain', label: t('company.profile.verification.domain'), value: v?.domain ?? '' },
              ...(v?.verified && v.verifiedAt ? [{ key: 'at', label: t('company.profile.verification.verifiedAt'),
                value: monthDay(v.verifiedAt, i18n.language) }] : []),
            ]} />
          )}
    </InfoCard>
  )
}

function OperatorCard() {
  const { t, i18n } = useTranslation(SPONSOR)
  const operator = useQuery({ queryKey: YOUR_OPERATOR_QUERY, queryFn: readYourOperator, staleTime: 60_000 })
  const o = operator.data
  return (
    <InfoCard title={t('company.profile.operator.title')} what={t('company.profile.operator.what')}
      testId="company-operator"
      chip={o && <Chip testId="company-operator-badge">{t('company.profile.operator.badge')}</Chip>}
      // 写信给运营商: a mail to the operator's contact address; no address, no button.
      actions={operator.isPending ? PENDING_ACTION : o?.contactEmail && (
        <Button asChild variant="outline" size="sm" className="rounded-full">
          <a href={`mailto:${o.contactEmail}`} data-testid="company-operator-write">{t('company.profile.operator.write')}</a>
        </Button>
      )}>
      {operator.isPending ? <Loading testId="company-operator" labels={[t('company.profile.operator.name'),
        t('company.profile.operator.contact'), t('company.profile.operator.since')]} />
        : operator.isError ? <Failed testId="company-operator" onRetry={() => void operator.refetch()} />
          : o ? (
            <Rows testId="company-operator-rows" rows={[
              { key: 'name', label: t('company.profile.operator.name'), value: o.name },
              // One line whatever its length (2026-12-20: a long address wrapped at 390 when it came and the cards
              // under it moved); the whole of it in the tooltip and behind 写信给运营商.
              ...(o.contactEmail ? [{ key: 'contact', label: t('company.profile.operator.contact'),
                value: <span className="block truncate" title={o.contactEmail}>{o.contactEmail}</span> }] : []),
              ...(o.assignedAt ? [{ key: 'since', label: t('company.profile.operator.since'),
                value: monthDay(o.assignedAt, i18n.language) }] : []),
            ]} />
          ) : <p className="text-muted-foreground text-sm" data-testid="company-operator-none">
            {t('company.profile.operator.none')}</p>}
    </InfoCard>
  )
}

/** Whether this browser already showed this Sponsor the card with everything done. */
function useSeen(key: string | null, allDone: boolean): boolean {
  const [seenBefore] = useState(() => {
    if (!key) return false
    try {
      return window.localStorage.getItem(key) === '1'
    } catch {
      return false
    }
  })
  useEffect(() => {
    if (!key || !allDone) return
    try {
      window.localStorage.setItem(key, '1')
    } catch {
      // No storage here (private mode): the card shows again next time.
    }
  }, [key, allDone])
  return seenBefore && allDone
}

function SetupCard() {
  const { t } = useTranslation(SPONSOR)
  const { userId } = useAuth()
  const setup = useSetup()
  const { items, ready } = setup
  const done = items.length - setup.left
  const allDone = ready && setup.left === 0
  const hidden = useSeen(userId ? setupSeenKey(userId) : null, allDone)
  if (hidden) return null
  const value = (item: SetupItem): string => {
    switch (item.key) {
      case 'review': return t(`company.profile.setup.values.review.${setup.reviewStatus ?? 'NONE'}`)
      case 'page': return t(`company.profile.setup.values.page.${item.done ? 'PUBLISHED' : 'other'}`)
      case 'products': return t('company.profile.setup.values.products', { count: setup.listedProducts })
      case 'staff': return t('company.profile.setup.values.staff', { count: setup.staff })
      case 'verification': return t(`company.profile.setup.values.verification.${item.done ? 'yes' : 'no'}`)
      case 'mailServer': return t(`company.profile.setup.values.mailServer.${item.done ? 'yes' : 'no'}`)
    }
  }
  return (
    <InfoCard title={t('company.profile.setup.title')} testId="company-setup"
      // Decision 8 (12-16): 「都做完了…」 behind the ⓘ; 「还差 N 项。」 is how things stand and stays.
      what={ready && allDone ? t('company.profile.setup.allDone') : undefined}
      status={ready && !allDone ? t('company.profile.setup.some', { left: setup.left }) : undefined}
      chip={ready && <Chip testId="company-setup-count">{`${done} / ${items.length}`}</Chip>}>
      {!ready ? (setup.failed
        ? <Failed testId="company-setup" onRetry={setup.retry} />
        : <Loading testId="company-setup" status labels={items.map((item) => (
          <span key={item.key} className="flex items-center gap-1.5">
            <Circle aria-hidden className="size-3.5 shrink-0" />{t(`company.profile.setup.items.${item.key}`)}
          </span>))} />) : (
        <Rows testId="company-setup-rows" rows={items.map((item) => ({
          key: item.key,
          label: (
            <span className="flex items-center gap-1.5" data-done={item.done}>
              {item.done ? <Check aria-hidden className="size-3.5 shrink-0" />
                : <Circle aria-hidden className="size-3.5 shrink-0" />}
              {t(`company.profile.setup.items.${item.key}`)}
              <span className="sr-only">{item.done ? t('company.profile.setup.done') : t('company.profile.setup.todo')}</span>
            </span>
          ),
          value: value(item),
        }))} />
      )}
    </InfoCard>
  )
}

function PackLine() {
  const { t } = useTranslation(SPONSOR)
  const tools = useTransferTools()
  return (
    <section aria-labelledby="company-pack-title" data-testid="company-pack"
      className="bg-card flex flex-col gap-3 rounded-xl border px-5 py-5 md:flex-row md:items-center md:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id="company-pack-title" className="flex items-center text-lg font-bold">{t('company.profile.pack.title')}
          <InfoTip label={t('company.profile.pack.title')} testId="company-pack-what">{t('company.profile.pack.what')}</InfoTip>
        </h2>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" className="rounded-full" data-testid="profile-export"
          disabled={tools?.profileExporting} onClick={() => tools?.profile.current?.exportNow()}>
          {t('company.profile.pack.export')}
        </Button>
        <Button variant="outline" size="sm" className="rounded-full" data-testid="profile-import"
          onClick={() => tools?.profile.current?.pickFile()}>
          {t('company.profile.pack.import')}
        </Button>
        <Button variant="outline" size="sm" className="rounded-full" data-testid="profile-prompt"
          onClick={() => tools?.profile.current?.openPrompt()}>
          {t('company.profile.pack.prompt')}
        </Button>
      </div>
    </section>
  )
}
