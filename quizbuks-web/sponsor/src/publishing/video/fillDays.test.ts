import { describe, expect, it } from 'vitest'
import { fillDays } from './api'

/** Q127 (V4): the days nobody watched have no row of the server's; the page lists them with 0, never more than asked. */
describe('fillDays', () => {
  const row = (day: string, views: number, today = false) => ({ day, views, today })

  it('keeps consecutive days as they are', () => {
    const rows = [row('2026-12-02', 3, true), row('2026-12-01', 2)]
    expect(fillDays(rows)).toEqual(rows)
  })

  it('fills the days between two rows, across a month', () => {
    expect(fillDays([row('2026-12-01', 3), row('2026-11-28', 1)]).map((r) => `${r.day}:${r.views}`))
      .toEqual(['2026-12-01:3', '2026-11-30:0', '2026-11-29:0', '2026-11-28:1'])
  })

  it('stops at the limit, in the gap or after it', () => {
    expect(fillDays([row('2026-12-10', 1), row('2026-11-01', 9)], 3).map((r) => r.day))
      .toEqual(['2026-12-10', '2026-12-09', '2026-12-08'])
    expect(fillDays([row('2026-12-10', 1), row('2026-12-09', 2), row('2026-12-08', 3)], 2)).toHaveLength(2)
  })

  it('is empty for none', () => {
    expect(fillDays([])).toEqual([])
  })
})
