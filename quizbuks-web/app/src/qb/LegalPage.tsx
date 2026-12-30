import { Button, cn, MarkdownView, Sheet, SheetContent, SheetDescription, SheetTitle, Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, FileText } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDay, LEGAL_ORIGINAL, legalGoverned, minuteNow, pickText, readLegal, readLegalHistory, readLegalVersion, type I18nText,
  type LegalHistoryRow, type LegalKind } from './legal'
import { QB } from './messages'
import { Link, useLocation } from './router'
import { QB_OUTLINE, QB_OUTLINE_ON_NOTE } from './outline'

/*
 * The legal texts as the boards ㊺ ㊺b ㊺d draw them (Q122c, prototype v204/v208): a page with the text in effect, the
 * version announced for later as a yellow row, and every version; a page of one older (or announced) version with the
 * way back to the one in effect; and a sheet rising from the bottom with one version, over the forms that ask to accept
 * it. Shared by both SPAs (the Sponsor app's texts look the same).
 */

/** A pill of a version's state (㊺: 预告 yellow, 施行中 green). */
const PILL = 'inline-flex h-[22px] items-center rounded-full px-2 text-xs font-bold'

/** The grey line of a version: its number, when it takes or took effect, and what replaced it. */
function versionLine(t: (key: string, values?: Record<string, unknown>) => string, language: string,
  version: { versionNo: number; effectiveAt: string; withdrawn?: boolean }, current: number | null): string {
  const date = formatDay(version.effectiveAt, language, { shortWhenAhead: true })
  const announced = current === null || version.versionNo > current
  const parts = [t('legal.version', { n: version.versionNo }),
    t(version.withdrawn ? 'legal.wasToTakeEffect' : announced ? 'legal.effectiveFrom' : 'legal.effectiveSince', { date })]
  if (!version.withdrawn && current !== null && version.versionNo < current) {
    parts.push(t('legal.supersededBy', { n: current }))
  }
  return parts.join(' · ')
}

/**
 * Grey shapes while a text is on the way (⑦d: nothing for 0.3 s, no spinner). `qb/` is shared with the Sponsor app,
 * which has no `frame/`: the same rule with the platform's `Skeleton`.
 */
function LegalPlaceholder() {
  const { t } = useTranslation(QB)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setShown(true), 300)
    return () => window.clearTimeout(timer)
  }, [])
  return (
    <div role="status" aria-busy="true" aria-label={t('legal.loading')} className="flex flex-col gap-3" data-testid="loading">
      {shown && [60, 100, 95, 100, 80].map((width, i) => (
        <Skeleton key={i} style={{ width: `${width}%` }}
          className={cn('rounded-md motion-reduce:animate-none', i === 0 ? 'h-6' : 'h-4')} />
      ))}
    </div>
  )
}

/** What a text says when it cannot be read, or when nothing is published yet (in the middle, as ⑦c). */
function LegalNotice({ text, onRetry, testId }: { text: string; onRetry?: () => void; testId: string }) {
  const { t } = useTranslation(QB)
  return (
    <div className="flex flex-col items-center gap-3 px-2 pt-8 text-center" data-testid={testId}>
      <p className="text-muted-foreground text-[15px] leading-relaxed">{text}</p>
      {onRetry && (
        <Button variant="outline" className="h-11 w-full rounded-full text-[15px] font-bold" onClick={onRetry}
          data-testid="legal-retry">{t('retry')}</Button>
      )}
    </div>
  )
}

/**
 * A legal text in the reader's language: English governs (the requester, 2026-12-30, in place of Japanese), so any other
 * language says so in a grey note with "看英文原文"; a language the text lacks (Chinese) shows the English one and says
 * that too (㊺). Markdown only through `MarkdownView` (no raw HTML).
 */
export function LegalText({ body, title, testId, boxRadius = 'rounded-xl', governed = true }: {
  body: I18nText
  /** Whether this kind says which language governs (`legalGoverned`): without, only a missing language is told. */
  governed?: boolean
  /** The grey note's corner (the Taker app writes its board's out: its theme's steps are square). */
  boxRadius?: string
  /** The version's own title (㊺ "Terms of Use"), between the note and the text. */
  title?: { text: string; lang?: string }
  testId?: string
}) {
  const { t, i18n: { language } } = useTranslation(QB)
  const [original, setOriginal] = useState(false)
  const translated = pickText(body, language, LEGAL_ORIGINAL)
  const english = language.startsWith('en')
  // Shown in English already (the reader's language lacks the text): the governing text, no original to switch to.
  const inEnglish = translated.lang === 'en'
  const shown = original && body.en?.trim() ? { text: body.en, lang: 'en' } : translated
  const note = [inEnglish && !original ? t('legal.shownInEnglish') : null, governed ? t('legal.governing') : null]
    .filter(Boolean).join('')
  return (
    <div className="flex flex-col gap-4" data-testid={testId}>
      {!english && note && (
        <div role="note" className={`bg-muted flex flex-col items-start gap-2 ${boxRadius} px-3.5 py-3 text-sm leading-relaxed`}
          data-testid="legal-governing">
          <span data-testid={inEnglish && !original ? 'legal-in-english' : undefined}>{note}</span>
          {governed && !inEnglish && body.en?.trim() && (
            <Button variant="outline" data-testid="legal-original" onClick={() => setOriginal(!original)}
              // White on the grey note in the light look (㊺b ㊺d), no fill in the dark one.
              className={`${QB_OUTLINE_ON_NOTE} h-8 rounded-full px-3.5 text-[13px] font-bold`}>
              {original ? t('legal.showTranslation') : t('legal.showEnglish')}
            </Button>
          )}
        </div>
      )}
      {title?.text && <h2 className="text-[20px] leading-7 font-extrabold" lang={title.lang}>{title.text}</h2>}
      <div className="text-[15px] leading-relaxed">
        <MarkdownView text={title?.text ? withoutLeadingHeading(shown.text) : shown.text} lang={shown.lang} />
      </div>
    </div>
  )
}

/** The texts start with their own name as a heading (`# 利用規約`); under the title (h2) it would be said twice. */
export function withoutLeadingHeading(text: string): string {
  return text.replace(/^\s*#{1,2}[ \t][^\n]*(\n+|$)/, '')
}

/** The text of one version: its own title (h2) and body, and a note when it was withdrawn before taking effect. */
function VersionText({ version, kind, boxRadius = 'rounded-xl' }: {
  version: { versionNo: number; title: I18nText | null; body: I18nText | null; withdrawn?: boolean }
  kind: LegalKind
  boxRadius?: string
}) {
  const { t, i18n: { language } } = useTranslation(QB)
  const title = pickText(version.title, language, LEGAL_ORIGINAL)
  return (
    <article className="flex flex-col gap-4" data-testid="legal-text" data-version={version.versionNo}>
      {version.withdrawn && (
        <p className={`bg-muted ${boxRadius} px-3.5 py-3 text-sm`} data-testid="legal-withdrawn-note">
          {t('legal.withdrawnNote')}
        </p>
      )}
      <LegalText body={version.body ?? {}} title={title} testId="legal-body" boxRadius={boxRadius}
        governed={legalGoverned(kind)} />
    </article>
  )
}

/** Every version, newest first, each row leading to its text (㊺ "全部版本"). */
function History({ kind, rows, current, path }: {
  kind: LegalKind
  rows: LegalHistoryRow[]
  current: number | null
  path: string
}) {
  const { t, i18n: { language } } = useTranslation(QB)
  return (
    <section className="flex flex-col" aria-labelledby={`history-${kind}`} data-testid="legal-history">
      <h2 id={`history-${kind}`} className="pt-3 pb-2 text-[20px] leading-6 font-extrabold">{t('legal.history')}</h2>
      <ul className="border-border -mx-4 flex flex-col border-t">
        {rows.map((row) => {
          const summary = pickText(row.changeSummary, language, LEGAL_ORIGINAL)
          const announced = !row.withdrawn && (current === null || row.versionNo > current)
          return (
            <li key={row.versionNo} className="border-border border-b" data-testid={`legal-history-${row.versionNo}`}>
              <Link to={row.versionNo === current ? path : `${path}?v=${row.versionNo}`}
                className="hover:bg-accent flex items-center gap-3 px-4 py-3">
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2 text-[15px] font-bold">
                    {t('legal.version', { n: row.versionNo })}
                    {announced && <span className={cn(PILL, 'bg-qb-reward/15 text-qb-reward-foreground')}
                      data-testid="legal-announced">{t('legal.announced')}</span>}
                    {row.versionNo === current && <span className={cn(PILL, 'bg-primary/10 text-primary')}
                      data-testid="legal-in-effect">{t('legal.inEffect')}</span>}
                    {row.withdrawn && <span className={cn(PILL, 'bg-muted text-muted-foreground')}
                      data-testid="legal-withdrawn">{t('legal.withdrawn')}</span>}
                  </span>
                  <span className="text-muted-foreground text-[13px]">
                    {t(row.withdrawn ? 'legal.wasToTakeEffect' : announced ? 'legal.effectiveFrom'
                      : 'legal.effectiveSince', { date: formatDay(row.effectiveAt, language, { shortWhenAhead: true }) })}
                  </span>
                  {summary.text && (
                    <span className="text-sm leading-normal" lang={summary.lang}>{summary.text}</span>
                  )}
                </span>
                <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** The first row of a text's page: its name with the file icon, the grey version line under it. */
export interface LegalLeadProps {
  title: string
  /** The version line (with `data-testid="legal-version"`), once known. */
  note?: ReactNode
}

/** The first row when the front end gives none (the Sponsor app, the app's pages before signing in). */
function DefaultLead({ title, note }: LegalLeadProps) {
  return (
    <div className="flex flex-col gap-1">
      <h1 id="legal-title" tabIndex={-1} className="flex items-center gap-2.5 text-[26px] leading-tight font-extrabold outline-none">
        <FileText aria-hidden className="text-primary size-[26px] shrink-0" />
        {title}
      </h1>
      {note && <div className="text-muted-foreground text-[13px]">{note}</div>}
    </div>
  )
}

/**
 * A legal text's page (U-73, P-05; `/legal/<slug>`), readable without signing in. Without `?v=` (㊺): the version in
 * effect, the announced one as a yellow row, every version. With `?v=<n>` (㊺b): that version alone, with the way back
 * to the one in effect. Only published versions exist for the public templates; a draft is never shown.
 */
export function LegalPage({ kind, lead = DefaultLead, boxRadius = 'rounded-xl' }: {
  kind: LegalKind
  /** The page's first row (the app's `TitleLead`); its heading's id `legal-title`. */
  lead?: (props: LegalLeadProps) => ReactNode
  /** The corner of the page's boxes (the note, the announced version's row); the Taker app passes ㊺'s 12 px. */
  boxRadius?: string
}) {
  const { t, i18n: { language } } = useTranslation(QB)
  const { path, search } = useLocation()
  const asked = Number(new URLSearchParams(search).get('v')) || null
  const [at] = useState(minuteNow)
  const current = useQuery({ queryKey: ['qb', 'legal', kind, at], queryFn: () => readLegal(kind, at) })
  const version = useQuery({ queryKey: ['qb', 'legal-version', kind, asked], enabled: asked !== null,
    queryFn: () => readLegalVersion(kind, asked!) })
  const history = useQuery({ queryKey: ['qb', 'legal-history', kind], enabled: asked === null,
    queryFn: () => readLegalHistory(kind) })

  const currentNo = current.data?.versionNo ?? null
  const shown = asked !== null ? version.data : currentNo !== null ? current.data : null
  const ready = !current.isPending && !(asked !== null && version.isPending)
  const failed = current.isError || version.isError
  const note = ready && !failed && shown && shown.versionNo !== null
    ? <span data-testid="legal-version">{versionLine(t, language,
      { versionNo: shown.versionNo, effectiveAt: shown.effectiveAt!, withdrawn: 'withdrawn' in shown && shown.withdrawn },
      currentNo)}</span>
    : undefined

  let content
  if (!ready) content = <LegalPlaceholder />
  else if (failed) {
    content = <LegalNotice text={t('failed')} testId="legal-error"
      onRetry={() => void Promise.all([current.refetch(), asked !== null && version.refetch()])} />
  } else if (!shown || shown.versionNo === null || !shown.body) {
    content = <LegalNotice text={t('legal.none')} testId="legal-none" />
  } else content = <VersionText version={{ ...shown, versionNo: shown.versionNo }} kind={kind}
    boxRadius={boxRadius} />

  const upcoming = current.data?.upcomingVersionNo
  const upcomingAt = current.data?.upcomingEffectiveAt
  return (
    <section className="flex flex-col gap-4" aria-labelledby="legal-title" data-testid="legal-page" data-kind={kind}>
      {lead({ title: t(`legal.kinds.${kind}`), note })}
      {asked === null && upcoming && upcomingAt && (
        <Link to={`${path}?v=${upcoming}`} data-testid="legal-upcoming"
          className={`border-qb-reward bg-qb-reward/15 flex items-center gap-2.5 ${boxRadius} border px-3.5 py-3`}>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[15px] font-bold">
              {t('legal.upcoming', { n: upcoming, date: formatDay(upcomingAt, language, { shortWhenAhead: true }) })}
            </span>
            <span className="text-qb-reward-foreground text-[13px]">{t('legal.readUpcoming')}</span>
          </span>
          <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
        </Link>
      )}
      {asked !== null && currentNo !== null && asked !== currentNo && (
        <Button asChild variant="outline" data-testid="legal-back-current"
          className={`${QB_OUTLINE} h-11 w-full rounded-full text-[15px] font-bold`}>
          <Link to={path}>{t('legal.backToCurrent', { n: currentNo })}</Link>
        </Button>
      )}
      {content}
      {asked === null && history.isSuccess && history.data.length > 0 && (
        <History kind={kind} rows={history.data} current={currentNo} path={path} />
      )}
    </section>
  )
}

/** How far down a swipe on the sheet closes it (as Q120d's menu). */
const SWIPE_CLOSE = 60

/**
 * A legal text in a sheet rising from the bottom (㊺d, v208), for the forms that ask to accept it (sign-up, the
 * welcome step, a Sponsor's application, a new version to accept): the form stays as it was, and nothing opens
 * another window, which in an installed app has no way back but closing it. No ×: a swipe down (on its handle and
 * title, or on the text scrolled to its top), a tap outside or Escape closes it; a close button only for screen
 * readers (the main session, 2026-12-03).
 */
export function LegalSheet({ kind, versionNo, open, onOpenChange }: {
  kind: LegalKind
  /** The version to show (the one the user is asked to accept); the one in effect when absent. */
  versionNo?: number
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation(QB)
  const swipeFrom = useRef<number | null>(null)
  const body = useRef<HTMLDivElement>(null)
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" showCloseButton={false} data-testid="legal-sheet"
        className="mx-auto h-[calc(100dvh-64px)] w-full max-w-2xl gap-0 overflow-hidden rounded-t-[20px] border-0 p-0"
        onPointerDown={(event) => {
          const inText = body.current?.contains(event.target as Node)
          swipeFrom.current = !inText || (body.current?.scrollTop ?? 0) <= 0 ? event.clientY : null
        }}
        onPointerUp={(event) => {
          const from = swipeFrom.current
          swipeFrom.current = null
          if (from !== null && event.clientY - from > SWIPE_CLOSE) onOpenChange(false)
        }}
        onPointerCancel={() => { swipeFrom.current = null }}>
        <div className="flex justify-center pt-2" aria-hidden>
          <span className="bg-qb-outline h-[5px] w-10 rounded-full" data-testid="legal-sheet-handle" />
        </div>
        <SheetTitle className="px-4 pt-2 text-[20px] leading-7 font-extrabold">{t(`legal.kinds.${kind}`)}</SheetTitle>
        <div ref={body} className="flex-1 overflow-y-auto px-4 pb-8">
          {/* Mounted on each opening: it starts again from the version the link names. */}
          {open && <SheetDocument kind={kind} versionNo={versionNo} />}
        </div>
        <Button variant="ghost" className="sr-only" data-testid="legal-sheet-close" onClick={() => onOpenChange(false)}>
          {t('legal.close')}
        </Button>
      </SheetContent>
    </Sheet>
  )
}

/** The sheet's text: the version named, else the one in effect; its grey version line, then the text (㊺d). */
function SheetDocument({ kind, versionNo }: { kind: LegalKind; versionNo?: number }) {
  const { t, i18n: { language } } = useTranslation(QB)
  const [at] = useState(minuteNow)
  const current = useQuery({ queryKey: ['qb', 'legal', kind, at], queryFn: () => readLegal(kind, at) })
  const version = useQuery({ queryKey: ['qb', 'legal-version', kind, versionNo ?? null], enabled: versionNo != null,
    queryFn: () => readLegalVersion(kind, versionNo!) })
  if (current.isPending || (versionNo != null && version.isPending)) return <LegalPlaceholder />
  if (current.isError || version.isError) {
    return <LegalNotice text={t('failed')} testId="legal-error"
      onRetry={() => void Promise.all([current.refetch(), versionNo != null && version.refetch()])} />
  }
  const currentNo = current.data?.versionNo ?? null
  const shown = versionNo != null ? version.data : currentNo !== null ? current.data : null
  if (!shown || shown.versionNo === null || !shown.body) {
    return <LegalNotice text={t('legal.none')} testId="legal-none" />
  }
  return (
    <div className="flex flex-col gap-4">
      <SheetDescription className="text-muted-foreground text-[13px]" data-testid="legal-version">
        {versionLine(t, language, { versionNo: shown.versionNo, effectiveAt: shown.effectiveAt!,
          withdrawn: 'withdrawn' in shown && shown.withdrawn }, currentNo)}
      </SheetDescription>
      <VersionText version={{ ...shown, versionNo: shown.versionNo }} kind={kind} />
    </div>
  )
}
