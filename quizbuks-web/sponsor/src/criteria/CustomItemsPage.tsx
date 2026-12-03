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
import { Plus, X } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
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
  bucketsOf,
  CUSTOM_ITEMS_QUERY,
  disableItem,
  enableItem,
  ITEM_KINDS,
  ITEM_LIMITS,
  saveItem,
  textIn,
  useCustomItems,
  type CustomItem,
  type ItemInput,
  type ItemKind,
  type Texts,
} from './api'
import './messages'

const LANGUAGES: readonly ContentLanguage[] = ['zh', 'ja', 'en']
/** The default count of a Sponsor's items (`qb.criterion.custom.max`); the server says when it is reached. */
const DEFAULT_MAX = 10

interface Draft {
  itemId: string | null
  revision: number | null
  kind: ItemKind
  question: Texts
  unit: Texts
  options: { code: string | null; name: Texts }[]
  min: string
  max: string
  breaks: string
}

const blankDraft = (): Draft => ({ itemId: null, revision: null, kind: 'MULTI', question: {}, unit: {},
  options: [{ code: null, name: {} }, { code: null, name: {} }], min: '0', max: '', breaks: '' })

const draftOf = (item: CustomItem): Draft => ({
  itemId: item.itemId, revision: item.revision, kind: item.answerKind, question: { ...item.question },
  unit: { ...(item.unit ?? {}) }, options: item.options.map((o) => ({ code: o.code, name: { ...o.name } })),
  min: item.min == null ? '' : String(item.min), max: item.max == null ? '' : String(item.max),
  breaks: item.breaks.join(', '),
})

const blank = (text: string | undefined) => !text || text.trim() === ''

/** How many texts a language lacks that the base has (the question, the options' names, the unit). */
function missingIn(draft: Draft, base: string, language: string): number {
  const texts = [draft.question, ...draft.options.map((o) => o.name), ...(draft.kind === 'NUMBER' ? [draft.unit] : [])]
  return texts.filter((t) => !blank(t[base]) && blank(t[language])).length
}

const numberOrNull = (text: string) => (text.trim() === '' ? null : Number(text))

function inputOf(draft: Draft): ItemInput {
  const number = draft.kind === 'NUMBER'
  return {
    itemId: draft.itemId, baseRevision: draft.revision, answerKind: draft.kind, question: draft.question,
    unit: number ? draft.unit : null,
    options: number ? [] : draft.options.map((o) => ({ code: o.code, name: o.name })),
    min: number ? numberOrNull(draft.min) : null, max: number ? numberOrNull(draft.max) : null,
    breaks: number ? draft.breaks.split(/[,，、\s]+/).filter(Boolean).map(Number) : [],
  }
}

/**
 * The Sponsor's custom items (Q119d, S19c), a tab of the Scholars area: on the left each item with how it is answered,
 * how many answered (the daily figures, a number under five not shown) and the publications using it; on the right
 * one item's editor in the language chosen at its top, with what Takers see. Once Takers answered, options are only
 * added (the server refuses the rest); disabling keeps what uses it.
 */
export function CustomItemsPage() {
  const { t, i18n } = useTranslation(SPONSOR)
  const items = useCustomItems()
  const [editing, setEditing] = useState<Draft | null>(null)
  const list = items.data ?? []
  const lang = i18n.language
  return (
    <section className="flex flex-col gap-4" data-testid="custom-items">
      <AreaPageHeader title={t('customItems.title')} description={t('customItems.intro')}
        actions={<Button data-testid="custom-item-new" onClick={() => setEditing(blankDraft())}>
          <Plus aria-hidden />{t('customItems.add')}</Button>} />
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-start">
        <section aria-labelledby="custom-items-list" className="bg-card flex flex-col rounded-2xl border">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-5 py-4">
            <h2 id="custom-items-list" className="flex-1 text-base font-semibold">
              {t('customItems.count', { count: list.length, max: DEFAULT_MAX })}
            </h2>
            <span className="text-muted-foreground text-xs">{t('customItems.countedNote')}</span>
          </div>
          {items.isPending ? (
            <div className="flex flex-col gap-3 border-t px-5 py-4" data-testid="custom-items-loading"
              aria-label={t('customItems.loading')}>
              <Skeleton className="h-5 w-2/3" /><Skeleton className="h-4 w-1/2" />
            </div>
          ) : items.isError ? (
            <p className="text-destructive border-t px-5 py-4 text-sm" role="alert">{t('customItems.failed')}</p>
          ) : list.length === 0 ? (
            <p className="text-muted-foreground border-t px-5 py-4 text-sm" data-testid="custom-items-empty">
              {t('customItems.empty')}</p>
          ) : (
            <ul className="divide-border flex flex-col divide-y border-t">
              {list.map((item) => (
                <li key={item.itemId}>
                  <button type="button" data-testid="custom-item" data-key={item.criterionKey}
                    aria-current={editing?.itemId === item.itemId ? 'true' : undefined}
                    onClick={() => setEditing(draftOf(item))}
                    className={cn('hover:bg-accent/40 flex w-full flex-col gap-2 px-5 py-4 text-start outline-none',
                      'focus-visible:ring-ring focus-visible:ring-2 focus-visible:ring-inset',
                      editing?.itemId === item.itemId && 'bg-secondary')}>
                    <ItemRow item={item} language={lang} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        {editing && (
          <ItemEditor key={editing.itemId ?? 'new'} draft={editing} item={list.find((i) => i.itemId === editing.itemId)}
            onDone={() => setEditing(null)} />
        )}
      </div>
    </section>
  )
}

function ItemRow({ item, language }: { item: CustomItem; language: string }) {
  const { t } = useTranslation(SPONSOR)
  const answered = answeredOf(item)
  const unit = textIn(item.unit, language)
  const buckets = bucketsOf(item, language, unit)
  const known = buckets.map((b) => item.figures?.[b.key]).filter((n): n is number => typeof n === 'number')
  const most = Math.max(1, ...known)
  return (
    <>
      <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="min-w-0 flex-[1_1_14rem] font-semibold">{textIn(item.question, language)}</span>
        <span className="text-muted-foreground text-xs">
          {t(`customItems.kindLine.${item.answerKind}`, { count: item.options.length, min: item.min, max: item.max })}
        </span>
        {item.status === 'DISABLED' && <Badge variant="outline">{t('customItems.disabled')}</Badge>}
        <span className="text-sm font-medium" data-testid="custom-item-answered">
          {item.figures == null ? t('customItems.notCounted') : answered == null ? t('customItems.answeredFew')
            : t('customItems.answered', { n: answered.toLocaleString(language) })}
        </span>
      </span>
      {item.figures != null && (
        <span className="flex flex-col gap-1">
          {buckets.map((bucket) => {
            const n = item.figures?.[bucket.key]
            return (
              <span key={bucket.key} className="flex items-center gap-3 text-sm" data-testid="custom-item-bucket">
                <span className="w-28 shrink-0 truncate">{bucket.label}</span>
                <span aria-hidden className="bg-muted h-2 flex-1 overflow-hidden rounded-full">
                  <span className="bg-primary block h-2" style={{ width: `${typeof n === 'number' ? (n / most) * 100 : 0}%` }} />
                </span>
                <span className="w-16 shrink-0 text-end tabular-nums">
                  {typeof n === 'number' ? n.toLocaleString(language) : t('customItems.fewer')}
                </span>
              </span>
            )
          })}
        </span>
      )}
      <span className="text-muted-foreground text-xs">
        {item.usedBy.length > 0 ? t('customItems.usedBy', { count: item.usedBy.length }) : t('customItems.unused')}
      </span>
    </>
  )
}

/** One item's editor: the texts in the language chosen at its top (the base language's under each other one). */
function ItemEditor({ draft: start, item, onDone }: { draft: Draft; item?: CustomItem; onDone: () => void }) {
  const { i18n } = useTranslation(SPONSOR)
  const [draft, setDraft] = useState(start)
  const base = (LANGUAGES.find((l) => i18n.language.startsWith(l)) ?? 'en') as ContentLanguage
  const others = useMemo(() => LANGUAGES.filter((l) => l !== base), [base])
  const left = useMemo(() => Object.fromEntries(others.map((l) => [l, missingIn(draft, base, l)])), [draft, base,
    others])
  return (
    <EditorLanguageProvider base={base} others={others} left={left}>
      <ItemForm draft={draft} setDraft={setDraft} item={item} onDone={onDone} />
    </EditorLanguageProvider>
  )
}

function ItemForm({ draft, setDraft, item, onDone }: { draft: Draft; setDraft: (draft: Draft) => void
  item?: CustomItem; onDone: () => void }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const id = useId()
  const queryClient = useQueryClient()
  const language = useEditorLanguage()
  const current = language?.current ?? 'en'
  const base = language?.base ?? 'en'
  const sponsor = useMySponsor()
  const answered = item ? anyAnswered(item) : false
  const fresh = draft.itemId === null
  const number = draft.kind === 'NUMBER'
  const save = useMutation({
    mutationFn: () => saveItem(inputOf(draft)),
    onSuccess: async () => {
      notify.success(t('customItems.saved'))
      await queryClient.invalidateQueries({ queryKey: CUSTOM_ITEMS_QUERY })
      onDone()
    },
  })
  const status = useMutation({
    mutationFn: () => (item!.status === 'ACTIVE' ? disableItem(item!) : enableItem(item!)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: CUSTOM_ITEMS_QUERY })
      onDone()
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
  const company = sponsor.data?.company ?? ''
  return (
    <aside aria-labelledby={`${id}-title`} data-testid="custom-item-editor"
      className="bg-card border-primary flex flex-col gap-4 rounded-2xl border-2 p-5 lg:sticky lg:top-[calc(var(--qb-sticky-top,4rem)+1rem)]">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id={`${id}-title`} className="flex-1 text-base font-semibold">
          {fresh ? t('customItems.newTitle') : textIn(draft.question, i18n.language) || t('customItems.editTitle')}
        </h2>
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
        <Select value={draft.kind} disabled={!fresh}
          onValueChange={(value) => setDraft({ ...draft, kind: value as ItemKind })}>
          <SelectTrigger id={`${id}-kind`} data-testid="custom-item-kind"><SelectValue /></SelectTrigger>
          <SelectContent>
            {ITEM_KINDS.map((kind) => <SelectItem key={kind} value={kind}>{t(`customItems.kinds.${kind}`)}</SelectItem>)}
          </SelectContent>
        </Select>
        {!fresh && <p className="text-muted-foreground text-xs">{t('customItems.kindFixed')}</p>}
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
            <Label htmlFor={`${id}-breaks`}>{t('customItems.breaks')}</Label>
            <Input id={`${id}-breaks`} value={draft.breaks} data-testid="custom-item-breaks"
              aria-describedby={`${id}-breaks-hint`}
              onChange={(e) => setDraft({ ...draft, breaks: e.target.value })} />
            <p id={`${id}-breaks-hint`} className="text-muted-foreground text-xs">{t('customItems.breaksHint')}</p>
            {problem('breaks') && <p className="text-destructive text-sm">{problem('breaks')}</p>}
          </div>
        </div>
      ) : (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">{t('customItems.options')}</legend>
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
          <Button type="button" variant="outline" size="sm" className="self-start" disabled={tooMany}
            data-testid="custom-item-add-option"
            onClick={() => setDraft({ ...draft, options: [...draft.options, { code: null, name: {} }] })}>
            <Plus aria-hidden />{t('customItems.addOption')}
          </Button>
          {answered && <p className="text-muted-foreground text-xs">{t('customItems.answeredRule')}</p>}
          {problem('options') && <p className="text-destructive text-sm">{problem('options')}</p>}
        </fieldset>
      )}
      <div className="bg-muted/50 flex flex-col gap-2 rounded-xl p-3" data-testid="custom-item-preview">
        <p className="text-muted-foreground text-xs font-semibold">{t('customItems.preview')}</p>
        {/* The very control Takers answer with (qb/CustomItemQuestion), tried here without saving anything. */}
        <div className="bg-background -mx-3 py-3" lang={current}>
          <PreviewQuestion draft={draft} language={current} />
        </div>
        <p className="text-muted-foreground text-xs">{t('customItems.previewNote', { company: company || '…' })}</p>
      </div>
      {error && !['question', 'options', 'min', 'breaks'].some((field) => fieldProblem(error, field)) && (
        <p className="text-destructive text-sm" role="alert">{problemText(error)}</p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {item && (
          <Button type="button" variant="outline" disabled={busy} data-testid="custom-item-status"
            onClick={() => status.mutate()}>
            {item.status === 'ACTIVE' ? t('customItems.disable') : t('customItems.enable')}
          </Button>
        )}
        <Button type="button" variant="ghost" disabled={busy} onClick={onDone}>{t('customItems.cancel')}</Button>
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
  return <CustomItemQuestion item={item} value={answer} onChange={setAnswer} language={language} />
}
