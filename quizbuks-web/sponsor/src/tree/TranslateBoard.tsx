import { ApiError, i18n } from '@jabiz/client'
import { Button, Checkbox, cn, ConfirmDialog, Label, notify, Textarea } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useId, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AI_QUERY, AI_USAGE_QUERY } from '../ai/AiQuestionsPanel'
import { TranslateDialog } from '../ai/AiTranslatePanel'
import {
  acceptAiSkillTexts, cancelAiJob, discardAiJob, readAiUsage, readLatestSkillJob, requestAiSkillTexts, stillPolling,
} from '../ai/api'
import { AI_LIMITS } from '../ai/ids'
import { AI_CREDIT_PROCESS } from '../aicredit/api'
import { tidy } from '../content/TranslateView'
import { languageName } from '../content/editorSummary'
import { SPONSOR } from '../messages'
import type { ContentLanguage } from '../qb/api'
import { QB } from '../qb/messages'
import { problemText } from '../qb/problems'
import { MAX_LENGTH, stateOf, useHashes, type PlaceState, type StoredText, type TextField } from './texts'
import { InfoTip } from '../infotip/InfoTip'
import '../content/editorMessages'
import '../content/translateMessages'
import '../ai/messages'
import './translateMessages'

/*
 * A skill map's or the achievements' texts in another language (boards S13t, S13bt): the outline on the left (each
 * part ✓ or 「差 N」), the line of how far the language is with 全部 / 要处理的 N and 「AI 翻译这 N 处」, each part's
 * texts as rows of 「中文（原文）| English」, and on the right what a Taker choosing the language sees. A box is saved
 * when it is left; 「English不用改」 saves the same text again (made from the present original); the AI's suggestions are
 * put in the box with 「采用」 and saved once 「已确认」 is ticked, all at once with 「保存已确认的 N 段」.
 */

/** One text of a part: its original and its translation in the language shown. */
export interface Place {
  field: TextField
  original: string
  stored: StoredText | undefined
}

/** One part: the map's own texts, a node's, or an achievement's. */
export interface Part {
  /** `map`, `node.<id>` or `achievement.<id>`: the AI's keys are `<id>.<field>`. */
  id: string
  /** The node a translation of it names (none: the map's own texts or an achievement). */
  node: string | null
  /** In the outline and as the card's title (「第 3 层 · 高级茶客」). */
  title: string
  /** The outline's name (「高级茶客」); the title when none. */
  short?: string
  places: Place[]
}

export interface SavedTranslation {
  part: Part
  field: TextField
  text: string
}

type Filter = 'pending' | 'all'
const pending = (state: PlaceState) => state === 'missing' || state === 'stale'

export function TranslateBoard({ mode, base, language, company, parts, subject, treeId, draftNo, onSave, preview,
  locked }: {
  mode: 'map' | 'achievements'
  base: ContentLanguage
  language: ContentLanguage
  company: string
  parts: readonly Part[]
  /** The AI job's subject (`tree:<map>` or `achievements`). */
  subject: string
  treeId: string | null
  /** The draft the map's texts are saved to (「第 3 版草稿」). */
  draftNo?: number
  /** Saves translations (one when a box is left; the checked AI suggestions at once). */
  onSave: (saved: SavedTranslation[]) => Promise<void>
  /** What a Taker choosing the language sees of the part chosen: `shown` gives a text and whether it is done. */
  preview: (part: Part, shown: (part: Part, field: TextField) => { text: string; done: boolean }) => ReactNode
  locked?: boolean
}) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const queryClient = useQueryClient()
  const name = tQb(`languages.${language}`)
  const baseName = languageName(t, base)
  const hashes = useHashes(parts.flatMap((part) => part.places.map((place) => place.original)))
  const [typed, setTyped] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState<Record<string, StoredText | null>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<Record<string, boolean>>({})
  /** AI suggestions put in the box, and whether each was ticked. */
  const [used, setUsed] = useState<Record<string, boolean>>({})
  const [asking, setAsking] = useState(false)

  const keyOf = (part: Part, field: TextField) => `${part.id}.${field}`
  const storedOf = (part: Part, place: Place): StoredText | undefined => {
    const key = keyOf(part, place.field)
    return key in saved ? saved[key] ?? undefined : place.stored
  }
  const stateIn = (part: Part, place: Place) => stateOf(place.original, storedOf(part, place), hashes)
  const all = parts.flatMap((part) => part.places.filter((place) => place.original.trim() !== '')
    .map((place) => ({ part, place, state: stateIn(part, place) })))
  const missing = all.filter((p) => p.state === 'missing').length
  const stale = all.filter((p) => p.state === 'stale').length
  const left = (part: Part) => part.places.filter((place) => pending(stateIn(part, place))).length

  // The parts to do when the view opened (or 「要处理的」 was pressed again): saving one does not make it jump away.
  const [filter, setFilter] = useState<Filter>('pending')
  const [shown, setShown] = useState<{ parts: string[]; places: string[] } | null>(null)
  const snapshot = () => ({
    parts: parts.filter((part) => left(part) > 0).map((part) => part.id),
    places: parts.flatMap((part) => part.places.filter((place) => pending(stateIn(part, place)))
      .map((place) => keyOf(part, place.field))),
  })
  // Taken the first time the hashes are known (during render, React's way of keeping a value from an earlier one).
  if (hashes && shown === null) setShown(snapshot())
  const toDo = shown?.parts ?? []
  // S13t at 390: a phone lists only the texts to do of a part (one block each); the wide page all of the part's.
  const toDoPlaces = shown?.places ?? []
  const listed = filter === 'all' ? parts : parts.filter((part) => toDo.includes(part.id))
  const done = parts.filter((part) => !listed.includes(part) && part.places.some((p) => p.original.trim() !== ''))
  const [chosen, setChosen] = useState<string | null>(null)
  // S13t: the part chosen in the outline comes first (choosing one by its box does not move it: the cards stay put).
  const [pinned, setPinned] = useState<string | null>(null)
  const selected = parts.find((part) => part.id === chosen) ?? listed[0] ?? parts[0]
  const ordered = pinned ? [...listed.filter((part) => part.id === pinned), ...listed.filter((part) => part.id !== pinned)]
    : listed

  // The AI's latest job of this subject, read again while it runs.
  const job = useQuery({ queryKey: [...AI_QUERY, 'skill-texts', subject], queryFn: () => readLatestSkillJob(subject),
    refetchInterval: (query) => (stillPolling(query.state.data ?? null) ? AI_LIMITS.pollMs : false) })
  const usage = useQuery({ queryKey: AI_USAGE_QUERY, queryFn: () => readAiUsage() })
  const ai = job.data && job.data.language === language ? job.data : null
  const ready = ai?.status === 'READY' ? ai : null
  const suggestions = useMemo(() => new Map((ready?.translations ?? []).map((c) => [c.key, c.text])), [ready])
  const checked = Object.entries(used).filter(([, on]) => on).map(([key]) => key)
  const cancel = useMutation({ mutationFn: () => cancelAiJob(ai!.aiJobId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: AI_QUERY }) })
  const refreshAi = () => queryClient.invalidateQueries({ queryKey: AI_QUERY })

  const save = async (items: { part: Part; field: TextField; text: string }[]) => {
    const keys = items.map((item) => keyOf(item.part, item.field))
    setBusy((b) => ({ ...b, ...Object.fromEntries(keys.map((k) => [k, true])) }))
    try {
      await onSave(items)
      setSaved((s) => ({ ...s, ...Object.fromEntries(items.map((item) => [keyOf(item.part, item.field),
        item.text.trim() === '' ? null : { text: item.text, hash: null }])) }))
      setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !keys.includes(k))))
      return true
    } catch (error) {
      const reason = error instanceof ApiError ? problemText(error) : String(error)
      setErrors((e) => ({ ...e, ...Object.fromEntries(keys.map((k) => [k, t('skillTexts.saveFailed', { reason })])) }))
      return false
    } finally {
      setBusy((b) => ({ ...b, ...Object.fromEntries(keys.map((k) => [k, false])) }))
    }
  }

  const saveChecked = async () => {
    if (!ready) return
    const items = parts.flatMap((part) => part.places.filter((place) => used[keyOf(part, place.field)])
      .map((place) => ({ part, field: place.field, text: typed[keyOf(part, place.field)] ?? '' })))
    if (!(await save(items))) return
    await acceptAiSkillTexts(ready.aiJobId, items.length).catch(() => undefined)
    setUsed({})
    await refreshAi()
  }
  const discard = () => discardAiJob(ready!.aiJobId).then(async () => {
    setUsed({})
    notify.success(t('ai.translate.discarded'))
    await refreshAi()
  }, (error: unknown) => notify.error(error instanceof ApiError ? problemText(error) : String(error)))

  const shownText = (part: Part, field: TextField) => {
    const place = part.places.find((p) => p.field === field)
    if (!place) return { text: '', done: true }
    const state = stateIn(part, place)
    return state === 'done' ? { text: storedOf(part, place)!.text, done: true } : { text: place.original, done: state === 'none' }
  }

  const aiCount = missing + stale
  const enabled = usage.data?.enabled ?? false
  const running = ai?.status === 'QUEUED'
  const limitsTip = mode === 'map'
    ? t('skillTexts.mapLimits', { name: MAX_LENGTH.name, description: MAX_LENGTH.description.toLocaleString('en-US'),
      n: draftNo })
    : t('skillTexts.achievementLimits', { name: MAX_LENGTH.name,
      description: MAX_LENGTH.description.toLocaleString('en-US') })
  const placeCount = (count: number) => t('translate.places', { count })

  const rowOf = (part: Part, place: Place, wideOnly = false) => {
    const key = keyOf(part, place.field)
    return <PlaceRow key={key} wideOnly={wideOnly} label={t(`skillTexts.rows.${place.field}`)} place={place} language={language}
      base={base} state={stateIn(part, place)} stored={storedOf(part, place)} typed={typed[key]}
      busy={busy[key] ?? false} error={errors[key]} locked={locked ?? false}
      suggestion={suggestions.get(key)} inUse={key in used} checked={used[key] ?? false}
      onType={(text) => {
        setTyped((v) => ({ ...v, [key]: text }))
        if (key in used && text !== suggestions.get(key)) {
          setUsed((now) => Object.fromEntries(Object.entries(now).filter(([k]) => k !== key)))
        }
      }}
      onUse={() => {
        setTyped((v) => ({ ...v, [key]: suggestions.get(key)! }))
        setUsed((u) => ({ ...u, [key]: false }))
      }}
      onCheck={(on) => setUsed((u) => ({ ...u, [key]: on }))}
      onSave={(text) => void save([{ part, field: place.field, text }])}
      onFocus={() => setChosen(part.id)} />
  }

  const card = (part: Part) => {
    const states = part.places.map((place) => stateIn(part, place))
    const partStale = states.filter((s) => s === 'stale').length
    const partMissing = states.filter((s) => s === 'missing').length
    const isSelected = mode === 'map' && part.id === selected?.id
    const body = (
      <div className={cn('bg-card overflow-hidden rounded-[16px] border', isSelected && 'rounded-[12px]')}
        data-testid="skill-translate-part" data-part={part.id}>
        <div className="bg-muted/40 flex flex-wrap items-center gap-2 border-b px-3.5 py-2.5">
          <span className="min-w-0 flex-1 text-sm font-bold">{part.title}</span>
          <span className="text-qb-desk-alert-text text-xs font-semibold" data-testid="skill-translate-part-left">
            {[partStale > 0 ? t('translate.questionStale', { count: partStale }) : null,
              partMissing > 0 ? t('translate.questionMissing', { count: partMissing }) : null].filter(Boolean).join(' · ')
              || t('translate.questionDone')}
          </span>
        </div>
        <div role="table" aria-label={tidy(t('translate.headingTable', { base: baseName, language: languageName(t, language) }))}>
          <div role="row" className="text-muted-foreground hidden gap-3.5 border-b px-3.5 py-2 text-xs font-semibold sm:flex">
            <span role="columnheader" className="w-24 shrink-0"><span className="sr-only">{t('translate.part')}</span></span>
            <span role="columnheader" className="flex-1">{t('translate.source', { base: tQb(`languages.${base}`) })}</span>
            <span role="columnheader" className="flex-1">{name}</span>
          </div>
          {part.places.filter((place) => place.original.trim() !== '').map((place) => rowOf(part, place,
            filter === 'pending' && toDo.includes(part.id) && !toDoPlaces.includes(keyOf(part, place.field))))}
        </div>
      </div>
    )
    // The same elements whether chosen or not: choosing one by focusing its box must not remount the box.
    return (
      <section key={part.id} data-testid={isSelected ? 'skill-translate-selected' : undefined}
        className={cn('flex flex-col', isSelected && 'lg:border-primary lg:gap-3 lg:rounded-[18px] lg:border-2 lg:p-4')}>
        {isSelected && (
          <h3 className="hidden items-center text-xl font-extrabold lg:flex">
            {tidy(t('translate.section', { section: part.short ?? part.title, name }))}
            <InfoTip label={tidy(t('translate.section', { section: part.short ?? part.title, name }))}>{limitsTip}</InfoTip>
          </h3>
        )}
        {body}
      </section>
    )
  }

  const mapPart = mode === 'map' ? parts.find((part) => part.id === 'map') : undefined
  const foldedMap = mapPart && filter === 'pending' && !listed.includes(mapPart)
  const doneNames = done.map((part) => part.short ?? part.title)
  const doneCount = done.reduce((sum, part) => sum + part.places.filter((p) => p.original.trim() !== '').length, 0)
  const doneList = mode === 'map' ? doneNames.join(' · ')
    : doneNames.length > 3 ? t('skillTexts.doneMany', { names: doneNames.slice(0, 3).join(t('translate.and')),
      count: doneNames.length }) : doneNames.join(t('translate.and'))

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start" data-testid="skill-translate"
      data-language={language}>
      <nav aria-label={t('translate.outline', { name })} className="hidden w-[220px] shrink-0 flex-col gap-1 lg:flex"
        data-testid="skill-translate-outline">
        {(mode === 'map' ? parts : parts.filter((part) => left(part) > 0)).map((part) => {
          const n = left(part)
          return (
            <button key={part.id} type="button" aria-current={part.id === selected?.id ? 'true' : undefined}
              onClick={() => {
                setChosen(part.id)
                setPinned(part.id)
                if (!listed.includes(part)) setFilter('all')
              }}
              className={cn('flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-start text-sm',
                part.id === selected?.id ? 'bg-muted font-bold' : 'hover:bg-muted/60')}>
              <StateIcon done={n === 0} />
              <span className="min-w-0 flex-1 break-words">{part.short ?? part.title}</span>
              {n > 0 && <span className="text-qb-desk-alert-text text-xs">{t('translate.left', { count: n })}</span>}
            </button>
          )
        })}
        {mode === 'achievements' && parts.some((part) => left(part) === 0) && (
          <button type="button" onClick={() => setFilter('all')}
            className="hover:bg-muted/60 flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-start text-sm">
            <StateIcon done />
            <span>{t('skillTexts.rest', { count: parts.filter((part) => left(part) === 0).length })}</span>
          </button>
        )}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 basis-full text-sm lg:flex-1 lg:basis-auto" data-testid="skill-translate-line">
            {tidy(t('translate.lineHead', { name }))}
            {placeCount(all.length)}{t('translate.lineDone', { count: all.length - missing - stale })}
            <span className="max-lg:hidden">
              {missing > 0 && <> · {t('translate.lineMissing', { count: missing })}</>}
              {stale > 0 && <> · {t('translate.lineStale', { count: stale })}</>}
            </span>
            {/* S13t, S13bt at 390: the short 「差 N」. */}
            {missing + stale > 0 && <span className="lg:hidden" data-testid="skill-translate-line-short">
              {' · '}{t('skillTexts.lineLeft', { count: missing + stale })}</span>}
            <InfoTip label={tidy(t('translate.lineHead', { name }))}>
              {tidy(t('skillTexts.lineTip', { name, base: baseName }))}</InfoTip>
          </p>
          <div role="group" aria-label={t('translate.filter')} className="flex gap-1.5">
            {(['all', 'pending'] as const).map((value) => (
              <Button key={value} type="button" size="sm" aria-pressed={filter === value}
                variant={filter === value ? 'default' : 'outline'} data-testid={`skill-translate-filter-${value}`}
                // S13t, S13bt at 390: 「要处理的」 before 「全部」.
                className={cn('h-8.5 rounded-full px-3 font-bold', value === 'pending' && 'max-lg:order-first',
                  filter === value && 'bg-foreground text-background hover:bg-foreground/90')}
                onClick={() => {
                  if (value === 'pending') setShown(snapshot())
                  setFilter(value)
                }}>
                {value === 'all' ? t('translate.all') : t('translate.pending', { count: aiCount })}
              </Button>
            ))}
          </div>
          {running ? null : enabled && aiCount > 0 && !ready && (
            <Button type="button" size="sm" variant="outline" className="h-8.5 rounded-full px-3 font-bold"
              disabled={locked || usage.data?.remainingTokens === 0} data-testid="skill-translate-ai"
              onClick={() => setAsking(true)}>{t('translate.ai', { count: aiCount })}</Button>
          )}
        </div>

        {running && (
          <div role="status" data-testid="skill-translate-running"
            className="bg-card fixed inset-x-4 bottom-24 z-40 mx-auto flex max-w-[520px] items-center gap-3 rounded-[16px] border p-5 shadow-lg md:bottom-8">
            <span className="min-w-0 flex-1 text-sm">{t('skillTexts.running')}</span>
            <Button type="button" variant="outline" className="rounded-full" disabled={cancel.isPending}
              data-testid="skill-translate-cancel" onClick={() => cancel.mutate()}>{t('ai.cancel')}</Button>
          </div>
        )}
        {ai?.status === 'FAILED' && (
          <p className="text-qb-desk-alert-text text-sm" role="alert" data-testid="skill-translate-failed">
            {ai.failureCode === 'QB_AI_NO_CANDIDATES' ? t('ai.translate.noCandidates') : t('ai.translate.title')}</p>
        )}
        {ready && (
          <div className="bg-muted/50 flex flex-wrap items-center gap-2 rounded-[12px] p-3 text-sm"
            data-testid="skill-translate-ready">
            <span className="min-w-0 flex-1">{t('ai.translate.ready', { count: ready.translations.length })}</span>
            <ConfirmDialog destructive title={t('ai.translate.discardTitle')} description={t('ai.translate.discardText')}
              confirmLabel={t('ai.review.discard')} cancelLabel={t('ai.cancel')} onConfirm={discard}
              trigger={<Button type="button" size="sm" variant="outline" className="rounded-full"
                data-testid="skill-translate-discard">{t('ai.review.discard')}</Button>} />
            <Button type="button" size="sm" className="rounded-full" disabled={checked.length === 0 || locked}
              data-testid="skill-translate-save-checked" onClick={() => void saveChecked()}>
              {t('skillTexts.saveConfirmed', { count: checked.length })}</Button>
          </div>
        )}

        {mode === 'achievements' && (
          <h3 className="flex items-center text-xl font-extrabold">
            {tidy(t('translate.section', { section: t('skillTexts.achievements'), name }))}
            <InfoTip label={t('skillTexts.achievements')}>{limitsTip}</InfoTip>
          </h3>
        )}
        {foldedMap && (
          <FoldedRow title={mapPart.title} testId="skill-translate-map-folded"
            summary={mapSummary(mapPart, (field) => shownText(mapPart, field), (field) => {
              const place = mapPart.places.find((p) => p.field === field)
              return place ? stateIn(mapPart, place) : 'none'
            }, t)} action={t('skillTexts.edit')}
            onOpen={() => {
              setChosen('map')
              setFilter('all')
            }} />
        )}
        {ordered.filter((part) => !(foldedMap && part === mapPart)).map(card)}
        {filter === 'pending' && done.length > 0 && (
          <FoldedRow title={t('translate.doneName')} testId="skill-translate-done"
            summary={`${doneList} · ${t('translate.doneTotal', { count: doneCount })}${t('translate.doneTail')}`}
            action={t('translate.view')} onOpen={() => setFilter('all')} />
        )}
      </div>

      {selected && (
        <aside className="hidden w-[300px] shrink-0 flex-col gap-2 lg:flex" data-testid="skill-translate-preview">
          {preview(selected, shownText)}
        </aside>
      )}

      {asking && (
        <TranslateDialog language={language} onOpenChange={setAsking} sent=""
          scopeNotes={{ pending: t('skillTexts.scopePending', { subject: company, count: aiCount }),
            all: t('skillTexts.scopeAll', { count: all.length }) }}
          quote={(everything) => ({ process: AI_CREDIT_PROCESS.skillTranslateQuote,
            input: { treeId, language, all: everything } })}
          send={(everything, aiNoticeVersionNo) => requestAiSkillTexts({ treeId, language, all: everything,
            aiNoticeVersionNo })} />
      )}
    </div>
  )
}

/** The outline's mark: a filled ✓ when a part is done, a filled ! when it has texts to do (S13t). */
function StateIcon({ done }: { done: boolean }) {
  return (
    <span aria-hidden className={cn('flex size-5 shrink-0 items-center justify-center rounded-full',
      done ? 'bg-primary text-primary-foreground' : 'bg-qb-desk-alert-text text-background')}>
      {done ? <Check className="size-3.5" strokeWidth={3} /> : <span className="text-xs leading-none font-black">!</span>}
    </span>
  )
}

function mapSummary(part: Part, shown: (field: TextField) => { text: string; done: boolean },
  state: (field: TextField) => PlaceState, t: (key: string, options?: Record<string, unknown>) => string): string {
  const name = state('name')
  const description = state('description')
  return [
    name === 'done' ? shown('name').text : name === 'stale'
      ? t('skillTexts.summary.nameStale', { text: part.places.find((p) => p.field === 'name')?.stored?.text ?? '' })
      : name === 'missing' ? t('skillTexts.summary.nameMissing') : null,
    description === 'done' ? t('skillTexts.summary.descriptionDone')
      : description === 'stale' ? t('skillTexts.summary.descriptionStale')
        : description === 'missing' ? t('skillTexts.summary.descriptionMissing') : null,
  ].filter(Boolean).join(' · ')
}

function FoldedRow({ title, summary, action, onOpen, testId }: { title: string; summary: string; action: string
  onOpen: () => void; testId: string }) {
  return (
    <div className="bg-card flex items-center gap-4 rounded-[16px] border px-4 py-3.5 text-sm" data-testid={testId}>
      <span className="w-32 shrink-0 font-bold">{title}</span>
      <span className="text-muted-foreground min-w-0 flex-1 break-words">{summary}</span>
      <Button type="button" variant="link" className="text-primary h-auto p-0 font-bold" onClick={onOpen}>{action}</Button>
    </div>
  )
}

/** One row: what it is, the original (「改过」 when it changed), and the translation's box with what to do about it. */
function PlaceRow({ label, place, language, base, state, stored, typed, busy, error, locked, suggestion, inUse,
  checked, onType, onUse, onCheck, onSave, onFocus, wideOnly }: {
  /** Shown on the wide page only (a text already done of a part with texts to do, S13t at 390). */
  wideOnly: boolean
  label: string
  place: Place
  language: ContentLanguage
  base: ContentLanguage
  state: PlaceState
  stored: StoredText | undefined
  typed: string | undefined
  busy: boolean
  error: string | undefined
  locked: boolean
  suggestion: string | undefined
  inUse: boolean
  checked: boolean
  onType: (text: string) => void
  onUse: () => void
  onCheck: (checked: boolean) => void
  onSave: (text: string) => void
  onFocus: () => void
}) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const id = useId()
  const now = stored?.text ?? ''
  const value = typed ?? now
  const isPending = pending(state)
  const stale = state === 'stale'
  const names = { base: languageName(t, base), language: languageName(t, language), name: tQb(`languages.${language}`) }
  return (
    <div role="row" data-testid="translation-text" data-field={place.field} data-state={state}
      className={cn('flex flex-col gap-2 border-b px-3.5 py-2.5 last:border-b-0 sm:flex-row sm:items-start sm:gap-3.5',
        isPending && 'bg-qb-desk-warn/30', wideOnly && 'max-lg:hidden')}>
      <span role="rowheader" className="text-sm font-semibold sm:w-24 sm:shrink-0 sm:pt-2">{label}</span>
      <span role="cell" className="min-w-0 text-sm leading-relaxed whitespace-pre-line sm:flex-1 sm:pt-2"
        data-testid="translation-source" lang={base}>
        <span className="text-muted-foreground block text-xs sm:hidden">
          {t('translate.source', { base: tQb(`languages.${base}`) })}{stale && <> · {t('translate.changed')}</>}</span>
        {place.original}
        {stale && <span className="text-warning hidden text-xs font-semibold sm:block">{t('translate.changed')}</span>}
      </span>
      <span role="cell" className="flex min-w-0 flex-col gap-1.5 sm:flex-1">
        <Textarea id={id} rows={place.field === 'description' ? 3 : 1} value={value} disabled={locked}
          maxLength={MAX_LENGTH[place.field]} lang={language}
          aria-label={t('translate.input', { what: label, language: names.language })}
          placeholder={t('translate.placeholder')} aria-invalid={error ? true : undefined} aria-busy={busy || undefined}
          data-testid="translation-input" className={cn('min-h-0 resize-y', isPending && 'border-qb-desk-alert!')}
          onFocus={onFocus} onChange={(event) => onType(event.target.value)}
          onBlur={() => {
            if (value === now) return
            // A suggestion put in the box is saved once checked.
            if (inUse && value === suggestion) return
            onSave(value)
          }} />
        {error && <p className="text-destructive text-sm" data-testid="translation-error">{error}</p>}
        {stale && (
          <span className="flex items-start justify-between gap-2">
            <span className="text-warning min-w-0 flex-1 text-xs leading-normal" data-testid="translation-stale-note">
              {tidy(t('translate.staleNote', { base: names.base, language: names.name }))}
            </span>
            <Button type="button" size="sm" variant="outline" className="h-8 shrink-0 rounded-full"
              disabled={busy || locked} data-testid="translation-keep" onClick={() => onSave(now)}>
              {tidy(t('translate.keep', { language: names.name }))}
            </Button>
          </span>
        )}
        {suggestion && !inUse && suggestion !== now && (
          <span className="bg-muted/50 flex flex-wrap items-center gap-2 rounded-md p-2" data-testid="ai-suggestion">
            <span className="text-muted-foreground text-xs">{t('ai.translate.candidate')}</span>
            <span className="min-w-0 flex-1 text-sm whitespace-pre-line" lang={language}>{suggestion}</span>
            <Button type="button" size="sm" variant="outline" className="rounded-full" data-testid="ai-suggestion-use"
              onClick={onUse}>{t('ai.translate.use')}</Button>
          </span>
        )}
        {inUse && (
          <span className="flex items-center gap-2">
            <Checkbox id={`${id}-reviewed`} checked={checked} data-testid="ai-suggestion-reviewed" disabled={busy}
              onCheckedChange={(on) => onCheck(on === true)} />
            <Label htmlFor={`${id}-reviewed`} className="font-normal">{t('ai.translate.reviewed')}</Label>
          </span>
        )}
      </span>
    </div>
  )
}

/** A text of the preview: dashed where it is not done (Takers see the original there). */
export function Shown({ text, done, className, lang, testId }: { text: string; done: boolean; className?: string
  lang?: string; testId?: string }) {
  if (!text) return null
  return (
    <span lang={lang} data-testid={testId} data-done={done ? 'true' : 'false'}
      className={cn(className, !done && 'border-qb-desk-alert-text rounded-[6px] border-2 border-dashed px-1.5 py-1')}>
      {text}
    </span>
  )
}

/** The interface language's code, for a sentence naming another. */
export const uiLanguage = () => i18n.language.slice(0, 2)
