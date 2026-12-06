import { describe, expect, it } from 'vitest'
import { DAYS_LEFT_UNTIL, whenOf } from './when'

/** Local times, as the rows show them (the browser's days). */
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min)
const NOW = at(2026, 12, 2, 14, 0)
const iso = (date: Date) => date.toISOString()
const row = (status: string, fields: { startAt?: Date; endAt?: Date; editedAt?: Date } = {}) => ({
  status: status as never,
  startAt: fields.startAt ? iso(fields.startAt) : null,
  endAt: fields.endAt ? iso(fields.endAt) : null,
  editedAt: fields.editedAt ? iso(fields.editedAt) : null,
})

describe('the time a publication\'s row says (Q119a)', () => {
  it('for a running one: today with its time, a warning; then the days left; then its date', () => {
    expect(whenOf(row('LIVE', { endAt: at(2026, 12, 2, 20, 0) }), NOW))
      .toEqual({ key: 'endsToday', time: at(2026, 12, 2, 20, 0), soon: true })
    expect(whenOf(row('PAUSED', { endAt: at(2026, 12, 3, 9, 0) }), NOW)).toEqual({ key: 'endsInDays', count: 1, soon: false })
    expect(whenOf(row('FUNDS_SHORT', { endAt: at(2026, 12, 22) }), NOW)).toEqual({ key: 'endsInDays', count: 20, soon: false })
    expect(whenOf(row('LIVE', { endAt: at(2027, 2, 1) }), NOW)).toMatchObject({ key: 'endsOn', soon: false })
    expect(whenOf(row('LIVE', { endAt: at(2026, 12, 2 + DAYS_LEFT_UNTIL) }), NOW)).toMatchObject({ key: 'endsInDays' })
    expect(whenOf(row('LIVE'), NOW)).toEqual({ key: 'open', soon: false })
  })

  it('an end that passed while it still runs reads as today', () => {
    expect(whenOf(row('LIVE', { endAt: at(2026, 12, 1, 23, 0) }), NOW)).toMatchObject({ key: 'endsToday', soon: true })
  })

  it('for one not running: when it starts, when it ended, or when the draft last changed', () => {
    expect(whenOf(row('SCHEDULED', { startAt: at(2026, 12, 5, 10, 0) }), NOW))
      .toEqual({ key: 'startsOn', date: at(2026, 12, 5, 10, 0), soon: false })
    expect(whenOf(row('PENDING_REVIEW', { startAt: at(2026, 12, 9) }), NOW)).toMatchObject({ key: 'startsOn' })
    expect(whenOf(row('ENDED', { endAt: at(2026, 11, 1) }), NOW)).toMatchObject({ key: 'endedOn' })
    expect(whenOf(row('DRAFT', { editedAt: at(2026, 11, 30) }), NOW)).toMatchObject({ key: 'changedOn' })
    expect(whenOf(row('DRAFT'), NOW)).toEqual({ key: 'open', soon: false })
  })
})
