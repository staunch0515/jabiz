import { afterEach, describe, expect, it, vi } from 'vitest'
import { trackScrollbarWidth } from './scrollbarWidth'

afterEach(() => {
  vi.restoreAllMocks()
  delete document.documentElement.dataset.scrollbars
})

describe('the scrollbar width kept for a locked page', () => {
  it('writes the measured width on <html> and stops on demand', () => {
    const stop = trackScrollbarWidth()
    // jsdom draws no scrollbars: overlay scrollbars, no margin and no gutter.
    expect(document.documentElement.style.getPropertyValue('--qb-scrollbar-width')).toBe('0px')
    expect(document.documentElement.dataset.scrollbars).toBeUndefined()
    expect(document.body.children).toHaveLength(0)
    stop()
  })

  it('marks <html> for the gutter only where a scrollbar takes room (2026-12-20, #1192)', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100)
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(85)
    const stop = trackScrollbarWidth()
    expect(document.documentElement.style.getPropertyValue('--qb-scrollbar-width')).toBe('15px')
    expect(document.documentElement.dataset.scrollbars).toBe('classic')
    // A hidden scrollbar (the e2e run's) takes none: the mark goes, and with it the gutter.
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(100)
    window.dispatchEvent(new Event('resize'))
    expect(document.documentElement.style.getPropertyValue('--qb-scrollbar-width')).toBe('0px')
    expect(document.documentElement.dataset.scrollbars).toBeUndefined()
    stop()
  })
})
