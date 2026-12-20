import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  cn,
  Input,
  Label,
  notify,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@jabiz/ui'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { CustomItemQuestion } from '../qb/CustomItemQuestion'
import type { AskedItem, CustomAnswer } from '../qb/customItems'
import { EditorLanguageProvider, LanguageSwitch, useEditorLanguage } from '../editor/EditorLanguage'
import { SPONSOR } from '../messages'
import { useMySponsor } from '../profile/api'
import type { ContentLanguage } from '../qb/api'
import { fieldProblem, problemText } from '../qb/problems'
import { AreaPageHeader } from '../shell/AreaPageHeader'
import {
  answeredOf,
  anyAnswered,
  barShare,
  bucketsOf,
  CUSTOM_ITEMS_QUERY,
  disableItem,
  enableItem,
  ITEM_KINDS,
  ITEM_LIMITS,
  itemName,
  kindChange,
  optionName,
  saveItem,
  shownBuckets,
  textIn,
  useCustomItems,
  type CustomItem,
  type ItemInput,
  type ItemUse,
  type ItemKind,
  type Texts,
} from './api'
import './messages'
import { InfoTip, WithTip } from '../infotip/InfoTip'

const LANGUAGES: readonly ContentLanguage[] = ['zh', 'ja', 'en']
/** The default count of a Sponsor's items (`qb.criterion.custom.max`); the server says when it is reached. */
const DEFAULT_MAX = 10

interface Draft {
  itemId: string | null
  revision: number | null
  kind: ItemKind
  name: Texts
  question: Texts
  unit: Texts
  options: { code: string | null; name: Texts }[]
  min: string
  max: string
  breaks: string
}

const blankDraft = (): Draft => ({ itemId: null, revision: null, kind: 'MULTI', name: {}, question: {}, unit: {},
  options: [{ code: null, name: {} }, { code: null, name: {} }], min: '0', max: '', breaks: '' })

const draftOf = (item: CustomItem): Draft => ({
  itemId: item.itemId, revision: item.revision, kind: item.answerKind, name: { ...item.name },
  question: { ...item.question },
  unit: { ...(item.unit ?? {}) }, options: item.options.map((o) => ({ code: o.code, name: { ...o.name } })),
  min: item.min == null ? '' : String(item.min), max: item.max == null ? '' : String(item.max),
  breaks: item.breaks.join(', '),
})

/** The editor's choice of a new item (the page's `chosen`). */
const NEW = 'new'

const blank = (text: string | undefined) => !text || text.trim() === ''

/** How many texts a language lacks that the base has (the name, the question, the options' names, the unit). */
function missingIn(draft: Draft, base: string, language: string): number {
  const texts = [draft.name, draft.question, ...draft.options.map((o) => o.name), ...(draft.kind === 'NUMBER' ? [draft.unit] : [])]
  return texts.filter((t) => !blank(t[base]) && blank(t[language])).length
}

const numberOrNull = (text: string) => (text.trim() === '' ? null : Number(text))

function inputOf(draft: Draft): ItemInput {
  const number = draft.kind === 'NUMBER'
  return {
    itemId: draft.itemId, baseRevision: draft.revision, answerKind: draft.kind, name: draft.name,
    question: draft.question,
    unit: number ? draft.unit : null,
    options: number ? [] : draft.options.map((o) => ({ code: o.code, name: o.name })),
    min: number ? numberOrNull(draft.min) : null, max: number ? numberOrNull(draft.max) : null,
    breaks: number ? draft.breaks.split(/[,，、\s]+/).filter(Boolean).map(Number) : [],
  }
}

/**
 * The Sponsor's custom items (Q119d; Q119q to board S19c), a tab of the Scholars area: the area's head and tabs, the
 * board's intro box with 新建项目, then on the left each item by its short name with how it is answered, how many
 * answered (the daily figures, a number under five not shown; options by count, bars as shares of those who answered)
 * and the publications using it, named; on the right the chosen item's editor (the first when the page opens).
 */
export function CustomItemsPage() {
  const { t, i18n } = useTranslation(SPONSOR)
  const items = useCustomItems()
  const sponsor = useMySponsor()
  // The item open in the editor: its id, NEW for a new one, or none chosen yet (the first then, as the board draws).
  const [chosen, setChosen] = useState<string | null>(null)
  const list = items.data ?? []
  const lang = i18n.language
  const company = sponsor.data?.company || '…'
  const openId = chosen ?? list[0]?.itemId ?? null
  const openItem = openId === NEW ? undefined : list.find((i) => i.itemId === openId)
  const draft = openId === NEW ? blankDraft() : openItem ? draftOf(openItem) : null
  return (
    <section className="flex flex-col gap-4" data-testid="custom-items">
      {/* S0i (CustomItems): the tab's introduction behind an ⓘ after the tab 「自定义项目」; the box keeps the button. */}
      <AreaPageHeader title={t('shell.areas.scholars')} description={t('customItems.scholarsIntro')}
        tabTip={<Trans t={t} i18nKey="customItems.intro" values={{ company }} components={{ strong: <b /> }} />} />
      <div className="bg-card flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-2xl border px-[18px] py-3.5"
        data-testid="custom-items-intro">
        <Button data-testid="custom-item-new" onClick={() => setChosen(NEW)}>{t('customItems.add')}</Button>
      </div>
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_27.5rem] lg:items-start">
        <section aria-labelledby="custom-items-list" className="bg-card flex flex-col overflow-hidden rounded-2xl border">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5 px-5 py-4">
            <h2 id="custom-items-list" className="flex flex-1 items-center text-lg font-extrabold whitespace-nowrap">
              {t('customItems.count', { count: list.length, max: DEFAULT_MAX })}
              <InfoTip label={t('customItems.count', { count: list.length, max: DEFAULT_MAX })}
                testId="custom-items-counted">{t('customItems.countedNote')}</InfoTip>
            </h2>
          </div>
          {items.isPending ? (
            // One line, as the "none yet" line under the same rule (2026-12-20: it was 28 px taller); items that come
            // grow the list downwards.
            <div className="relative border-t px-5 py-4 text-sm" data-testid="custom-items-loading"
              aria-label={t('customItems.loading')}>
              {/* As tall as 「还没有…」 at every width (unseen), with a grey bar over it. */}
              <span className="invisible" aria-hidden>{t('customItems.empty')}</span>
              <span className="absolute inset-x-5 top-4 flex h-[1lh] items-center"><Skeleton className="h-3.5 w-2/3" /></span>
            </div>
          ) : items.isError ? (
            <p className="text-destructive border-t px-5 py-4 text-sm" role="alert">{t('customItems.failed')}</p>
          ) : list.length === 0 ? (
            <p className="text-muted-foreground border-t px-5 py-4 text-sm" data-testid="custom-items-empty">
              {t('customItems.empty')}</p>
          ) : (
            <ul className="flex flex-col">
              {list.map((item) => (
                <li key={item.itemId} className="border-t">
                  <button type="button" data-testid="custom-item" data-key={item.criterionKey}
                    aria-current={openId === item.itemId ? 'true' : undefined}
                    onClick={() => setChosen(item.itemId)}
                    className={cn('hover:bg-accent/40 flex w-full flex-col gap-2.5 px-5 py-4 text-start outline-none',
                      'focus-visible:ring-ring focus-visible:ring-2 focus-visible:ring-inset',
                      openId === item.itemId && 'bg-secondary')}>
                    <ItemRow item={item} language={lang} original={sponsor.data?.language ?? null} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        {draft && (
          <ItemEditor key={`${openId}:${openItem?.revision ?? 0}`} draft={draft} item={openItem} company={company}
            onSaved={(itemId) => setChosen(itemId)} />
        )}
      </div>
    </section>
  )
}

/** A unit as the messages put it after a number: 「3 次」, or nothing. */
const spaced = (unit: string) => (unit ? ` ${unit}` : '')

/** A number bucket's words: 「0–2 次」, the last 「7 次以上」 (board S19c). */
function useBucketLabel() {
  const { t } = useTranslation(SPONSOR)
  return (bucket: { label: string; start?: number; end?: number | null }, unit: string) => bucket.start === undefined
    ? bucket.label
    : bucket.end == null ? t('customItems.orMore', { n: bucket.start, unit: spaced(unit) })
      : t('customItems.range', { from: bucket.start, to: bucket.end, unit: spaced(unit) })
}

// The Sponsor's own texts: in the interface language, else as they wrote them (their language, `original`).
function ItemRow({ item, language, original }: { item: CustomItem; language: string; original: string | null }) {
  const { t } = useTranslation(SPONSOR)
  const label = useBucketLabel()
  const answered = answeredOf(item)
  const unit = textIn(item.unit, language, original)
  const buckets = shownBuckets(item, bucketsOf(item, language, original))
  return (
    <>
      <span className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1.5">
        <span className="min-w-0 flex-[1_1_15rem] text-base font-extrabold" data-testid="custom-item-name">
          {itemName(item, language, original)}</span>
        <span className="text-muted-foreground text-[13px]" data-testid="custom-item-kind-line">
          {item.answerKind === 'NUMBER'
            ? unit ? t('customItems.kindLine.NUMBER_UNIT', { unit }) : t('customItems.kindLine.NUMBER')
            : t(`customItems.kindLine.${item.answerKind}`, { count: item.options.length })}
        </span>
        {item.status === 'DISABLED' && <Badge variant="outline">{t('customItems.disabled')}</Badge>}
        <span className="text-sm font-bold" data-testid="custom-item-answered">
          {item.figures == null ? t('customItems.notCounted') : answered == null ? t('customItems.answeredFew')
            : t('customItems.answered', { n: answered.toLocaleString(language) })}
        </span>
      </span>
      {item.figures != null && (
        <span className="flex flex-col gap-1.5">
          {buckets.map((bucket) => {
            const n = item.figures?.[bucket.key]
            const share = barShare(item, bucket.key)
            return (
              <span key={bucket.key} className="flex items-center gap-2.5 text-sm" data-testid="custom-item-bucket">
                <span className="w-[110px] shrink-0 truncate">{label(bucket, unit)}</span>
                <span aria-hidden className="bg-muted h-2.5 flex-1 overflow-hidden rounded-full">
                  <span className="bg-primary block h-2.5" style={{ width: `${share}%` }}
                    data-testid="custom-item-bar" data-share={share} />
                </span>
                <span className="w-[70px] shrink-0 text-end tabular-nums">
                  {typeof n === 'number' ? n.toLocaleString(language) : t('customItems.fewer')}
                </span>
              </span>
            )
          })}
        </span>
      )}
      <span className="text-[13px]" data-testid="custom-item-used">
        {item.usedBy.length > 0
          ? t('customItems.usedBy', { count: item.usedBy.length, uses: item.usedBy.map((use) => t('customItems.use', {
            name: use.name, status: t(`customItems.status.${use.status}`, { defaultValue: use.status }),
            condition: conditionText(item, use, language, original, t) })).join(t('customItems.useSeparator')) })
          : t('customItems.unused')}
      </span>
    </>
  )
}

/** What a use's condition chose: 「至少 3 次」「0–2 次」 for a number, the options' names for options. */
function conditionText(item: CustomItem, use: ItemUse, language: string, original: string | null,
  t: (key: string, options?: Record<string, unknown>) => string): string {
  if (item.answerKind === 'NUMBER') {
    const unit = spaced(textIn(item.unit, language, original))
    const lo = use.min ?? item.min ?? 0
    const hi = use.max ?? item.max ?? ITEM_LIMITS.maxNumber
    if (hi === (item.max ?? ITEM_LIMITS.maxNumber)) return t('customItems.atLeast', { n: lo, unit })
    if (lo === (item.min ?? 0)) return t('customItems.atMost', { n: hi, unit })
    return t('customItems.range', { from: lo, to: hi, unit })
  }
  return use.codes.map((code) => optionName(item, code, language, original)).join(t('customItems.optionSeparator'))
}

/** One item's editor: the texts in the language chosen at its top (the base language's under each other one). */
function ItemEditor({ draft: start, item, company, onSaved }: { draft: Draft; item?: CustomItem; company: string
  onSaved: (itemId: string) => void }) {
  const { i18n } = useTranslation(SPONSOR)
  const [draft, setDraft] = useState(start)
  const base = (LANGUAGES.find((l) => i18n.language.startsWith(l)) ?? 'en') as ContentLanguage
  const others = useMemo(() => LANGUAGES.filter((l) => l !== base), [base])
  const left = useMemo(() => Object.fromEntries(others.map((l) => [l, missingIn(draft, base, l)])), [draft, base,
    others])
  return (
    <EditorLanguageProvider base={base} others={others} left={left}>
      <ItemForm draft={draft} setDraft={setDraft} item={item} company={company} onSaved={onSaved} />
    </EditorLanguageProvider>
  )
}

function ItemForm({ draft, setDraft, item, company, onSaved }: { draft: Draft; setDraft: (draft: Draft) => void
  item?: CustomItem; company: string; onSaved: (itemId: string) => void }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const queryClient = useQueryClient()
  const language = useEditorLanguage()
  const current = language?.current ?? 'en'
  const base = language?.base ?? 'en'
  const answered = item ? anyAnswered(item) : false
  const fresh = draft.itemId === null
  const number = draft.kind === 'NUMBER'
  const save = useMutation({
    mutationFn: () => saveItem(inputOf(draft)),
    onSuccess: async (output) => {
      notify.success(t('customItems.saved'))
      await queryClient.invalidateQueries({ queryKey: CUSTOM_ITEMS_QUERY })
      onSaved(output.itemId)
    },
  })
  const status = useMutation({
    mutationFn: () => (item!.status === 'ACTIVE' ? disableItem(item!) : enableItem(item!)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: CUSTOM_ITEMS_QUERY })
    },
  })
  const busy = save.isPending || status.isPending
  const error = save.error ?? status.error
  const problem = (field: string) => fieldProblem(save.error, field)
  const textOf = (texts: Texts) => texts[current] ?? ''
  const setText = (texts: Texts, value: string): Texts => ({ ...texts, [current]: value })
  const original = (texts: Texts) => (current !== base && texts[base]
    ? <span className="text-muted-foreground text-xs" lang={base}>{texts[base]}</span> : null)
  const tooMany = draft.options.length >= ITEM_LIMITS.maxOptions
  // A saved item changes kind only where every answer stays valid (CriterionRules.kindChange); the rest show disabled.
  const allowed = (kind: ItemKind) => fresh || !item || kindChange(item.answerKind, kind, answered)
  const setKind = (kind: ItemKind) => setDraft({ ...draft, kind,
    options: kind !== 'NUMBER' && draft.options.length < ITEM_LIMITS.minOptions
      ? [...draft.options, ...Array.from({ length: ITEM_LIMITS.minOptions - draft.options.length },
        () => ({ code: null, name: {} }))]
      : draft.options })
  return (
    <aside aria-label={t('customItems.editorLabel')} data-testid="custom-item-editor"
      className="bg-card border-primary flex flex-col gap-3.5 rounded-2xl border-2 p-5 lg:sticky lg:top-[calc(var(--qb-sticky-top,4rem)+1rem)]">
      <div className="flex flex-wrap items-center gap-2.5">
        {/* The board has no row for the short name: the title is the name, edited in place (Q119q, S19c). */}
        <div className="flex min-w-0 flex-[1_1_10rem] flex-col">
          <input id={`${id}-name`} value={textOf(draft.name)} maxLength={ITEM_LIMITS.name} lang={current}
            aria-label={t('customItems.name')} placeholder={t('customItems.newTitle')} data-testid="custom-item-name-input"
            aria-invalid={problem('name') ? true : undefined}
            className="placeholder:text-muted-foreground focus-visible:ring-ring w-full min-w-0 rounded-md bg-transparent text-lg font-extrabold outline-none focus-visible:ring-2"
            onChange={(e) => setDraft({ ...draft, name: setText(draft.name, e.target.value) })} />
          {original(draft.name)}
          {problem('name') && <p className="text-destructive text-sm">{problem('name')}</p>}
        </div>
        <LanguageSwitch />
      </div>
      {item?.status === 'DISABLED' && (
        <Alert><AlertDescription>{t('customItems.disabledNote')}</AlertDescription></Alert>
      )}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-q`}>{t('customItems.question')}</Label>
        <Input id={`${id}-q`} value={textOf(draft.question)} maxLength={ITEM_LIMITS.question} lang={current}
          data-testid="custom-item-question" aria-invalid={problem('question') ? true : undefined}
          onChange={(e) => setDraft({ ...draft, question: setText(draft.question, e.target.value) })} />
        {original(draft.question)}
        {problem('question') && <p className="text-destructive text-sm">{problem('question')}</p>}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-kind`}>{t('customItems.kind')}</Label>
        <Select value={draft.kind} onValueChange={(value) => setKind(value as ItemKind)}>
          <SelectTrigger id={`${id}-kind`} data-testid="custom-item-kind" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            {ITEM_KINDS.map((kind) => (
              <SelectItem key={kind} value={kind} disabled={!allowed(kind)} data-testid={`custom-item-kind-${kind}`}>
                {t(`customItems.kindChoices.${kind}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {problem('answerKind') && <p className="text-destructive text-sm">{problem('answerKind')}</p>}
      </div>
      {number ? (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-3">
            {(['min', 'max'] as const).map((bound) => (
              <div key={bound} className="flex flex-col gap-1.5">
                <Label htmlFor={`${id}-${bound}`}>{t(`customItems.${bound}`)}</Label>
                <Input id={`${id}-${bound}`} inputMode="numeric" value={draft[bound]} disabled={!fresh}
                  data-testid={`custom-item-${bound}`}
                  onChange={(e) => setDraft({ ...draft, [bound]: e.target.value.replace(/\D/g, '') })} />
              </div>
            ))}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}-unit`}>{t('customItems.unit')}</Label>
              <Input id={`${id}-unit`} value={textOf(draft.unit)} maxLength={ITEM_LIMITS.unit} lang={current}
                data-testid="custom-item-unit"
                onChange={(e) => setDraft({ ...draft, unit: setText(draft.unit, e.target.value) })} />
            </div>
          </div>
          {!fresh && <p className="text-muted-foreground text-xs">{t('customItems.boundsFixed')}</p>}
          {problem('min') && <p className="text-destructive text-sm">{problem('min')}</p>}
          <div className="flex flex-col gap-1.5">
            <WithTip label={t('customItems.breaks')} tip={t('customItems.breaksHint')} testId="custom-item-breaks-hint">
              <Label htmlFor={`${id}-breaks`}>{t('customItems.breaks')}</Label>
            </WithTip>
            <Input id={`${id}-breaks`} value={draft.breaks} data-testid="custom-item-breaks"
              onChange={(e) => setDraft({ ...draft, breaks: e.target.value })} />
            {problem('breaks') && <p className="text-destructive text-sm">{problem('breaks')}</p>}
          </div>
        </div>
      ) : (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-bold">{t('customItems.options')}
            {answered && <InfoTip label={t('customItems.options')} testId="custom-item-answered-rule">
              {t('customItems.answeredRule')}</InfoTip>}
          </legend>
          {draft.options.map((option, i) => (
            <div key={i} className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <Input aria-label={t('customItems.option', { n: i + 1 })} value={textOf(option.name)} lang={current}
                  maxLength={ITEM_LIMITS.option} data-testid="custom-item-option"
                  onChange={(e) => setDraft({ ...draft, options: draft.options.map((o, j) => (j === i
                    ? { ...o, name: setText(o.name, e.target.value) } : o)) })} />
                {/* Once answered, an existing option stays: only a new one can go again. */}
                {(!answered || option.code === null) && draft.options.length > ITEM_LIMITS.minOptions && (
                  <Button type="button" variant="ghost" size="icon" className="shrink-0"
                    aria-label={t('customItems.removeOption', { n: i + 1 })}
                    onClick={() => setDraft({ ...draft, options: draft.options.filter((_, j) => j !== i) })}>
                    <X aria-hidden />
                  </Button>
                )}
              </div>
              {original(option.name)}
            </div>
          ))}
          <Button type="button" variant="link" className="h-auto self-start px-0 font-bold" disabled={tooMany}
            data-testid="custom-item-add-option"
            onClick={() => setDraft({ ...draft, options: [...draft.options, { code: null, name: {} }] })}>
            {t('customItems.addOption')}
          </Button>
          {problem('options') && <p className="text-destructive text-sm">{problem('options')}</p>}
        </fieldset>
      )}
      <div className="bg-background flex flex-wrap items-start gap-3.5 rounded-xl p-3" data-testid="custom-item-preview">
        {/* The board's phone: the very control Takers answer with (qb/CustomItemQuestion), tried without saving. */}
        <div className="border-qb-device-frame bg-card flex w-[200px] flex-none flex-col gap-1.5 overflow-hidden rounded-[20px] border-[6px] py-3"
          role="group" aria-label={t('customItems.preview')} lang={current}>
          <span className="text-muted-foreground px-3 text-[10px]">{t('customItems.previewAsks', { company })}</span>
          <div className="[zoom:0.75]">
            <PreviewQuestion draft={draft} language={current} />
          </div>
          <span aria-hidden className="bg-foreground text-background mx-3 flex h-7 items-center justify-center rounded-full text-[11px] font-bold">
            {t('customItems.previewSave')}</span>
        </div>
        <p className="text-muted-foreground min-w-0 flex-[1_1_7rem] text-[13px] leading-relaxed">
          {t('customItems.previewNote', { company })}</p>
      </div>
      {error && !['name', 'question', 'answerKind', 'options', 'min', 'breaks'].some((field) => fieldProblem(error, field)) && (
        <p className="text-destructive text-sm" role="alert">{problemText(error)}</p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {item && (
          <Button type="button" variant="outline" disabled={busy} data-testid="custom-item-status"
            className={item.status === 'ACTIVE' ? 'text-warning' : undefined} onClick={() => status.mutate()}>
            {item.status === 'ACTIVE' ? t('customItems.disable') : t('customItems.enable')}
          </Button>
        )}
        <Button type="button" disabled={busy || item?.status === 'DISABLED'} aria-busy={save.isPending || undefined}
          data-testid="custom-item-save" onClick={() => save.mutate()}>
          {t('customItems.save')}
        </Button>
      </div>
    </aside>
  )
}

/** The draft as the item a Taker is asked, answered in the preview only (options without a code yet get one there). */
function PreviewQuestion({ draft, language }: { draft: Draft; language: string }) {
  const item: AskedItem = {
    key: 'preview', kind: draft.kind,
    question: draft.question[language] ? draft.question : { [language]: '—' },
    unit: draft.unit,
    options: draft.options.map((option, i) => ({ code: option.code ?? `new${i}`,
      name: option.name[language] ? option.name : { [language]: '—' } })),
    min: Number(draft.min) || 0,
    max: draft.max === '' ? ITEM_LIMITS.maxNumber : Number(draft.max) || 0,
    active: true, myOptions: [], myNumber: null,
  }
  const [answer, setAnswer] = useState<CustomAnswer>({ key: 'preview', options: [], number: null })
  // What a Taker of this language sees: a text they have none of in the Sponsor's own language.
  const original = useMySponsor().data?.language ?? null
  return <CustomItemQuestion item={item} value={answer} onChange={setAnswer} language={language} original={original} />
}
