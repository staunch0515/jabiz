import { cn } from '@jabiz/ui'
import { ArrowDown, ArrowRight, Maximize, Minus, Plus } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent,
  type WheelEvent } from 'react'
import { globalLayout, lockPoint, linePath, type Direction, type GlobalLayout, type GlobalPoint } from './globalLayout'
import { NodeGlyph } from './NodeGlyph'
import { between, clampPan, fit, pinch, prefersLessMotion, pushIn, pushInMs, zoomAt, type Point, type Size,
  type View } from './panZoom'
import { shortName } from './CenterGraph'
import { useSay } from './say'
import type { SkillMap } from './skill'
import { StateLegend } from './StateLegend'

/*
 * Q122d-2 / T2 (boards ⑱d ⑱d2 ⑱g): the whole map. "横向 / 纵向", "茶山 · 点亮 18 / 32", then every skill (and every
 * medal its conditions name) on a dotted ground that can be dragged, pinched, zoomed with the wheel or, with the
 * keyboard, moved with the arrows and zoomed with + and −; in its corners the zoom buttons (+, the scale, −, fit) and
 * a small map of the whole with the part in sight. A tap on a skill pushes in toward it for 0.3 s while the skills
 * unrelated to it fade, then the centre view takes over (⑱g). Every change of view moves (⑱f, #924): coming from the
 * centre view the camera pulls out from that skill while the others appear, and a new direction glides each skill
 * to its new place; with less motion each changes at once. A medal leads to the skill naming it.
 */

/** ⑱f: how long the pull-out and the change of direction take. */
const MORPH = 300
/** The small map's width; its height follows the map's shape, within bounds. */
const MINI_W = 72
const MINI_MAX_H = 150


/**
 * P6 (⑱d ⑱d2): the map's height, from the top of the page: down to the bottom menu where there is one (a phone), so that
 * the zoom buttons and the small map in its lower corners show above it; at most the board's 560 px.
 */
function fitted(box: HTMLElement | null): number {
  if (!box || typeof window === 'undefined') return HEIGHT
  const top = box.getBoundingClientRect().top + window.scrollY
  const bar = document.querySelector<HTMLElement>('[data-slot="bottom-bar"]')
  const barTop = bar && bar.getBoundingClientRect().height > 0 ? bar.getBoundingClientRect().top : window.innerHeight
  const room = Math.floor(barTop - top)
  return room > 0 ? Math.max(MIN_HEIGHT, Math.min(HEIGHT, room)) : HEIGHT
}

/** ⑱d's map is 560 px high; on a phone it ends above the bottom menu (P6), not shorter than {@link MIN_HEIGHT}. */
const HEIGHT = 560
const MIN_HEIGHT = 320
const MOVE = 6
const STEP = 40

export function GlobalMap({ map, direction, onDirection, onPick, from }: {
  map: SkillMap
  direction: Direction
  onDirection: (direction: Direction) => void
  onPick: (nodeId: string) => void
  /** ⑱f: the skill the centre view showed, when the whole map was asked for from it: the camera pulls out from it. */
  from?: string | null
}) {
  const { say, text, t } = useSay()
  const layout = useMemo(() => globalLayout(map, direction), [map, direction])
  const box = useRef<HTMLDivElement>(null)
  const [viewport, setViewport] = useState<Size>({ w: 390, h: HEIGHT })
  const [height, setHeight] = useState(HEIGHT)
  const [view, setView] = useState<View | null>(null)
  const [leaving, setLeaving] = useState<{ id: string; keep: ReadonlySet<string> } | null>(null)
  const pointers = useRef(new Map<number, Point>())
  const gesture = useRef<{ view: View; points: Point[]; moved: boolean } | null>(null)
  const dragged = useRef(false)
  const content = { w: layout.width, h: layout.height }
  // ⑱f: while the direction changes, the share of the way from the last layout (null: not moving).
  const [morph, setMorph] = useState<{ before: GlobalLayout; share: number } | null>(null)
  // ⑱f: while the camera pulls out from the centre view's skill, the others appear (0 → 1).
  const [appear, setAppear] = useState(1)
  const shown = useRef<GlobalLayout | null>(null)
  const first = useRef(true)
  // Stops a pull-out or a change of direction where it is: the reader's own move (drag, zoom, the buttons) wins.
  const stopMotion = useRef<(() => void) | null>(null)

  useLayoutEffect(() => {
    const width = box.current?.clientWidth || 390
    const size = { w: width, h: fitted(box.current) }
    setHeight(size.h)
    setViewport(size)
    const target = fit({ w: layout.width, h: layout.height }, size)
    const before = shown.current
    const opening = first.current
    first.current = false
    shown.current = layout
    const reduced = prefersLessMotion()
    const start = opening && from ? layout.points.find((point) => point.id === from) : undefined
    if (reduced || (!start && (!before || opening))) {
      setView(target)
      return
    }
    // From the centre view: start pushed in on its skill (as ⑱g ends) and pull out to the whole map.
    // A new direction: glide from the last layout to this one, the view with it.
    const fromView = start ? pushIn(target, start, size) : view ?? target
    const started = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const share = Math.min(1, (now - started) / MORPH)
      setView(between(fromView, target, share))
      if (start) setAppear(share)
      else setMorph(share < 1 ? { before: before!, share } : null)
      if (share < 1) frame = requestAnimationFrame(tick)
    }
    setView(fromView)
    if (start) setAppear(0)
    else setMorph({ before: before!, share: 0 })
    frame = requestAnimationFrame(tick)
    // Ends on time even where frames are not drawn (a hidden tab).
    const done = window.setTimeout(() => {
      stopMotion.current = null
      setView(target)
      setAppear(1)
      setMorph(null)
    }, MORPH + 50)
    const stop = () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(done)
      stopMotion.current = null
    }
    stopMotion.current = () => {
      stop()
      setAppear(1)
      setMorph(null)
    }
    return stop
    // The layout changes the view; `from` only matters when the view opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout])

  /** Where a point is drawn: on its way from the last layout while the direction changes. */
  const placed = (point: GlobalPoint) => {
    if (!morph) return point
    const old = morph.before.points.find((candidate) => candidate.id === point.id)
    if (!old) return point
    const t = morph.share < 0.5 ? 2 * morph.share ** 2 : 1 - (-2 * morph.share + 2) ** 2 / 2
    return { ...point, x: old.x + (point.x - old.x) * t, y: old.y + (point.y - old.y) * t }
  }
  const zoomBy = (factor: number) => view && set(zoomAt(view, view.k * factor, viewport.w / 2, viewport.h / 2))
  const refit = () => {
    stopMotion.current?.()
    setView(fit(content, viewport))
  }

  // The push-in of ⑱g, then the centre view.
  useEffect(() => {
    if (!leaving || !view) return
    const ms = pushInMs(prefersLessMotion())
    const point = layout.points.find((candidate) => candidate.id === leaving.id)
    if (ms === 0 || !point) {
      onPick(leaving.id)
      return
    }
    const from = view
    const to = pushIn(from, point, viewport)
    const started = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const share = (now - started) / ms
      setView(between(from, to, share))
      if (share < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    // The change of view ends on time even where frames are not drawn (a hidden tab).
    const done = window.setTimeout(() => onPick(leaving.id), ms)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(done)
    }
    // The animation runs once per tap; the view it moves is its own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving])

  const set = (next: View) => {
    stopMotion.current?.()
    setView(clampPan(next, content, viewport))
  }
  const local = (event: { clientX: number; clientY: number }): Point => {
    const rect = box.current!.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }
  const restart = () => {
    gesture.current = view ? { view, points: [...pointers.current.values()], moved: gesture.current?.moved ?? false }
      : null
  }
  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (leaving) return
    pointers.current.set(event.pointerId, local(event))
    if (pointers.current.size === 1) dragged.current = false
    restart()
  }
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId) || !gesture.current) return
    pointers.current.set(event.pointerId, local(event))
    const now = [...pointers.current.values()]
    const start = gesture.current
    if (now.length === 1 && start.points.length === 1) {
      const dx = now[0].x - start.points[0].x
      const dy = now[0].y - start.points[0].y
      if (!start.moved && Math.hypot(dx, dy) < MOVE) return
      if (!start.moved) {
        start.moved = true
        // Only once it is a drag: a tap still reaches the skill under it.
        event.currentTarget.setPointerCapture?.(event.pointerId)
      }
      dragged.current = true
      set({ ...start.view, x: start.view.x + dx, y: start.view.y + dy })
    } else if (now.length >= 2 && start.points.length >= 2) {
      start.moved = true
      dragged.current = true
      set(pinch(start.view, start.points[0], start.points[1], now[0], now[1]))
    }
  }
  const up = (event: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId)
    restart()
    if (pointers.current.size === 0) gesture.current = null
  }
  const wheel = (event: WheelEvent<HTMLDivElement>) => {
    if (!view || leaving) return
    const at = local(event)
    set(zoomAt(view, view.k * Math.exp(-event.deltaY / 400), at.x, at.y))
  }
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!view || leaving || event.target !== event.currentTarget) return
    const moves: Record<string, [number, number]> = { ArrowLeft: [STEP, 0], ArrowRight: [-STEP, 0],
      ArrowUp: [0, STEP], ArrowDown: [0, -STEP] }
    const shift = moves[event.key]
    if (shift) set({ ...view, x: view.x + shift[0], y: view.y + shift[1] })
    else if (event.key === '+' || event.key === '=') set(zoomAt(view, view.k * 1.25, viewport.w / 2, viewport.h / 2))
    else if (event.key === '-') set(zoomAt(view, view.k / 1.25, viewport.w / 2, viewport.h / 2))
    else return
    event.preventDefault()
  }

  const pick = (point: GlobalPoint) => {
    if (dragged.current || leaving) return
    const id = point.kind === 'node' ? point.id : layout.lines.find((line) => line.from === point.id)?.to
    const skill = id ? map.nodes.get(id) : undefined
    if (!skill) return
    setLeaving({ id: skill.node.nodeId, keep: new Set([skill.node.nodeId, ...skill.before, ...skill.after]) })
  }
  const press = (point: GlobalPoint) => (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      event.stopPropagation()
      pick(point)
    }
  }
  const faded = (id: string) => !!leaving && !leaving.keep.has(id)
  // ⑱f: while pulling out from the centre view's skill, the others (and the lines) come in.
  const appearing = (id: string) => appear < 1 && id !== from ? appear : undefined
  // ⑱f: while the direction changes, the lines, locks and badges wait and come back once the skills are in place.
  const decorations = morph ? 0 : appear < 1 ? appear : undefined

  const lit = map.order.filter((id) => map.nodes.get(id)!.node.lit).length
  const name = text(map.graph.name)
  const label = (point: GlobalPoint) => point.kind === 'node'
    ? say({ key: 'center.nodeLabel', params: { name: text(point.skill.node.name),
      state: t(`tree.states.${point.skill.state}`) } })
    : say({ key: 'global.medal', params: { name: text(point.medal.name),
      state: say({ key: point.medal.held ? 'global.held' : 'global.notHeld' }) } })

  return (
    <div className="flex flex-col" data-testid="global-view" data-direction={direction}
      // Settled once a pull-out or a change of direction has ended (the tests wait for it before a picture).
      data-state={morph || appear < 1 ? 'moving' : 'still'}>
      <div className="flex items-center gap-2 pt-2.5 pb-1.5">
        <div role="radiogroup" aria-label={say({ key: 'direction.label' })} data-testid="global-direction"
          className="bg-muted flex rounded-[var(--segmented-radius,12px)] p-[3px]">
          {(['across', 'down'] as const).map((option) => {
            const Icon = option === 'across' ? ArrowRight : ArrowDown
            return (
              <button key={option} type="button" role="radio" aria-checked={direction === option}
                aria-label={say({ key: `direction.${option}` })} onClick={() => onDirection(option)}
                data-testid={`global-direction-${option}`}
                className={cn('flex h-[30px] w-[34px] items-center justify-center rounded-[9px]',
                  direction === option && 'bg-background')}>
                <Icon aria-hidden className="size-[18px]" strokeWidth={2.25} />
              </button>
            )
          })}
        </div>
        <span className="flex-1" />
        <span className="text-muted-foreground text-[12.5px]" data-testid="global-summary">
          {say({ key: 'global.summary', params: { map: name, lit, total: map.order.length } })}</span>
      </div>
      <div ref={box} tabIndex={0} role="group" data-testid="global-graph"
        aria-label={say({ key: 'global.label', params: { map: name, lit, total: map.order.length } })}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel}
        onKeyDown={keys}
        className="border-border focus-visible:ring-ring relative -mx-4 touch-none overflow-hidden border-y outline-none select-none focus-visible:ring-2"
        style={{ height }} data-height={height}>
        <svg width="100%" height={height} className="block">
          <defs>
            <pattern id="global-dots" width="16" height="16" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1" className="fill-border" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#global-dots)" aria-hidden />
          {view && (
            <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
              <g opacity={decorations} data-testid="global-decorations">
              {layout.lines.map((line) => (
                <path key={`${line.from}>${line.to}`} d={linePath(line, direction)} fill="none" aria-hidden
                  strokeDasharray={line.dashed ? '4 3' : undefined} strokeWidth={line.met ? 2 : 1.5}
                  className={cn('transition-opacity duration-300', line.met ? 'stroke-primary/50' : 'stroke-border',
                    (faded(line.from) || faded(line.to)) && 'opacity-0')}
                  data-testid="global-line" data-met={line.met} />
              ))}
              {layout.lines.filter((line) => line.lock).map((line) => {
                const at = lockPoint(line, direction)
                const stroke = line.met ? 'stroke-primary' : 'stroke-muted-foreground'
                return (
                  <g key={`lock-${line.from}>${line.to}`} aria-hidden data-testid="global-lock"
                    className={cn('transition-opacity duration-300', faded(line.to) && 'opacity-0')}>
                    <circle cx={at.x} cy={at.y} r={8.5} className={cn('fill-background', stroke)} strokeWidth={1.2} />
                    <path d={`M${at.x - 3.5} ${at.y}h7v5.5h-7zM${at.x - 2.2} ${at.y}v-1.7a2.2 2.2 0 0 1 4.4 0v1.7`}
                      fill="none" className={stroke} strokeWidth={1.3} />
                  </g>
                )
              })}
              {layout.badges.map((badge) => {
                const words = say(badge.label)
                const width = 14 + [...words].length * 9
                return (
                  <g key={badge.key} aria-hidden data-testid="global-badge"
                    className={cn('transition-opacity duration-300', faded(badge.key.split(':')[0]) && 'opacity-0')}>
                    <rect x={badge.x - width / 2} y={badge.y - 8.5} width={width} height={17} rx={8.5}
                      className="fill-background stroke-primary" strokeWidth={1.3} />
                    <text x={badge.x} y={badge.y + 3.8} textAnchor="middle" fontSize={10} fontWeight={800}
                      className="fill-primary">{words}</text>
                  </g>
                )
              })}
              </g>
              {layout.points.map(placed).map((point) => (
                <g key={point.id} role="link" tabIndex={0} aria-label={label(point)} opacity={appearing(point.id)}
                  className={cn('cursor-pointer outline-none transition-opacity duration-300 focus-visible:[&>circle:first-child]:stroke-ring',
                    faded(point.id) && 'opacity-0')}
                  data-testid="global-node" data-node={point.id} data-kind={point.kind}
                  onClick={() => pick(point)} onKeyDown={press(point)}>
                  {point.kind === 'node' ? (
                    <NodeGlyph cx={point.x} cy={point.y} r={leaving?.id === point.id ? 16 : 13} state={point.skill.state}
                      missing={point.skill.missing} auto={point.skill.auto} gold={!!point.skill.node.achievementId} />
                  ) : (
                    <g data-glyph="medal">
                      <circle cx={point.x} cy={point.y} r={12.7} strokeWidth={2}
                        className={point.medal.held ? 'fill-qb-reward/15 stroke-qb-reward' : 'fill-background stroke-qb-reward/60'} />
                      <g transform={`translate(${point.x - 9.36} ${point.y - 9.36}) scale(0.78)`} fill="none"
                        strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"
                        className={point.medal.held ? 'stroke-qb-reward' : 'stroke-muted-foreground'}>
                        <circle cx="12" cy="9" r="6" />
                        <path d="M9 14l-2 7 5-3 5 3-2-7" />
                      </g>
                    </g>
                  )}
                  <text x={point.x} y={point.y + 27} textAnchor="middle" fontSize={11}
                    fontWeight={point.kind === 'node' && point.skill.state === 'CAN_ANSWER' ? 800 : 600}
                    className={point.kind === 'node' && point.skill.state === 'LOCKED' ? 'fill-muted-foreground'
                      : 'fill-foreground'}>
                    {shortName(text(point.kind === 'node' ? point.skill.node.name : point.medal.name))}</text>
                </g>
              ))}
            </g>
          )}
        </svg>
        {view && (
          <div className="bg-background/95 border-border absolute right-2 bottom-2 flex w-10 flex-col items-center rounded-xl border shadow-sm"
            data-testid="global-zoom-controls" onPointerDown={(event) => event.stopPropagation()}>
            <button type="button" className="flex size-10 items-center justify-center" onClick={() => zoomBy(1.25)}
              aria-label={say({ key: 'global.zoomIn' })} data-testid="global-zoom-in">
              <Plus aria-hidden className="size-5" />
            </button>
            <span className="text-muted-foreground py-0.5 text-[11px] font-bold"
              aria-label={say({ key: 'global.zoom', params: { percent: Math.round(view.k * 100) } })}
              data-testid="global-zoom">{Math.round(view.k * 100)}%</span>
            <button type="button" className="flex size-10 items-center justify-center" onClick={() => zoomBy(1 / 1.25)}
              aria-label={say({ key: 'global.zoomOut' })} data-testid="global-zoom-out">
              <Minus aria-hidden className="size-5" />
            </button>
            <button type="button" className="border-border flex size-10 items-center justify-center border-t" onClick={refit}
              aria-label={say({ key: 'global.fit' })} data-testid="global-fit">
              <Maximize aria-hidden className="size-[18px]" />
            </button>
          </div>
        )}
        {view && <MiniMap layout={layout} view={view} viewport={viewport}
          onCentre={(x, y) => set({ ...view, x: viewport.w / 2 - x * view.k, y: viewport.h / 2 - y * view.k })} />}
      </div>
      <StateLegend />
      <p className="text-muted-foreground pt-2 text-center text-[12.5px]" data-testid="global-hint">
        {say({ key: 'global.hint' })}</p>
    </div>
  )
}

/**
 * The small map in the lower left (⑱d): every skill as a dot, the part in sight as a frame; a tap brings that place to
 * the middle. A second way to move, so hidden from screen readers (the map itself takes the arrow keys).
 */
function MiniMap({ layout, view, viewport, onCentre }: { layout: GlobalLayout; view: View; viewport: Size
  onCentre: (x: number, y: number) => void }) {
  const scale = Math.min(MINI_W / Math.max(1, layout.width), MINI_MAX_H / Math.max(1, layout.height))
  const w = Math.max(24, layout.width * scale)
  const h = Math.max(24, layout.height * scale)
  const frame = { x: -view.x / view.k * scale, y: -view.y / view.k * scale,
    w: viewport.w / view.k * scale, h: viewport.h / view.k * scale }
  return (
    <div aria-hidden className="bg-background/95 border-border absolute bottom-2 left-2 overflow-hidden rounded-lg border p-1 shadow-sm"
      data-testid="global-minimap"
      onPointerDown={(event) => {
        event.stopPropagation()
        const rect = event.currentTarget.getBoundingClientRect()
        onCentre((event.clientX - rect.left - 4) / scale, (event.clientY - rect.top - 4) / scale)
      }}>
      <svg width={w} height={h} className="block">
        {layout.points.map((point) => (
          <circle key={point.id} cx={point.x * scale} cy={point.y * scale} r={1.8}
            className={point.kind === 'node' && point.skill.node.lit ? 'fill-primary' : 'fill-muted-foreground/60'} />
        ))}
        <rect x={frame.x} y={frame.y} width={frame.w} height={frame.h} fill="none" strokeWidth={1.2}
          className="stroke-foreground" data-testid="global-minimap-frame" />
      </svg>
    </div>
  )
}
