import { describe, expect, it } from 'vitest'
import { globalLayout, linePath, lockPoint, medalId } from './globalLayout'
import { between, clampPan, fit, MAX_K, MIN_K, pinch, pushIn, pushInMs, zoomAt } from './panZoom'
import { skillMap } from './skill'
import { graphOf, statesOf } from './states'
import { TEA_ROWS, TEA_STARTABLE } from './teaMountain.fixture'

const tea = () => {
  const graph = graphOf(TEA_ROWS)!
  return skillMap(graph, statesOf(graph, new Set(Object.keys(TEA_STARTABLE))))
}

const placed = (direction: 'across' | 'down') => {
  const layout = globalLayout(tea(), direction)
  return { layout, at: Object.fromEntries(layout.points.map((point) => [point.id, { x: point.x, y: point.y }])) }
}

describe('the whole map (⑱d ⑱d2)', () => {
  it('横向: what a skill needs is to its left, a band per part of the map, a medal before what names it', () => {
    const { layout, at } = placed('across')
    expect(layout.points.filter((point) => point.kind === 'node')).toHaveLength(12)
    expect(layout.points.filter((point) => point.kind === 'medal').map((point) => point.id)).toEqual([medalId('a-safe')])
    // Columns: the starts, then what they open.
    const column = (id: string) => (at[id].x - 44) / 104
    expect(['gt', 'tr', 'nt', 'gw'].map(column)).toEqual([0, 0, 0, 0])
    expect(['hb', 'cz', 'zy'].map(column)).toEqual([1, 1, 1])
    expect(['td', 'sc'].map(column)).toEqual([2, 2])
    expect(['gn', 'bz'].map(column)).toEqual([3, 3])
    // 压饼 needs only a medal: the medal in the first column, the skill in the second.
    expect(column(medalId('a-safe'))).toBe(0)
    expect(column('yb')).toBe(1)
    expect(at[medalId('a-safe')].y).toBe(at.yb.y)
    // Bands follow one another: 盖碗 and 压饼 are below the big part.
    const big = Math.max(...['gt', 'tr', 'nt', 'hb', 'cz', 'zy', 'td', 'sc', 'gn', 'bz'].map((id) => at[id].y))
    expect(at.gw.y).toBeGreaterThan(big)
    expect(at.yb.y).toBeGreaterThan(at.gw.y)
    // Every skill of a column is on its own row.
    const rows = layout.points.map((point) => `${point.x}:${point.y}`)
    expect(new Set(rows).size).toBe(rows.length)
  })

  it('draws "至少2" as a badge the group meets at, dashed lines into it, and locks where answering waits', () => {
    const { layout, at } = placed('across')
    expect(layout.badges.map((badge) => [badge.label.key, badge.label.params, badge.met])).toEqual([
      ['edge.atLeast', { n: 2 }, true]])
    const badge = layout.badges[0]
    expect(badge).toMatchObject({ x: at.sc.x - 104 * 0.58, y: at.sc.y })
    const into = layout.lines.filter((line) => line.to === badge.key)
    expect(into.map((line) => line.from).sort()).toEqual(['gt', 'nt', 'tr'])
    expect(into.every((line) => line.dashed && line.met)).toBe(true)
    expect(layout.lines.find((line) => line.from === badge.key)).toMatchObject({ to: 'sc', met: true, dashed: false })
    // 山头与产区 waits for 采摘季节 before answering; 古树茶的年份 for 山头与产区.
    expect(layout.lines.filter((line) => line.lock).map((line) => `${line.from}>${line.to}`).sort())
      .toEqual(['cz>sc', 'hb>td', 'sc>gn'])
    // Lines from what is not lit are grey.
    expect(layout.lines.find((line) => line.from === 'sc' && line.to === 'gn')!.met).toBe(false)
    expect(layout.lines.find((line) => line.from === medalId('a-safe'))).toMatchObject({ to: 'yb', met: false })
  })

  it('纵向: the same map top to bottom', () => {
    const across = placed('across')
    const down = placed('down')
    const column = (id: string) => (down.at[id].y - 32) / 96
    expect(['gt', 'hb', 'td', 'gn'].map(column)).toEqual([0, 1, 2, 3])
    // The rows of 横向 are the columns of 纵向, in the same order.
    const order = (at: Record<string, { x: number; y: number }>, key: 'x' | 'y') =>
      ['gt', 'tr', 'nt'].sort((a, b) => at[a][key] - at[b][key])
    expect(order(down.at, 'x')).toEqual(order(across.at, 'y'))
    expect(down.layout.height).toBeGreaterThan(down.layout.width / 4)
    expect(linePath({ x1: 0, y1: 0, x2: 10, y2: 20 }, 'down')).toBe('M0 0C0 10 10 10 10 20')
    expect(linePath({ x1: 0, y1: 0, x2: 10, y2: 20 }, 'across')).toBe('M0 0C5 0 5 20 10 20')
    expect(lockPoint({ x1: 0, y1: 0, x2: 100, y2: 50 }, 'across')).toEqual({ x: 76, y: 50 })
    expect(lockPoint({ x1: 0, y1: 0, x2: 100, y2: 50 }, 'down')).toEqual({ x: 100, y: 26 })
  })
})

/** Where a drawn line is across the map when it reaches `u` along it: its gap, or the plain curve (as drawn). */
function drawnAt(line: { x1: number; y1: number; x2: number; y2: number; via?: number }, u: number,
  direction: 'across' | 'down') {
  if (line.via !== undefined) return line.via
  const [u1, v1, u2, v2] = direction === 'across' ? [line.x1, line.y1, line.x2, line.y2] : [line.y1, line.x1, line.y2, line.x2]
  const m = (u1 + u2) / 2
  let lo = 0
  let hi = 1
  for (let i = 0; i < 40; i++) {
    const t = (lo + hi) / 2
    const ut = (1 - t) ** 3 * u1 + 3 * (1 - t) ** 2 * t * m + 3 * (1 - t) * t ** 2 * m + t ** 3 * u2
    if (ut < u) lo = t
    else hi = t
  }
  const t = lo
  return (1 - t) ** 3 * v1 + 3 * (1 - t) ** 2 * t * v1 + 3 * (1 - t) * t ** 2 * v2 + t ** 3 * v2
}

describe('nothing drawn on top of a skill (#924)', () => {
  for (const direction of ['across', 'down'] as const) {
    it(`${direction}: no line passes through a skill between its ends, and no badge on a lock or a skill`, () => {
      const { layout } = placed(direction)
      const uv = (x: number, y: number) => (direction === 'across' ? { u: x, v: y } : { u: y, v: x })
      for (const line of layout.lines) {
        const a = uv(line.x1, line.y1)
        const b = uv(line.x2, line.y2)
        for (const point of layout.points) {
          const p = uv(point.x, point.y)
          if (p.u <= a.u + 1 || p.u >= b.u - 1) continue
          expect(Math.abs(drawnAt(line, p.u, direction) - p.v), `${line.from}>${line.to} passes ${point.id}`)
            .toBeGreaterThanOrEqual(19)
        }
      }
      // 古树茶 → 台地茶 and 土壤 → 茶园半熟人 went through 海拔与气候 and 采摘季节 (the check's two cases).
      expect(layout.lines.filter((line) => line.via !== undefined).length).toBeGreaterThan(0)
      const locks = layout.lines.filter((line) => line.lock).map((line) => lockPoint(line, direction))
      for (const badge of layout.badges) {
        const half = (14 + 3 * 9) / 2
        for (const lock of locks) {
          const near = direction === 'across'
            ? Math.abs(lock.y - badge.y) < 17 && Math.abs(lock.x - badge.x) < half + 8.5
            : Math.abs(lock.x - badge.x) < half + 8.5 && Math.abs(lock.y - badge.y) < 17
          expect(near, `the badge ${badge.key} is on a lock`).toBe(false)
        }
        for (const point of layout.points) {
          const near = Math.abs(point.x - badge.x) < (direction === 'across' ? half + 13 : half + 13)
            && Math.abs(point.y - badge.y) < 8.5 + 13
          expect(near, `the badge ${badge.key} is on ${point.id}`).toBe(false)
        }
      }
    })
  }
})

describe('dragging and zooming (⑱d)', () => {
  it('zooms around the fingers within the bounds', () => {
    const view = { x: 0, y: 0, k: 1 }
    const zoomed = zoomAt(view, 2, 100, 50)
    expect(zoomed).toEqual({ x: -100, y: -50, k: 2 })
    // The point under the fingers stays: map (100, 50) is still at screen (100, 50).
    expect(100 * zoomed.k + zoomed.x).toBe(100)
    expect(zoomAt(view, 99, 0, 0).k).toBe(MAX_K)
    expect(zoomAt(view, 0.01, 0, 0).k).toBe(MIN_K)
  })

  it('pinches: two fingers apart double the scale, moving together moves the map', () => {
    const start = { x: 0, y: 0, k: 1 }
    const apart = pinch(start, { x: 90, y: 100 }, { x: 110, y: 100 }, { x: 80, y: 100 }, { x: 120, y: 100 })
    expect(apart).toEqual({ x: -100, y: -100, k: 2 })
    const moved = pinch(start, { x: 90, y: 100 }, { x: 110, y: 100 }, { x: 100, y: 130 }, { x: 120, y: 130 })
    expect(moved).toEqual({ x: 10, y: 30, k: 1 })
  })

  it('never drags the map wholly out of sight and starts at a readable size', () => {
    const content = { w: 500, h: 400 }
    const viewport = { w: 390, h: 560 }
    expect(clampPan({ x: -5000, y: 5000, k: 1 }, content, viewport)).toEqual({ x: -452, y: 512, k: 1 })
    expect(clampPan({ x: -20, y: 10, k: 1 }, content, viewport)).toEqual({ x: -20, y: 10, k: 1 })
    const first = fit(content, viewport)
    expect(first.k).toBeCloseTo(0.78, 2)
    expect(first.x).toBe(0)
    expect(fit({ w: 2000, h: 2000 }, viewport).k).toBe(0.6)
    expect(fit({ w: 200, h: 100 }, viewport)).toEqual({ x: 95, y: 0, k: 1 })
  })

  it('⑱g: pushes in toward the tapped skill in 0.3 s, at once with less motion', () => {
    const view = { x: 0, y: 0, k: 1 }
    const target = pushIn(view, { x: 300, y: 100 }, { w: 390, h: 560 })
    expect(target).toEqual({ x: 195 - 600, y: 280 - 200, k: 2 })
    expect(between(view, target, 0)).toEqual(view)
    expect(between(view, target, 1)).toEqual(target)
    expect(between(view, target, 0.5).k).toBeCloseTo(1.5)
    expect(pushInMs(false)).toBe(300)
    expect(pushInMs(true)).toBe(0)
  })
})
