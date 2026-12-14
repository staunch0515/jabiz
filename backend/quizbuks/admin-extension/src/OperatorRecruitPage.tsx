import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import {
  Alert,
  AlertDescription,
  ApiError,
  Button,
  DataTable,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EXTENSION_NAMESPACE,
  Input,
  notify,
  PageHeader,
  QrCode,
  qrCodeFileName,
  qrCodePng,
  Skeleton,
  type ColumnDef,
} from '@jabiz/admin'
import { EmptyState, LoadFailed, Section, StatusBadge } from './components'
import { PATH } from './ids'
import { readTeam } from './operator-api'
import {
  issueCode,
  readRecruiting,
  readRecruits,
  recruitLink,
  type Recruit,
  type Recruiting,
} from './recruit-api'

const KEY = ['qb-ext', 'operator-recruit'] as const

/** A day as board O1 writes it in the page's language ("12月1日", "Dec 1"). */
function dayOf(value: string, language: string): string {
  return new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric' }).format(new Date(value))
}

/** A moment as board O1 writes it ("12月2日 14:05"), to the minute. */
function momentOf(value: string, language: string): string {
  return new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23' }).format(new Date(value))
}

/** Saves the code as a PNG for printing (the platform's image, as its own download button would). */
async function savePng(link: string, name: string) {
  const blob = await qrCodePng(link)
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = qrCodeFileName(name)
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

/** Board O1's confirmation: the old code and link stop at once; who passed by it stays the operator's. */
function ReplaceDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const queryClient = useQueryClient()
  const replace = useMutation({
    mutationFn: () => issueCode(true),
    onSuccess: () => {
      notify.success(t('recruit.code.replaced'))
      void queryClient.invalidateQueries({ queryKey: KEY })
      onClose()
    },
  })
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !replace.isPending) onClose() }}>
      <DialogContent data-testid="recruit-replace-dialog">
        <DialogHeader>
          <DialogTitle>{t('recruit.replace.title')}</DialogTitle>
          <DialogDescription asChild>
            <ul className="text-foreground flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed">
              <li><strong>{t('recruit.replace.gone')}</strong>{t('recruit.replace.goneMore')}</li>
              <li>{t('recruit.replace.kept')}</li>
            </ul>
          </DialogDescription>
        </DialogHeader>
        {replace.isError && (
          <Alert variant="destructive"><AlertDescription>
            {replace.error instanceof ApiError ? replace.error.display : String(replace.error)}
          </AlertDescription></Alert>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={replace.isPending} onClick={onClose}>
            {t('recruit.replace.cancel')}
          </Button>
          <Button type="button" variant="destructive" disabled={replace.isPending}
            aria-busy={replace.isPending || undefined} data-testid="recruit-replace-confirm"
            onClick={() => replace.mutate()}>
            {t('recruit.replace.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** "Your referral code": the QR code, its PNG, the short link and stopping it (or making the first). */
function CodeCard({ recruiting, operatorName }: { recruiting: Recruiting; operatorName: string | null }) {
  const { t, i18n } = useTranslation(EXTENSION_NAMESPACE)
  const queryClient = useQueryClient()
  const [replacing, setReplacing] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const make = useMutation({
    mutationFn: () => issueCode(false),
    onSuccess: () => {
      notify.success(t('recruit.code.made'))
      void queryClient.invalidateQueries({ queryKey: KEY })
    },
  })
  const code = recruiting.code
  if (!code) {
    return (
      <Section title={t('recruit.code.title')} testId="recruit-code">
        <p className="text-muted-foreground text-sm" data-testid="recruit-code-none">{t('recruit.code.none')}</p>
        {make.isError && (
          <Alert variant="destructive"><AlertDescription>
            {make.error instanceof ApiError ? make.error.display : String(make.error)}
          </AlertDescription></Alert>
        )}
        <Button type="button" className="self-start" disabled={make.isPending} aria-busy={make.isPending || undefined}
          data-testid="recruit-code-make" onClick={() => make.mutate()}>{t('recruit.code.make')}</Button>
      </Section>
    )
  }
  const link = recruitLink(code)
  const copy = async () => {
    try {
      if (!navigator.clipboard) throw new Error('no clipboard')
      await navigator.clipboard.writeText(link)
      notify.success(t('recruit.code.copied'))
    } catch {
      notify.error(t('recruit.code.copyFailed'))
    }
  }
  const save = async () => {
    setSaveFailed(false)
    try {
      await savePng(link, `${operatorName ?? 'quizbuks'}-${code}`)
    } catch {
      setSaveFailed(true)
    }
  }
  return (
    <Section title={t('recruit.code.title')} testId="recruit-code" actions={recruiting.createdAt ? (
      <span className="text-muted-foreground text-sm" data-testid="recruit-code-since">
        {t('recruit.code.since', { date: dayOf(recruiting.createdAt, i18n.language) })}
      </span>
    ) : undefined}>
      <div className="flex flex-wrap items-center gap-5">
        <QrCode value={link} size={180} data-testid="recruit-qr"
          label={operatorName ? t('recruit.code.qrLabel', { name: operatorName }) : t('recruit.code.qrLabelPlain')} />
        <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-3">
          <Button type="button" className="self-start" data-testid="recruit-download" onClick={() => void save()}>
            {t('recruit.code.download')}
          </Button>
          <p className="text-muted-foreground text-sm">{t('recruit.code.downloadHint')}</p>
          {saveFailed && <p role="alert" className="text-destructive text-sm">{t('recruit.code.saveFailed')}</p>}
          <div className="flex gap-2">
            <Input readOnly value={link} aria-label={t('recruit.code.link')} className="bg-muted flex-1"
              data-testid="recruit-link" onFocus={(event) => event.currentTarget.select()} />
            <Button type="button" variant="outline" data-testid="recruit-copy" onClick={() => void copy()}>
              {t('recruit.code.copy')}
            </Button>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2.5 border-t pt-4">
        <p className="text-muted-foreground flex-[1_1_320px] text-sm">{t('recruit.code.replaceHint')}</p>
        <Button type="button" variant="outline" className="text-destructive" data-testid="recruit-replace"
          onClick={() => setReplacing(true)}>{t('recruit.code.replace')}</Button>
      </div>
      {replacing && <ReplaceDialog onClose={() => setReplacing(false)} />}
    </Section>
  )
}

/** The four figures of every code the operator had, every day (board O1: "all"). */
function Figures({ recruiting }: { recruiting: Recruiting }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const figures = ['opens', 'passes', 'applied', 'approved'] as const
  return (
    <section aria-labelledby="recruit-figures-title" className="flex flex-col gap-2.5" data-testid="recruit-figures">
      <h2 id="recruit-figures-title" className="text-lg font-semibold">{t('recruit.figures.title')}</h2>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {figures.map((key) => (
          <div key={key} className="bg-card flex flex-col gap-1 rounded-lg border p-4" data-testid={`recruit-${key}`}>
            <dt className="text-muted-foreground text-sm font-medium">{t(`recruit.figures.${key}`)}</dt>
            <dd className="text-3xl font-semibold tabular-nums">{recruiting[key].toLocaleString()}</dd>
            <dd className="text-muted-foreground text-xs">{t(`recruit.figures.${key}Hint`)}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** Who passed by the codes over the server's window: the name until they apply, then their company and review. */
function RecruitList() {
  const { t, i18n } = useTranslation(EXTENSION_NAMESPACE)
  const list = useQuery({ queryKey: [...KEY, 'list'], queryFn: readRecruits })
  const columns = useMemo<ColumnDef<Recruit, unknown>[]>(() => [
    {
      id: 'who',
      header: t('recruit.list.who'),
      meta: { card: 'title' },
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <strong data-testid="recruit-name">{row.original.name ?? t('recruit.list.noName')}</strong>
          <span className="text-muted-foreground text-xs" data-testid="recruit-company">
            {row.original.company ?? t('recruit.list.noCompany')}
          </span>
        </span>
      ),
    },
    { id: 'passedAt', header: t('recruit.list.passedAt'), cell: ({ row }) => momentOf(row.original.passedAt, i18n.language) },
    {
      id: 'appliedAt',
      header: t('recruit.list.appliedAt'),
      cell: ({ row }) => (row.original.appliedAt ? momentOf(row.original.appliedAt, i18n.language)
        : t('recruit.list.notApplied')),
    },
    {
      id: 'review',
      header: t('recruit.list.review'),
      cell: ({ row }) => (row.original.review
        ? <StatusBadge code={row.original.review} label={t(`recruit.list.states.${row.original.review}`)}
          testId="recruit-review" />
        : <span className="text-muted-foreground" data-testid="recruit-review">{t('recruit.list.states.none')}</span>),
    },
    {
      id: 'open',
      header: () => <span className="sr-only">{t('recruit.list.open')}</span>,
      cell: ({ row }) => (row.original.review === 'PENDING' && row.original.sponsorId ? (
        <span className="flex justify-end">
          <Button asChild size="sm" variant="outline" data-testid="recruit-open">
            <Link to={PATH.sponsor(row.original.sponsorId)}>
              {t('recruit.list.open')}
              <span className="sr-only">: {row.original.name ?? ''}</span>
            </Link>
          </Button>
        </span>
      ) : null),
    },
  ], [t, i18n.language])
  const days = list.data?.days ?? 0
  return (
    <Section title={t('recruit.list.title')} testId="recruit-list" actions={list.data ? (
      <span className="text-muted-foreground text-sm" data-testid="recruit-list-summary">
        {t(list.data.more ? 'recruit.list.summaryMore' : 'recruit.list.summary',
          { days, count: list.data.recruits.length })}
      </span>
    ) : undefined}>
      {list.isPending ? (
        <div className="flex flex-col gap-2" data-testid="recruit-list-loading">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
        </div>
      ) : list.isError ? (
        <LoadFailed error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <DataTable label={t('recruit.list.title')} columns={columns} data={list.data.recruits}
          getRowId={(row) => `${row.passedAt}-${row.name ?? ''}-${row.sponsorId ?? ''}`}
          empty={<EmptyState art="people" title={t('recruit.list.none', { days })} hint={t('recruit.list.noneHint')}
            testId="recruit-list-empty" />}
          rowProps={(row) => ({ 'data-testid': 'recruit-row', 'data-review': row.review ?? 'none' })} />
      )}
    </Section>
  )
}

/**
 * The operator's page "Recruit Sponsors" (Q124, board O1): the push code as a QR code and a link, stopping it, the
 * figures of what the codes brought and who passed lately. The server decides the operator (the caller's membership)
 * and the list's window.
 */
export default function OperatorRecruitPage() {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const recruiting = useQuery({ queryKey: [...KEY, 'code'], queryFn: readRecruiting })
  const team = useQuery({ queryKey: [...KEY, 'team'], queryFn: readTeam })
  return (
    <div className="flex flex-col gap-5" data-testid="operator-recruit">
      <PageHeader title={t('recruit.title')} description={t('recruit.intro')} className="pb-0" />
      {recruiting.isPending ? (
        <div className="flex flex-col gap-3" data-testid="recruit-loading">
          <Skeleton className="h-64 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </div>
      ) : recruiting.isError ? (
        <LoadFailed error={recruiting.error} onRetry={() => void recruiting.refetch()} />
      ) : (
        <>
          <CodeCard recruiting={recruiting.data} operatorName={team.data?.name || null} />
          <Figures recruiting={recruiting.data} />
        </>
      )}
      <RecruitList />
    </div>
  )
}
