import { beforeEach, describe, expect, it } from 'vitest'
import { forgetSearch, forgetSearches, RECENT_SEARCHES, recentSearches, rememberSearch } from './recentSearches'

describe('the recent searches of this device (Q114 C10)', () => {
  beforeEach(() => window.localStorage.clear())

  it('keeps the newest first, once whatever the case, and at most a few', () => {
    rememberSearch(' tea ')
    rememberSearch('coffee')
    rememberSearch('Tea')
    rememberSearch('   ')
    expect(recentSearches()).toEqual(['Tea', 'coffee'])
    for (let i = 0; i < RECENT_SEARCHES + 3; i++) rememberSearch(`w${i}`)
    expect(recentSearches()).toHaveLength(RECENT_SEARCHES)
    expect(recentSearches()[0]).toBe(`w${RECENT_SEARCHES + 2}`)
  })

  it('forgets one or all, and reads nothing from a broken entry', () => {
    rememberSearch('tea')
    rememberSearch('coffee')
    forgetSearch('tea')
    expect(recentSearches()).toEqual(['coffee'])
    forgetSearches()
    expect(window.localStorage.getItem('qb.search.recent')).toBeNull()
    window.localStorage.setItem('qb.search.recent', '{not json')
    expect(recentSearches()).toEqual([])
    window.localStorage.setItem('qb.search.recent', JSON.stringify(['ok', 3, '']))
    expect(recentSearches()).toEqual(['ok'])
  })
})
