import { useAuth } from '@jabiz/client'
import { Badge, Button, cn, Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { Check, Circle } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CHALLENGES_PATH } from '../challenges/api'
import { SPONSOR } from '../messages'
import { readMySponsorPage } from '../page/api'
import { SPONSOR_PAGE_QUERY } from '../page/SponsorPageEditor'
import { readMyProducts } from '../products/api'
import { PRODUCTS_QUERY } from '../products/ProductsPage'
import { useMySponsor, readYourOperator, YOUR_OPERATOR_QUERY } from '../profile/api'
import { OpenImportNotice } from '../profile/SponsorPackage'
import { TransferTools, useAbandonImport, useTransferTools } from '../profile/TransferMenu'
import { readMailServer, readStaff, REWARD_METHODS, type RewardMethod } from '../publishing/api'
import { MAIL_SERVER_QUERY } from '../publishing/paths'
import { STAFF_QUERY } from '../publishing/StaffPage'
import { useRewardSettings } from '../publishing/useRewardSettings'
import { formatKudos } from '../qb/kudos'
import { Link } from '../qb/router'
import { readVerification, VERIFICATION_PATH, VERIFICATION_QUERY } from '../verification/api'
import './messages'
import { setupItems, setupSeenKey, type SetupItem } from './setup'

/** A day as the boards write it ("9月3日", "9月3日", "September 3"). */
export const monthDay = (iso: string, language: string) =>
  new Date(iso).toLocaleDateString(language, { month: 'long', day: 'numeric' })

/** The board's order of the reward methods. */
const METHOD_ORDER: readonly RewardMethod[] = ['PLATFORM', 'OFFLINE_REDEEM', 'DIGITAL_PRIZE', 'SPONSOR_CASH']
/** The methods whose tiers are amounts: the highest reward per attempt applies to them. */
const AMOUNT_METHODS: readonly RewardMethod[] = ['PLATFORM', 'SPONSOR_CASH']

/**
 * "Sponsor profile" (Q119g, boards S30–S32): four cards two by two (the Sponsor review, the company verification, the
 * operator, the setup progress), the reward methods as a table and the profile package as a line. Reads what the
 * other pages read; nothing of its own.
 */
export function CompanyProfilePage() {
  return (
    <TransferTools>
      <ProfileContent />
    </TransferTools>
  )
}

function ProfileContent() {
  const abandonImport = useAbandonImport()
  return (
    <div className="flex flex-col gap-4" data-testid="company-profile">
      <OpenImportNotice onAbandon={abandonImport} />
      <div className="grid gap-4 lg:grid-cols-2">
        <ReviewCard />
        <VerificationCard />
        <OperatorCard />
        <SetupCard />
      </div>
      <MethodsTable />
      <PackLine />
    </div>
  )
}

/** A card of the two by two: title, chip at the right, the line of what it is, rows and buttons. */
function InfoCard({ title, chip, what, testId, children, actions }: {
  title: string
  chip?: ReactNode
  what: string
  testId: string
  children?: ReactNode
  actions?: ReactNode
}) {
  return (
    <section aria-labelledby={`${testId}-title`} data-testid={testId}
      className="bg-card flex min-w-0 flex-col gap-3 rounded-xl border px-5 py-5">
      <div className="flex items-start justify-between gap-3">
        <h2 id={`${testId}-title`} className="font-desk-serif text-lg leading-7 font-bold">{title}</h2>
        {chip}
      </div>
      <p className="text-muted-foreground text-sm">{what}</p>
      {children}
      {actions && <div className="mt-auto flex flex-wrap gap-2 pt-2">{actions}</div>}
    </section>
  )
}

function Chip({ children, testId }: { children: ReactNode; testId: string }) {
  return <Badge variant="secondary" className="shrink-0 text-xs font-semibold" data-testid={testId}>{children}</Badge>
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

function Loading({ testId }: { testId: string }) {
  return (
    <div className="flex flex-col gap-2" data-testid={`${testId}-loading`} aria-busy="true">
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-4 w-1/2" />
      <Skeleton className="h-4 w-2/3" />
    </div>
  )
}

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
      {sponsor.isPending ? <Loading testId="company-review" />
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
      actions={verification.isSuccess && (
        <Button asChild variant="outline" size="sm" className="rounded-full">
          <Link to={VERIFICATION_PATH} data-testid="company-verification-change">
            {state === 'none' ? t('company.profile.verification.start') : t('company.profile.verification.change')}
          </Link>
        </Button>
      )}>
      {verification.isPending ? <Loading testId="company-verification" />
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
      actions={o?.contactEmail && (
        <Button asChild variant="outline" size="sm" className="rounded-full">
          <a href={`mailto:${o.contactEmail}`} data-testid="company-operator-write">{t('company.profile.operator.write')}</a>
        </Button>
      )}>
      {operator.isPending ? <Loading testId="company-operator" />
        : operator.isError ? <Failed testId="company-operator" onRetry={() => void operator.refetch()} />
          : o ? (
            <Rows testId="company-operator-rows" rows={[
              { key: 'name', label: t('company.profile.operator.name'), value: o.name },
              ...(o.contactEmail ? [{ key: 'contact', label: t('company.profile.operator.contact'),
                value: o.contactEmail }] : []),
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
  const sponsor = useMySponsor()
  const page = useQuery({ queryKey: SPONSOR_PAGE_QUERY, queryFn: readMySponsorPage })
  const products = useQuery({ queryKey: PRODUCTS_QUERY, queryFn: readMyProducts })
  const staff = useQuery({ queryKey: STAFF_QUERY, queryFn: readStaff })
  const verification = useQuery({ queryKey: VERIFICATION_QUERY, queryFn: readVerification })
  const mailServer = useQuery({ queryKey: MAIL_SERVER_QUERY, queryFn: readMailServer })
  const parts = [sponsor, page, products, staff, verification, mailServer]
  const ready = parts.every((part) => part.isSuccess)
  const listed = (products.data ?? []).filter((p) => p.status === 'LISTED').length
  const items = setupItems({
    review: sponsor.data?.reviewStatus ?? null,
    pagePublished: page.data?.status === 'PUBLISHED',
    listedProducts: listed,
    staff: (staff.data ?? []).length,
    verified: verification.data?.verified ?? false,
    mailServerVerified: !!mailServer.data?.verifiedAt,
  })
  const done = items.filter((item) => item.done).length
  const allDone = ready && done === items.length
  const hidden = useSeen(userId ? setupSeenKey(userId) : null, allDone)
  if (hidden) return null
  const value = (item: SetupItem): string => {
    switch (item.key) {
      case 'review': return t(`company.profile.setup.values.review.${sponsor.data?.reviewStatus ?? 'NONE'}`)
      case 'page': return t(`company.profile.setup.values.page.${item.done ? 'PUBLISHED' : 'other'}`)
      case 'products': return t('company.profile.setup.values.products', { count: listed })
      case 'staff': return t('company.profile.setup.values.staff', { count: (staff.data ?? []).length })
      case 'verification': return t(`company.profile.setup.values.verification.${item.done ? 'yes' : 'no'}`)
      case 'mailServer': return t(`company.profile.setup.values.mailServer.${item.done ? 'yes' : 'no'}`)
    }
  }
  return (
    <InfoCard title={t('company.profile.setup.title')} testId="company-setup"
      what={ready ? (allDone ? t('company.profile.setup.allDone')
        : t('company.profile.setup.some', { left: items.length - done })) : ''}
      chip={ready && <Chip testId="company-setup-count">{`${done} / ${items.length}`}</Chip>}>
      {!ready ? (parts.some((part) => part.isError)
        ? <Failed testId="company-setup" onRetry={() => parts.forEach((part) => void part.refetch())} />
        : <Loading testId="company-setup" />) : (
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

function MethodsTable() {
  const { t } = useTranslation(SPONSOR)
  const rewards = useRewardSettings()
  const open = new Set<RewardMethod>(rewards.data?.methods ?? [])
  const max = rewards.data?.maxRewardPerAttempt ?? null
  const methods = METHOD_ORDER.filter((method) => REWARD_METHODS.includes(method))
  return (
    <section aria-labelledby="company-methods-title" data-testid="company-methods"
      className="bg-card flex flex-col rounded-xl border">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-5 py-4">
        <h2 id="company-methods-title" className="font-desk-serif text-lg font-bold">{t('company.profile.methods.title')}</h2>
        <p className="text-muted-foreground text-xs">{t('company.profile.methods.how')}</p>
      </div>
      {rewards.isPending ? <div className="px-5 py-4"><Loading testId="company-methods" /></div>
        : rewards.isError ? <div className="px-5 py-4"><Failed testId="company-methods" onRetry={() => void rewards.refetch()} /></div>
          : (
            <ul className="flex flex-col divide-y">
              {methods.map((method) => {
                const isOpen = open.has(method)
                return (
                  <li key={method} data-testid={`company-method-${method}`} data-open={isOpen}
                    className="grid gap-1 px-5 py-3 text-sm md:grid-cols-[9rem_minmax(0,1fr)_16rem] md:items-center md:gap-4">
                    <span className="font-semibold">{t(`company.profile.methods.names.${method}`)}</span>
                    <span className="text-muted-foreground">{t(`company.profile.methods.what.${method}`)}</span>
                    {isOpen ? (
                      <span className={cn('text-primary font-semibold')} data-testid={`company-method-${method}-state`}>
                        {max != null && AMOUNT_METHODS.includes(method)
                          ? t('company.profile.methods.openMax', { amount: formatKudos(max) })
                          : t('company.profile.methods.open')}
                      </span>
                    ) : (
                      <span className="flex flex-wrap items-center gap-3" data-testid={`company-method-${method}-state`}>
                        <span className="text-muted-foreground">{t('company.profile.methods.closed')}</span>
                        <Link to={CHALLENGES_PATH} className="text-primary font-semibold underline-offset-4 hover:underline"
                          data-testid={`company-method-${method}-go`}>{t('company.profile.methods.go')}</Link>
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
    </section>
  )
}

function PackLine() {
  const { t } = useTranslation(SPONSOR)
  const tools = useTransferTools()
  return (
    <section aria-labelledby="company-pack-title" data-testid="company-pack"
      className="bg-card flex flex-col gap-3 rounded-xl border px-5 py-5 md:flex-row md:items-center md:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id="company-pack-title" className="font-desk-serif text-lg font-bold">{t('company.profile.pack.title')}</h2>
        <p className="text-muted-foreground text-sm">{t('company.profile.pack.what')}</p>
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
