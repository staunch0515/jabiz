import { ApiError, i18n } from '@jabiz/client'
import {
  Button, cn, Input, Label, notify, RadioGroup, RadioGroupItem, Select, SelectContent, SelectItem, SelectTrigger,
  SelectValue, Skeleton, Textarea,
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Award, X } from 'lucide-react'
import { useId, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { InfoTip, WithTip } from '../infotip/InfoTip'
import { kudosName } from '../qb/kudos'
import type { I18nText } from '../qb/legal'
import { QB } from '../qb/messages'
import { problemText } from '../qb/problems'
import { navigate, useLocation } from '../qb/router'
import { readSponsorMaps } from '../qb/tree/api'
import { AreaPageHeader } from '../shell/AreaPageHeader'
import { ACHIEVEMENTS_PATH } from '../shell/paths'
import { shown } from '../tree/NodePanel'
import { EditorLanguageProvider, LanguageSwitch, useEditorLanguage } from '../editor/EditorLanguage'
import { useMySponsor } from '../profile/api'
import type { ContentLanguage } from '../qb/api'
import { tidy } from '../content/TranslateView'
import { switchTipValues } from '../tree/SkillsPage'
import {
  baseOf, LANGUAGES, originalCell, originalOf, sourceOf, stateOf, translationsOf, useHashes, withOriginal,
  type TextField,
} from '../tree/texts'
import { Shown, TranslateBoard, type Part, type SavedTranslation } from '../tree/TranslateBoard'
import '../tree/translateMessages'
import { parseStoredNames } from '../page/companyNames'
import { serverNow } from '../qb/legal'
import { MAPS_QUERY, useSkillTabCounts, useSkillTabCountWidths } from '../tree/SkillsPage'
import { ACHIEVEMENTS_QUERY, readAchievements, type Achievement } from '../tree/skills'
import {
  ACHIEVEMENT, DEFAULT_AVERAGE_MIN, onRoadFrom, previewRule, reawardAchievement, retireAchievement, RULE_ITEMS,
  saveAchievement, type RecordRule, type RuleItem,
} from './api'
import { howOf, usedByOf, type How, type MapVersions } from './how'
import { useMapVersions } from './mapVersions'
import './messages'
import '../tree/skillMessages'
import '../tree/messages'

const NEW = 'new'
/** The items a 「在路上」 line is counted for: one count of answers (the plan's rule; not an average or kudos). */
const COUNTED: readonly RuleItem[] = ['finished', 'passed', 'perfect']

const changed = (error: unknown) => error instanceof ApiError
  && error.violations.some((violation) => violation.ruleCode === ACHIEVEMENT.changedCode)

/**
 * The achievement catalog (Q119j, board S13b of the Sponsor canvas, docs/quizbuks/plans/impl/Q119j.md): the area's
 * head with 「新建成就」, the list (成就 · 怎么得到 · 得到的 · 是哪些点的条件; retired ones quiet, at the end) and the
 * chosen one's panel: name, description, how it is earned (a skill node, or the answer record with its items), who
 * holds it and who is on the way, 停用 and 保存.
 */
export function AchievementsPage() {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const { search } = useLocation()
  const chosenId = new URLSearchParams(search).get('achievement')
  const maps = useQuery({ queryKey: MAPS_QUERY, queryFn: readSponsorMaps })
  const counts = useSkillTabCounts(maps.data)
  const widths = useSkillTabCountWidths()
  const achievements = useQuery({ queryKey: ACHIEVEMENTS_QUERY, queryFn: readAchievements })
  const versions = useMapVersions(maps.data)
  const sponsor = useMySponsor()
  const base = baseOf(sponsor.data?.language)
  const choose = (id: string) => navigate(`${ACHIEVEMENTS_PATH}?achievement=${encodeURIComponent(id)}`,
    { replace: true })

  const list = achievements.data
    ? [...achievements.data.filter((a) => a.status !== 'RETIRED'), ...achievements.data.filter((a) => a.status === 'RETIRED')]
    : undefined
  const chosen = chosenId === NEW ? null : list?.find((a) => a.achievementId === chosenId) ?? list?.[0] ?? null
  const creating = chosenId === NEW || (list !== undefined && list.length === 0)

  // S13bt: what each other language lacks (the switch's 「差 N 处」).
  const parts = (language: ContentLanguage) => achievementParts(list ?? [], base, language, t('tree.edit.unnamed'))
  const others = LANGUAGES.filter((language) => language !== base)
  const hashes = useHashes(parts(others[0]).flatMap((part) => part.places.map((place) => place.original)))
  const left = hashes ? Object.fromEntries(others.map((language) => [language, parts(language)
    .flatMap((part) => part.places).filter((place) => ['missing', 'stale']
      .includes(stateOf(place.original, place.stored, hashes))).length])) : {}

  return (
    <EditorLanguageProvider base={base} others={others} left={left}>
    <div className="flex flex-col gap-4 pb-24 md:pb-0" data-testid="achievements-page">
      <AreaPageHeader title={t('skills.title')} description={t('skills.intro')} tabCounts={counts} tabCountWidths={widths}
        actions={(
          <span className="flex flex-wrap items-center gap-2">
            {/* S13bt at 390: the switch is a full row; its ⓘ goes to the row below. */}
            <span className="flex flex-wrap items-center gap-y-1 max-md:w-full" data-testid="achievement-language">
              <LanguageSwitch fill className="max-md:basis-full" />
              <InfoTip label={t('editorLanguage.label')} testId="achievement-language-tip">
                {tidy(t('skillTexts.switchTip', switchTipValues(t, tQb, base, sponsor.data?.company ?? '')))}</InfoTip>
            </span>
            <Button type="button" data-testid="achievement-create" onClick={() => choose(NEW)}
              className="h-10 rounded-full px-4.5 font-bold">
              {t('achievements.create')}
            </Button>
          </span>
        )} />
      {achievements.isPending || sponsor.isPending || (maps.isPending && !maps.isError) ? <AchievementsLoading />
        : achievements.isError ? (
          <div className="flex flex-col items-start gap-2" role="alert">
            <p className="text-destructive text-sm">{tQb('failed')}</p>
            <Button variant="outline" className="rounded-full" onClick={() => void achievements.refetch()}>
              {tQb('retry')}</Button>
          </div>
        ) : (
          <ByLanguage base={base} board={(language) => (
            <AchievementsBoard base={base} language={language} list={list ?? []} parts={parts(language)}
              company={sponsor.data?.company ?? ''} companyIn={parseStoredNames(sponsor.data?.companyTranslations)[language]?.text
                ?? sponsor.data?.company ?? ''} />
          )}>
          <div className="flex flex-wrap items-start gap-5">
            <div className="min-w-0 flex-[999_1_640px]">
              <AchievementList list={list ?? []} versions={versions}
                chosen={creating ? null : chosen?.achievementId ?? null} onChoose={choose} />
            </div>
            <div className="flex-[1_1_380px]">
              <AchievementPanel key={creating ? NEW : chosen?.achievementId ?? NEW} base={base}
                achievement={creating ? null : chosen} how={chosen && versions ? howOf(chosen, versions) : null}
                onSaved={choose} />
            </div>
          </div>
          </ByLanguage>
        )}
    </div>
    </EditorLanguageProvider>
  )
}

/** The page in the base language, or the translate view of the language chosen (S13bt). */
function ByLanguage({ base, board, children }: { base: ContentLanguage
  board: (language: ContentLanguage) => React.ReactNode; children: React.ReactNode }) {
  const current = useEditorLanguage()?.current ?? base
  return current === base ? <>{children}</> : <>{board(current)}</>
}

/** The achievements' texts as the translate view lists them (retired ones are no longer earned: left out). */
function achievementParts(list: readonly Achievement[], base: ContentLanguage, language: ContentLanguage,
  unnamed: string): Part[] {
  return list.filter((a) => a.status !== 'RETIRED').map((a) => {
    const translations = translationsOf(base, a.translations, { name: a.name, description: a.description })
    const place = (field: TextField, texts: I18nText | null) => ({ field,
      original: sourceOf(base, texts) === language ? '' : originalOf(base, texts),
      stored: translations[language]?.[field] })
    const name = originalOf(base, a.name) || unnamed
    return { id: `achievement.${a.achievementId}`, node: null, title: name,
      places: [place('name', a.name), place('description', a.description)] }
  })
}

/** S13bt: each achievement's name and description in the language chosen, saved when a box is left. */
function AchievementsBoard({ base, language, list, parts, company, companyIn }: {
  base: ContentLanguage
  language: ContentLanguage
  list: readonly Achievement[]
  parts: Part[]
  company: string
  /** The Sponsor's name as Takers choosing the language read it (the card's last line). */
  companyIn: string
}) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const queryClient = useQueryClient()
  const save = async (items: SavedTranslation[]) => {
    const byId = new Map<string, SavedTranslation[]>()
    for (const item of items) {
      const id = item.part.id.slice('achievement.'.length)
      byId.set(id, [...(byId.get(id) ?? []), item])
    }
    // One save per achievement; read again after, so the next save carries the new revision.
    for (const [id, saved] of byId) {
      const fresh = (queryClient.getQueryData<Achievement[]>(ACHIEVEMENTS_QUERY) ?? list).find((a) => a.achievementId === id)
      if (!fresh) continue
      await saveAchievement({ achievementId: id, baseRevision: fresh.revision,
        name: originalCell(base, fresh.name) ?? {}, description: originalCell(base, fresh.description),
        recordRule: fresh.recordRule ? ruleOf(rowsOf(fresh.recordRule), fresh.recordRule) : null,
        translations: saved.map((s) => ({ node: null, language, field: s.field, text: s.text })) })
      await queryClient.refetchQueries({ queryKey: ACHIEVEMENTS_QUERY })
    }
  }
  return (
    <TranslateBoard mode="achievements" base={base} language={language} company={company} parts={parts}
      subject="achievements" treeId={null} onSave={save}
      preview={(part, text) => (
        <>
          <p className="text-muted-foreground text-center text-[13px]">
            {tidy(t('skillTexts.previewAchievement', { name: tQb(`languages.${language}`),
              achievement: part.title }))}</p>
          <div className="border-foreground bg-card flex flex-col gap-3 rounded-[28px] border-[6px] p-4" lang={language}
            data-testid="skill-translate-phone">
            <span className="text-muted-foreground border-b pb-2 text-xs font-semibold">
              {i18n.getFixedT(language, SPONSOR)('skillTexts.achievements')}</span>
            <span className="flex flex-col items-center gap-2 py-3 text-center">
              <Medal large />
              <Shown className="text-lg font-bold" {...text(part, 'name')} testId="skill-preview-name" />
              <Shown className="text-sm leading-relaxed" {...text(part, 'description')} testId="skill-preview-description" />
              <span className="text-muted-foreground text-xs">
                {companyIn} · {new Intl.DateTimeFormat(language, { dateStyle: 'medium' }).format(serverNow())}</span>
            </span>
          </div>
          <p className="text-muted-foreground text-xs leading-relaxed">
            {tidy(t('skillTexts.previewAchievementNote', { base: tQb(`languages.${base}`) }))}</p>
        </>
      )} />
  )
}

function AchievementsLoading() {
  return (
    <div className="flex flex-wrap gap-5" data-testid="achievements-loading" aria-busy>
      <Skeleton className="h-96 min-w-0 flex-[999_1_640px] rounded-[18px]" />
      <Skeleton className="h-96 flex-[1_1_380px] rounded-[18px]" />
    </div>
  )
}

/** The gold round medal before an achievement's name. */
function Medal({ retired, large }: { retired?: boolean; large?: boolean }) {
  return (
    <span aria-hidden className={cn('bg-qb-desk-medal border-qb-desk-medal-border text-qb-desk-medal-foreground',
      'inline-flex shrink-0 items-center justify-center rounded-full border-2', large ? 'size-14' : 'size-8',
      retired && 'opacity-50')}>
      <Award className={large ? 'size-7' : 'size-4'} />
    </span>
  )
}

/** A row's 「怎么得到」 text. */
export function useHowText() {
  const { t } = useTranslation(SPONSOR)
  return (how: How | null): string | null => {
    if (!how) return null
    const draft = (n: number | null) => (n == null ? '' : t('achievements.how.fromDraft', { n }))
    const name = (text: I18nText) => shown(text, t('tree.edit.unnamed'))
    switch (how.kind) {
      case 'node':
        return (how.all == null ? t('achievements.how.node', { map: name(how.map), node: name(how.node) })
          : t('achievements.how.nodeAll', { map: name(how.map), node: name(how.node), count: how.all }))
          + draft(how.fromDraft)
      case 'wholeMap':
        return t('achievements.how.wholeMap', { map: name(how.map), count: how.count }) + draft(how.fromDraft)
      case 'record':
        return t('achievements.how.record', { items: how.items.map(({ item, value }) => t(`achievements.item.${item}`,
          { value, kudos: kudosName() })).join(t('skills.listSeparator')) })
      case 'none':
        return t('achievements.how.none')
    }
  }
}

function AchievementList({ list, versions, chosen, onChoose }: {
  list: readonly Achievement[]
  versions: MapVersions[] | undefined
  chosen: string | null
  onChoose: (id: string) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const howText = useHowText()
  const unnamed = t('tree.edit.unnamed')
  const cols = 'md:grid md:grid-cols-[minmax(0,1fr)_240px_70px_150px] md:items-center md:gap-3'
  if (list.length === 0) {
    return <p className="bg-card border-border text-muted-foreground rounded-[18px] border p-10 text-center text-sm"
      data-testid="achievements-empty">{t('achievements.empty')}</p>
  }
  return (
    <section aria-label={t('achievements.list')} className="bg-card border-border overflow-hidden rounded-[18px] border">
      <div aria-hidden className={cn('text-muted-foreground hidden border-b px-5 py-3 text-xs font-bold', cols)}>
        <span>{t('achievements.columns.name')}</span><span>{t('achievements.columns.how')}</span>
        <span className="md:text-end">{t('achievements.columns.holders')}</span><span>{t('achievements.columns.usedBy')}</span>
      </div>
      <ul>
        {list.map((a) => {
          const retired = a.status === 'RETIRED'
          const usedBy = versions ? usedByOf(a.achievementId, versions).map((n) => shown(n, unnamed)) : null
          const how = versions ? howText(howOf(a, versions)) : null
          return (
            <li key={a.achievementId} className="border-border border-b last:border-b-0">
              <button type="button" aria-pressed={a.achievementId === chosen} data-testid="achievement-row"
                data-achievement={a.achievementId} onClick={() => onChoose(a.achievementId)}
                className={cn('hover:bg-muted/60 flex w-full flex-col gap-1 px-5 py-3.5 text-start text-sm', cols,
                  a.achievementId === chosen && 'bg-qb-desk-ok/50 hover:bg-qb-desk-ok/50', retired && 'text-muted-foreground')}>
                <span className="flex min-w-0 items-center gap-2.5 font-bold">
                  <Medal retired={retired} />
                  <span className="min-w-0 break-words">{shown(a.name, unnamed)}{retired && t('achievements.retired')}</span>
                </span>
                <span className="text-muted-foreground min-w-0 break-words">
                  <span className="sr-only">{t('achievements.columns.how')}：</span>
                  {how ?? <Skeleton className="inline-block h-4 w-40" />}
                </span>
                <span className="min-w-0 md:text-end">
                  <span className="sr-only">{t('achievements.columns.holders')}：</span>
                  {a.holders == null ? '—' : a.holders === 0
                    ? <span className="text-muted-foreground">{t('achievements.holdersNone')}</span>
                    : <span className="font-bold tabular-nums">{a.holders.toLocaleString('en-US')}</span>}
                </span>
                <span className="text-qb-desk-medal-foreground min-w-0 break-words">
                  <span className="sr-only">{t('achievements.columns.usedBy')}：</span>
                  {usedBy === null ? <Skeleton className="inline-block h-4 w-20" />
                    : usedBy.length > 0 ? usedBy.join(t('skills.listSeparator'))
                      : <span className="hidden md:inline">—</span>}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

type Row = { item: RuleItem; value: string }

function rowsOf(rule: Record<string, unknown> | null): Row[] {
  if (!rule) return []
  return RULE_ITEMS.filter((item) => rule[item] != null).map((item) => ({ item, value: String(rule[item]) }))
}

/** The rule to save: the rows given, and the rest of the rule read (scope, `averageMin`) kept. */
function ruleOf(rows: readonly Row[], read: Record<string, unknown> | null): RecordRule {
  const rule: RecordRule = {}
  for (const row of rows) if (row.value.trim() !== '') rule[row.item] = Number(row.value)
  if (read?.treeId) rule.treeId = String(read.treeId)
  if (read?.since) rule.since = String(read.since)
  if (rule.averagePercent != null) rule.averageMin = read?.averageMin != null ? Number(read.averageMin) : DEFAULT_AVERAGE_MIN
  return rule
}

function AchievementPanel({ achievement, how, onSaved, base }: {
  achievement: Achievement | null
  /** S13bt: the Sponsor's language: the panel writes the originals, whatever the interface's. */
  base: ContentLanguage
  how: How | null
  onSaved: (id: string) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const id = useId()
  const retired = achievement?.status === 'RETIRED'
  const [name, setName] = useState<I18nText | null>(achievement?.name
    ?? { [base]: t('achievements.newName') })
  const [description, setDescription] = useState<I18nText | null>(achievement?.description ?? null)
  const byNodeNow = how !== null && (how.kind === 'node' || how.kind === 'wholeMap')
  const [mode, setMode] = useState<'node' | 'record'>(achievement && (byNodeNow || !achievement.recordRule)
    ? 'node' : 'record')
  const [rows, setRows] = useState<Row[]>(() => {
    const read = rowsOf(achievement?.recordRule ?? null)
    return read.length > 0 ? read : [{ item: 'finished', value: '5' }]
  })
  const [stale, setStale] = useState(false)
  const rule = mode === 'record' ? ruleOf(rows, achievement?.recordRule ?? null) : null
  const savedRule = achievement?.recordRule ? ruleOf(rowsOf(achievement.recordRule), achievement.recordRule) : null

  const refresh = () => queryClient.invalidateQueries({ queryKey: ACHIEVEMENTS_QUERY })
  const save = useMutation({
    mutationFn: () => saveAchievement({ achievementId: achievement?.achievementId ?? null,
      baseRevision: achievement?.revision ?? null, name: originalCell(base, name) ?? {},
      description: originalCell(base, description), recordRule: rule }),
    onSuccess: async (out) => {
      notify.success(t('achievements.panel.saved'))
      await refresh()
      onSaved(out.achievementId)
    },
    onError: (error) => { if (changed(error)) setStale(true) },
  })
  const retire = useMutation({
    mutationFn: () => retireAchievement(achievement!.achievementId, achievement!.revision),
    onSuccess: () => void refresh(),
    onError: (error) => { if (changed(error)) setStale(true) },
  })
  const reaward = useMutation({
    mutationFn: () => reawardAchievement(achievement!.achievementId),
    onSuccess: () => {
      notify.success(t('achievements.panel.reawardStarted'))
      void refresh()
    },
  })
  const locked = retired || stale || save.isPending || retire.isPending
  const usedItems = new Set(rows.map((row) => row.item))
  const error = [save.error, retire.error, reaward.error].find((e) => e && !changed(e))
  const reawardRunning = achievement?.reaward != null
    && ['PENDING', 'RUNNING'].includes(String((achievement.reaward as Record<string, unknown>).status))

  return (
    <aside aria-label={t('achievements.panel.label', { name: shown(name, t('tree.edit.unnamed')) })}
      data-testid="achievement-panel"
      className="bg-card border-primary flex flex-col gap-3.5 rounded-[18px] border-2 p-5">
      {/* P28 (S13b-1, ⑦d): a new one is titled 「新建成就」; 「正在改」 only over an achievement that exists. */}
      <span className="text-muted-foreground text-[13px]" data-testid="achievement-panel-state">
        {achievement ? t('achievements.panel.editing') : t('achievements.create')}</span>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-name`} className="text-sm font-bold">{t('achievements.panel.name')}</Label>
        <Input id={`${id}-name`} value={originalOf(base, name)} disabled={locked} lang={sourceOf(base, name)}
          data-testid="achievement-name" className="h-11 rounded-[10px] text-xl font-extrabold"
          onChange={(event) => setName(withOriginal(base, name, event.target.value))} />
      </div>
      <div className="flex flex-col gap-1.5">
        {/* S0i: the field's hint behind an ⓘ beside its name, not in the label. */}
        <WithTip label={t('achievements.panel.description')} tip={t('achievements.panel.descriptionHint')}
          testId="achievement-description-tip">
          <Label htmlFor={`${id}-description`} className="text-sm font-bold">{t('achievements.panel.description')}</Label>
        </WithTip>
        <Textarea id={`${id}-description`} value={originalOf(base, description)} disabled={locked} rows={3}
          lang={sourceOf(base, description)}
          data-testid="achievement-description" className="rounded-[10px]"
          onChange={(event) => setDescription(withOriginal(base, description, event.target.value))} />
      </div>
      {retired && <p className="text-muted-foreground text-sm" data-testid="achievement-retired">
        {t('achievements.panel.retiredNote')}</p>}

      <fieldset className="flex flex-col gap-2.5">
        <legend className="mb-2 text-[15px] font-extrabold">{t('achievements.panel.how')}
          <InfoTip label={t('achievements.panel.how')} testId="achievement-kept-tip">{t('achievements.panel.kept')}</InfoTip>
        </legend>
        <RadioGroup value={mode} disabled={locked} onValueChange={(value) => setMode(value as 'node' | 'record')}
          data-testid="achievement-how">
          {(['node', 'record'] as const).map((value) => (
            <div key={value} className="flex items-start gap-2">
              <RadioGroupItem id={`${id}-${value}`} value={value} className="mt-0.5"
                data-testid={`achievement-how-${value}`} />
              <Label htmlFor={`${id}-${value}`} className="text-sm leading-relaxed font-normal">
                {t(value === 'node' ? 'achievements.panel.byNode' : 'achievements.panel.byRecord')}
              </Label>
            </div>
          ))}
        </RadioGroup>
        {mode === 'record' && (
          <div className="bg-background flex flex-col gap-2.5 rounded-xl p-3"
            data-testid="achievement-rule">
            <WithTip label={t('achievements.panel.allOf')} tip={t('achievements.panel.scope')} testId="achievement-scope-tip">
              <span className="text-sm font-bold">{t('achievements.panel.allOf')}</span>
            </WithTip>
            {rows.map((row, index) => (
              <div key={index} className="flex flex-wrap items-center gap-2" data-testid="achievement-rule-item">
                <Select value={row.item} disabled={locked} onValueChange={(item) => setRows(rows.map((r, i) =>
                  i === index ? { ...r, item: item as RuleItem } : r))}>
                  <SelectTrigger aria-label={t('achievements.panel.itemLabel', { n: index + 1 })}
                    className="h-8.5 w-auto rounded-full" data-testid="achievement-rule-kind"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {RULE_ITEMS.filter((item) => item === row.item || !usedItems.has(item)).map((item) => (
                      <SelectItem key={item} value={item}>{t(`achievements.panel.items.${item}`, { kudos: kudosName() })}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className="text-sm">{t('achievements.panel.atLeast')}</span>
                <Input type="number" inputMode="numeric" min={0} value={row.value} disabled={locked}
                  aria-label={t('achievements.panel.valueLabel')} data-testid="achievement-rule-value"
                  className="h-8.5 w-20 rounded-full text-center tabular-nums"
                  onChange={(event) => setRows(rows.map((r, i) => (i === index ? { ...r, value: event.target.value } : r)))} />
                <span className="text-sm">{t(`achievements.panel.unit.${row.item}`, { kudos: kudosName() })}</span>
                {rows.length > 1 && (
                  <Button type="button" variant="ghost" size="icon" disabled={locked} className="size-8 rounded-full"
                    aria-label={t('achievements.panel.removeItem')} onClick={() => setRows(rows.filter((_, i) => i !== index))}>
                    <X className="size-4" />
                  </Button>
                )}
              </div>
            ))}
            {usedItems.size < RULE_ITEMS.length && (
              <Button type="button" variant="outline" disabled={locked} data-testid="achievement-rule-add"
                className="h-8.5 self-start rounded-full" onClick={() => setRows([...rows,
                  { item: RULE_ITEMS.find((item) => !usedItems.has(item))!, value: '' }])}>
                {t('achievements.panel.addItem')}
              </Button>
            )}
          </div>
        )}
      </fieldset>

      {achievement && (
        <Figures achievement={achievement} rule={savedRule} canReaward={mode === 'record' && !retired && !locked}
          reawardRunning={reaward.isPending || reawardRunning} onReaward={() => reaward.mutate()} />
      )}

      {stale && (
        <div className="border-destructive text-destructive flex flex-wrap items-center gap-2 rounded-xl border p-3 text-sm"
          role="alert" data-testid="achievement-stale">
          {t('achievements.panel.stale')}
          <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => void refresh()}>
            {t('achievements.panel.reload')}</Button>
        </div>
      )}
      {error && <p className="text-destructive text-sm" role="alert" data-testid="achievement-problem">
        {problemText(error)}</p>}

      {!retired && (
        <div className="flex gap-2.5">
          {achievement && (
            <Button type="button" variant="outline" disabled={locked} data-testid="achievement-retire"
              className="h-11 flex-1 rounded-full" onClick={() => {
                if (window.confirm(t('achievements.panel.retireConfirm', { name: shown(name, t('tree.edit.unnamed')) }))) {
                  retire.mutate()
                }
              }}>{t('achievements.panel.retire')}</Button>
          )}
          <Button type="button" disabled={locked || !name} data-testid="achievement-save"
            className="h-11 flex-1 rounded-full font-bold"
            onClick={() => save.mutate()}>{t('achievements.panel.save')}</Button>
        </div>
      )}
    </aside>
  )
}

/** 「21 人已得到」「99 人答了 5 到 19 次，在路上」, the rule's note and the re-award. */
function Figures({ achievement, rule, canReaward, reawardRunning, onReaward }: {
  achievement: Achievement
  rule: RecordRule | null
  canReaward: boolean
  reawardRunning: boolean
  onReaward: () => void
}) {
  const { t } = useTranslation(SPONSOR)
  const counted = rule ? COUNTED.filter((item) => rule[item] != null) : []
  const single = rule && counted.length === 1 && RULE_ITEMS.filter((item) => rule[item] != null).length === 1
    ? counted[0] : null
  const threshold = single ? Number(rule![single]) : 0
  const from = onRoadFrom(threshold)
  const onRoad = useQuery({
    queryKey: [...ACHIEVEMENTS_QUERY, 'on-road', achievement.achievementId, rule],
    queryFn: async () => {
      const [lower, meeting] = await Promise.all([previewRule({ ...rule, [single!]: from }, null),
        previewRule(rule!, null)])
      return lower == null || meeting == null ? null : Math.max(0, lower - meeting)
    },
    enabled: single !== null && threshold > 1,
  })
  return (
    <div className="bg-background flex flex-col gap-1 rounded-xl p-3 text-sm leading-relaxed" data-testid="achievement-figures">
      {achievement.holders != null && (
        <p data-testid="achievement-holders">
          <Trans t={t} i18nKey="achievements.panel.holders" values={{ count: achievement.holders }}
            components={{ strong: <b /> }} />
        </p>
      )}
      {single !== null && threshold > 1 && (onRoad.isPending
        ? <Skeleton className="h-5 w-56" data-testid="achievement-on-road-loading" />
        : onRoad.data != null && (
          <p data-testid="achievement-on-road">
            <Trans t={t} i18nKey="achievements.panel.onRoad"
              values={{ count: onRoad.data, from, to: threshold - 1 }} components={{ strong: <b /> }} />
          </p>
        ))}
      {rule && (
        <p className="text-muted-foreground">
          {t('achievements.panel.future')}
          {canReaward && (
            <Button type="button" variant="link" disabled={reawardRunning} data-testid="achievement-reaward"
              className="h-auto p-0 ps-1 align-baseline" onClick={onReaward}>
              {reawardRunning ? t('achievements.panel.reawardRunning') : t('achievements.panel.reaward')}
            </Button>
          )}
        </p>
      )}
    </div>
  )
}
