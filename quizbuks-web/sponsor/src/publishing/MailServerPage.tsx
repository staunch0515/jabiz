import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  ConfirmDialog,
  Input,
  Label,
  PageState,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleCheck } from 'lucide-react'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { useMySponsor } from '../profile/api'
import { QB } from '../qb/messages'
import { fieldProblem, generalProblem, problemText } from '../qb/problems'
import {
  readMailServer,
  removeMailServer,
  saveMailServer,
  type MailServer,
  type MailServerOutput,
  type MailServerTls,
} from './api'
import { readPublication, searchPublications } from './api'
import { MAIL_SERVER_QUERY } from './paths'
import './s34s35Messages'
import { InfoTip, WithTip } from '../infotip/InfoTip'

const FIELDS = ['host', 'port', 'tls', 'username', 'password', 'fromAddress', 'fromName'] as const
/** The board's order of the encryption choices (S35): STARTTLS first. */
const TLS_CHOICES: readonly MailServerTls[] = ['STARTTLS', 'SMTPS']
const PRIMARY = 'h-[42px] rounded-full px-5 text-[15px]'

/** The sponsor's own mail server (Q29), which the invitations page reads too. */
export function useMailServer() {
  return useQuery({ queryKey: MAIL_SERVER_QUERY, queryFn: readMailServer })
}

/** "11月14日" / "Nov 14". */
const monthDay = (value: string, language: string) => new Intl.DateTimeFormat(language,
  { month: language.startsWith('en') ? 'short' : 'long', day: 'numeric' }).format(new Date(value))

/**
 * The Sponsor's own mail server (docs/quizbuks/plans/Q29-merchant-mail-server.md; Q119g, board S35): on the left the
 * settings their invitations leave through, on the right the invitation Takers get. Saving sends a test mail through
 * the server to the Sponsor's own address (`QB_MAIL_SERVER_SET`); the page shows whether it left, or the server's
 * answer. The password is typed to set it and left blank to keep it; it is never shown again.
 */
export function MailServerPage() {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const server = useMailServer()
  // The last save's answer, held here: the form below is remounted when the row first appears (its key), and the
  // answer to the save that created the row must survive that.
  const [result, setResult] = useState<MailServerOutput | null>(null)
  if (server.isError) {
    return <PageState kind="error" description={problemText(server.error)}
      action={<Button variant="outline" onClick={() => void server.refetch()}>{tQb('retry')}</Button>} />
  }
  if (server.isPending) {
    return (
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]" aria-busy data-testid="mail-server-loading">
        <div className="bg-card flex flex-col gap-4 rounded-xl border p-6">
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
          <div className="grid gap-4 sm:grid-cols-2">
            {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-10" />)}
          </div>
        </div>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    )
  }
  return (
    <div data-testid="mail-server-page">
      <MailServerForm key={server.data ? 'saved' : 'none'} server={server.data} result={result} onResult={setResult}
        title={t('s35.title')} />
    </div>
  )
}

/** Where the server stands, as the chip beside the title: verified, not set up, or the test mail did not leave. */
function StatusChip({ server }: { server: MailServer | null }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const status = !server ? 'NONE' : server.verifiedAt ? 'VERIFIED' : 'FAILED'
  const text = status === 'VERIFIED'
    ? t('s35.status.verified', { date: monthDay(server!.testedAt ?? server!.verifiedAt!, i18n.language) })
    : status === 'NONE' ? t('s35.status.none') : t('s35.status.failed')
  return (
    <span data-testid="mail-server-status" data-status={status}
      className={status === 'VERIFIED' ? 'bg-secondary rounded-full px-3 py-1 text-[13px] font-bold'
        : status === 'FAILED' ? 'border-destructive text-destructive rounded-full border px-3 py-1 text-[13px] font-bold'
          : 'bg-muted text-muted-foreground rounded-full px-3 py-1 text-[13px] font-bold'}>
      {text}
    </span>
  )
}

function MailServerForm({ server, result, onResult, title }: {
  server: MailServer | null
  result: MailServerOutput | null
  onResult: (result: MailServerOutput | null) => void
  title: string
}) {
  const { t } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const id = useId()
  const [host, setHost] = useState(server?.host ?? '')
  const [port, setPort] = useState(server ? String(server.port) : '587')
  const [tls, setTls] = useState<MailServerTls>(server?.tls ?? 'STARTTLS')
  const [username, setUsername] = useState(server?.username ?? '')
  const [password, setPassword] = useState('')
  const [fromAddress, setFromAddress] = useState(server?.fromAddress ?? '')
  const [fromName, setFromName] = useState(server?.fromName ?? '')
  const [confirmRemove, setConfirmRemove] = useState(false)

  const save = useMutation({
    mutationFn: () => saveMailServer({
      host: host.trim(),
      port: Number(port),
      tls,
      username: username.trim(),
      password: password === '' ? null : password,
      fromAddress: fromAddress.trim(),
      fromName: fromName.trim() === '' ? null : fromName.trim(),
    }),
    onSuccess: async (output) => {
      onResult(output)
      setPassword('')
      await queryClient.invalidateQueries({ queryKey: MAIL_SERVER_QUERY })
    },
  })
  const remove = useMutation({
    mutationFn: removeMailServer,
    onSuccess: async () => {
      onResult(null)
      await queryClient.invalidateQueries({ queryKey: MAIL_SERVER_QUERY })
    },
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    onResult(null)
    save.mutate()
  }
  const problem = (field: string) => fieldProblem(save.error, field)
  const errorId = (field: string) => `${id}-${field}-error`
  const describedBy = (field: string, hint?: string) =>
    [hint, problem(field) ? errorId(field) : undefined].filter(Boolean).join(' ') || undefined
  const invalid = (field: string) => (problem(field) ? true : undefined)
  const errorOf = (field: string, className = '') => problem(field)
    && <p id={errorId(field)} className={`text-destructive text-sm ${className}`.trim()}
      data-testid={`mail-server-${field}-error`}>{problem(field)}</p>
  const general = generalProblem(save.error, FIELDS) ?? (remove.isError ? problemText(remove.error) : undefined)
  const portValid = /^[0-9]{1,5}$/.test(port) && Number(port) >= 1 && Number(port) <= 65535
  // S0i: a field's hint is behind an ⓘ after its name.
  const field = (name: string, label: string, control: ReactNode, hint?: ReactNode, ownError = true) => (
    <div className="flex min-w-0 flex-col gap-2">
      {hint ? (
        <WithTip label={label} tip={hint} testId={`mail-server-${name}-hint`}>
          <Label htmlFor={`${id}-${name}`}>{label}</Label>
        </WithTip>
      ) : <Label htmlFor={`${id}-${name}`}>{label}</Label>}
      {control}
      {ownError && errorOf(name)}
    </div>
  )

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <form noValidate onSubmit={submit} className="bg-card flex min-w-0 flex-col gap-5 rounded-xl border p-5 sm:p-6"
        aria-labelledby={`${id}-title`} data-testid="mail-server-form">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id={`${id}-title`} className="flex items-center text-xl font-bold">{title}
            <InfoTip label={title} testId="mail-server-intro">
              {t('s35.intro.before')}<strong className="font-bold">{t('s35.intro.bold')}</strong>{t('s35.intro.after')}
            </InfoTip>
          </h2>
          <StatusChip server={server} />
        </div>
        {server && !server.verifiedAt && (
          <p className="text-destructive text-sm" data-testid="mail-server-last-error">
            {t('s35.lastError', { error: server.lastError ?? t('s35.unknownError') })}
          </p>
        )}
        <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
          {field('fromName', t('s35.fromName'),
            <Input id={`${id}-fromName`} value={fromName} maxLength={100} autoComplete="organization"
              aria-invalid={invalid('fromName')} aria-describedby={describedBy('fromName')}
              data-testid="mail-server-from-name" onChange={(event) => setFromName(event.target.value)} />)}
          {field('fromAddress', t('s35.fromAddress'),
            <Input id={`${id}-fromAddress`} type="email" value={fromAddress} required maxLength={320} autoComplete="off"
              aria-invalid={invalid('fromAddress')} aria-describedby={describedBy('fromAddress')}
              data-testid="mail-server-from" onChange={(event) => setFromAddress(event.target.value)} />,
            t('s35.fromHint'))}
          {field('host', t('s35.host'),
            <Input id={`${id}-host`} value={host} required maxLength={253} autoComplete="off" inputMode="url"
              placeholder="smtp.example.com" aria-invalid={invalid('host')} aria-describedby={describedBy('host')}
              data-testid="mail-server-host" onChange={(event) => setHost(event.target.value)} />)}
          {/* S35: side by side from sm; at 390 the encryption's choice gets the whole line, so its text is never cut. */}
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-[6.5rem_minmax(0,1fr)]" data-testid="mail-server-port-tls">
            {field('port', t('s35.port'),
              <Input id={`${id}-port`} value={port} required inputMode="numeric" pattern="[0-9]*" maxLength={5}
                aria-invalid={invalid('port') || (!portValid && port !== '') || undefined}
                aria-describedby={describedBy('port')} data-testid="mail-server-port"
                onChange={(event) => setPort(event.target.value)} />, undefined, false)}
            {field('tls', t('s35.tls'),
              <Select value={tls} onValueChange={(value) => setTls(value as MailServerTls)}>
                <SelectTrigger id={`${id}-tls`} className="w-full min-w-0" aria-invalid={invalid('tls')}
                  aria-describedby={describedBy('tls')} data-testid="mail-server-tls">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TLS_CHOICES.map((mode) => (
                    <SelectItem key={mode} value={mode}>{t(`s35.tlsModes.${mode}`)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>)}
            {/* The port's error under both columns: in the narrow port column it wrapped onto three lines. */}
            {errorOf('port', 'sm:col-span-2')}
          </div>
          {field('username', t('s35.username'),
            <Input id={`${id}-username`} value={username} required maxLength={200} autoComplete="off"
              aria-invalid={invalid('username')} aria-describedby={describedBy('username')}
              data-testid="mail-server-username" onChange={(event) => setUsername(event.target.value)} />)}
          {field('password', t('s35.password'),
            <Input id={`${id}-password`} type="password" value={password} maxLength={200} autoComplete="new-password"
              required={!server} placeholder={server ? t('s35.passwordKept') : undefined}
              aria-invalid={invalid('password')} aria-describedby={describedBy('password')}
              data-testid="mail-server-password" onChange={(event) => setPassword(event.target.value)} />,
            t('s35.passwordHint'))}
        </div>
        {general && (
          <Alert variant="destructive" data-testid="mail-server-error">
            <AlertDescription>{general}</AlertDescription>
          </Alert>
        )}
        {result && !save.isPending && (result.verified ? (
          <p role="status" className="text-success flex items-center gap-2 text-sm" data-testid="mail-server-result"
            data-verified="true">
            <CircleCheck aria-hidden className="size-4" />
            {t('s35.sent', { address: result.sentTo ?? '' })}
          </p>
        ) : (
          <Alert variant="destructive" role="status" data-testid="mail-server-result" data-verified="false">
            <AlertTitle>{t('s35.notSent')}</AlertTitle>
            <AlertDescription>{result.error ?? t('s35.unknownError')}</AlertDescription>
          </Alert>
        ))}
        <div className="flex flex-wrap items-center gap-3 border-t pt-4">
          {/* S35: 移除 and 保存并发测试邮件 stay on one row, also at 390. */}
          <div className="ms-auto flex flex-nowrap items-center gap-3" data-testid="mail-server-actions">
            {server && (
              <Button type="button" variant="outline" className="text-warning hover:text-warning h-[38px] rounded-full px-3.5 text-sm font-bold"
                disabled={save.isPending || remove.isPending} data-testid="mail-server-remove"
                onClick={() => setConfirmRemove(true)}>
                {t('s35.remove')}
              </Button>
            )}
            <Button type="submit" className={PRIMARY} disabled={save.isPending || remove.isPending || !portValid}
              aria-busy={save.isPending || undefined} data-testid="mail-server-save">
              {save.isPending ? t('s35.saving') : t('s35.save')}
            </Button>
            <InfoTip label={t('s35.save')} testId="mail-server-foot">{t('s35.foot')}</InfoTip>
          </div>
        </div>
        <ConfirmDialog open={confirmRemove} title={t('s35.removeTitle')} description={t('s35.removeText')}
          confirmLabel={t('s35.remove')} cancelLabel={t('s35.cancel')} destructive
          onConfirm={() => remove.mutateAsync()} onOpenChange={setConfirmRemove} />
      </form>
      <InvitationPreview fromName={fromName} fromAddress={fromAddress} />
    </div>
  )
}

/** How many of the latest-edited publications are looked through for an invite-only one. */
const PREVIEW_LOOKUP = 50

/**
 * The Sponsor's invite-only publication edited last, with its prize, for the preview (board S35's 高级茶客品鉴 / 到店领一份
 * 品鉴礼盒); null when they have none, and the preview then shows placeholders.
 */
async function readInvitedSample(): Promise<{ name: string; prize: string | null; method: string } | null> {
  const page = await searchPublications({ sorts: [{ field: 'editedAt', asc: false }], offset: 0, limit: PREVIEW_LOOKUP })
  const invited = page.items.find((row) => row.audience === 'INVITED')
  if (!invited) return null
  const detail = await readPublication(invited.publicationId)
  const publication = detail?.publication
  // B-5 S35-2: the prize by its name (Q123e), as the Takers see it; the description only for one without a name.
  const described = publication?.rewardMethod === 'OFFLINE_REDEEM' ? publication.redeemDescription
    : publication?.rewardMethod === 'DIGITAL_PRIZE' ? publication.digitalDescription : null
  const prize = publication?.rewardMethod === 'OFFLINE_REDEEM' || publication?.rewardMethod === 'DIGITAL_PRIZE'
    ? publication.prizeName?.trim() || described : null
  return { name: invited.name, prize: prize?.trim() || null, method: invited.rewardMethod }
}

/**
 * The invitation as a Taker gets it (board S35), with the sender as typed on the left, for the Sponsor's latest
 * invite-only publication and its prize; placeholders when they have none.
 */
function InvitationPreview({ fromName, fromAddress }: { fromName: string; fromAddress: string }) {
  const { t } = useTranslation(SPONSOR)
  const sponsor = useMySponsor()
  const sample = useQuery({ queryKey: [...MAIL_SERVER_QUERY, 'preview-publication'], queryFn: readInvitedSample })
  const name = fromName.trim() || sponsor.data?.company?.trim() || t('s35.preview.sampleName')
  const publicationName = sample.data?.name || t('s35.preview.samplePublication')
  const prize = sample.data?.prize
  const body = prize ? t(sample.data?.method === 'DIGITAL_PRIZE' ? 's35.preview.bodyDigital' : 's35.preview.bodyRedeem', { prize })
    : t('s35.preview.body')
  const address = fromAddress.trim()
  return (
    <section className="flex min-w-0 flex-col gap-2" aria-labelledby="mail-preview-title" data-testid="mail-server-preview">
      <h2 id="mail-preview-title" className="text-muted-foreground text-[13px] font-normal">{t('s35.preview.title')}</h2>
      <div className="bg-card flex flex-col gap-3 rounded-xl border p-4 text-sm">
        <dl className="flex flex-col gap-3 border-b pb-3">
          <div className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground text-[13px]">{t('s35.preview.from')}</dt>
            <dd className="font-bold break-words" data-testid="mail-preview-from">
              {address ? `${name} <${address}>` : name}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground text-[13px]">{t('s35.preview.subject')}</dt>
            <dd className="font-bold break-words" data-testid="mail-preview-subject">
              {t('s35.preview.subjectText', { name, publication: publicationName })}
            </dd>
          </div>
        </dl>
        <p className="leading-6" data-testid="mail-preview-body">{body}</p>
        <span className="bg-foreground text-background flex h-9 items-center self-start rounded-full px-4 text-sm font-bold">
          {t('s35.preview.start')}
        </span>
        <p className="text-muted-foreground text-[13px]">{t('s35.preview.note')}</p>
      </div>
    </section>
  )
}
