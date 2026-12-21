import { cn, Input, Label, RadioGroup, RadioGroupItem } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { DIFFICULTIES, UNGROUPED, type Difficulty } from '../content/api'
import { SPONSOR } from '../messages'
import { DRAW_MODES, readVersionGroups, type DrawMode, type PublicationForm, type VersionGroup } from './api'
import './drawMessages'

/** The groups of a version and how many questions each holds (QB5 「这组有 N 题」). */
export function useVersionGroups(versionId: string | null) {
  return useQuery({ queryKey: ['qb', 'publication-version-groups', versionId], queryFn: () => readVersionGroups(versionId!),
    enabled: !!versionId, staleTime: 60_000 })
}

/** QB5: the sum of the typed group counts (blank or not a number counts 0). */
export function groupTotal(quotas: Record<string, string>): number {
  return Object.values(quotas).reduce((sum, value) => sum + (Number(value) || 0), 0)
}

/**
 * Board QB5: which questions each Taker answers: every one, k drawn from all, a number of each difficulty or a number
 * from each group, only one of them. Every option and its line under it stay where they are: an option that cannot be
 * chosen says why in its own line instead of disappearing. The rules are the server's (the save's `problems`).
 */
export function QuestionDraw({ form, versionId, questionCount, maxPerAttempt, difficultyCounts, fullScore, total,
  disabled, problemOf, onMode, onPickCount, onQuota, onGroupQuotas }: {
  form: PublicationForm
  versionId: string | null
  questionCount: number | null
  maxPerAttempt: number | null
  difficultyCounts: Record<Difficulty, number> | null
  /** The full score as the page anticipates it, null when not known. */
  fullScore: number | null
  /** The questions each Taker gets by the chosen draw; null when all or not known. */
  total: number | null
  disabled: boolean
  problemOf: (field: string) => string | undefined
  onMode: (mode: DrawMode) => void
  onPickCount: (value: string) => void
  onQuota: (level: Difficulty, value: string) => void
  onGroupQuotas: (quotas: Record<string, string>) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const groups = useVersionGroups(versionId)
  const tooMany = questionCount !== null && maxPerAttempt !== null && questionCount > maxPerAttempt
  const hint: Record<DrawMode, string> = {
    all: tooMany ? t('publishing.draw.allTooMany', { questionCount: questionCount?.toLocaleString(), max: maxPerAttempt }) : t('publishing.draw.allHint'),
    random: questionCount === null ? t('publishing.draw.randomHintNone')
      : t('publishing.draw.randomHint', { questionCount: questionCount.toLocaleString() }),
    difficulty: t('publishing.draw.difficultyHint'),
    group: t('publishing.draw.groupHint'),
  }
  const modeProblem = problemOf('pickCount') ?? problemOf('pickByDifficulty') ?? problemOf('pickByGroup')
  return (
    <div className="flex flex-col gap-3 md:col-span-2" data-testid="publication-question-draw">
      <Label id={`${id}-title`}>{t('publishing.draw.title')}</Label>
      <RadioGroup value={form.draw} disabled={disabled} aria-labelledby={`${id}-title`}
        className="gap-0 overflow-hidden rounded-xl border"
        onValueChange={(value) => onMode(value as DrawMode)}>
        {DRAW_MODES.map((mode) => (
          <div key={mode} className={cn('border-border flex items-start gap-3 border-b px-4 py-3.5 last:border-b-0',
            form.draw === mode && 'bg-qb-desk-choice')}
            data-testid={`publication-draw-${mode}`}>
            <RadioGroupItem id={`${id}-${mode}`} value={mode} className="mt-1"
              disabled={disabled || (mode === 'all' && tooMany && form.draw !== 'all')}
              aria-describedby={`${id}-${mode}-hint`} />
            <div className="flex min-w-0 flex-col gap-1">
              <Label htmlFor={`${id}-${mode}`} className="font-bold">{t(`publishing.draw.${mode}`)}</Label>
              <p id={`${id}-${mode}-hint`} className="text-muted-foreground text-[13px]"
                data-testid={`publication-draw-${mode}-hint`}>{hint[mode]}</p>
            </div>
          </div>
        ))}
      </RadioGroup>
      {modeProblem && form.draw !== 'all' && (
        <p className="text-destructive text-sm" data-testid="publication-draw-problem">{modeProblem}</p>
      )}
      {form.draw === 'random' && (
        <Labelled id={`${id}-pick`} label={t('publishing.field.pickCount')} problem={problemOf('pickCount')}>
          {(aria) => (
            <Input {...aria} inputMode="numeric" value={form.pickCount} autoComplete="off" disabled={disabled}
              className="w-32" data-testid="publication-pick-count" onChange={(event) => onPickCount(event.target.value)} />
          )}
        </Labelled>
      )}
      {form.draw === 'difficulty' && (
        <DifficultyQuotas form={form} counts={difficultyCounts} questionCount={questionCount} disabled={disabled}
          problemOf={problemOf} onQuota={onQuota} />
      )}
      {form.draw === 'group' && (
        <GroupQuotas form={form} groups={groups.data ?? null} loading={groups.isPending && !!versionId}
          disabled={disabled} problemOf={problemOf} onGroupQuotas={onGroupQuotas} />
      )}
      {form.draw !== 'all' && (
        <p className="bg-qb-desk-choice flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl px-4 py-2.5 text-sm tabular-nums"
          role="status" data-testid="publication-group-total">
          <span className="text-[15px] font-bold">{total === null ? '' : fullScore === null
            ? t('publishing.draw.totalNoScore', { total })
            : t('publishing.draw.total', { total, fullScore })}</span>
          {total !== null && questionCount !== null && (
            <span className="text-muted-foreground text-[13px]">
              {t('publishing.draw.takerSees', { n: questionCount.toLocaleString(), k: total })}
            </span>
          )}
        </p>
      )}
    </div>
  )
}

function DifficultyQuotas({ form, counts, questionCount, disabled, problemOf, onQuota }: {
  form: PublicationForm
  counts: Record<Difficulty, number> | null
  questionCount: number | null
  disabled: boolean
  problemOf: (field: string) => string | undefined
  onQuota: (level: Difficulty, value: string) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const unset = counts && questionCount !== null
    ? questionCount - DIFFICULTIES.reduce((sum, level) => sum + counts[level], 0) : 0
  return (
    <div className="flex flex-col gap-3" data-testid="publication-difficulty-draw">
      {unset > 0 && (
        <p className="text-warning text-sm" data-testid="publication-difficulty-unset">
          {t('publishing.field.difficultyUnset', { count: unset })}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        {DIFFICULTIES.map((level) => (
          <Labelled key={level} id={`${id}-${level}`} problem={problemOf(`pickByDifficulty.${level}`)}
            label={t('publishing.field.quota', { level: t(`difficulty.levels.${level}`) })}
            hint={counts ? t('publishing.field.quotaHint', { available: counts[level] }) : undefined}>
            {(aria) => (
              <Input {...aria} inputMode="numeric" value={form.quotas[level]} autoComplete="off" disabled={disabled}
                data-testid={`publication-quota-${level}`} onChange={(event) => onQuota(level, event.target.value)} />
            )}
          </Labelled>
        ))}
      </div>
    </div>
  )
}

/** QB5's table: one row a group of the version (not grouped last), with how many it holds and how many each Taker gets. */
function GroupQuotas({ form, groups, loading, disabled, problemOf, onGroupQuotas }: {
  form: PublicationForm
  groups: VersionGroup[] | null
  loading: boolean
  disabled: boolean
  problemOf: (field: string) => string | undefined
  onGroupQuotas: (quotas: Record<string, string>) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const rows = groups ?? []
  const known = new Set(rows.map((g) => g.groupId))
  // 「分组跟着版本」: counts for groups the chosen version does not have are the server's QB_PUBLICATION_PICK_GROUP_UNKNOWN.
  const stale = Object.keys(form.groupQuotas).some((key) => groups !== null && !known.has(key))
  const change = (groupId: string, value: string) => {
    const next: Record<string, string> = {}
    for (const g of rows) next[g.groupId] = g.groupId === groupId ? value : (form.groupQuotas[g.groupId] ?? '')
    onGroupQuotas(next)
  }
  const named = rows.filter((g) => g.groupId !== UNGROUPED)
  if (!loading && groups !== null && named.length === 0) {
    return <p className="text-muted-foreground text-sm" data-testid="publication-group-none">{t('publishing.draw.groupNone')}</p>
  }
  return (
    <div className="flex flex-col gap-2" data-testid="publication-group-draw">
      {stale && <p className="text-qb-desk-warn-foreground text-sm" data-testid="publication-group-refill">{t('publishing.draw.refill')}</p>}
      <div className="overflow-hidden rounded-xl border">
      <div className="text-muted-foreground bg-muted/40 grid grid-cols-[1fr_auto_auto] gap-x-6 border-b px-4 py-2.5 text-[13px] font-bold"
        aria-hidden>
        <span>{t('publishing.draw.groupName')}</span><span /><span>{t('publishing.draw.groupQuota')}</span>
      </div>
      <ul className="flex flex-col [&>li:last-child]:border-b-0">
        {(loading ? [null, null, null] : rows).map((g, index) => {
          if (!g) {
            return (
              <li key={`placeholder-${index}`} className="border-border grid h-14 grid-cols-[1fr_auto_auto] items-center gap-x-6 border-b px-4"
                data-testid="publication-group-placeholder">
                <span className="bg-muted h-4 w-32 rounded" /><span className="bg-muted h-4 w-20 rounded" />
                <span className="bg-muted h-8 w-28 rounded" />
              </li>
            )
          }
          const name = g.groupId === UNGROUPED ? t('publishing.draw.ungrouped') : g.name
          const problem = problemOf(`pickByGroup.${g.groupId}`)
          return (
            <li key={g.groupId} className="border-border grid min-h-14 grid-cols-[1fr_auto_auto] items-center gap-x-6 border-b px-4 py-1.5"
              data-testid={`publication-group-quota-${g.groupId}`}>
              <Label htmlFor={`${id}-${g.groupId}`} className="truncate text-[15px] font-bold">{name}</Label>
              <span className="text-muted-foreground text-sm tabular-nums">
                {t('publishing.draw.groupHas', { count: g.questionCount })}
              </span>
              <span className="flex items-center gap-2 text-sm">
                {t('publishing.draw.groupEach')}
                <Input id={`${id}-${g.groupId}`} inputMode="numeric" autoComplete="off" disabled={disabled}
                  className="w-16 text-center tabular-nums" value={form.groupQuotas[g.groupId] ?? ''}
                  aria-invalid={problem ? true : undefined} aria-describedby={problem ? `${id}-${g.groupId}-error` : undefined}
                  data-testid={`publication-group-quota-${g.groupId}-input`}
                  onChange={(event) => change(g.groupId, event.target.value)} />
                {t('publishing.draw.groupUnit')}
              </span>
              {problem && <p id={`${id}-${g.groupId}-error`} className="text-destructive col-span-3 text-sm">{problem}</p>}
            </li>
          )
        })}
      </ul>
      </div>
    </div>
  )
}

function Labelled({ id, label, hint, problem, children }: {
  id: string
  label: ReactNode
  hint?: ReactNode
  problem?: string
  children: (aria: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode
}) {
  const describedBy = [hint ? `${id}-hint` : null, problem ? `${id}-error` : null].filter(Boolean).join(' ') || undefined
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {hint && <p id={`${id}-hint`} className="text-muted-foreground text-sm">{hint}</p>}
      {children({ id, 'aria-invalid': problem ? true : undefined, 'aria-describedby': describedBy })}
      {problem && <p id={`${id}-error`} className="text-destructive text-sm">{problem}</p>}
    </div>
  )
}
