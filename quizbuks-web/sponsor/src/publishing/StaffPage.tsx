import {
  Alert,
  AlertDescription,
  Avatar,
  AvatarFallback,
  Button,
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Label,
  notify,
  Skeleton,
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ellipsis } from 'lucide-react'
import { Fragment, useId, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { profilePath } from '../profile/paths'
import { QB } from '../qb/messages'
import { minuteNow } from '../qb/legal'
import { problemText } from '../qb/problems'
import { Link } from '../qb/router'
import { prizesDonePath } from '../shell/paths'
import { addStaff, findStaff, readStaff, removeStaff, type StaffCandidate, type StaffMember } from './api'
import './s34s35Messages'
import { InfoTip, WithTip } from '../infotip/InfoTip'

export const STAFF_PATH = profilePath('staff')
export const STAFF_QUERY = ['qb', 'staff'] as const
/**
 * A staff code (`ST-XXXX-XX`, Q121e: 10 characters) or a user id (36); the form takes a little more so a pasted one
 * with spaces still fits. The server tells which it is.
 */
const ID_LENGTH = 64
/** An ID in the form the App shows a staff member (Q121e); the board's sample is not a real ID's form. */
const STAFF_CODE_EXAMPLE = 'ST-8K2F-4Q'

/** The ink main button of the Sponsor pages (direction A). */

/**
 * The letter of a person's avatar (any script): the first, except that a Chinese nickname's prefix 小 / 阿 / 老 gives
 * way to the name after it (board S34: 小周 → 周, 阿梅 → 梅; 田中 → 田).
 */
export const initialOf = (name: string) => {
  const letters = Array.from(name.trim())
  const first = letters.length > 1 && '小阿老'.includes(letters[0]) ? letters[1] : letters[0]
  return first?.toUpperCase() ?? '?'
}

/** A text with `<b>…</b>` parts (the boards' bold words), as React nodes; the rest is plain text. */
export function bolded(text: string): ReactNode {
  return text.split(/(<b>.*?<\/b>)/).map((part, i) => {
    const bold = /^<b>(.*)<\/b>$/.exec(part)
    return bold ? <strong key={i} className="font-bold">{bold[1]}</strong> : <Fragment key={i}>{part}</Fragment>
  })
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** How a staff member's last handover reads (board S34): today or yesterday with the minute, else the day. */
export function lastText(at: string, now: Date, language: string,
  t: (key: string, values: Record<string, string>) => string): string {
  const when = new Date(at)
  const time = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit', hour12: false }).format(when)
  if (sameDay(when, now)) return t('s34.last.today', { time })
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (sameDay(when, yesterday)) return t('s34.last.yesterday', { time })
  return t('s34.last.date', { date: monthDay(when, language) })
}

/** "9月10日" / "Sep 10". */
const monthDay = (when: Date, language: string) =>
  new Intl.DateTimeFormat(language, { month: language.startsWith('en') ? 'short' : 'long', day: 'numeric' }).format(when)

/**
 * The staff page (Q39; Q119g, board S34): on the left the people who hand over the Sponsor's prizes at the counter
 * with their own phone, with what each handed over this month; on the right how to add one. Every rule is the
 * server's (a Taker's ID, not on another Sponsor's staff, not the Sponsor).
 */
export function StaffPage() {
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_26rem]" data-testid="staff-page">
      <StaffList />
      <AddStaff />
    </div>
  )
}

function StaffList() {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const staff = useQuery({ queryKey: STAFF_QUERY, queryFn: readStaff })
  const count = staff.data?.length ?? 0
  return (
    <section className="bg-card min-w-0 overflow-hidden rounded-xl border" aria-labelledby={staff.isSuccess ? 'staff-list-title' : undefined}
      aria-busy={staff.isPending || undefined} data-testid="staff-list">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b px-5 py-4">
        {staff.isSuccess ? (
          <h2 id="staff-list-title" className="flex items-center text-lg font-extrabold">
            <span data-testid="staff-count">{t(count === 1 ? 's34.count.one' : 's34.count.many', { count })}</span>
            {/* S0i and decision 2 (12-16): what staff do, and the card 「店员能做的」, behind one ⓘ after the count. */}
            <InfoTip label={t(count === 1 ? 's34.count.one' : 's34.count.many', { count })} testId="staff-can">
              {t('s34.countLine')}
              <span className="mt-1.5 block font-bold">{t('s34.can.title')}</span>
              {t('s34.can.do')}{t('s34.can.not')}
            </InfoTip>
          </h2>
        ) : <Skeleton className="h-5 w-24" />}
      </div>
      {staff.isPending && (
        <div className="flex flex-col divide-y" data-testid="staff-loading">
          {[0, 1].map((i) => (
            <div key={i} className="flex items-center gap-4 px-5 py-4">
              <Skeleton className="size-11 rounded-full" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-3 w-20" />
              </div>
            </div>
          ))}
        </div>
      )}
      {staff.isError && (
        <div role="status" className="flex flex-wrap items-center gap-3 px-5 py-4" data-testid="staff-failed">
          <span className="text-muted-foreground flex-1">{t('s34.failed')} {problemText(staff.error)}</span>
          <Button variant="outline" size="sm" onClick={() => void staff.refetch()}>{tQb('retry')}</Button>
        </div>
      )}
      {staff.isSuccess && count === 0 && (
        <p className="text-muted-foreground px-5 py-4" data-testid="staff-none">{t('s34.none')}</p>
      )}
      {staff.isSuccess && count > 0 && (
        <ul className="flex flex-col divide-y">
          {staff.data.map((member) => <StaffRow key={member.userId} member={member} language={i18n.language} />)}
        </ul>
      )}
    </section>
  )
}

function StaffRow({ member, language }: { member: StaffMember; language: string }) {
  const { t } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const [confirm, setConfirm] = useState(false)
  const name = member.displayName?.trim() || t('s34.unnamed')
  const now = new Date(minuteNow())
  // The month the count is of, in the deployment's zone (the template's), not the browser's.
  const month = member.month
  const monthName = new Intl.DateTimeFormat(language, { month: 'long', timeZone: 'UTC' })
    .format(new Date(Date.UTC(2000, month - 1, 15)))
  const remove = useMutation({
    mutationFn: () => removeStaff(member.userId),
    onSuccess: async () => {
      notify.success(t('s34.removed', { name }))
      await queryClient.invalidateQueries({ queryKey: STAFF_QUERY })
    },
    onError: (error) => notify.error(problemText(error)),
  })
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4" data-testid="staff-row">
      <Avatar className="size-11">
        <AvatarFallback aria-hidden className="bg-qb-desk-avatar text-qb-desk-avatar-foreground font-bold">
          {initialOf(name)}
        </AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-1 basis-32 flex-col">
        <span className="truncate font-bold" data-testid="staff-name">{name}</span>
        <span className="text-muted-foreground text-[13px]" data-testid="staff-added">
          {t('s34.added', { date: monthDay(new Date(member.addedAt), language) })}
        </span>
      </div>
      <div className="flex min-w-0 flex-1 basis-32 flex-col text-sm">
        <span className="font-bold" data-testid="staff-month">
          {member.monthCount > 0 ? t('s34.month.some', { month, monthName, count: member.monthCount })
            : t('s34.month.none', { month, monthName })}
        </span>
        {/* B-5 S34-1: every row has the board's second line, also before a first handover. */}
        <span className="text-muted-foreground text-[13px]" data-testid="staff-last">
          {member.lastRedeemedAt ? lastText(member.lastRedeemedAt, now, language, t) : t('s34.last.never')}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <Link to={prizesDonePath(member.userId)}
          className="text-primary px-2 text-sm font-bold underline-offset-4 hover:underline"
          data-testid="staff-history">{t('s34.history')}</Link>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" className="rounded-full" aria-label={t('s34.more', { name })}
              disabled={remove.isPending} data-testid="staff-more">
              <Ellipsis aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem data-testid="staff-remove" onSelect={() => setConfirm(true)}>{t('s34.remove')}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title={t('s34.removeTitle', { name })}
        description={t('s34.removeText')} confirmLabel={t('s34.remove')} cancelLabel={t('s34.cancel')} destructive
        onConfirm={() => remove.mutateAsync().then(() => undefined)} />
    </li>
  )
}

/** Naming a staff member (Q39): the ID the Taker gave, looked up first so the Sponsor sees whose it is, then added. */
function AddStaff() {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const queryClient = useQueryClient()
  const [text, setText] = useState('')
  const [candidate, setCandidate] = useState<StaffCandidate | null>(null)
  const find = useMutation({
    mutationFn: (userId: string) => findStaff(userId),
    onMutate: () => setCandidate(null),
    onSuccess: setCandidate,
  })
  const add = useMutation({
    mutationFn: (found: StaffCandidate) => addStaff(found.userId),
    onSuccess: async (_output, found) => {
      notify.success(t('s34.add.added', { name: found.displayName?.trim() || t('s34.unnamed') }))
      setCandidate(null)
      setText('')
      await queryClient.invalidateQueries({ queryKey: STAFF_QUERY })
    },
    onError: (error) => notify.error(problemText(error)),
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const userId = text.trim()
    if (userId) find.mutate(userId)
  }
  const name = candidate ? candidate.displayName?.trim() || t('s34.unnamed') : ''
  return (
    <section className="bg-card border-primary flex flex-col gap-4 rounded-xl border-2 p-5"
      aria-labelledby="staff-add-title" data-testid="staff-add">
      {/* Decision 2 (12-16): the three steps behind an ⓘ after the title, still numbered. */}
      <h2 id="staff-add-title" className="flex items-center text-lg font-extrabold">{t('s34.add.title')}
        <InfoTip label={t('s34.add.title')} testId="staff-steps">
          <ol className="flex list-decimal flex-col gap-1 ps-4">
            <li>{t('s34.add.steps.install')}</li>
            <li>{t('s34.add.steps.account')}</li>
            <li>{t('s34.add.steps.paste')}</li>
          </ol>
        </InfoTip>
      </h2>
      <form onSubmit={submit} className="flex flex-col gap-2">
        <WithTip label={t('s34.add.label')} tip={t('s34.add.note')} testId="staff-note">
          <Label htmlFor={`${id}-user`}>{t('s34.add.label')}</Label>
        </WithTip>
        <div className="flex gap-2">
          <Input id={`${id}-user`} value={text} maxLength={ID_LENGTH} autoComplete="off" spellCheck={false}
            className="min-w-0 flex-1 font-mono" data-testid="staff-id"
            placeholder={STAFF_CODE_EXAMPLE}
            onChange={(event) => {
              setText(event.target.value)
              setCandidate(null)
              find.reset()
            }} />
          <Button type="submit" variant="outline" className="rounded-full" disabled={!text.trim() || find.isPending}
            aria-busy={find.isPending || undefined} data-testid="staff-find">
            {t('s34.add.find')}
          </Button>
        </div>
      </form>
      {find.isError && (
        <Alert variant="destructive" data-testid="staff-find-failed">
          <AlertDescription>{problemText(find.error)}</AlertDescription>
        </Alert>
      )}
      {candidate && (
        <div className="bg-secondary flex flex-wrap items-center gap-3 rounded-xl p-3" role="status"
          data-testid="staff-candidate">
          <Avatar className="size-10">
            <AvatarFallback aria-hidden className="bg-qb-desk-avatar text-qb-desk-avatar-foreground font-bold">
              {initialOf(name)}
            </AvatarFallback>
          </Avatar>
          <span className="min-w-0 flex-1">
            {bolded(t(candidate.onStaff ? 's34.add.onStaff' : 's34.add.found', { name }))}
          </span>
          {!candidate.onStaff && (
            <Button type="button" className="rounded-full" disabled={add.isPending} aria-busy={add.isPending || undefined}
              data-testid="staff-add-confirm" onClick={() => add.mutate(candidate)}>
              {t('s34.add.confirm', { name })}
            </Button>
          )}
        </div>
      )}
    </section>
  )
}
