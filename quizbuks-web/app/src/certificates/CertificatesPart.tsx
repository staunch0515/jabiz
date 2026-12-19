import { issuerShown } from '../qb/sponsorShown'
import { Button, cn, Input, Label, notify, Sheet, SheetContent, SheetDescription, SheetTitle, Switch } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ChevronRight } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../frame/EmptyState'
import { FrameLink } from '../frame/FrameLink'
import { CertificateIcon } from '../frame/icons'
import { Loading, RowPlaceholder } from '../frame/Placeholder'
import { mapPath } from '../maps/paths'
import { APP } from '../messages'
import { DEFAULT_SETTINGS, saveMySettings, type UserSettings } from '../qb/api'
import { pickText, serverNow, type I18nText } from '../qb/legal'
import { QB } from '../qb/messages'
import { QB_OUTLINE_ON_NOTE } from '../qb/outline'
import { ROW_SWITCH } from '../pages/account/rowSwitch'
import { problemText } from '../qb/problems'
import { SETTINGS_QUERY, useSoundSetting } from '../qb/SoundSettings'
import { SheetHandle, SHEET_CLASS } from '../report/ReportSheet'
import {
  appUrl,
  readHeldAchievements,
  readNearAchievements,
  takerPagePath,
  type HeldAchievement,
  type NearAchievement,
} from './api'
import { certificateDetailPath } from './CertificateDetailPage'

/** 复制 / 改地址 / 分享 in the grey link box: white on it in light, unfilled in dark (QB_OUTLINE_ON_NOTE). */
const LINK_PILL = cn(QB_OUTLINE_ON_NOTE, 'h-8 shrink-0 rounded-full px-3.5 text-[14px] font-bold')

/** The certificates' list of before (the drawer's count still reads it). */
export const CERTIFICATIONS_QUERY = ['qb', 'my-certifications']
export const ACHIEVEMENTS_QUERY = ['qb', 'achievements'] as const

/**
 * The taker's achievements (Q123b, board ⑲; empty ⑲b), under the page's top bar (⑦e, v289): whether they are public and at
 * which address, the ones they are close to (at most three, each to its map), and the ones they hold, newest first,
 * each to its own page (⑲c) once its certificate is written.
 */
export function CertificatesPart() {
  return (
    <div className="-mx-4 flex flex-col" data-testid="certificates">
      <PublicAchievements />
      <div aria-hidden className="bg-border mx-3.5 h-px" />
      <NearAchievements />
      <HeldAchievements />
    </div>
  )
}

/** The address without its scheme, as the board writes it ("quizbuks.com/u/zhangsan"). */
export function shownAddress(url: string): string {
  return url.replace(/^https?:\/\//, '')
}

/** A day as ⑲ writes one: month and day, the year too when not this one ("12月2日"). */
export function monthDay(value: string, language: string, now: number = serverNow()): string {
  const day = new Date(value)
  if (Number.isNaN(day.getTime())) return ''
  return new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric',
    ...(day.getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}) }).format(day)
}

/** Copies a text, or says it could not (the address stays on screen to copy by hand). */
async function copy(text: string, done: string, failed: string) {
  try {
    await navigator.clipboard.writeText(text)
    notify.success(done)
  } catch {
    notify.error(failed)
  }
}

/**
 * "公开成就": the switch, and while it is on the address with "复制" and "改地址". Without an address yet, turning it
 * on asks for one first (the sheet), and saves both.
 */
function PublicAchievements() {
  const { t } = useTranslation(APP)
  const queryClient = useQueryClient()
  // The same query as the sound's and the quiz languages': one read of the settings.
  const settings = useSoundSetting()
  const [editing, setEditing] = useState<null | 'edit' | 'turnOn'>(null)
  const save = useMutation({
    mutationFn: (input: Partial<UserSettings>) => saveMySettings(input),
    onSuccess: (next) => {
      queryClient.setQueryData<UserSettings>(SETTINGS_QUERY, (before) => ({ ...(before ?? DEFAULT_SETTINGS), ...next }))
    },
    onError: (error) => notify.error(problemText(error)),
  })
  if (settings.isPending) {
    return <Loading className="px-4" data-testid="certificates-page-loading"><RowPlaceholder count={1} /></Loading>
  }
  const saved = settings.data?.publicHandle ?? ''
  const on = settings.data?.publicPage === true
  const url = saved ? appUrl(takerPagePath(saved)) : null
  const toggle = (checked: boolean) => {
    if (checked && !saved) setEditing('turnOn')
    else save.mutate({ publicPage: checked })
  }
  return (
    <section className="flex flex-col gap-2.5 px-3.5 pt-1 pb-4" aria-labelledby="certificates-page-title"
      data-testid="certificates-page">
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span id="certificates-page-title" className="text-[16px] font-bold">{t('certificates.page.title')}</span>
          <span className="text-muted-foreground text-[13px] leading-normal" data-testid="certificates-page-hint">
            {t(on ? 'certificates.page.hint' : 'certificates.page.offHint')}</span>
        </div>
        <Switch checked={on} disabled={save.isPending} onCheckedChange={toggle} className={ROW_SWITCH}
          aria-labelledby="certificates-page-title" data-testid="certificates-page-on" />
      </div>
      {on && url && (
        <div className="bg-muted flex items-center gap-2 rounded-[12px] px-3 py-2.5" data-testid="certificates-page-address">
          <span className="min-w-0 flex-1 truncate text-[14px] select-all" data-testid="certificates-page-url">
            {shownAddress(url)}</span>
          <Button variant="outline" size="sm" className={LINK_PILL}
            data-testid="certificates-page-copy"
            onClick={() => void copy(url, t('certificates.copied'), t('certificates.copyFailed'))}>
            {t('certificates.page.copy')}
          </Button>
          <Button variant="outline" size="sm" className={LINK_PILL}
            data-testid="certificates-handle-edit" onClick={() => setEditing('edit')}>
            {t('certificates.page.edit')}
          </Button>
        </div>
      )}
      <HandleSheet open={editing !== null} saved={saved} pending={save.isPending}
        onOpenChange={(open) => !open && setEditing(null)}
        onSave={(handle) => save.mutate(editing === 'turnOn' ? { publicHandle: handle, publicPage: true }
          : { publicHandle: handle }, {
          onSuccess: () => {
            setEditing(null)
            notify.success(t('certificates.page.saved'))
          },
        })} />
    </section>
  )
}

/**
 * The shape of a public address (the rules' line): whether it can be used says nothing of whether somebody else has
 * it, which the save answers (`QB_PUBLIC_HANDLE_TAKEN`). The same pattern as `settings.PublicHandles`.
 */
export const HANDLE_SHAPE = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/

/** "改公开地址": the address after the site's own part, its rules, and "保存". */
function HandleSheet({ open, saved, pending, onOpenChange, onSave }: {
  open: boolean
  saved: string
  pending: boolean
  onOpenChange: (open: boolean) => void
  onSave: (handle: string) => void
}) {
  const { t } = useTranslation(APP)
  const [typed, setTyped] = useState<string | null>(null)
  const handle = typed ?? saved
  const prefix = shownAddress(appUrl(takerPagePath('')))
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (handle.trim() !== '') onSave(handle.trim())
  }
  return (
    <Sheet open={open} onOpenChange={(next) => {
      if (!next) setTyped(null)
      onOpenChange(next)
    }}>
      <SheetContent side="bottom" showCloseButton={false} className={SHEET_CLASS} data-testid="certificates-handle-sheet">
        <SheetHandle />
        <form className="flex flex-col gap-3" onSubmit={submit}>
          <SheetTitle className="mt-1.5 text-[20px] font-extrabold">{t('certificates.page.sheetTitle')}</SheetTitle>
          <SheetDescription className="text-muted-foreground text-[14px] leading-relaxed">
            {t('certificates.page.sheetHint')}</SheetDescription>
          <Label htmlFor="certificates-handle" className="text-[14px] font-bold">{t('certificates.page.address')}</Label>
          <div className="border-input focus-within:border-primary flex h-12 items-center gap-0.5 rounded-[12px] border-[1.5px] px-3">
            <span className="text-muted-foreground shrink-0 text-[15px]" aria-hidden>{prefix}</span>
            <Input id="certificates-handle" value={handle} maxLength={30} autoCapitalize="none" autoCorrect="off"
              spellCheck={false} onChange={(event) => setTyped(event.target.value)}
              className="h-auto min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] shadow-none focus-visible:ring-0
                dark:bg-transparent"
              data-testid="certificates-handle" aria-describedby="certificates-handle-rules" />
          </div>
          {HANDLE_SHAPE.test(handle.trim()) && (
            <span className="text-primary flex items-center gap-1 text-[13px] font-bold" data-testid="certificates-handle-ok">
              <Check aria-hidden className="size-3.5" strokeWidth={3} />{t('certificates.page.available')}</span>
          )}
          <p id="certificates-handle-rules" className="text-muted-foreground text-[13px] leading-relaxed">
            {t('certificates.page.rules')}</p>
          <Button type="submit"
            className="bg-foreground text-background hover:bg-foreground/90 mt-1 h-12 rounded-full text-[16px] font-bold"
            disabled={pending || !HANDLE_SHAPE.test(handle.trim()) || handle.trim() === saved}
            data-testid="certificates-handle-save">
            {t('certificates.page.save')}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  )
}

/** A part's small grey heading ("快得到的", "得到了 N 个 · 新得的在前"). */
function PartTitle({ id, children, testId }: { id: string; children: ReactNode; testId?: string }) {
  return (
    <h2 id={id} className="text-muted-foreground px-3.5 pt-3.5 pb-1 text-[13px] font-bold" data-testid={testId}>
      {children}
    </h2>
  )
}

/** ⑦d: a part that could not be read says so in a line, with "重试". */
function Failed({ error, retry, testId }: { error: unknown; retry: () => void; testId: string }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  return (
    <div className="flex items-center gap-3 px-3.5 py-3" role="alert" data-testid={testId}>
      <span className="text-muted-foreground min-w-0 flex-1 text-[14px]">
        {t('certificates.failed')} {problemText(error)}</span>
      <Button variant="outline" size="sm" className="rounded-full" onClick={retry}>{tQb('retry')}</Button>
    </div>
  )
}

/** The medal in its 40 px square: held (light green), or still to get (a dashed gold edge). */
function Medal({ near = false }: { near?: boolean }) {
  return (
    <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-[10px]',
      near ? 'border-qb-reward text-qb-reward-foreground border-[1.8px] border-dashed' : 'bg-primary/10 text-primary')}
      aria-hidden>
      <CertificateIcon className="size-[22px]" />
    </span>
  )
}

const text = (value: I18nText | null, language: string) => (value ? pickText(value, language).text : '')

/** "快得到的": at most three, each with how much is done, to the map that grants it; nothing at all when none. */
function NearAchievements() {
  const { t, i18n } = useTranslation(APP)
  const near = useQuery({ queryKey: [...ACHIEVEMENTS_QUERY, 'near'], queryFn: readNearAchievements })
  if (near.isPending) {
    return <Loading className="px-4 pt-3" data-testid="achievements-near-loading"><RowPlaceholder count={2} /></Loading>
  }
  if (near.isError) return <Failed error={near.error} retry={() => void near.refetch()} testId="achievements-near-failed" />
  if (near.data.length === 0) return null
  const language = i18n.language
  const how = (row: NearAchievement) => {
    const description = text(row.description, language)
    const way = description || t('certificates.near.lit', { map: text(row.treeName, language),
      node: text(row.nodeName, language) })
    const issuer = issuerShown(row.issuerName, language)
    return issuer ? `${issuer} · ${way}` : way
  }
  return (
    <section aria-labelledby="achievements-near-title" data-testid="achievements-near">
      <PartTitle id="achievements-near-title">{t('certificates.near.title')}</PartTitle>
      <ul className="flex flex-col">
        {near.data.map((row) => (
          <li key={`${row.treeId}/${row.nodeId}`}>
            <FrameLink to={mapPath(row.treeId)} data-testid="achievement-near" data-achievement={row.achievementId}
              className="text-foreground flex items-center gap-3 px-3.5 py-2 no-underline">
              <Medal near />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{text(row.name, language)}</span>
                  <span className="text-primary shrink-0 text-[13px] font-bold" data-testid="achievement-near-count">
                    {row.done} / {row.needed}</span>
                </span>
                <span className="text-muted-foreground truncate text-[13px]">{how(row)}</span>
                <span className="bg-muted block h-[5px] overflow-hidden rounded-full" aria-hidden>
                  <span className="bg-primary block h-[5px]"
                    style={{ width: `${Math.round((row.done / Math.max(row.needed, 1)) * 100)}%` }} />
                </span>
              </span>
            </FrameLink>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** "得到了 N 个 · 新得的在前", or ⑲b's empty state when there are none. */
function HeldAchievements() {
  const { t, i18n } = useTranslation(APP)
  const held = useQuery({ queryKey: [...ACHIEVEMENTS_QUERY, 'held'], queryFn: readHeldAchievements })
  if (held.isPending) {
    return <Loading className="px-4 pt-3" data-testid="achievements-held-loading"><RowPlaceholder count={4} /></Loading>
  }
  if (held.isError) return <Failed error={held.error} retry={() => void held.refetch()} testId="achievements-held-failed" />
  if (held.data.length === 0) {
    return (
      <EmptyState className="px-6" title={t('certificates.empty.title')} description={t('certificates.empty.description')}
        action={{ label: t('certificates.empty.action'), to: '/', testId: 'achievements-empty-action' }}
        data-testid="achievements-empty" />
    )
  }
  const language = i18n.language
  return (
    <section aria-labelledby="achievements-held-title">
      <PartTitle id="achievements-held-title" testId="achievements-held-title">
        {t('certificates.gotten.title', { count: held.data.length })}</PartTitle>
      <ul className="flex flex-col">
        {held.data.map((row) => <HeldRow key={row.key} row={row} language={language} />)}
      </ul>
    </section>
  )
}

/** A held achievement: to its page (⑲c) once its certificate is written (until then it leads nowhere and has no ›). */
function HeldRow({ row, language }: { row: HeldAchievement; language: string }) {
  const { t } = useTranslation(APP)
  // P23: one earned by the answer record (no map, no node) says what it is for, as "almost there" does; never 「」の「」.
  const map = text(row.treeName, language)
  const node = text(row.nodeName, language)
  const how = map && node ? t('certificates.gotten.lit', { map, node }) : text(row.description, language)
  const when = monthDay(row.heldAt, language)
  const body = (
    <>
      <Medal />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[16px] font-bold">{text(row.name, language)}</span>
        {how && <span className="truncate text-[13px]">{how}</span>}
        <span className="text-muted-foreground truncate text-[12px]">
          {row.issuerName ? `${issuerShown(row.issuerName, language)} · ${when}` : when}</span>
      </span>
    </>
  )
  const classes = 'text-foreground flex items-center gap-3 px-3.5 py-2.5 no-underline'
  return (
    <li>
      {row.certificateId ? (
        <FrameLink to={certificateDetailPath(row.certificateId)} className={classes} data-testid="achievement-held"
          data-achievement={row.key}>
          {body}
          <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
        </FrameLink>
      ) : (
        <div className={classes} data-testid="achievement-held" data-achievement={row.key}>{body}</div>
      )}
    </li>
  )
}
