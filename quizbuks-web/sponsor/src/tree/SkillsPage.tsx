import { ApiError, i18n } from '@jabiz/client'
import { Button, cn, Input, notify, SegmentedControl, Skeleton, Textarea } from '@jabiz/ui'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { QB } from '../qb/messages'
import { TREE } from '../qb/ids'
import { problemText } from '../qb/problems'
import { navigate, useLocation } from '../qb/router'
import {
  createSponsorMap, readConditionAchievements, readSponsorMaps, saveMapDraft, submitMap, withdrawMap, type MapKind,
  type SponsorMap, type TreeProblem, type VersionStatus,
} from '../qb/tree/api'
import { AreaPageHeader } from '../shell/AreaPageHeader'
import { MAP_PATH, NEW_PARAM } from '../shell/paths'
import {
  afterSave, referrers, UNSET_CONDITION, saveInputOf, withNewNode, withoutNode, type Draft, type DraftNode,
} from './draft'
import { MAP_KINDS, NewMapCard } from './NewMapCard'
import { NodePanel, shown, withText } from './NodePanel'
import { levelLabel, SkillCanvas } from './SkillCanvas'
import {
  ACHIEVEMENTS_QUERY, changedNodes, draftOf, MAX_MAPS_QUERY, readAchievements, readMaxMaps, readSkillVersion,
  SKILLS_QUERY, type SkillNode,
} from './skills'
import { howOf } from '../achievements/how'
import { useMapVersions } from '../achievements/mapVersions'
import './messages'
import './skillMessages'
import { WithTip } from '../infotip/InfoTip'

export const MAPS_QUERY = ['qb', 'sponsor-maps'] as const
/** How long the page waits after the last change before saving the draft (the requester, 2026-12-05). */
const SAVE_AFTER_MS = 1000

const changed = (error: unknown) => error instanceof ApiError
  && error.violations.some((violation) => violation.ruleCode === TREE.changedCode)

/** The counts of the two tabs (board S13: 「技能图 2 / 10」「成就 10」): both pages of the area read them. */
export function useSkillTabCounts(maps: readonly SponsorMap[] | undefined): Record<string, string | undefined> {
  const { t } = useTranslation(SPONSOR)
  const max = useQuery({ queryKey: MAX_MAPS_QUERY, queryFn: readMaxMaps, staleTime: 300_000 })
  const achievements = useQuery({ queryKey: ACHIEVEMENTS_QUERY, queryFn: readAchievements })
  const active = maps?.filter((map) => map.status !== 'RETIRED').length
  return {
    maps: active === undefined || max.data == null ? undefined : t('skills.mapsCount', { count: active, max: max.data }),
    achievements: achievements.data === undefined ? undefined
      : String(achievements.data.filter((a) => a.status === 'ACTIVE').length),
  }
}

/**
 * The skill maps (Q119j, board S13 of the Sponsor canvas, docs/quizbuks/plans/impl/Q119j.md): the area's head with
 * the two tabs, a pill per map (「茶山 · 知识树 · 32 个点」, S13c, the chosen one dark, 「＋ 再建一张图」 until the limit, which
 * opens S13c's card: the kind and the name; a 层级树 is made with its 「第 1 层」), the open
 * version's state with 「提交审核」 (「撤回」 while in review), the map drawn and the panel of the chosen node. Every
 * change is saved as the draft a second after the last one (`QB_TREE_DRAFT_SAVE`, with the revision read). Choosing
 * the chosen map's pill again puts the map's own name and description in the panel.
 */
/** The problems of a map's last save this visit, for the editor opening it (S13c: the first level's, made on creating). */
const savedProblemsKey = (treeId: string) => [...SKILLS_QUERY, 'saved-problems', treeId]

export function SkillsPage() {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const { search } = useLocation()
  const params = new URLSearchParams(search)
  const queryClient = useQueryClient()
  const maps = useQuery({ queryKey: MAPS_QUERY, queryFn: readSponsorMaps })
  const counts = useSkillTabCounts(maps.data)
  const max = useQuery({ queryKey: MAX_MAPS_QUERY, queryFn: readMaxMaps, staleTime: 300_000 }).data
  const [mapPanel, setMapPanel] = useState(false)
  const own = (maps.data ?? []).filter((map) => map.status !== 'RETIRED')
  const chosen = own.find((map) => map.treeId === params.get('map')) ?? own[0]
  // S-5 (board S6a 「＋ 新建 › 技能」): arriving with ?new=1 opens S13c's card, as 「＋ 再建一张图」 does.
  const [open, setAdding] = useState(() => params.get(NEW_PARAM) === '1')
  const create = useMutation({
    mutationFn: async ({ kind, name }: { kind: MapKind; name: string }) => {
      const language = i18n.language.slice(0, 2)
      const out = await createSponsorMap({ [language]: name }, kind)
      // S13c: a 层级树 starts with 「第 1 层」 (its number is its place; its name and condition the Sponsor's to write),
      // saved as the editor saves every draft.
      if (kind === 'TIERS') {
        const saved = await saveMapDraft({ treeId: out.treeId, baseRevision: out.revision, name: { [language]: name },
          description: null, kind, nodes: [{ nodeId: null, key: 'level-1', name: {}, description: null,
            condition: UNSET_CONDITION, certificateNames: null, achievementId: null }] })
        // Its problems (no name, no condition yet) are the editor's from the start, as after any save there.
        queryClient.setQueryData(savedProblemsKey(out.treeId), saved.problems ?? [])
      }
      return out
    },
    onSuccess: async (out) => {
      setAdding(false)
      await queryClient.invalidateQueries({ queryKey: MAPS_QUERY })
      navigate(`${MAP_PATH}?map=${encodeURIComponent(out.treeId)}`)
    },
    // A 层级树 made but whose first level was not saved is still made: the list shows it.
    onError: () => void queryClient.invalidateQueries({ queryKey: MAPS_QUERY }),
  })
  const choose = (map: SponsorMap) => {
    if (chosen?.treeId === map.treeId) {
      setMapPanel((open) => !open)
      return
    }
    setMapPanel(false)
    navigate(`${MAP_PATH}?map=${encodeURIComponent(map.treeId)}`)
  }
  const atLimit = max != null && own.length >= max
  // S13c 「例：茶山（32 个点）」: the first of the Sponsor's knowledge trees, by the count its pill shows.
  const knowledgeIndex = own.findIndex((map) => map.kind === 'KNOWLEDGE')
  // The address drops ?new=1 once the maps are read, so a reload opens no card. At the limit no card opens.
  const asked = params.get(NEW_PARAM) === '1'
  const made = useRef(false)
  useEffect(() => {
    if (!asked || !maps.isSuccess || max === undefined || made.current) return
    made.current = true
    navigate(MAP_PATH, { replace: true })
  }, [asked, maps.isSuccess, max])
  const adding = open && !atLimit
  // S-4 (S13 「茶山 · 32 个点」): a tab counts the points of the version its editor opens (the draft being changed, else
  // the one in effect), the same read as the editor's; the list's count until it is read.
  const startNodes = useQueries({ queries: own.map((map) => {
    const version = startingVersion(map)
    return { queryKey: [...SKILLS_QUERY, 'version', version], queryFn: () => readSkillVersion(version!),
      enabled: !!version }
  }) })

  const knowledgeExample = knowledgeIndex < 0 ? null : {
    name: shown(own[knowledgeIndex].name, t('tree.edit.unnamed')),
    count: startNodes[knowledgeIndex]?.data?.length ?? own[knowledgeIndex].nodes,
  }

  const tabs = (
    <>
      {own.map((map, i) => {
        const on = map.treeId === chosen?.treeId
        const points = startNodes[i]?.data?.length ?? map.nodes
        return (
          // The chosen pill is not an outline one: its dark-mode background would cover the ink colour.
          <Button key={map.treeId} type="button" variant={on ? 'default' : 'outline'} aria-pressed={on}
            data-testid="skill-map-tab"
            data-tree={map.treeId} onClick={() => choose(map)}
            className={cn('h-9.5 rounded-full px-3.5 text-sm font-bold',
              on && 'bg-foreground text-background hover:bg-foreground/90 border-foreground border')}>
            {t('skills.mapTab', { name: shown(map.name, t('tree.edit.unnamed')), kind: t(`skills.kinds.${map.kind}`),
              count: points })}
          </Button>
        )
      })}
      {!atLimit && (
        <Button type="button" variant="ghost" disabled={create.isPending} data-testid="skill-map-create"
          aria-expanded={adding}
          className={cn('h-9.5 rounded-full border px-3.5 text-sm',
            adding ? 'border-primary bg-primary/10 text-primary hover:bg-primary/15 font-bold'
              : 'border-qb-outline border-dashed font-normal')}
          onClick={() => setAdding((open) => !open)}>
          {own.length === 0 ? t('skills.firstMap') : t('skills.newMap')}
        </Button>
      )}
    </>
  )

  return (
    <div className="flex flex-col gap-4 pb-24 md:pb-0" data-testid="skills-page">
      <AreaPageHeader title={t('skills.title')} description={t('skills.intro')} tabCounts={counts} />
      {maps.isPending ? <SkillsLoading />
        : maps.isError ? (
          <div className="flex flex-col items-start gap-2" role="alert">
            <p className="text-destructive text-sm">{tQb('failed')}</p>
            <Button variant="outline" className="rounded-full" onClick={() => void maps.refetch()}>{tQb('retry')}</Button>
          </div>
        )
        : adding ? (
          <>
            <div className="flex flex-wrap items-center gap-2">{tabs}</div>
            <NewMapCard example={knowledgeExample} busy={create.isPending}
              problem={create.isError ? problemText(create.error) : null}
              onCancel={() => {
                setAdding(false)
                create.reset()
              }}
              onCreate={(kind, name) => create.mutate({ kind, name })} />
          </>
        )
        : !chosen ? (
          <>
            <div className="flex flex-wrap items-center gap-2">{tabs}</div>
            <p className="bg-card border-border text-muted-foreground rounded-[18px] border p-10 text-center text-sm"
              data-testid="skills-empty">{t('skills.empty')}</p>
          </>
        )
        : <MapEditor key={chosen.treeId} map={chosen} tabs={tabs} mapPanel={mapPanel}
          selectedNode={params.get('node')} onSelectNode={(key) => {
            setMapPanel(false)
            const next = new URLSearchParams(search)
            next.set('map', chosen.treeId)
            next.set('node', key)
            navigate(`${MAP_PATH}?${next.toString()}`, { replace: true })
          }} />}
    </div>
  )
}

/** Loading: the row of pills and the two cards as grey shapes, no counts. */
function SkillsLoading() {
  return (
    <div className="flex flex-col gap-4" data-testid="skills-loading" aria-busy>
      <div className="flex gap-2"><Skeleton className="h-9.5 w-32 rounded-full" /><Skeleton className="h-9.5 w-32 rounded-full" /></div>
      <div className="flex flex-wrap gap-5">
        <Skeleton className="h-96 min-w-0 flex-[999_1_640px] rounded-[18px]" />
        <Skeleton className="h-96 flex-[1_1_380px] rounded-[18px]" />
      </div>
    </div>
  )
}

/** The version the editor starts from: the open one (a draft, in review, or sent back), else the one in effect. */
const startingVersion = (map: SponsorMap) => map.openVersionId ?? map.currentVersionId

function MapEditor({ map, tabs, mapPanel, selectedNode, onSelectNode }: {
  map: SponsorMap
  tabs: ReactNode
  mapPanel: boolean
  selectedNode: string | null
  onSelectNode: (key: string) => void
}) {
  const start = startingVersion(map)
  const effect = useQuery({ queryKey: [...SKILLS_QUERY, 'version', map.currentVersionId],
    queryFn: () => readSkillVersion(map.currentVersionId!), enabled: !!map.currentVersionId })
  const open = useQuery({ queryKey: [...SKILLS_QUERY, 'version', start],
    queryFn: () => readSkillVersion(start!), enabled: !!start && start !== map.currentVersionId })
  const startNodes = !start ? [] : start === map.currentVersionId ? effect.data : open.data
  const failed = effect.isError || open.isError
  if (failed) return <p className="text-destructive text-sm" role="alert">{problemText(effect.error ?? open.error)}</p>
  if (startNodes === undefined || (map.currentVersionId && effect.data === undefined)) return <SkillsLoading />
  return <MapForm map={map} tabs={tabs} mapPanel={mapPanel} effect={effect.data ?? []}
    initial={draftOf(map.treeId, map.revision, map.name, map.description, startNodes, map.kind)}
    selectedNode={selectedNode} onSelectNode={onSelectNode} />
}

function MapForm({ map, tabs, mapPanel, effect, initial, selectedNode, onSelectNode }: {
  map: SponsorMap
  tabs: ReactNode
  mapPanel: boolean
  effect: readonly SkillNode[]
  initial: Draft
  selectedNode: string | null
  onSelectNode: (key: string) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const unnamed = t('tree.edit.unnamed')
  const [draft, setDraft] = useState(initial)
  const [dirty, setDirty] = useState(false)
  const [problems, setProblems] = useState<TreeProblem[]>(
    () => queryClient.getQueryData<TreeProblem[]>(savedProblemsKey(map.treeId)) ?? [])
  const [status, setStatus] = useState<VersionStatus | null>(map.openStatus)
  const [openNo, setOpenNo] = useState<number | null>(map.openVersionNo)
  const [stale, setStale] = useState(false)
  const draftRef = useRef(draft)
  useEffect(() => {
    draftRef.current = draft
  }, [draft])

  const achievements = useQuery({ queryKey: ACHIEVEMENTS_QUERY, queryFn: readAchievements })
  // Every map's versions, for where an achievement in a condition is earned (the catalog's 「怎么得到」).
  const versions = useMapVersions(useQuery({ queryKey: MAPS_QUERY, queryFn: readSponsorMaps }).data)
  const grantText = (achievementId: string): string | null => {
    const how = versions ? howOf({ achievementId, recordRule: null }, versions) : null
    if (!how || (how.kind !== 'node' && how.kind !== 'wholeMap')) return null
    const draft = how.fromDraft == null ? '' : t('skills.panel.grantedFromDraft', { n: how.fromDraft })
    const tree = shown(how.map, unnamed)
    if (how.kind === 'wholeMap') return t('skills.panel.grantedWholeMap', { tree, count: how.count }) + draft
    const node = shown(how.node, unnamed)
    return (how.all == null ? t('skills.panel.grantedAt', { tree, node })
      : t('skills.panel.grantedAll', { tree, node, count: how.all })) + draft
  }
  const conditionAchievements = useQuery({ queryKey: [...SKILLS_QUERY, 'condition-achievements', map.treeId],
    queryFn: () => readConditionAchievements(map.treeId), staleTime: 60_000 })
  const refresh = () => queryClient.invalidateQueries({ queryKey: MAPS_QUERY })
  const onError = (error: unknown) => {
    if (changed(error)) setStale(true)
  }

  const save = useMutation({
    mutationFn: (sent: Draft) => saveMapDraft(saveInputOf(sent) as unknown as Record<string, unknown>),
    onSuccess: (out, sent) => {
      // Changes made while it was saving stay; the new nodes take their ids, the revision the saved one.
      setDraft((now) => afterSave(now, out.nodeIds ?? {}, out.revision))
      setDirty(draftRef.current !== sent)
      setProblems(out.problems ?? [])
      queryClient.setQueryData(savedProblemsKey(map.treeId), out.problems ?? [])
      setStatus(out.status)
      setOpenNo(out.versionNo)
      if (out.nodeIds && selectedNode && out.nodeIds[selectedNode]) onSelectNode(out.nodeIds[selectedNode])
      // The pill counts the saved version's points (S-4): read it again, so 「… · N 个点」 follows the save.
      void queryClient.invalidateQueries({ queryKey: [...SKILLS_QUERY, 'version', out.versionId] })
      void refresh()
    },
    onError,
  })
  // A second after the last change, the draft is saved; one save at a time, and changes made meanwhile are next.
  useEffect(() => {
    if (!dirty || stale || save.isPending) return
    const timer = window.setTimeout(() => save.mutate(draftRef.current), SAVE_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [draft, dirty, stale, save.isPending]) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = useMutation({
    mutationFn: () => submitMap(draft.treeId, draft.revision),
    onSuccess: (out) => {
      setDraft((d) => ({ ...d, revision: out.revision }))
      setStatus(out.status)
      notify.success(out.status === 'ACTIVE' ? t('skills.active') : t('skills.submitted'))
      void refresh()
    },
    onError,
  })
  const withdraw = useMutation({
    mutationFn: () => withdrawMap(draft.treeId, draft.revision),
    onSuccess: (out) => {
      setDraft((d) => ({ ...d, revision: out.revision }))
      setStatus(out.status)
      notify.success(t('skills.withdrawn'))
      void refresh()
    },
    onError,
  })
  const locked = stale || submit.isPending || withdraw.isPending
  const edit = (next: Draft) => {
    setDraft(next)
    setDirty(true)
  }

  const tiers = draft.kind === 'TIERS'
  // S13c: on a 层级树 a level is named 「第 N 层 · 名称」, its number its place.
  const nameOf = (key: string) => {
    const index = draft.nodes.findIndex((n) => n.key === key || n.nodeId === key)
    return tiers && index >= 0 ? levelLabel(t, draft.nodes[index], index) : shown(draft.nodes[index]?.name, unnamed)
  }
  const achievementName = (id: string) => shown((conditionAchievements.data ?? []).find((a) => a.achievementId === id)
    ?.name ?? (achievements.data ?? []).find((a) => a.achievementId === id)?.name, unnamed)
  const problemLine = (problem: TreeProblem) => t(`tree.problems.${problem.code}`, {
    ...problem.params,
    node: typeof problem.params.node === 'string' ? nameOf(problem.params.node) : problem.params.node,
    achievement: typeof problem.params.achievement === 'string'
      ? achievementName(problem.params.achievement) : problem.params.achievement,
    nodes: Array.isArray(problem.params.nodes) ? problem.params.nodes.map((n) => nameOf(String(n))).join(' → ') : '',
    defaultValue: problem.code,
  })

  const selected = draft.nodes.find((n) => n.key === selectedNode || n.nodeId === selectedNode) ?? draft.nodes[0]
  const addNode = () => {
    // S13c: on a 层级树 「＋ 加一层」 adds the next level on top, its name and condition not set yet.
    const next = tiers ? withNewNode(draft, {}, UNSET_CONDITION)
      : withNewNode(draft, { [i18n.language.slice(0, 2)]: t('skills.newNodeName') })
    edit(next)
    onSelectNode(next.nodes[next.nodes.length - 1].key)
  }
  const removeNode = (node: DraftNode) => {
    const named = referrers(draft, node.key)
    const message = named.length > 0
      ? t('skills.panel.removeConfirmNamed', { name: nameOf(node.key), names: named.map((n) => nameOf(n.key))
        .join(t('skills.listSeparator')) })
      : t('skills.panel.removeConfirm', { name: nameOf(node.key) })
    if (!window.confirm(message)) return
    const next = withoutNode(draft, node.key)
    if (next) edit(next)
  }

  // The state line: 「第 2 版在用 · 第 3 版草稿改了「高级茶客」」.
  const draftNo = openNo ?? (map.currentVersionNo ?? 0) + 1
  // A removed node keeps the name it had.
  const names = changedNodes(draft, effect).map((n) => draft.nodes.some((d) => d.key === n.key) ? nameOf(n.key)
    : shown(n.name, unnamed))
  const quoted = names.slice(0, 3).map((name) => t('skills.status.quoted', { name }))
    .join(t('skills.listSeparator')) + (names.length > 3 ? t('skills.status.more', { count: names.length - 3 }) : '')
  const parts = [
    map.currentVersionNo != null ? t('skills.status.inEffect', { n: map.currentVersionNo }) : t('skills.status.none'),
    status === 'REVIEW' ? t('skills.status.review', { n: draftNo })
      : status === 'REJECTED' && map.rejectReason ? t('skills.status.rejected', { n: draftNo, reason: map.rejectReason })
      : status === 'DRAFT' || status === 'REJECTED' || dirty
        ? (names.length > 0 ? t('skills.status.draftChanged', { n: draftNo, names: quoted })
          : t('skills.status.draft', { n: draftNo }))
        : null,
  ].filter(Boolean)
  const canSubmit = (status === 'DRAFT' || status === 'REJECTED') && !dirty && !save.isPending && problems.length === 0
  const error = [save.error, submit.error, withdraw.error].find((e) => e && !changed(e))
  const byNode = (node: DraftNode) => problems.filter((p) => p.nodeId !== null && p.nodeId === node.nodeId)
  const ofGraph = problems.filter((p) => !p.nodeId || !draft.nodes.some((n) => n.nodeId === p.nodeId))

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {tabs}
        <span className="flex-1" />
        <span className="text-muted-foreground text-sm" data-testid="skill-status">
          {parts.join(' · ')}{save.isPending && <> · {t('skills.status.saving')}</>}
        </span>
        {status === 'REVIEW' ? (
          <Button type="button" variant="outline" className="h-10 rounded-full px-4.5 font-bold" disabled={locked}
            data-testid="skill-withdraw" onClick={() => withdraw.mutate()}>{t('skills.withdraw')}</Button>
        ) : (
          <Button type="button" disabled={locked || !canSubmit} data-testid="skill-submit"
            className="h-10 rounded-full px-4.5 font-bold"
            onClick={() => submit.mutate()}>{t('skills.submit')}</Button>
        )}
      </div>
      {stale && (
        <div className="border-destructive text-destructive flex flex-wrap items-center gap-2 rounded-xl border p-3 text-sm"
          role="alert" data-testid="skill-stale">
          {t('skills.stale')}
          <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => {
            void queryClient.invalidateQueries({ queryKey: SKILLS_QUERY })
            void refresh()
          }}>{t('skills.reload')}</Button>
        </div>
      )}
      {(error || ofGraph.length > 0) && (
        <div role="alert">
          <ul className="text-destructive list-disc ps-4 text-sm" data-testid="skill-problems">
            {error ? <li>{problemText(error)}</li> : null}
            {ofGraph.map((p, i) => <li key={i}>{problemLine(p)}</li>)}
          </ul>
        </div>
      )}
      <KindHead kind={draft.kind ?? 'KNOWLEDGE'} disabled={locked || status === 'REVIEW'}
        onChange={(kind) => edit(kind === 'TIERS' ? { ...draft, kind } : {
          // A knowledge tree's node is not named by its place: a layer still without a name keeps the one it showed.
          ...draft, kind, nodes: draft.nodes.map((node, index) => Object.values(node.name).some((v) => v?.trim())
            ? node : { ...node, name: { [i18n.language.slice(0, 2)]: t('skills.layer', { n: index + 1 }) } }) })} />
      <div className="flex flex-wrap items-start gap-5">
        <div className="min-w-0 flex-[999_1_640px]">
          <SkillCanvas nodes={draft.nodes} effect={effect} selected={mapPanel ? null : selected?.key ?? null}
            onSelect={onSelectNode} achievementName={achievementName}
            label={t('skills.graphOf', { name: shown(draft.name, unnamed) })} ladder={tiers}
            action={tiers ? (
              <Button type="button" variant="ghost" disabled={locked} data-testid="skill-add-node-card"
                className="border-qb-outline h-9 w-full rounded-[10px] border border-dashed font-normal"
                onClick={addNode}>{t('skills.addLayer')}</Button>
            ) : (
              <Button type="button" variant="outline" disabled={locked} data-testid="skill-add-node-card"
                className="h-9 rounded-full" onClick={addNode}>{t('skills.addNode')}</Button>
            )} />
        </div>
        <div className="flex-[1_1_380px]">
          {mapPanel || !selected ? (
            <MapPanel draft={draft} locked={locked} onChange={edit} />
          ) : (
            <NodePanel key={selected.key} draft={draft} node={selected} onChange={edit} effect={effect}
              catalog={achievements.data} conditionAchievements={conditionAchievements.data ?? []}
              problems={byNode(selected)} problemLine={problemLine} locked={locked} draftNo={draftNo}
              onRemove={removeNode} grantText={grantText}
              level={tiers ? t('skills.layer', { n: draft.nodes.indexOf(selected) + 1 }) : undefined}
              nodeLabel={tiers ? nameOf : undefined} />
          )}
        </div>
      </div>
    </>
  )
}

/** The map's own name and description (not drawn: the existing editor had them), shown on choosing its pill again. */
function MapPanel({ draft, locked, onChange }: { draft: Draft; locked: boolean; onChange: (next: Draft) => void }) {
  const { t } = useTranslation(SPONSOR)
  const language = i18n.language.slice(0, 2)
  return (
    <aside aria-label={t('skills.panel.mapLabel')} data-testid="skill-map-panel"
      className="bg-card border-primary flex flex-col gap-3.5 rounded-[18px] border-2 p-5">
      <Input aria-label={t('skills.panel.mapName')} value={draft.name[language] ?? ''} disabled={locked}
        data-testid="skill-map-name" className="h-11 rounded-[10px] text-xl font-extrabold"
        onChange={(event) => onChange({ ...draft, name: withText(draft.name, event.target.value) ?? {} })} />
      <Textarea aria-label={t('skills.panel.mapDescription')} placeholder={t('skills.panel.mapDescription')}
        value={draft.description?.[language] ?? ''} disabled={locked} rows={3} className="rounded-[10px]"
        onChange={(event) => onChange({ ...draft, description: withText(draft.description, event.target.value) })} />
      <span className="text-muted-foreground text-xs leading-relaxed">{t('skills.panel.mapHint')}</span>
    </aside>
  )
}

/**
 * S13c 「这张图是 知识树 | 层级树」 on the draft's head: the kind is saved with the draft and reviewed with it (the
 * version in use keeps its kind until then); in review it cannot change.
 */
function KindHead({ kind, disabled, onChange }: { kind: MapKind; disabled: boolean; onChange: (kind: MapKind) => void }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <div className="flex flex-col gap-1.5" data-testid="skill-kind-head">
      <div className="flex flex-wrap items-center gap-2">
        <WithTip label={t('skills.kindHead.label')} tip={t('skills.kindHead.hint')} testId="skill-kind-tip">
          <span className="text-sm font-bold" id="skill-kind-label">{t('skills.kindHead.label')}</span>
        </WithTip>
        <SegmentedControl<MapKind> aria-labelledby="skill-kind-label" value={kind} data-testid="skill-kind"
          className="[--segmented-item-radius:9999px] [--segmented-radius:9999px]"
          options={MAP_KINDS.map((value) => ({ value, label: t(`skills.kinds.${value}`), disabled }))}
          onChange={onChange} />
      </div>
    </div>
  )
}
