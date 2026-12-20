import { describe, expect, it } from 'vitest'
import { trackScrollbarWidth } from './scrollbarWidth'

describe('the scrollbar width kept for a locked page', () => {
  it('writes the measured width on <html> and stops on demand', () => {
    const stop = trackScrollbarWidth()
    // jsdom draws no scrollbars: overlay scrollbars, no margin.
    expect(document.documentElement.style.getPropertyValue('--qb-scrollbar-width')).toBe('0px')
    expect(document.body.children).toHaveLength(0)
    stop()
  })
})
