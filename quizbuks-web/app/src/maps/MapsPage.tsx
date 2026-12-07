import { i18n } from '@jabiz/client'
import { Badge, Button, cn, PageState, Sheet, SheetContent, SheetDescription, SheetTitle } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, Crosshair, Network, Share2 } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../frame/EmptyState'
import { TitleLead } from '../frame/PageLead'
import { Bone, Loading, RowPlaceholder } from '../frame/Placeholder'
import { APP } from '../messages'
import { BRAND } from '../qb/brand'
import { pickText, type I18nText } from '../qb/legal'
import { QB } from '../qb/messages'
import { appPublicationPath, sponsorPagePath } from '../qb/page'
import { problemText } from '../qb/problems'
import { useMainlandChina } from '../qb/region'
import { Link, navigate, useLocation } from '../qb/router'
import { readLitCounts, readMap, readMapSummary, readMyMaps, readStartable, readStartableCards, type MapSummary } from '../qb/tree/api'
import { CenterView } from '../qb/tree/CenterView'
import { GlobalMap } from '../qb/tree/GlobalMap'
import type { Direction } from '../qb/tree/globalLayout'
import { MarksHelp } from '../qb/tree/MarksHelp'
import { useSay } from '../qb/tree/say'
import { KnowledgeMap, type Startable } from '../qb/tree/KnowledgeMap'
import { NodeList } from '../qb/tree/NodeList'
import { defaultCenter, skillMap } from '../qb/tree/skill'
import { statesOf } from '../qb/tree/states'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { mapPath } from './paths'
import '../frame/messages'

/*
 * Q122d (boards ⑱ ⑱b ⑱c ⑱c2 ⑱c3, docs/quizbuks/plans/impl/Q122d.md): "技能", the Taker's skill maps. A row of the maps
 * (each with lit / all) and "全部 N" for all of them; who drew the chosen one and how far the Taker is; then the map as
 * a list grouped by state (the default) or as a tree centred on one skill. The map, the view and the centre are
 * remembered on the device; the centre is also the address's `?node=`, so the back gesture returns to the last one.
 * T2 (⑱c ⑱d ⑱d2 ⑱e ⑱f ⑱g): the tree is seen centred on one skill or whole ("看法"), whole across or down; "?" opens
 * the marks. The way of seeing and the direction are remembered too, the whole map is also the address's
 * `?mode=global`; a tap on a skill of the whole map centres on it.
 */

const TREE_KEY = 'qb.maps.tree'
const VIEW_KEY = 'qb.maps.view'
const MODE_KEY = 'qb.maps.mode'
const DIRECTION_KEY = 'qb.maps.direction'
const centerKey = (treeId: string) => `qb.maps.center.${treeId}`

type View = 'tree' | 'list'
type Mode = 'center' | 'global'

function stored(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function store(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // A private window without storage: the page still works, it only forgets.
  }
}

/** The skills page: `/maps` (the map last chosen, else the first) and `/maps/<map>`. */
export function MapsPage({ treeId = null, country }: { treeId?: string | null; country: string | null }) {
  const { t } = useTranslation(APP)
  const maps = useQuery({ queryKey: ['qb', 'maps'], queryFn: readMyMaps })
  // An address naming a map not (yet) among the Taker's, opened from a link: that map, read on its own, before the
  // Taker's; one they may not see says so rather than showing another.
  const listed = !treeId || !maps.data ? null : maps.data.find((map) => map.treeId === treeId) ?? null
  const other = useQuery({ queryKey: ['qb', 'map-summary', treeId], queryFn: () => readMapSummary(treeId!),
    enabled: !!treeId && !!maps.data && !listed })
  const all = maps.data && other.data ? [other.data, ...maps.data] : maps.data
  const chosen = all && (treeId ? all.find((map) => map.treeId === treeId)
    : all.find((map) => map.treeId === stored(TREE_KEY)) ?? all[0])
  const pending = maps.isPending || (!!treeId && !!maps.data && !listed && other.isPending)
  const unknown = !!treeId && !pending && !chosen
  return (
    <section className="flex flex-col" aria-labelledby="page-title" data-testid="maps">
      <TitleLead icon={Network} title={t('maps.title')} />
      {pending ? (
        <Loading>
          <div className="flex gap-2 py-3" data-testid="maps-placeholder">
            <Bone.Bar width={22} title /><Bone.Bar width={22} title /><Bone.Bar width={22} title />
          </div>
          <RowPlaceholder count={4} />
        </Loading>
      ) : maps.isError || other.isError ? (
        <PageState kind="error" description={problemText(maps.error ?? other.error)} data-testid="maps-error"
          action={<Button variant="outline" onClick={() => { void maps.refetch(); void other.refetch() }}>
            {t('maps.retry')}</Button>} />
      ) : unknown ? (
        <PageState kind="notFound" description={t('maps.notFound')} data-testid="maps-not-found" />
      ) : !chosen ? (
        <EmptyState title={t('maps.emptyTitle')} description={t('maps.emptyText')} data-testid="maps-empty"
          action={{ label: t('maps.findQuiz'), to: '/', testId: 'maps-empty-home' }} />
      ) : (
        <>
          <MapTabs maps={all!} chosen={chosen.treeId} />
          <MapOwner map={chosen} />
          <MapView key={chosen.treeId} map={chosen} country={country} />
        </>
      )}
    </section>
  )
}

const choose = (treeId: string) => {
  store(TREE_KEY, treeId)
  navigate(mapPath(treeId))
}

function mapLabel(map: MapSummary): string {
  return `${pickText(map.name, i18n.language).text} ${map.litNodes}/${map.nodes}`
}

/** ⑱: the maps as a row of pills (the chosen one dark), and "全部 N" opening all of them from the bottom. */
function MapTabs({ maps, chosen }: { maps: MapSummary[]; chosen: string }) {
  const { t } = useTranslation(APP)
  const [all, setAll] = useState(false)
  return (
    <div className="-mx-4 flex items-center gap-2 ps-3.5 pt-1 pb-3">
      <div role="tablist" aria-label={t('maps.title')} data-testid="map-tabs"
        className="flex min-w-0 flex-1 gap-2 overflow-x-auto [scrollbar-width:none] [mask-image:linear-gradient(to_right,#000_80%,transparent)]">
        {maps.map((map) => (
          <button key={map.treeId} type="button" role="tab" aria-selected={map.treeId === chosen}
            onClick={() => choose(map.treeId)} data-testid="map-tab" data-tree={map.treeId}
            className={cn('h-[34px] shrink-0 rounded-full border px-3.5 text-sm whitespace-nowrap',
              map.treeId === chosen ? 'bg-foreground text-background border-foreground'
                : 'bg-background text-foreground border-input')}>
            {mapLabel(map)}
          </button>
        ))}
      </div>
      <button type="button" onClick={() => setAll(true)} data-testid="map-all" aria-haspopup="dialog"
        className="border-input bg-background me-3.5 flex h-[34px] shrink-0 items-center gap-0.5 rounded-full border ps-3 pe-2.5 text-sm font-bold">
        {t('maps.all', { count: maps.length })}
        <ChevronDown aria-hidden className="size-4" />
      </button>
      <Sheet open={all} onOpenChange={setAll}>
        <SheetContent side="bottom" className="max-h-[80dvh] gap-0 overflow-y-auto rounded-t-2xl pb-6"
          data-testid="map-all-sheet">
          <SheetTitle className="px-4 pt-4 pb-2 text-lg font-extrabold">{t('maps.allTitle')}</SheetTitle>
          <SheetDescription className="sr-only">{t('maps.allHint')}</SheetDescription>
          <ul className="border-border flex flex-col border-t">
            {maps.map((map) => (
              <li key={map.treeId}>
                <button type="button" onClick={() => { setAll(false); choose(map.treeId) }}
                  aria-current={map.treeId === chosen ? 'true' : undefined} data-testid="map-all-item"
                  data-tree={map.treeId}
                  className="border-border hover:bg-accent/60 flex min-h-14 w-full items-center gap-3 border-b px-4 py-2 text-left">
                  <SponsorPicture avatar={map.sponsorAvatar} name={ownerName(map)} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[15px] font-bold">{pickText(map.name, i18n.language).text}</span>
                    <span className="text-muted-foreground text-[13px]">{ownerName(map)}</span>
                  </span>
                  <span className="text-muted-foreground text-sm">{map.litNodes}/{map.nodes}</span>
                </button>
              </li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>
    </div>
  )
}

function ownerName(map: MapSummary): string {
  if (map.ownerKind === 'PLATFORM') return BRAND.names[(i18n.language.split('-')[0] as 'en' | 'zh' | 'ja')] ?? BRAND.name
  return map.sponsorCompany ?? ''
}

/** ⑱: who drew the map, how far the Taker is ("点亮 18 个，还差 14 个") and the bar; a Sponsor's row leads to their page. */
function MapOwner({ map }: { map: MapSummary }) {
  const { t } = useTranslation(APP)
  const name = ownerName(map)
  const progress = map.litNodes === 0 ? t('maps.notYet', { count: map.nodes })
    : t('maps.lit', { lit: map.litNodes, left: Math.max(0, map.nodes - map.litNodes) })
  const body = (
    <>
      <SponsorPicture avatar={map.sponsorAvatar} name={name} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-bold">{name}</span>
        <span className="text-muted-foreground text-[13px]" data-testid="map-progress">{progress}</span>
      </span>
    </>
  )
  return (
    <section className="flex flex-col gap-1.5 pt-1 pb-2.5" data-testid="map-owner">
      {map.sponsorHandle
        ? <Link to={sponsorPagePath(map.sponsorHandle)} className="flex items-center gap-3"
          data-testid="map-owner-link">{body}</Link>
        : <div className="flex items-center gap-3">{body}</div>}
      <div aria-hidden className="bg-muted h-1.5 overflow-hidden rounded-full" data-testid="map-bar">
        <div className="bg-primary h-1.5" style={{ width: `${map.nodes > 0 ? Math.min(100, (map.litNodes / map.nodes) * 100) : 0}%` }} />
      </div>
    </section>
  )
}

/** The chosen map: the "树 / 列表" switch, then the list or the centre view. */
function MapView({ map, country }: { map: MapSummary; country: string | null }) {
  const { t } = useTranslation(APP)
  const { search } = useLocation()
  const query = new URLSearchParams(search)
  const asked = query.get('node')
  const askedGlobal = query.get('mode') === 'global'
  const [view, setView] = useState<View>(() => (asked || askedGlobal ? 'tree'
    : stored(VIEW_KEY) === 'tree' ? 'tree' : 'list'))
  // The address says the way of seeing when it says one (back returns to it); else the one last chosen.
  const mode: Mode = askedGlobal ? 'global' : asked ? 'center' : stored(MODE_KEY) === 'global' ? 'global' : 'center'
  const [, remembered] = useState(0)
  const [direction, setDirection] = useState<Direction>(() => (stored(DIRECTION_KEY) === 'down' ? 'down' : 'across'))
  const [marks, setMarks] = useState(false)
  // ⑱f: the skill the centre view showed when 全局 was tapped: the whole map pulls out from it.
  const [pullFrom, setPullFrom] = useState<string | null>(null)
  const [at] = useState(() => new Date().toISOString())
  const region = useMainlandChina()
  const graph = useQuery({ queryKey: ['qb', 'map', map.treeId], queryFn: () => readMap(map.treeId) })
  const cards = useQuery({ queryKey: ['qb', 'map-cards', map.treeId, at, country, region.mainlandChina],
    queryFn: () => readStartableCards({ treeId: map.treeId, at, country, mainlandChina: region.mainlandChina }),
    enabled: !region.pending })
  const counts = useQuery({ queryKey: ['qb', 'map-lit-counts', map.treeId], queryFn: () => readLitCounts(map.treeId),
    enabled: view === 'tree' })
  const skills = useMemo(() => graph.data
    ? skillMap(graph.data, statesOf(graph.data, new Set(cards.data?.keys() ?? []))) : null, [graph.data, cards.data])
  const pickView = (next: View) => {
    setView(next)
    store(VIEW_KEY, next)
  }
  const open = (nodeId: string) => {
    store(centerKey(map.treeId), nodeId)
    store(MODE_KEY, 'center')
    pickView('tree')
    navigate(`${mapPath(map.treeId)}?node=${encodeURIComponent(nodeId)}`)
  }
  const pickMode = (next: Mode, center: string | null) => {
    store(MODE_KEY, next)
    remembered((n) => n + 1)
    setPullFrom(next === 'global' ? center : null)
    if (next === 'global') navigate(`${mapPath(map.treeId)}?mode=global`)
    else navigate(center ? `${mapPath(map.treeId)}?node=${encodeURIComponent(center)}` : mapPath(map.treeId))
  }
  const pickDirection = (next: Direction) => {
    setDirection(next)
    store(DIRECTION_KEY, next)
  }
  const switcher = (
    <div role="radiogroup" aria-label={t('maps.view')} data-testid="map-view"
      className="bg-muted grid grid-cols-2 rounded-xl p-[3px]">
      {(['tree', 'list'] as const).map((option) => (
        <button key={option} type="button" role="radio" aria-checked={view === option} onClick={() => pickView(option)}
          data-testid={`map-view-${option}`}
          className={cn('h-[30px] rounded-[9px] text-sm', view === option && 'bg-background font-bold')}>
          {t(`maps.views.${option}`)}
        </button>
      ))}
    </div>
  )
  let body: ReactNode
  if (graph.isPending || cards.isPending) body = <Loading><RowPlaceholder count={4} /></Loading>
  else if (graph.isError || cards.isError) {
    body = <PageState kind="error" description={problemText(graph.error ?? cards.error)} data-testid="maps-error"
      action={<Button variant="outline" onClick={() => { void graph.refetch(); void cards.refetch() }}>
        {t('maps.retry')}</Button>} />
  } else if (!skills) body = <PageState kind="notFound" description={t('maps.notFound')} />
  else if (view === 'list') body = <NodeList map={skills} cards={cards.data} onOpen={open} />
  else {
    const center = defaultCenter(skills, asked, stored(centerKey(map.treeId)))
    const seeing = (
      <>
        <SeeingRow mode={mode} center={center ? skills.nodes.get(center)!.node.name : null}
          onMode={(next) => pickMode(next, center)} onHelp={() => setMarks(true)} />
        <MarksHelp open={marks} onOpenChange={setMarks} />
      </>
    )
    body = mode === 'global'
      ? <>{seeing}<GlobalMap map={skills} direction={direction} onDirection={pickDirection} onPick={open}
        from={pullFrom} /></>
      : center
        ? <>{seeing}<CenterView map={skills} center={center} cards={cards.data} litCounts={counts.data ?? new Map()}
          now={Date.parse(at)} onPick={open} head={null} /></>
        : null
  }
  return (
    <div className="flex flex-col" data-testid="map-view-body" data-view={view}>
      {switcher}
      {body}
    </div>
  )
}

/** ⑱c ⑱d: "看法" — centred on one skill or the whole map — and "?" for the marks (⑱e). */
function SeeingRow({ mode, center, onMode, onHelp }: {
  mode: Mode
  center: I18nText | null
  onMode: (mode: Mode) => void
  onHelp: () => void
}) {
  const { say, text } = useSay()
  const option = (value: Mode) => cn('flex h-[30px] min-w-0 items-center justify-center gap-[5px] rounded-[9px] px-1.5 text-[13.5px]',
    mode === value && 'bg-background font-bold')
  return (
    <div className="flex items-center gap-2 pt-3" data-testid="map-seeing">
      <div role="radiogroup" aria-label={say({ key: 'view.label' })}
        className="bg-muted grid flex-1 grid-cols-2 rounded-xl p-[3px]">
        <button type="button" role="radio" aria-checked={mode === 'center'} onClick={() => onMode('center')}
          className={option('center')} data-testid="map-mode-center">
          <Crosshair aria-hidden className="size-[15px] shrink-0" />
          <span className="truncate" data-testid="center-title">
            {say({ key: 'center.title', params: { name: center ? text(center) : '' } })}</span>
        </button>
        <button type="button" role="radio" aria-checked={mode === 'global'} onClick={() => onMode('global')}
          className={option('global')} data-testid="map-mode-global">
          <Share2 aria-hidden className="size-[15px] shrink-0" />
          {say({ key: 'view.global' })}
        </button>
      </div>
      <button type="button" onClick={onHelp} aria-label={say({ key: 'view.help' })} aria-haspopup="dialog"
        data-testid="map-help"
        className="border-input bg-background flex size-[34px] shrink-0 items-center justify-center rounded-full border text-[15px] font-extrabold">
        ?
      </button>
    </div>
  )
}

// ---- kept for "Me" (⑮, not in this package) and the Sponsor's page ----------------------------------------------

/** The maps' list (Q113d-2: a tab of "My page"). */
export function MapsList() {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const maps = useQuery({ queryKey: ['qb', 'maps'], queryFn: readMyMaps })
  return maps.isPending ? <PageState kind="loading" />
    : maps.isError ? <PageState kind="error" description={tQb('failed')}
      action={<Button variant="outline" onClick={() => void maps.refetch()}>{tQb('retry')}</Button>} />
    : maps.data.length === 0 ? <EmptyState title={t('maps.empty')} data-testid="maps-empty" />
    : (
      <ul className="divide-border border-border -mx-4 flex flex-col divide-y border-y" data-testid="maps-list">
        {maps.data.map((map) => <MapRow key={map.treeId} map={map} />)}
      </ul>
    )
}

function MapRow({ map }: { map: MapSummary }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const name = pickText(map.name, i18n.language)
  return (
    <li>
      <Link to={mapPath(map.treeId)} className="hover:bg-accent/60 flex flex-col gap-1 px-4 py-3 text-[15px] leading-5"
        data-testid="maps-item" data-tree={map.treeId}>
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-bold" lang={name.lang}>{name.text}</span>
          <Badge variant={map.ownerKind === 'PLATFORM' ? 'default' : 'secondary'}>{tQb(`tree.kinds.${map.ownerKind}`)}</Badge>
        </span>
        {map.sponsorCompany && (
          <span className="text-muted-foreground">{t('maps.by', { company: map.sponsorCompany })}</span>
        )}
        <span className="text-muted-foreground text-sm" data-testid="maps-progress">
          {t('maps.progress', { lit: map.litNodes, nodes: map.nodes })}
        </span>
        <span aria-hidden className="bg-muted mt-1 block h-1.5 w-full overflow-hidden rounded-full" data-testid="maps-bar">
          <span className="bg-primary block h-full rounded-full"
            style={{ width: `${map.nodes > 0 ? Math.min(100, (map.litNodes / map.nodes) * 100) : 0}%` }} />
        </span>
      </Link>
    </li>
  )
}

/**
 * A map with the signed-in Taker's states (`qb.app.tree`) and what they can start now (`qb.app.feed` with `tree`);
 * the Sponsor's page's, signed in.
 */
export function PersonalMap({ treeId, country, missing, failed, heading = 'h1' }: {
  treeId: string
  country: string | null
  missing: ReactNode
  failed: ReactNode
  heading?: 'h1' | 'h3'
}) {
  const [at] = useState(() => new Date().toISOString())
  const region = useMainlandChina()
  const graph = useQuery({ queryKey: ['qb', 'map', treeId], queryFn: () => readMap(treeId) })
  const startable = useQuery({ queryKey: ['qb', 'map-startable', treeId, at, country, region.mainlandChina],
    queryFn: () => readStartable({ treeId, at, country, mainlandChina: region.mainlandChina }),
    enabled: !region.pending })
  if (graph.isPending || (startable.isPending && !region.pending) || region.pending) return <PageState kind="loading" />
  if (graph.isError || startable.isError) return <>{failed}</>
  if (!graph.data) return <>{missing}</>
  const can = startable.data ?? new Map<string, Startable[]>()
  const name = pickText(graph.data.name, i18n.language)
  const Heading = heading
  return (
    <div className="flex flex-col gap-3">
      <Heading className={heading === 'h1' ? 'text-xl font-semibold' : 'font-medium'} lang={name.lang}
        data-testid="map-title">{name.text}</Heading>
      <KnowledgeMap graph={graph.data} states={statesOf(graph.data, new Set(can.keys()))} startable={can}
        publicationLink={(publication) => (
          <Link to={appPublicationPath(publication.publicationId)} className="text-primary underline"
            data-testid="map-publication">{publication.name}</Link>
        )} />
    </div>
  )
}
