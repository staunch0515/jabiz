import { i18n } from '@jabiz/client'
import {
  Alert,
  AlertDescription,
  Button,
  ConfirmDialog,
  Input,
  Label,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  notify,
} from '@jabiz/ui'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import {
  cancelNotice,
  instantOf,
  localOf,
  NOTICE_LIMITS,
  NOTICES_QUERY,
  saveNotice,
  sendNotice,
  withdrawNotice,
  type NoticeRow,
  type Problem,
  type PublicationOption,
  type SaveOutput,
} from '../../notices/api'
import { withIssue } from '../../qb/issue'
import { pickText } from '../../qb/legal'
import { problemText } from '../../qb/problems'
import { useMySponsor } from '../../profile/api'
import { dayTime, noticeFate, noticeState } from './format'
import { NOTICE_ID } from './ids'
import { NoticePreview } from './NoticePreview'
import { ScheduleField } from './ScheduleField'
import './messages'
import { WithTip } from '../../infotip/InfoTip'

/** The languages of a notice, in the board's order, by their own names. */
const LANGUAGES = [['zh', '中文'], ['ja', '日本語'], ['en', 'English']] as const
type Language = (typeof LANGUAGES)[number][0]

/**
 * The language of the editor's first tab when nothing is written and the interface's is none of the three. Takers of
 * an unwritten language see the Sponsor's own (the author's original, 2026-12-16), never a fixed one.
 */
const FIRST: Language = LANGUAGES[0][0]

/** How long typing must stop before the draft is saved (plan Q119e §4.7). */
export const AUTOSAVE_MS = 1_500

interface Draft {
  title: Partial<Record<Language, string>>
  body: Partial<Record<Language, string>>
  publicationId: string | null
  later: boolean
  at: string
}

const isLanguage = (code: string): code is Language => LANGUAGES.some(([lang]) => lang === code)

function draftOf(row: NoticeRow | null): Draft {
  const texts = (map: Record<string, string> | undefined) => Object.fromEntries(Object.entries(map ?? {})
    .filter(([lang]) => isLanguage(lang)))
  return {
    title: texts(row?.title),
    body: texts(row?.body),
    publicationId: row?.publicationId ?? null,
    later: !!row?.scheduledAt,
    at: localOf(row?.scheduledAt ?? null),
  }
}

/** The texts written, without the blank languages. */
const written = (map: Partial<Record<Language, string>>) =>
  Object.fromEntries(Object.entries(map).filter(([, text]) => !!text?.trim())) as Record<string, string>

const hasText = (draft: Draft) => Object.keys(written(draft.title)).length + Object.keys(written(draft.body)).length > 0

function firstLanguage(row: NoticeRow | null, original: string | null): Language {
  const writes = (lang: string) => !!row?.title[lang]?.trim() || !!row?.body[lang]?.trim()
  if (original && isLanguage(original) && writes(original)) return original
  const own = LANGUAGES.find(([lang]) => writes(lang))
  if (own) return own[0]
  if (original && isLanguage(original)) return original
  const base = i18n.language.split('-')[0]
  return isLanguage(base) ? base : FIRST
}

/** The notice's author's language: the Sponsor's own (`QbSponsor.language`, as `qb.app.inbox` gives Takers). */
function useOriginal(): string | null {
  const language = useMySponsor().data?.language
  return language ? language.split('-')[0] : null
}

const changedElsewhere = (error: unknown) => JSON.stringify(error ?? null).includes('QB_BROADCAST_CHANGED')

/** A publication as the picker names it: when it starts, or that it is live; only to the invited when so. */
export function usePublicationLabel() {
  const { t } = useTranslation(SPONSOR)
  return (option: PublicationOption) => {
    const name = option.status === 'SCHEDULED'
      ? t('scholarNotices.composer.startsAt', { name: option.name, time: dayTime(option.startAt, i18n.language) })
      : t('scholarNotices.composer.live', { name: option.name })
    return option.audience === 'INVITED' ? `${name} · ${t('scholarNotices.composer.invited')}` : name
  }
}

/** The language tabs, each unwritten one marked "没写". */
function LanguageTabs({ language, onChange, isWritten }: { language: Language; onChange: (lang: Language) => void;
  isWritten: (lang: Language) => boolean }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <SegmentedControl<Language> value={language} onChange={onChange} aria-label={t('scholarNotices.composer.languages')}
      data-testid={NOTICE_ID.language} className="max-w-full self-start overflow-x-auto rounded-full p-1 [&>*]:shrink-0 [&>*]:rounded-full"
      options={LANGUAGES.map(([lang, name]) => ({ value: lang,
        label: isWritten(lang) ? name : t('scholarNotices.composer.notWritten', { language: name }) }))} />
  )
}

/** The card of the right column (board S19): the head with its state, then what it holds. */
function ComposerCard({ heading, state, children }: { heading: string; state: ReactNode; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={`${id}-h`} data-testid={NOTICE_ID.composer}
      className="bg-card border-primary flex min-w-0 flex-[1_1_420px] flex-col gap-3.5 rounded-2xl border-2 p-5">
      <div className="flex items-center gap-2.5">
        <h2 id={`${id}-h`} className="flex-1 text-lg font-extrabold">{heading}</h2>
        <span className="text-muted-foreground text-[13px]" role="status" data-testid={NOTICE_ID.saveState}>{state}</span>
      </div>
      {children}
    </section>
  )
}

type SaveState = 'idle' | 'saving' | 'saved' | 'failed' | 'changed'

/**
 * "写通知" (board S19, right column): the publication whose Takers get it (scheduled and live ones; one only for the
 * invited goes to the invitees, in its card's regions), the title and text in each language, now or at a time, and
 * how it looks in the app. The draft is saved 1.5 s after typing stops; every save answers with the problems sending
 * would meet (the server's rules), shown when the Sponsor sends. A newer revision elsewhere stops the saving.
 */
export function NoticeComposer({ row, publications, onSaved, onDone }: {
  row: NoticeRow | null
  publications: PublicationOption[] | undefined
  /** A new draft got its id. */
  onSaved: (broadcastId: string) => void
  /** Sent, scheduled or discarded: what the page shows next (null: a new notice). */
  onDone: (broadcastId: string | null) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const queryClient = useQueryClient()
  const publicationLabel = usePublicationLabel()
  const [draft, setDraft] = useState<Draft>(() => draftOf(row))
  const original = useOriginal()
  const [language, setLanguage] = useState<Language>(() => firstLanguage(row, original))
  const [saveState, setSaveState] = useState<SaveState>(row ? 'saved' : 'idle')
  const [failure, setFailure] = useState<unknown>(null)
  const [problems, setProblems] = useState<Problem[]>([])
  const [showProblems, setShowProblems] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const draftRef = useRef(draft)
  useEffect(() => {
    draftRef.current = draft
  })
  const saved = useRef<{ broadcastId: string; revision: number } | null>(
    row ? { broadcastId: row.broadcastId, revision: row.revision } : null)
  const savedAs = useRef(JSON.stringify(draftOf(row)))
  const output = useRef<SaveOutput | null>(null)
  const inFlight = useRef<Promise<void> | null>(null)
  const stopped = useRef(false)

  const publication = publications?.find((option) => option.publicationId === draft.publicationId) ?? null
  // A new notice of a Sponsor with one publication to choose is about that one.
  if (!row && draft.publicationId == null && publications?.length === 1) {
    setDraft({ ...draft, publicationId: publications[0].publicationId })
  }

  /** Saves what is written unless the server has it already; answers the latest save's output. */
  const flush = async (force = false): Promise<SaveOutput | null> => {
    while (inFlight.current) await inFlight.current
    if (stopped.current) return null
    const current = draftRef.current
    const json = JSON.stringify(current)
    if (json === savedAs.current && (output.current || !force)) return output.current
    if (!saved.current && !hasText(current) && !force) return null
    const options = publications ?? []
    const regions = options.find((option) => option.publicationId === current.publicationId)?.regions ?? []
    let result: SaveOutput | null = null
    inFlight.current = (async () => {
      setSaveState('saving')
      try {
        result = await saveNotice({
          broadcastId: saved.current?.broadcastId ?? null,
          baseRevision: saved.current?.revision ?? null,
          title: written(current.title),
          body: written(current.body),
          publicationId: current.publicationId,
          regions,
          scheduledAt: current.later ? instantOf(current.at) : null,
        })
        const isNew = !saved.current
        saved.current = { broadcastId: result.broadcastId, revision: result.revision }
        savedAs.current = json
        output.current = result
        setProblems(result.problems)
        setFailure(null)
        setSaveState('saved')
        if (isNew) onSaved(result.broadcastId)
        void queryClient.invalidateQueries({ queryKey: NOTICES_QUERY })
      } catch (error) {
        setFailure(error)
        if (changedElsewhere(error)) {
          stopped.current = true
          setSaveState('changed')
        } else {
          setSaveState('failed')
        }
      }
    })()
    await inFlight.current
    inFlight.current = null
    return result ?? (savedAs.current === json ? output.current : null)
  }
  const flushRef = useRef(flush)
  useEffect(() => {
    flushRef.current = flush
  })

  const json = JSON.stringify(draft)
  useEffect(() => {
    if (json === savedAs.current) return
    const timer = setTimeout(() => void flushRef.current(), AUTOSAVE_MS)
    return () => clearTimeout(timer)
  }, [json])
  // What was typed in the last moment before leaving is saved too.
  useEffect(() => () => void flushRef.current(), [])

  const change = (next: Partial<Draft>) => setDraft((current) => ({ ...current, ...next }))
  const setText = (field: 'title' | 'body', text: string) =>
    setDraft((current) => ({ ...current, [field]: { ...current[field], [language]: text } }))

  const send = async () => {
    const result = await flush(true)
    if (!result) return
    if (result.problems.length > 0) {
      setShowProblems(true)
      return
    }
    setConfirming(true)
  }
  const confirmSend = async () => {
    try {
      const result = await sendNotice(saved.current!.broadcastId, saved.current!.revision)
      notify.success(result.status === 'SCHEDULED' ? t('scholarNotices.composer.scheduled')
        : t('scholarNotices.composer.sent'))
      stopped.current = true
      await queryClient.invalidateQueries({ queryKey: NOTICES_QUERY })
      onDone(result.broadcastId)
    } catch (error) {
      notify.error(changedElsewhere(error) ? t('scholarNotices.composer.changed') : problemText(error))
      throw error
    }
  }
  const discard = async () => {
    if (!saved.current) {
      onDone(null)
      return
    }
    while (inFlight.current) await inFlight.current
    try {
      await cancelNotice(saved.current.broadcastId, saved.current.revision)
      stopped.current = true
      notify.success(t('scholarNotices.composer.discarded'))
      await queryClient.invalidateQueries({ queryKey: NOTICES_QUERY })
      onDone(null)
    } catch (error) {
      notify.error(changedElsewhere(error) ? t('scholarNotices.composer.changed') : problemText(error))
      throw error
    }
  }

  const titleText = draft.title[language] ?? ''
  const bodyText = draft.body[language] ?? ''
  // What Takers of this language see: theirs, else the Sponsor's original (as qb.app.inbox and the app's pickText).
  const shownTitle = pickText(written(draft.title), language, original)
  const shownBody = pickText(written(draft.body), language, original)
  const shown = (field: 'title' | 'body') => (field === 'title' ? shownTitle : shownBody).text
  const shownLang = draft.title[language]?.trim() || draft.body[language]?.trim() ? language
    : shownTitle.lang ?? shownBody.lang ?? language
  const at = draft.later ? instantOf(draft.at) : null
  const stateText = saveState === 'saving' ? t('scholarNotices.composer.saving')
    : saveState === 'saved' ? t('scholarNotices.composer.saved')
      : saveState === 'failed' || saveState === 'changed' ? t('scholarNotices.composer.notSaved')
        : t('scholarNotices.composer.draft')
  const sendLabel = draft.later ? t('scholarNotices.composer.schedule') : t('scholarNotices.composer.sendNow')

  return (
    <ComposerCard heading={t('scholarNotices.composer.title')} state={stateText}>
      <div className="flex flex-col gap-1.5">
        {publications?.length === 0 ? (
          <Label htmlFor={`${id}-publication`} className="text-sm font-bold">{t('scholarNotices.composer.publication')}</Label>
        ) : (
          <WithTip label={t('scholarNotices.composer.publication')} tip={t('scholarNotices.composer.publicationHint')}
            testId="notice-publication-hint">
            <Label htmlFor={`${id}-publication`} className="text-sm font-bold">{t('scholarNotices.composer.publication')}</Label>
          </WithTip>
        )}
        <Select value={draft.publicationId ?? undefined} onValueChange={(next) => {
          // Radix's select reports an empty value when its value is set from outside before its items exist.
          if (next) change({ publicationId: next })
        }}>
          <SelectTrigger id={`${id}-publication`} className="w-full"
            aria-describedby={publications?.length === 0 ? `${id}-publication-hint` : undefined}
            data-testid={NOTICE_ID.publication}>
            <SelectValue placeholder={t('scholarNotices.composer.choose')} />
          </SelectTrigger>
          <SelectContent>
            {(publications ?? []).map((option) => (
              <SelectItem key={option.publicationId} value={option.publicationId}>{publicationLabel(option)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {/* 「没有可选的发布」 says why nothing can be chosen, so it stays in sight. */}
        {publications?.length === 0 && (
          <span id={`${id}-publication-hint`} className="text-muted-foreground text-[13px] leading-relaxed">
            {t('scholarNotices.composer.noPublication')}
          </span>
        )}
        {publication?.audience === 'INVITED' && (
          <span className="text-[13px] font-bold" data-testid={NOTICE_ID.invited}>
            {t('scholarNotices.composer.invitedHint')}
          </span>
        )}
      </div>
      <LanguageTabs language={language} onChange={setLanguage}
        isWritten={(lang) => !!draft.title[lang]?.trim() || !!draft.body[lang]?.trim()} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-title`} className="text-sm font-bold">{t('scholarNotices.composer.heading')}</Label>
        <Input id={`${id}-title`} value={titleText} maxLength={NOTICE_LIMITS.title} lang={language}
          data-testid={NOTICE_ID.title} onChange={(event) => setText('title', event.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <WithTip label={t('scholarNotices.composer.body')} tip={t('scholarNotices.composer.bodyHint')}
          testId="notice-body-hint">
          <Label htmlFor={`${id}-body`} className="text-sm font-bold">{t('scholarNotices.composer.body')}</Label>
        </WithTip>
        <Textarea id={`${id}-body`} value={bodyText} rows={3} maxLength={NOTICE_LIMITS.body} lang={language}
          data-testid={NOTICE_ID.body}
          onChange={(event) => setText('body', event.target.value)} />
      </div>
      <ScheduleField later={draft.later} at={draft.at} onChange={change} />
      <NoticePreview title={shown('title')} body={shown('body')} lang={shownLang}
        note={at ? t('scholarNotices.composer.previewAt', { time: dayTime(at, i18n.language) })
          : t('scholarNotices.composer.previewNow')} />
      {saveState === 'changed' ? (
        <Alert variant="destructive" data-testid={NOTICE_ID.conflict}>
          <AlertDescription className="flex flex-wrap items-center gap-2">
            {t('scholarNotices.composer.changed')}
            <Button size="sm" variant="outline" onClick={() => onDone(saved.current?.broadcastId ?? null)}>
              {t('scholarNotices.composer.reload')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : saveState === 'failed' && failure ? (
        <Alert variant="destructive" data-testid={NOTICE_ID.conflict}>
          <AlertDescription>{problemText(failure)}</AlertDescription>
        </Alert>
      ) : null}
      {showProblems && problems.length > 0 && (
        <Alert variant="warning" data-testid={NOTICE_ID.problems}>
          <AlertDescription>
            <p className="font-medium">{t('scholarNotices.composer.problems')}</p>
            <ul className="list-disc pl-5">
              {problems.map((problem) => (
                <li key={`${problem.field}:${problem.code}`} data-code={problem.code}>{problem.message}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" className="rounded-full" data-testid={NOTICE_ID.discard}
          onClick={() => (saved.current ? setDiscarding(true) : void discard())}>
          {t('scholarNotices.composer.discard')}
        </Button>
        <Button className="rounded-full" data-testid={NOTICE_ID.send} disabled={saveState === 'changed'}
          onClick={() => void send()}>
          {sendLabel}
        </Button>
      </div>
      <ConfirmDialog open={discarding} onOpenChange={setDiscarding} destructive
        title={t('scholarNotices.composer.discardTitle')} description={t('scholarNotices.composer.discardText')}
        confirmLabel={t('scholarNotices.composer.confirm')} cancelLabel={t('scholarNotices.composer.cancel')}
        onConfirm={discard} />
      <ConfirmDialog open={confirming} onOpenChange={setConfirming}
        title={draft.later ? t('scholarNotices.composer.scheduleTitle') : t('scholarNotices.composer.sendTitle')}
        description={t('scholarNotices.composer.sendText')} confirmLabel={t('scholarNotices.composer.confirm')}
        cancelLabel={t('scholarNotices.composer.cancel')} onConfirm={confirmSend} />
    </ComposerCard>
  )
}

/**
 * A notice that left the draft (board S19: "发出后不能改，只能撤回"): read only, its state, how it looks in the app;
 * a sent one is withdrawn, a scheduled one goes back to its draft or is withdrawn, after asking.
 */
export function NoticeView({ row, now, invited }: { row: NoticeRow; now: Date; invited: boolean }) {
  const { t } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const original = useOriginal()
  const [language, setLanguage] = useState<Language>(() => firstLanguage(row, original))
  const own = row.title[language]?.trim() || row.body[language]?.trim()
  const title = own ? { text: row.title[language] ?? '', lang: language } : pickText(row.title, language, original)
  const body = own ? { text: row.body[language] ?? '' } : pickText(row.body, language, original)
  const fate = noticeFate(row, t)
  const act = (run: () => Promise<unknown>, done: string) => run().then(() => {
    notify.success(done)
    void queryClient.invalidateQueries({ queryKey: NOTICES_QUERY })
  }).catch((error: unknown) => {
    notify.error(changedElsewhere(error) ? t('scholarNotices.composer.changed') : problemText(error))
    throw error
  })
  return (
    <ComposerCard heading={t('scholarNotices.composer.viewTitle')}
      state={noticeState(row, t, i18n.language, now, invited)}>
      {row.publicationName && (
        <p className="flex flex-col gap-1.5">
          <span className="text-sm font-bold">{t('scholarNotices.composer.publication')}</span>
          <span>{withIssue(row.publicationName, row, t)}</span>
        </p>
      )}
      <LanguageTabs language={language} onChange={setLanguage}
        isWritten={(lang) => !!row.title[lang]?.trim() || !!row.body[lang]?.trim()} />
      <NoticePreview title={title.text} body={body.text} lang={title.lang ?? language}
        note={row.status === 'SCHEDULED' && row.scheduledAt
          ? t('scholarNotices.composer.previewAt', { time: dayTime(row.scheduledAt, i18n.language) })
          : t('scholarNotices.composer.previewSent')} />
      {fate && <p className="text-muted-foreground text-[13px]" data-testid={NOTICE_ID.fate}>{fate}</p>}
      {(row.status === 'SENT' || row.status === 'SCHEDULED') && (
        <div className="flex flex-wrap justify-end gap-2">
          {row.status === 'SCHEDULED' && (
            <ConfirmDialog title={t('scholarNotices.composer.unscheduleTitle')}
              description={t('scholarNotices.composer.unscheduleText')}
              confirmLabel={t('scholarNotices.composer.confirm')} cancelLabel={t('scholarNotices.composer.cancel')}
              onConfirm={() => act(() => cancelNotice(row.broadcastId, row.revision),
                t('scholarNotices.composer.unscheduled'))}
              trigger={<Button variant="outline" className="rounded-full" data-testid={NOTICE_ID.unschedule}>
                {t('scholarNotices.composer.unschedule')}</Button>} />
          )}
          <ConfirmDialog title={t('scholarNotices.composer.withdrawTitle')}
            description={t('scholarNotices.composer.withdrawText')} destructive
            confirmLabel={t('scholarNotices.composer.confirm')} cancelLabel={t('scholarNotices.composer.cancel')}
            onConfirm={() => act(() => withdrawNotice(row.broadcastId, row.revision),
              t('scholarNotices.composer.withdrawn'))}
            trigger={<Button variant="outline" className="rounded-full" data-testid={NOTICE_ID.withdraw}>
              {t('scholarNotices.composer.withdraw')}</Button>} />
        </div>
      )}
    </ComposerCard>
  )
}
