import { afterEach, describe, expect, it, vi } from 'vitest'
import cases from './video-view-cases.json'
import { flushViews, forgetViews, pendingViews, queueView, resumeViews, viewReported } from './reporter'
import { dailyCap, decide, neededSec, watched, type RulesPublication } from './rules'

const client = vi.hoisted(() => ({ runProcess: vi.fn() }))
vi.mock('@jabiz/client', async (original) => ({ ...(await original<typeof import('@jabiz/client')>()),
  runProcess: client.runProcess }))

afterEach(() => {
  forgetViews()
  client.runProcess.mockReset()
  vi.useRealTimers()
})

describe('the rules (Q127 §1 rule 3; VideoViewRulesTest has the same cases)', () => {
  it('takes the seconds of the parameter, or a shorter video whole', () => {
    for (const c of cases.neededSec) expect(neededSec(c.seconds, c.durationSec)).toBe(c.expect)
  })

  it('reads the daily cap as the server does', () => {
    for (const c of cases.dailyCap) expect(dailyCap(c.parameter), String(c.parameter)).toBe(c.expect)
  })

  it('decides each report as the server does', () => {
    expect(cases.decide.length).toBeGreaterThan(20)
    for (const c of cases.decide) {
      expect(decide(c.card as RulesPublication, c.viewerId, c.staffOf, c.visible, c.surface, c.reportedSec,
        c.seconds, c.alreadyCounted, c.countedToday, c.cap), c.name).toBe(c.expect)
    }
  })

  it('has a case for every outcome of the contract (§4.1)', () => {
    expect([...new Set(cases.decide.map((c) => c.expect))].sort()).toEqual(['ALREADY', 'COUNTED', 'DAILY_CAP',
      'EXCLUDED', 'NOT_LIVE', 'NOT_VIDEO', 'NOT_VISIBLE', 'TOO_SHORT', 'WRONG_SURFACE'])
  })

  it('takes a publication off the home only when the server recorded the view, now or before', () => {
    for (const outcome of ['COUNTED', 'ALREADY']) expect(watched(outcome), outcome).toBe(true)
    for (const outcome of ['EXCLUDED', 'NOT_LIVE', 'NOT_VISIBLE', 'WRONG_SURFACE', 'TOO_SHORT', 'DAILY_CAP',
      'NOT_VIDEO']) expect(watched(outcome), outcome).toBe(false)
    expect(watched(null)).toBe(false)
  })
})

const report = (publicationId: string) => ({ publicationId, surface: 'MODE' as const, seconds: 10, timer: 'PLAYER' as const })

describe('the reporter (Q127 §4.1)', () => {
  it('reports one publication a call, with the surface, the seconds and the timer', async () => {
    client.runProcess.mockResolvedValue({ outcome: 'COUNTED', viewedAt: '2026-12-02T05:00:00Z' })
    expect(queueView(report('a'))).toBe(true)
    await flushViews()
    expect(client.runProcess).toHaveBeenCalledTimes(1)
    expect(client.runProcess).toHaveBeenCalledWith('QB_VIDEO_VIEW_REPORT',
      { publicationId: 'a', surface: 'MODE', seconds: 10, timer: 'PLAYER' })
    expect(pendingViews()).toEqual([])
  })

  it('reports each publication once in this tab', async () => {
    client.runProcess.mockResolvedValue({ outcome: 'COUNTED', viewedAt: null })
    expect(queueView(report('a'))).toBe(true)
    expect(queueView(report('a'))).toBe(false)
    expect(viewReported('a')).toBe(true)
    expect(viewReported('b')).toBe(false)
    await flushViews()
    expect(client.runProcess).toHaveBeenCalledTimes(1)
  })

  it('makes the calls one at a time, in order', async () => {
    const order: string[] = []
    let release: (() => void) | null = null
    client.runProcess.mockImplementation((_process: string, input: { publicationId: string }) => {
      order.push(input.publicationId)
      return input.publicationId === 'a'
        ? new Promise((resolve) => { release = () => resolve({ outcome: 'COUNTED', viewedAt: null }) })
        : Promise.resolve({ outcome: 'COUNTED', viewedAt: null })
    })
    queueView(report('a'))
    queueView(report('b'))
    await Promise.resolve()
    expect(order).toEqual(['a'])
    release!()
    await flushViews()
    expect(order).toEqual(['a', 'b'])
  })

  it.each([[undefined], [500], [503], [429]])('keeps a report whose call failed with %s and makes it again', async (status) => {
    vi.useFakeTimers()
    client.runProcess.mockRejectedValueOnce(Object.assign(new Error('failed'), { status }))
      .mockResolvedValue({ outcome: 'COUNTED', viewedAt: null })
    queueView(report('a'))
    await vi.advanceTimersByTimeAsync(0)
    expect(pendingViews()).toHaveLength(1)
    expect(JSON.parse(window.sessionStorage.getItem('qb.video-view.pending')!)).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(client.runProcess).toHaveBeenCalledTimes(2)
    expect(pendingViews()).toEqual([])
    expect(window.sessionStorage.getItem('qb.video-view.pending')).toBeNull()
  })

  it.each([[400], [403], [404], [422]])('drops a report the server refused with %s', async (status) => {
    vi.useFakeTimers()
    client.runProcess.mockRejectedValue(Object.assign(new Error('refused'), { status }))
    queueView(report('a'))
    await vi.advanceTimersByTimeAsync(120_000)
    expect(client.runProcess).toHaveBeenCalledTimes(1)
    expect(pendingViews()).toEqual([])
  })

  it('reports at once what is waiting when the page goes to the background', async () => {
    vi.useFakeTimers()
    client.runProcess.mockRejectedValueOnce(Object.assign(new Error('offline'), {}))
      .mockResolvedValue({ outcome: 'COUNTED', viewedAt: null })
    queueView(report('a'))
    await vi.advanceTimersByTimeAsync(0)
    expect(client.runProcess).toHaveBeenCalledTimes(1)
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    expect(client.runProcess).toHaveBeenCalledTimes(2)
    expect(pendingViews()).toEqual([])
  })

  it('reports from the next page what a page left unanswered (a reload, the screen locked)', async () => {
    vi.useFakeTimers()
    window.sessionStorage.setItem('qb.video-view.pending', JSON.stringify([report('kept'), { nonsense: true },
      { publicationId: 'bad', surface: 'HOME', seconds: 10 }]))
    client.runProcess.mockResolvedValue({ outcome: 'ALREADY', viewedAt: '2026-12-01T00:00:00Z' })
    resumeViews()
    expect(viewReported('kept')).toBe(true)
    expect(client.runProcess).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(3_000)
    expect(client.runProcess).toHaveBeenCalledTimes(1)
    expect(client.runProcess.mock.calls[0]![1]).toMatchObject({ publicationId: 'kept', surface: 'MODE' })
    expect(window.sessionStorage.getItem('qb.video-view.pending')).toBeNull()
  })
})
